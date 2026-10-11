import { NextResponse } from 'next/server';
import { findUserByUsername, findUserByEmail } from '../../../lib/db';

// API route handler to get wallets by username with resilient fallback
export async function POST(req) {
  try {
    const { username } = await req.json();

    if (!username) {
      return NextResponse.json(
        { error: 'Username is required' },
        { status: 400 }
      );
    }

    const cleanUsername = String(username).replace(/^"(.*)"$/, '$1').trim();
    let user = await findUserByUsername(cleanUsername);

    // If not found by username and input has @, try finding by email
    if (!user && cleanUsername.includes('@')) {
      user = await findUserByEmail(cleanUsername);
    }

    if (!user) {
      return NextResponse.json(
        { error: 'User not found' },
        { status: 404 }
      );
    }

    let wallets = [];
    if (user.wallets) {
      try {
        wallets = typeof user.wallets === 'string' ? JSON.parse(user.wallets) : user.wallets;
      } catch (parseErr) {
        console.warn('Error parsing wallets for user:', cleanUsername, parseErr);
        wallets = [];
      }
    }

    return NextResponse.json(
      { username: user.username, wallets },
      { status: 200 }
    );
  } catch (error) {
    console.error('Error in POST /api/wallets:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}