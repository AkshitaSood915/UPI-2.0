import { NextResponse } from 'next/server';
import { getTransactionsByAccounts, findUserByUsername } from '../../../lib/db';

export async function POST(req) {
  try {
    const { wallets = [], username } = await req.json();

    let accountList = Array.isArray(wallets) ? [...wallets] : [];

    if (username) {
      const cleanUser = username.replace(/^"(.*)"$/, '$1').trim();
      accountList.push(cleanUser);

      const user = await findUserByUsername(cleanUser);
      if (user && user.wallets) {
        try {
          const parsed = typeof user.wallets === 'string' ? JSON.parse(user.wallets) : user.wallets;
          if (Array.isArray(parsed)) {
            parsed.forEach(w => {
              if (w.account) accountList.push(w.account);
            });
          }
        } catch (e) {}
      }
    }

    if (accountList.length === 0) {
      return NextResponse.json({ error: "Wallets or username are required" }, { status: 400 });
    }

    const transactions = await getTransactionsByAccounts(accountList);

    return NextResponse.json({ transactions }, { status: 200 });
  } catch (error) {
    console.error("Error in /api/transactions:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}