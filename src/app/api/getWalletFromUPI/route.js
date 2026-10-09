import { NextResponse } from 'next/server';
import { findUserByEmailWithWallets, findUserByUsername } from '../../../lib/db';

export async function POST(req) {
  try {
    const { upiId } = await req.json();

    if (!upiId) {
      return NextResponse.json({ message: 'UPI ID is required' }, { status: 400 });
    }

    const cleanUpi = upiId.replace(/^"(.*)"$/, '$1').trim();

    // Check by email or username
    let user = await findUserByEmailWithWallets(cleanUpi);
    if (!user) {
      const byUsername = await findUserByUsername(cleanUpi);
      if (byUsername && byUsername.email) {
        user = await findUserByEmailWithWallets(byUsername.email);
      }
    }

    if (user && user.default_wallet) {
      return NextResponse.json({ recipientWallet: user.default_wallet }, { status: 200 });
    }

    // Fallback: parse from user's wallets list
    if (user && user.wallets) {
      try {
        const wallets = typeof user.wallets === 'string' ? JSON.parse(user.wallets) : user.wallets;
        if (Array.isArray(wallets) && wallets.length > 0) {
          const firstAccount = wallets[0].account || wallets[0];
          return NextResponse.json({ recipientWallet: firstAccount }, { status: 200 });
        }
      } catch (e) {}
    }

    // If upiId looks like an Ethereum address (0x...) or UPI VPA, return appropriately
    if (cleanUpi.startsWith('0x') && cleanUpi.length === 42) {
      return NextResponse.json({ recipientWallet: cleanUpi }, { status: 200 });
    }

    return NextResponse.json(
      { message: 'Wallet not found for the provided UPI ID' },
      { status: 404 }
    );
  } catch (error) {
    console.error('Error fetching wallet:', error);
    return NextResponse.json({ message: 'Server error fetching wallet' }, { status: 500 });
  }
}