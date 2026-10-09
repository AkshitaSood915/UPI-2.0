import { NextResponse } from 'next/server';
import { setDefaultWallet, findUserByEmail, findUserByUsername } from '../../../lib/db';

export async function POST(req) {
  try {
    const { username, defaultWallet } = await req.json();

    if (!username || !defaultWallet) {
      return NextResponse.json({ message: 'Missing username/email or defaultWallet' }, { status: 400 });
    }

    const cleanIdentifier = username.replace(/^"(.*)"$/, '$1').trim();

    // Check if identifier is email or username
    let email = cleanIdentifier;
    if (!cleanIdentifier.includes('@')) {
      const user = await findUserByUsername(cleanIdentifier);
      if (user && user.email) {
        email = user.email;
      }
    }

    const result = await setDefaultWallet(email, defaultWallet);
    // Also save under clean username for lookup flexibility
    await setDefaultWallet(cleanIdentifier, defaultWallet);

    return NextResponse.json({
      message: 'Default wallet updated successfully',
      data: result,
    }, { status: 200 });
  } catch (error) {
    console.error('Error in /api/setdefault:', error);
    return NextResponse.json({ message: 'Server error setting default wallet' }, { status: 500 });
  }
}