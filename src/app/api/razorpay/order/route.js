import { NextResponse } from 'next/server';

export async function POST(req) {
  try {
    const { amount, currency = 'INR', receipt } = await req.json();
    const numericAmount = Number(amount);

    if (!numericAmount || numericAmount <= 0) {
      return NextResponse.json({ error: 'Valid positive amount is required' }, { status: 400 });
    }

    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    const amountInPaise = Math.round(numericAmount * 100);
    const orderReceipt = receipt || `rcpt_${Date.now()}`;

    if (keyId && keySecret) {
      const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountInPaise,
          currency,
          receipt: orderReceipt,
        }),
      });

      const data = await rzpRes.json();
      if (!rzpRes.ok) {
        return NextResponse.json(
          { error: data?.error?.description || 'Failed to create Razorpay order' },
          { status: rzpRes.status }
        );
      }

      return NextResponse.json({
        mode: 'razorpay',
        keyId,
        order: data,
      });
    }

    // Sandbox fallback when RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are not configured
    return NextResponse.json({
      mode: 'sandbox',
      keyId: 'rzp_test_sandbox',
      order: {
        id: `order_sandbox_${Date.now()}`,
        amount: amountInPaise,
        currency,
        receipt: orderReceipt,
        status: 'created',
      },
    });
  } catch (error) {
    console.error('Error in POST /api/razorpay/order:', error);
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
