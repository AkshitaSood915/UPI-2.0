import { NextResponse } from 'next/server';
import { upsertLocation, addNotification } from '../../../lib/db';

export async function POST(req) {
  try {
    const { latitude, longitude, upiId, isProvider = true, availableCash = 5000, reliabilityScore = 98 } = await req.json();

    if (!latitude || !longitude || !upiId) {
      return NextResponse.json(
        { message: 'Latitude, longitude, and UPI ID are required.' },
        { status: 400 }
      );
    }

    const saved = await upsertLocation(
      latitude,
      longitude,
      upiId,
      isProvider,
      availableCash,
      reliabilityScore
    );

    await addNotification(
      upiId,
      `Your ATM provider location has been registered (Lat: ${Number(latitude).toFixed(4)}, Lng: ${Number(longitude).toFixed(4)}) with ₹${availableCash} cash reserve.`,
      'PROVIDER_STATUS'
    );

    return NextResponse.json(
      {
        message: 'Location and provider details saved successfully.',
        data: saved,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Error in /api/location:', error);
    return NextResponse.json({ message: 'Server error saving location' }, { status: 500 });
  }
}