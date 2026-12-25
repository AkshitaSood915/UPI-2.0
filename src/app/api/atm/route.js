import { NextResponse } from 'next/server';
import {
  createAtmRequest,
  getAtmRequests,
  updateAtmRequest,
  addNotification,
  saveTransactionRecord,
  findNearbyLocations,
  upsertLocation,
} from '../../../lib/db';
import { broadcastAtmUpdate } from '../../../lib/events';

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    const seekerUpi = searchParams.get('seekerUpi');
    const providerUpi = searchParams.get('providerUpi');
    const status = searchParams.get('status');

    const filters = {};
    if (seekerUpi) filters.seeker_upi = seekerUpi.replace(/^"(.*)"$/, '$1').trim();
    if (providerUpi) filters.provider_upi = providerUpi.replace(/^"(.*)"$/, '$1').trim();
    if (status) filters.status = status;

    const requests = await getAtmRequests(filters);
    return NextResponse.json({ requests }, { status: 200 });
  } catch (error) {
    console.error('Error in GET /api/atm:', error);
    return NextResponse.json({ error: 'Failed to fetch ATM requests' }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const body = await req.json();
    const { action } = body;

    // 1. Create Cash Request (Seeker creates ₹2,000 request)
    if (action === 'create' || !action) {
      const {
        seekerUpi,
        seekerLat,
        seekerLng,
        amount = 2000,
        paymentMode = 'UPI',
      } = body;

      if (!seekerUpi || !seekerLat || !seekerLng) {
        return NextResponse.json(
          { message: 'Seeker UPI ID and coordinates are required.' },
          { status: 400 }
        );
      }

      const cleanSeeker = seekerUpi.replace(/^"(.*)"$/, '$1').trim();
      const numAmount = Number(amount) || 2000;

      const atmReq = await createAtmRequest(
        cleanSeeker,
        seekerLat,
        seekerLng,
        numAmount,
        paymentMode
      );

      // Find nearby cash providers
      const providers = await findNearbyLocations(seekerLat, seekerLng, 15, true);

      // Notify nearby providers
      for (const p of providers.slice(0, 5)) {
        if (p.upi_id.toLowerCase() !== cleanSeeker.toLowerCase()) {
          await addNotification(
            p.upi_id,
            `Anytime ATM Alert: Seeker ${cleanSeeker} needs ₹${numAmount} cash nearby. Accept request #${atmReq.id}.`,
            'ATM_REQUEST_NEW',
            atmReq.id
          );
        }
      }

      await addNotification(
        cleanSeeker,
        `Your Anytime ATM request for ₹${numAmount} is active. Share Handover PIN ${atmReq.handover_otp} only after receiving cash!`,
        'ATM_REQUEST_CREATED',
        atmReq.id
      );

      broadcastAtmUpdate('ATM_CREATED', atmReq);

      return NextResponse.json(
        {
          message: 'Anytime ATM request created successfully.',
          request: atmReq,
          nearbyProvidersCount: providers.length,
        },
        { status: 201 }
      );
    }

    // 2. Provider Accepts Request
    if (action === 'accept') {
      const { requestId, providerUpi } = body;
      if (!requestId || !providerUpi) {
        return NextResponse.json({ message: 'Request ID and Provider UPI are required.' }, { status: 400 });
      }

      const cleanProvider = providerUpi.replace(/^"(.*)"$/, '$1').trim();
      const existing = (await getAtmRequests()).find(r => Number(r.id) === Number(requestId));

      if (!existing) {
        return NextResponse.json({ message: 'Request not found.' }, { status: 404 });
      }

      if (existing.status !== 'PENDING') {
        return NextResponse.json({ message: `Request is already ${existing.status}.` }, { status: 400 });
      }

      const updated = await updateAtmRequest(requestId, {
        provider_upi: cleanProvider,
        status: 'ACCEPTED',
      });

      await addNotification(
        existing.seeker_upi,
        `Great news! Provider ${cleanProvider} accepted your ₹${existing.amount} cash request. Please confirm payment.`,
        'ATM_ACCEPTED',
        requestId
      );

      await addNotification(
        cleanProvider,
        `You accepted ATM request #${requestId} for ₹${existing.amount}. Awaiting seeker payment confirmation.`,
        'ATM_ACCEPTED',
        requestId
      );

      broadcastAtmUpdate('ATM_ACCEPTED', updated);

      return NextResponse.json({ message: 'Request accepted.', request: updated }, { status: 200 });
    }

    // 3. Provider Rejects Request
    if (action === 'reject') {
      const { requestId, providerUpi } = body;
      const cleanProvider = providerUpi ? providerUpi.replace(/^"(.*)"$/, '$1').trim() : '';

      const updated = await updateAtmRequest(requestId, {
        status: 'REJECTED',
      });

      broadcastAtmUpdate('ATM_REJECTED', updated);

      return NextResponse.json({ message: 'Request rejected.', request: updated }, { status: 200 });
    }

    // 4. Seeker Confirms Payment (UPI or Digital Rupee)
    if (action === 'confirm_payment') {
      const { requestId, txHash = 'TXN_' + Date.now(), paymentMode = 'UPI' } = body;

      const existing = (await getAtmRequests()).find(r => Number(r.id) === Number(requestId));
      if (!existing) {
        return NextResponse.json({ message: 'Request not found.' }, { status: 404 });
      }

      const updated = await updateAtmRequest(requestId, {
        status: 'PAYMENT_CONFIRMED',
        payment_mode: paymentMode,
        tx_hash: txHash,
      });

      if (existing.provider_upi) {
        await addNotification(
          existing.provider_upi,
          `Payment of ₹${existing.amount} confirmed by seeker ${existing.seeker_upi} (${paymentMode} Ref: ${txHash.slice(0, 10)}). Please handover cash and verify PIN.`,
          'PAYMENT_CONFIRMED',
          requestId
        );
      }

      broadcastAtmUpdate('PAYMENT_CONFIRMED', updated);

      return NextResponse.json({ message: 'Payment confirmed. Handover cash.', request: updated }, { status: 200 });
    }

    // 5. Cash Handover Verification with PIN
    if (action === 'verify_handover') {
      const { requestId, otp } = body;

      const existing = (await getAtmRequests()).find(r => Number(r.id) === Number(requestId));
      if (!existing) {
        return NextResponse.json({ message: 'Request not found.' }, { status: 404 });
      }

      if (existing.handover_otp !== otp?.trim()) {
        return NextResponse.json({ message: 'Invalid Handover PIN. Please check with seeker.' }, { status: 400 });
      }

      const updated = await updateAtmRequest(requestId, {
        status: 'COMPLETED',
      });

      // Record in transaction history
      await saveTransactionRecord(
        existing.seeker_upi,
        existing.provider_upi || 'P2P_ATM_PROVIDER',
        Number(existing.amount),
        existing.payment_mode || 'UPI_ATM',
        'SUCCESS',
        0.02,
        false,
        'P2P Anytime ATM Cash Out Completed'
      );

      await addNotification(
        existing.seeker_upi,
        `Anytime ATM Complete: Handover of ₹${existing.amount} cash confirmed by provider ${existing.provider_upi}.`,
        'ATM_COMPLETED',
        requestId
      );

      await addNotification(
        existing.provider_upi,
        `Anytime ATM Complete: You successfully provided ₹${existing.amount} cash to ${existing.seeker_upi}.`,
        'ATM_COMPLETED',
        requestId
      );

      broadcastAtmUpdate('ATM_COMPLETED', updated);

      return NextResponse.json({
        message: 'Cash handover verified successfully. Transaction completed!',
        request: updated,
      }, { status: 200 });
    }

    if (action === 'dispute') {
      const { requestId, reason = 'Handover issue reported', reportedBy = 'user' } = body;
      if (!requestId) {
        return NextResponse.json({ message: 'Request ID is required.' }, { status: 400 });
      }
      const existingList = await getAtmRequests({ id: requestId });
      const existing = existingList[0];
      if (!existing) {
        return NextResponse.json({ message: 'Request not found.' }, { status: 404 });
      }
      const updated = await updateAtmRequest(requestId, { status: 'DISPUTED' });
      await addNotification(
        existing.seeker_upi,
        `Dispute opened on ATM request #${requestId} by ${reportedBy}: ${reason}`,
        'WARNING',
        requestId
      );
      if (existing.provider_upi) {
        await addNotification(
          existing.provider_upi,
          `Dispute opened on ATM request #${requestId} by ${reportedBy}: ${reason}`,
          'WARNING',
          requestId
        );
      }
      emitAtmUpdate('ATM_DISPUTED', updated);
      return NextResponse.json({ message: 'Dispute recorded.', request: updated }, { status: 200 });
    }

    if (action === 'expire') {
      const { requestId } = body;
      if (!requestId) {
        return NextResponse.json({ message: 'Request ID is required.' }, { status: 400 });
      }
      const updated = await updateAtmRequest(requestId, { status: 'EXPIRED' });
      emitAtmUpdate('ATM_EXPIRED', updated);
      return NextResponse.json({ message: 'Request marked as expired.', request: updated }, { status: 200 });
    }

    return NextResponse.json({ message: 'Invalid action provided.' }, { status: 400 });
  } catch (error) {
    console.error('Error in POST /api/atm:', error);
    return NextResponse.json({ message: 'Server error processing ATM action' }, { status: 500 });
  }
}
