import { NextResponse } from 'next/server';
import { createUser, findUserByEmail, findUserByUsername } from '../../../lib/db';
import { createAuthToken } from '../../../lib/jwt';
import { checkRateLimit, getClientIp } from '../../../lib/rateLimit';
import bcrypt from 'bcryptjs';

export async function POST(req) {
  try {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`signup:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: 'Too many signup attempts. Please try again shortly.' }, { status: 429 });
    }

    const { username, email, mobile, wallets, location, lendMoney, password } = await req.json();

    if (!username || !email || !mobile || !wallets || !location || lendMoney == null || !password) {
      return NextResponse.json({ error: 'All fields are required.' }, { status: 400 });
    }

    const cleanUsername = username.replace(/^"(.*)"$/, '$1').trim();

    // Check if user already exists by email
    const existingEmail = await findUserByEmail(email);
    if (existingEmail) {
      return NextResponse.json({ error: 'User with this email already exists.' }, { status: 409 });
    }

    // Check if username is taken
    const existingUsername = await findUserByUsername(cleanUsername);
    if (existingUsername) {
      return NextResponse.json({ error: 'Username is already taken.' }, { status: 409 });
    }

    // Securely hash password with bcrypt
    const hashedPassword = bcrypt.hashSync(password, 10);

    // Create user
    const user = await createUser(
      cleanUsername,
      email,
      mobile,
      typeof wallets === 'string' ? wallets : JSON.stringify(wallets),
      location,
      lendMoney,
      hashedPassword
    );

    // Generate token
    const token = createAuthToken(cleanUsername);

    return NextResponse.json(
      {
        message: 'Account created successfully',
        token,
        username: cleanUsername,
        user,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error in signup:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
