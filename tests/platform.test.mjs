/**
 * Automated Test Suite for UPI 2.0 Web Platform
 * Uses Node.js built-in test runner (node --test)
 *
 * Tests:
 *  1. JWT & HMAC Auth Utilities (src/lib/jwt.js)
 *  2. Real-time ATM Server-Sent Event System (src/lib/events.js)
 *  3. Payment Idempotency & Duplicate Prevention Logic
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createAuthToken, verifyToken, generateToken } from '../src/lib/jwt.js';
import { atmEvents, broadcastAtmUpdate } from '../src/lib/events.js';
import { generateReceiptVerificationHash, generateUpiQrCodeUrl } from '../src/lib/receipt.js';
import { getSystemHealthReport } from '../src/lib/status.js';

describe('UPI 2.0 Authentication & Session Token Engine', () => {
  const testUser = { id: 101, username: 'tester_agent' };

  it('generates deterministic SHA-256 HMAC auth tokens', () => {
    const token1 = createAuthToken('tester_agent');
    const token2 = createAuthToken('tester_agent');

    assert.equal(typeof token1, 'string');
    assert.equal(token1.length, 64); // 256-bit hex hash
    assert.equal(token1, token2, 'HMAC tokens for the same user should be identical');
  });

  it('normalizes quoted usernames during HMAC generation', () => {
    const tokenClean = createAuthToken('alice');
    const tokenQuoted = createAuthToken('"alice"');

    assert.equal(tokenClean, tokenQuoted, 'Quoted and unquoted usernames should resolve identically');
  });

  it('successfully verifies legitimate HMAC auth tokens', () => {
    const token = createAuthToken('bob');
    const isValid = verifyToken(token, 'bob');
    const isValidQuoted = verifyToken(token, '"bob"');

    assert.equal(isValid, true);
    assert.equal(isValidQuoted, true);
  });

  it('rejects tampered tokens or username mismatches', () => {
    const validToken = createAuthToken('charlie');
    const tamperedToken = validToken.slice(0, -4) + 'ffff';

    assert.equal(verifyToken(tamperedToken, 'charlie'), false);
    assert.equal(verifyToken(validToken, 'attacker'), false);
  });

  it('handles falsy or empty credentials safely without throwing', () => {
    assert.equal(verifyToken(null, 'user'), false);
    assert.equal(verifyToken('token', null), false);
    assert.equal(verifyToken('', ''), false);
    assert.equal(verifyToken(undefined, undefined), false);
  });

  it('creates and verifies standard JSON Web Tokens (JWT)', () => {
    const jwtToken = generateToken(testUser);
    assert.equal(typeof jwtToken, 'string');
    assert.equal(jwtToken.split('.').length, 3, 'JWT should contain header, payload, and signature');

    const isValid = verifyToken(jwtToken, 'tester_agent');
    assert.equal(isValid, true, 'verifyToken should successfully decode and accept valid JWT');

    const isWrongUser = verifyToken(jwtToken, 'different_user');
    assert.equal(isWrongUser, false, 'verifyToken should reject JWT for mismatched user');
  });
});

describe('Anytime ATM Real-Time Event Broadcasting Engine', () => {
  it('provides an active singleton EventEmitter instance', () => {
    assert.ok(atmEvents);
    assert.equal(typeof atmEvents.on, 'function');
    assert.equal(typeof atmEvents.emit, 'function');
  });

  it('broadcasts ATM state updates with type, payload, and ISO timestamp', (t, done) => {
    const mockRequest = {
      id: 999,
      seeker_username: 'seeker_test',
      provider_username: 'lender_test',
      amount: 1500,
      status: 'ACCEPTED',
    };

    const onUpdate = (event) => {
      try {
        assert.equal(event.type, 'ATM_ACCEPTED');
        assert.deepEqual(event.data, mockRequest);
        assert.ok(event.timestamp);
        assert.ok(!isNaN(Date.parse(event.timestamp)), 'Timestamp must be valid ISO date');
        atmEvents.off('atm_update', onUpdate);
        done();
      } catch (err) {
        atmEvents.off('atm_update', onUpdate);
        done(err);
      }
    };

    atmEvents.on('atm_update', onUpdate);
    broadcastAtmUpdate('ATM_ACCEPTED', mockRequest);
  });

  it('supports multiple concurrent listeners without cross-talk or leak', (t, done) => {
    let receivedCount = 0;
    const expectedPayload = { id: 1000, status: 'COMPLETED' };

    const listenerA = () => {
      receivedCount++;
      if (receivedCount === 2) {
        cleanup();
        done();
      }
    };

    const listenerB = () => {
      receivedCount++;
      if (receivedCount === 2) {
        cleanup();
        done();
      }
    };

    const cleanup = () => {
      atmEvents.off('atm_update', listenerA);
      atmEvents.off('atm_update', listenerB);
    };

    atmEvents.on('atm_update', listenerA);
    atmEvents.on('atm_update', listenerB);

    broadcastAtmUpdate('ATM_COMPLETED', expectedPayload);
  });
});

describe('Transaction Idempotency & Duplicate Prevention Engine', () => {
  /**
   * Helper implementing the core duplicate evaluation from savetransactions/route.js
   */
  function checkIsDuplicate(recentTransactions, newTx, windowMs = 15000) {
    const now = Date.now();
    return recentTransactions.some((tx) => {
      const timeDiffMs = now - new Date(tx.timestamp).getTime();
      return (
        tx.sender_address === newTx.sender_address &&
        tx.recipient_address === newTx.recipient_address &&
        Number(tx.amount) === Number(newTx.amount) &&
        timeDiffMs < windowMs
      );
    });
  }

  it('identifies duplicate transactions within the 15-second protection window', () => {
    const recentTx = [
      {
        sender_address: '0xSender111',
        recipient_address: '0xReceiver222',
        amount: 500,
        timestamp: new Date(Date.now() - 4000).toISOString(), // 4 seconds ago
      },
    ];

    const duplicateAttempt = {
      sender_address: '0xSender111',
      recipient_address: '0xReceiver222',
      amount: 500,
    };

    assert.equal(checkIsDuplicate(recentTx, duplicateAttempt), true);
  });

  it('permits identical transaction once the 15-second window has expired', () => {
    const recentTx = [
      {
        sender_address: '0xSender111',
        recipient_address: '0xReceiver222',
        amount: 500,
        timestamp: new Date(Date.now() - 16000).toISOString(), // 16 seconds ago
      },
    ];

    const newAttempt = {
      sender_address: '0xSender111',
      recipient_address: '0xReceiver222',
      amount: 500,
    };

    assert.equal(checkIsDuplicate(recentTx, newAttempt), false);
  });

  it('permits transactions with different recipients or amounts within 15 seconds', () => {
    const recentTx = [
      {
        sender_address: '0xSender111',
        recipient_address: '0xReceiver222',
        amount: 500,
        timestamp: new Date(Date.now() - 2000).toISOString(),
      },
    ];

    // Different amount
    const diffAmount = {
      sender_address: '0xSender111',
      recipient_address: '0xReceiver222',
      amount: 1000,
    };
    assert.equal(checkIsDuplicate(recentTx, diffAmount), false);

    // Different recipient
    const diffReceiver = {
      sender_address: '0xSender111',
      recipient_address: '0xReceiver999',
      amount: 500,
    };
    assert.equal(checkIsDuplicate(recentTx, diffReceiver), false);
  });
});

