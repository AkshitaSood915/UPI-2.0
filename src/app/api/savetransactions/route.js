import { NextResponse } from 'next/server';
import { saveTransactionRecord, addNotification, getTransactionsByAccounts } from '../../../lib/db';
import { checkRateLimit, getClientIp } from '../../../lib/rateLimit';

export async function POST(req) {
  try {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`tx:${ip}`, 30, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { message: 'Rate limit exceeded. Please wait before submitting another transaction.' },
        { status: 429 }
      );
    }

    const {
      senderAddress,
      recipientAddress,
      amount,
      paymentMode = 'UPI',
      senderUpi = '',
      recipientUpi = '',
    } = await req.json();

    if (!senderAddress || !recipientAddress || !amount) {
      return NextResponse.json(
        { message: 'Sender address, recipient address, and amount are required.' },
        { status: 400 }
      );
    }

    const numAmount = Number(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      return NextResponse.json(
        { message: 'Amount must be a positive number.' },
        { status: 400 }
      );
    }

    // Phase 5: Idempotency & Duplicate transaction prevention check (within last 15 seconds)
    const recentTx = await getTransactionsByAccounts([senderAddress]);
    const isDuplicate = recentTx.some(tx => {
      const timeDiffMs = Date.now() - new Date(tx.timestamp).getTime();
      return (
        tx.sender_address === senderAddress &&
        tx.recipient_address === recipientAddress &&
        Number(tx.amount) === numAmount &&
        timeDiffMs < 15000
      );
    });

    if (isDuplicate) {
      return NextResponse.json(
        {
          message: 'Duplicate transaction detected. Please wait before retrying.',
          status: 'DUPLICATE_REJECTED',
        },
        { status: 409 }
      );
    }

    // Phase 4: Real-time ML Fraud Risk Scoring
    const mlUrl = process.env.ML_SERVICE_URL || 'http://localhost:8000';
    let riskScore = 0.05;
    let fraudFlagged = false;
    let fraudReason = 'Standard low-risk transaction';

    try {
      const mlRes = await fetch(`${mlUrl}/api/v1/fraud/predict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: numAmount,
          sender_address: senderAddress,
          recipient_address: recipientAddress,
          payment_mode: paymentMode,
          time_of_day_hour: new Date().getHours(),
          velocity_1h: recentTx.filter(t => Date.now() - new Date(t.timestamp).getTime() < 3600000).length,
        }),
      });

      if (mlRes.ok) {
        const mlData = await mlRes.json();
        riskScore = mlData.risk_score;
        fraudFlagged = mlData.is_flagged;
        fraudReason = mlData.reasons ? mlData.reasons.join(', ') : (fraudFlagged ? 'High Risk Pattern' : 'Verified Safe');
      }
    } catch (mlErr) {
      // In-process fallback heuristic model if Python ML service is offline
      const currentHour = new Date().getHours();
      const recentCount = recentTx.filter(t => Date.now() - new Date(t.timestamp).getTime() < 3600000).length;

      let score = 0.05;
      const reasons = [];

      if (numAmount > 50000) {
        score += 0.45;
        reasons.push('High value transaction above ₹50,000 threshold');
      } else if (numAmount > 20000) {
        score += 0.20;
      }

      if (recentCount >= 5) {
        score += 0.35;
        reasons.push(`High transaction velocity (${recentCount} tx/hr)`);
      }

      if (currentHour >= 1 && currentHour <= 4) {
        score += 0.20;
        reasons.push('Unusual early morning hours transaction (1 AM - 4 AM)');
      }

      riskScore = Math.min(0.99, Number(score.toFixed(3)));
      fraudFlagged = riskScore >= 0.70;
      fraudReason = reasons.length > 0 ? reasons.join('; ') : 'Safe transaction pattern verified';
    }

    const txStatus = fraudFlagged ? 'FLAGGED_FOR_REVIEW' : 'SUCCESS';

    // Save transaction to database
    const savedTx = await saveTransactionRecord(
      senderAddress,
      recipientAddress,
      numAmount,
      paymentMode,
      txStatus,
      riskScore,
      fraudFlagged,
      fraudReason
    );

    // Notify parties
    const senderDisplay = senderUpi || senderAddress.substring(0, 10) + '...';
    const recipientDisplay = recipientUpi || recipientAddress.substring(0, 10) + '...';

    await addNotification(
      senderAddress,
      `Sent ₹${numAmount} via ${paymentMode} to ${recipientDisplay}. Status: ${txStatus} (Risk Score: ${(riskScore * 100).toFixed(1)}%).`,
      fraudFlagged ? 'ALERT' : 'PAYMENT_SENT'
    );

    await addNotification(
      recipientAddress,
      `Received ₹${numAmount} via ${paymentMode} from ${senderDisplay}. Status: ${txStatus}.`,
      'PAYMENT_RECEIVED'
    );

    return NextResponse.json({
      message: fraudFlagged ? 'Transaction completed but flagged for fraud review' : 'Transaction processed successfully',
      transaction: savedTx,
      fraud_analysis: {
        risk_score: riskScore,
        is_flagged: fraudFlagged,
        reason: fraudReason,
      },
    }, { status: 200 });

  } catch (error) {
    console.error('Error in /api/savetransactions:', error);
    return NextResponse.json({ message: 'Server error processing transaction' }, { status: 500 });
  }
}