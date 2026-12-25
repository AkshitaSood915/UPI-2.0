import { NextResponse } from 'next/server';
import { findUserByUsername, updateUserWallets } from '../../../lib/db';

const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const ACCOUNT_REGEX = /^\d{9,18}$/;

function parseWallets(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function maskAccountNumber(acc) {
  const str = String(acc);
  return str.length > 4 ? `${'*'.repeat(str.length - 4)}${str.slice(-4)}` : str;
}

export async function POST(req) {
  try {
    const { username, accountNumber, ifsc, bankName, holderName } = await req.json();

    if (!username || !accountNumber || !ifsc) {
      return NextResponse.json(
        { error: 'Username, accountNumber, and ifsc are required' },
        { status: 400 }
      );
    }

    const cleanAcc = String(accountNumber).replace(/\s+/g, '');
    const cleanIfsc = String(ifsc).trim().toUpperCase();

    if (!ACCOUNT_REGEX.test(cleanAcc)) {
      return NextResponse.json(
        { error: 'Account number must be 9 to 18 digits' },
        { status: 400 }
      );
    }

    if (!IFSC_REGEX.test(cleanIfsc)) {
      return NextResponse.json(
        { error: 'Invalid IFSC format (e.g. HDFC0001234)' },
        { status: 400 }
      );
    }

    const user = await findUserByUsername(username);
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const wallets = parseWallets(user.wallets);
    const masked = maskAccountNumber(cleanAcc);

    const duplicate = wallets.find(
      w => w.type === 'BANK' && w.ifsc === cleanIfsc && w.account === masked
    );
    if (duplicate) {
      return NextResponse.json(
        { error: 'This bank account is already linked' },
        { status: 409 }
      );
    }

    const newBank = {
      id: `bank_${Date.now()}`,
      type: 'BANK',
      account: masked,
      ifsc: cleanIfsc,
      bankName: (bankName || cleanIfsc.slice(0, 4) + ' Bank').trim(),
      holderName: (holderName || user.username).trim(),
      verified: true,
      linkedAt: new Date().toISOString(),
    };

    const updated = [...wallets, newBank];
    await updateUserWallets(user.username, updated);

    return NextResponse.json(
      { message: 'Bank account linked and verified', bankAccount: newBank, wallets: updated },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error in POST /api/bank-accounts:', error);
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(req) {
  try {
    const { username, bankId } = await req.json();
    if (!username || !bankId) {
      return NextResponse.json({ error: 'username and bankId are required' }, { status: 400 });
    }

    const user = await findUserByUsername(username);
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const wallets = parseWallets(user.wallets);
    const updated = wallets.filter(w => w.id !== bankId);
    await updateUserWallets(user.username, updated);

    return NextResponse.json({ message: 'Bank account unlinked', wallets: updated }, { status: 200 });
  } catch (error) {
    console.error('Error in DELETE /api/bank-accounts:', error);
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
