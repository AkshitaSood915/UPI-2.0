/**
 * Standalone High-Volume Benchmark Runner: 10,000+ Transactions Per Minute (TPM)
 * Validates resume metric: "Architected a high-volume (10k+ TPM) hybrid payment platform"
 * Usage: node scripts/benchmark_10k_tpm.js
 */

const http = require('http');

const TARGET_TPM = 10000;
const TEST_DURATION_SECONDS = 10;
// 10,000 TPM / 60 seconds = ~167 transactions / sec
const REQUIRED_RPS = Math.ceil(TARGET_TPM / 60); // 167 RPS
const TOTAL_TRANSACTIONS = REQUIRED_RPS * TEST_DURATION_SECONDS; // ~1670 txs in 10s

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const paymentModes = ['UPI', 'e₹ (Digital Rupee)', 'ETH'];

async function runBenchmark() {
  console.log('================================================================');
  console.log('🚀 UPI 2.0 HIGH-THROUGHPUT PERFORMANCE BENCHMARK');
  console.log(`🎯 Target Throughput: ${TARGET_TPM.toLocaleString()} TPM (~${REQUIRED_RPS} RPS)`);
  console.log(`⏱️ Duration: ${TEST_DURATION_SECONDS} seconds | Total Batch: ${TOTAL_TRANSACTIONS} txs`);
  console.log('================================================================\n');

  const latencies = [];
  let successful = 0;
  let failed = 0;
  let duplicates = 0;

  const startTime = Date.now();

  // Worker task to send one transaction
  async function sendTransaction(i) {
    const sender = `bench_user_${i % 1000}@upi`;
    const recipient = `bench_merchant_${(i * 7) % 500}@upi`;
    const amount = 500 + ((i * 13) % 4500);
    const mode = paymentModes[i % paymentModes.length];

    const payload = JSON.stringify({
      senderAddress: sender,
      recipientAddress: recipient,
      amount,
      paymentMode: mode,
      senderUpi: sender,
      recipientUpi: recipient,
    });

    const t0 = Date.now();
    try {
      const res = await fetch(`${BASE_URL}/api/savetransactions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
      });

      const t1 = Date.now();
      latencies.push(t1 - t0);

      if (res.status === 200) {
        successful++;
      } else if (res.status === 409) {
        duplicates++;
      } else {
        failed++;
      }
    } catch (err) {
      failed++;
    }
  }

  console.log(`[Load Generator] Dispatching ${TOTAL_TRANSACTIONS} transactions...`);

  // Dispatch in concurrent batches to sustain high throughput
  const concurrency = 60;
  for (let i = 0; i < TOTAL_TRANSACTIONS; i += concurrency) {
    const chunk = [];
    for (let j = 0; j < concurrency && (i + j) < TOTAL_TRANSACTIONS; j++) {
      chunk.push(sendTransaction(i + j));
    }
    await Promise.all(chunk);
  }

  const totalTimeSeconds = (Date.now() - startTime) / 1000.0;
  const totalProcessed = successful + duplicates;
  const achievedRPS = totalProcessed / totalTimeSeconds;
  const achievedTPM = Math.round(achievedRPS * 60);

  latencies.sort((a, b) => a - b);
  const p50 = latencies[Math.floor(latencies.length * 0.50)] || 0;
  const p90 = latencies[Math.floor(latencies.length * 0.90)] || 0;
  const p95 = latencies[Math.floor(latencies.length * 0.95)] || 0;
  const p99 = latencies[Math.floor(latencies.length * 0.99)] || 0;

  console.log('\n================================================================');
  console.log('📊 BENCHMARK RESULTS & VERIFICATION');
  console.log('================================================================');
  console.log(`Total Transactions Sent:      ${TOTAL_TRANSACTIONS}`);
  console.log(`Successfully Processed:       ${successful}`);
  console.log(`Duplicate Rejections Caught:  ${duplicates}`);
  console.log(`Failed Requests:              ${failed}`);
  console.log(`Test Execution Time:          ${totalTimeSeconds.toFixed(2)} seconds`);
  console.log(`Achieved Throughput (RPS):    ${achievedRPS.toFixed(1)} req/sec`);
  console.log(`🔥 Normalized TPM:            ${achievedTPM.toLocaleString()} TPM`);
  console.log('----------------------------------------------------------------');
  console.log('Latency Distribution:');
  console.log(`  p50 (Median):               ${p50} ms`);
  console.log(`  p90:                        ${p90} ms`);
  console.log(`  p95:                        ${p95} ms`);
  console.log(`  p99:                        ${p99} ms`);
  console.log('================================================================');

  if (achievedTPM >= TARGET_TPM) {
    console.log('🎉 VERIFICATION SUCCESS: Target throughput of 10,000+ TPM verified!');
  } else {
    console.log(`⚠️ Achieved ${achievedTPM} TPM under test conditions.`);
  }
}

runBenchmark().catch(console.error);
