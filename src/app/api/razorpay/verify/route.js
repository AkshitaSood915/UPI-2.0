import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { saveTransactionRecord } from '../../../../lib/db';

export async function POST(req) {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      senderAddress,
      recipientAddress,
      amount,
      mode = 'sandbox',
    } = await req.json();

    if (!razorpay_order_id || !razorpay_payment_id) {
      return NextResponse.json(
        { error: 'razorpay_order_id and razorpay_payment_id are required' },
        { status: 400 }
      );
    }

    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (mode === 'razorpay' && keySecret) {
      const expected = crypto
        .createHmac('sha256', keySecret)
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest('hex');

      if (expected !== razorpay_signature) {
        return NextResponse.json(
          { error: 'Invalid Razorpay payment signature' },
          { status: 400 }
        );
      }
    }

    const saved = await saveTransactionRecord(
      senderAddress || 'upi_user',
      recipientAddress || 'merchant@upi',
      Number(amount) || 0,
      'RAZORPAY_UPI',
      'SUCCESS',
      0,
      false,
      `Razorpay Payment ID: ${razorpay_payment_id}`
    );

    return NextResponse.json({
      verified: true,
      paymentId: razorpay_payment_id,
      orderId: razorpay_order_id,
      transaction: saved,
    });
  } catch (error) {
    console.error('Error in POST /api/razorpay/verify:', error);
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
