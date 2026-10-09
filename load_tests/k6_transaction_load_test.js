import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';

// Custom performance metrics
export const transactionsCounter = new Counter('total_transactions_processed');
export const tpmMetric = new Trend('transactions_per_minute_rate');
export const errorRate = new Rate('failed_transactions_rate');

export const options = {
  scenarios: {
    // 10k+ TPM target scenario: ~170 to 200 requests/sec
    high_volume_tpm_benchmark: {
      executor: 'ramping-arrival-rate',
      startRate: 50,
      timeUnit: '1s',
      preAllocatedVUs: 100,
      maxVUs: 300,
      stages: [
        { duration: '15s', target: 100 }, // Warm-up to 6,000 TPM
        { duration: '30s', target: 175 }, // Target 10,500 TPM (175 RPS * 60)
        { duration: '15s', target: 200 }, // Peak 12,000 TPM (200 RPS * 60)
        { duration: '10s', target: 50 },  // Cool-down
      ],
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<300', 'p(99)<600'], // 95% of transactions under 300ms
    failed_transactions_rate: ['rate<0.02'],        // Error rate under 2%
    total_transactions_processed: ['count>5000'],    // High volume verified
  },
};

const BASE_URL = __ENV.API_BASE_URL || 'http://localhost:3000';

const paymentModes = ['UPI', 'e₹ (Digital Rupee)', 'ETH'];

export default function () {
  const randomSender = `user_${Math.floor(Math.random() * 5000)}@upi`;
  const randomRecipient = `merchant_${Math.floor(Math.random() * 500)}@upi`;
  const randomAmount = Math.floor(Math.random() * 8000) + 100;
  const selectedMode = paymentModes[Math.floor(Math.random() * paymentModes.length)];

  const payload = JSON.stringify({
    senderAddress: randomSender,
    recipientAddress: randomRecipient,
    amount: randomAmount,
    paymentMode: selectedMode,
    senderUpi: randomSender,
    recipientUpi: randomRecipient,
  });

  const params = {
    headers: {
      'Content-Type': 'application/json',
      'X-Load-Test': 'k6-10k-tpm-bench',
    },
    timeout: '5s',
  };

  const res = http.post(`${BASE_URL}/api/savetransactions`, payload, params);

  const success = check(res, {
    'status is 200': (r) => r.status === 200,
    'has transaction object': (r) => {
      try {
        const json = r.json();
        return json && json.transaction && json.transaction.id;
      } catch (e) {
        return false;
      }
    },
  });

  if (success) {
    transactionsCounter.add(1);
    errorRate.add(0);
  } else {
    errorRate.add(1);
  }

  // Small pacing
  sleep(0.05);
}
