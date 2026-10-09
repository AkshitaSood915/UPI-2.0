import { NextResponse } from 'next/server';
import { getNotifications, findUserByUsername } from '../../../lib/db';

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId');
    const notifications = await getNotifications(userId);
    return NextResponse.json({ notifications }, { status: 200 });
  } catch (error) {
    console.error('Error in GET /api/notifications:', error);
    return NextResponse.json({ error: 'Failed to fetch notifications' }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    let body = {};
    try {
      body = await req.json();
    } catch (e) {
      // Empty body is acceptable
    }

    const { userId } = body;
    const notifications = await getNotifications(userId);

    // Extract usernames from notifications to fetch user profile cards if needed
    const usernameSet = new Set();
    notifications.forEach(n => {
      const matches = n.message.match(/\b[A-Za-z0-9_-]{3,20}\b/g);
      if (matches) {
        matches.forEach(m => usernameSet.add(m));
      }
    });

    const userDetails = [];
    for (const u of Array.from(usernameSet).slice(0, 6)) {
      const user = await findUserByUsername(u);
      if (user) {
        userDetails.push({
          username: user.username,
          email: user.email,
          mobile: user.mobile,
          wallets: user.wallets,
          location: user.location,
          lendMoney: user.lendMoney,
        });
      }
    }

    return NextResponse.json({ notifications, userDetails }, { status: 200 });
  } catch (error) {
    console.error('Error in POST /api/notifications:', error);
    return NextResponse.json({ error: 'Error fetching notifications' }, { status: 500 });
  }
}