describe('UPI 2.0 Cryptographic Receipt & QR Export Engine', () => {
  const sampleReceipt = {
    id: 88821,
    sender: 'alice@upi',
    recipient: 'bob@upi',
    amount: 1500,
    mode: 'UPI',
    timestamp: '2026-10-11T12:00:00.000Z',
  };

  it('generates immutable SHA3 cryptographic verification hashes', () => {
    const verif1 = generateReceiptVerificationHash(sampleReceipt);
    const verif2 = generateReceiptVerificationHash(sampleReceipt);

    assert.equal(typeof verif1.hash, 'string');
    assert.equal(verif1.hash.length, 64);
    assert.equal(verif1.hash, verif2.hash, 'Hashes for identical receipt data must be deterministic');
    assert.match(verif1.shortHash, /^UPI2-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$/);
  });

  it('produces different cryptographic hashes when amount or recipient differs', () => {
    const verifOriginal = generateReceiptVerificationHash(sampleReceipt);
    const verifTampered = generateReceiptVerificationHash({
      ...sampleReceipt,
      amount: 1500.01,
    });

    assert.notEqual(verifOriginal.hash, verifTampered.hash);
  });

  it('generates valid UPI dynamic payment QR URI and QR image URL', () => {
    const qrData = generateUpiQrCodeUrl(sampleReceipt);

    assert.ok(qrData.upiUri.startsWith('upi://pay?'));
    assert.ok(qrData.upiUri.includes('pa=bob%40upi'));
    assert.ok(qrData.upiUri.includes('am=1500.00'));
    assert.ok(qrData.qrImageUrl.includes('api.qrserver.com'));
  });

  it('handles edge case receipts with empty or undefined fields safely', () => {
    const emptyReceiptVerif = generateReceiptVerificationHash({});
    assert.ok(emptyReceiptVerif.hash);
    assert.equal(emptyReceiptVerif.hash.length, 64);

    const emptyQr = generateUpiQrCodeUrl({});
    assert.ok(emptyQr.upiUri.startsWith('upi://pay?'));
    assert.ok(emptyQr.qrImageUrl.includes('api.qrserver.com'));
  });
});

describe('UPI 2.0 Telemetry & Live Architecture Status Engine', () => {
  it('gathers a comprehensive system health report across all subsystems', async () => {
    const report = await getSystemHealthReport();

    assert.ok(report);
    assert.ok(['OPERATIONAL', 'DEGRADED'].includes(report.status));
    assert.ok(report.timestamp);
    assert.equal(typeof report.totalLatencyMs, 'number');

    // Platform inspection
    assert.ok(report.platform);
    assert.ok(report.platform.framework.includes('Next.js'));
    assert.ok(report.platform.runtime.includes('Node.js'));
    assert.equal(typeof report.platform.uptimeSeconds, 'number');

    // Services inspection
    assert.ok(report.services);
    assert.ok(report.services.nextjs_api);
    assert.equal(report.services.nextjs_api.status, 'HEALTHY');

    // Database inspection
    assert.ok(report.services.database);
    assert.equal(report.services.database.status, 'HEALTHY');
    assert.ok(report.services.database.provider);

    // SSE Bus inspection
    assert.ok(report.services.realtime_sse);
    assert.equal(report.services.realtime_sse.status, 'HEALTHY');
    assert.equal(typeof report.services.realtime_sse.activeListeners, 'number');

    // Web3 Contracts inspection
    assert.ok(report.services.web3_contracts);
    assert.equal(report.services.web3_contracts.status, 'READY');
  });
});


