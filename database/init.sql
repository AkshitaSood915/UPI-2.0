-- UPI 2.0 Database Schema & Performance Optimization Indices
-- Target Throughput: 10,000+ Transactions Per Minute (TPM)

-- 1. Users Table
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username VARCHAR(50) UNIQUE NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  mobile VARCHAR(20) UNIQUE NOT NULL,
  wallets TEXT NOT NULL,
  location TEXT NOT NULL,
  lendMoney BOOLEAN NOT NULL DEFAULT FALSE,
  password TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 2. Default Wallet Mapping
CREATE TABLE IF NOT EXISTS defaultwallet (
  id SERIAL PRIMARY KEY,
  email VARCHAR(255) UNIQUE NOT NULL,
  defaultWallet TEXT NOT NULL
);

-- 3. Anytime ATM Locations & Cash Reserves
CREATE TABLE IF NOT EXISTS loc (
  id SERIAL PRIMARY KEY,
  latitude NUMERIC(10, 6) NOT NULL,
  longitude NUMERIC(10, 6) NOT NULL,
  upi_id VARCHAR(50) UNIQUE NOT NULL,
  is_provider BOOLEAN DEFAULT FALSE,
  available_cash NUMERIC(12, 2) DEFAULT 0.00,
  reliability_score NUMERIC(5, 2) DEFAULT 100.00,
  timestamp TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 4. Real-time Notifications Table
CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  user_id VARCHAR(50) NOT NULL,
  message TEXT NOT NULL,
  type VARCHAR(30) DEFAULT 'INFO',
  request_id INTEGER,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 5. P2P Anytime ATM Requests
CREATE TABLE IF NOT EXISTS atm_requests (
  id SERIAL PRIMARY KEY,
  seeker_upi VARCHAR(50) NOT NULL,
  seeker_lat NUMERIC(10, 6) NOT NULL,
  seeker_lng NUMERIC(10, 6) NOT NULL,
  amount NUMERIC(12, 2) NOT NULL DEFAULT 2000.00,
  provider_upi VARCHAR(50),
  status VARCHAR(30) DEFAULT 'PENDING',
  handover_otp VARCHAR(6),
  payment_mode VARCHAR(30) DEFAULT 'UPI',
  tx_hash VARCHAR(100),
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 6. High-Throughput Transaction History
CREATE TABLE IF NOT EXISTS transaction_history (
  id SERIAL PRIMARY KEY,
  sender_address VARCHAR(100) NOT NULL,
  recipient_address VARCHAR(100) NOT NULL,
  amount NUMERIC(14, 2) NOT NULL,
  payment_mode VARCHAR(30) DEFAULT 'UPI',
  status VARCHAR(30) DEFAULT 'SUCCESS',
  risk_score NUMERIC(5, 4) DEFAULT 0.0000,
  fraud_flagged BOOLEAN DEFAULT FALSE,
  fraud_reason TEXT,
  timestamp TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- =========================================================================
-- High-Volume Performance Optimization Indexes (10k+ TPM)
-- =========================================================================
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);

CREATE INDEX IF NOT EXISTS idx_loc_geo ON loc(latitude, longitude);
CREATE INDEX IF NOT EXISTS idx_loc_provider ON loc(is_provider) WHERE is_provider = TRUE;

CREATE INDEX IF NOT EXISTS idx_notifications_user_time ON notifications(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_atm_status ON atm_requests(status);
CREATE INDEX IF NOT EXISTS idx_atm_seeker ON atm_requests(seeker_upi);
CREATE INDEX IF NOT EXISTS idx_atm_provider ON atm_requests(provider_upi);

CREATE INDEX IF NOT EXISTS idx_tx_sender_time ON transaction_history(sender_address, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_tx_recipient_time ON transaction_history(recipient_address, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_tx_fraud ON transaction_history(fraud_flagged) WHERE fraud_flagged = TRUE;

-- =========================================================================
-- Seed Demo Accounts for Instant Testing
-- =========================================================================
INSERT INTO users (username, email, mobile, wallets, location, lendMoney, password)
VALUES 
  ('anay', 'anay@upi.com', '9876543210', '[{"account":"0x70997970C51812dc3A010C7d01b50e0d17dc79C8","chainId":"0x1"}]', 'Delhi', true, '$2a$10$wTfD34P771qIq8q7oW.f9u1e7u11u/0b1jM7rV2r5O8I0T1t2N.hG'),
  ('bob_provider', 'bob@upi.com', '9876543211', '[{"account":"0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC","chainId":"0x1"}]', 'Connaught Place', true, '$2a$10$wTfD34P771qIq8q7oW.f9u1e7u11u/0b1jM7rV2r5O8I0T1t2N.hG')
ON CONFLICT (email) DO NOTHING;

INSERT INTO defaultwallet (email, defaultWallet)
VALUES 
  ('anay@upi.com', '0x70997970C51812dc3A010C7d01b50e0d17dc79C8'),
  ('bob@upi.com', '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC')
ON CONFLICT (email) DO NOTHING;

INSERT INTO loc (latitude, longitude, upi_id, is_provider, available_cash, reliability_score)
VALUES 
  (28.6145, 77.2105, 'bob@upi.com', true, 15000.00, 99.00),
  (28.6180, 77.2140, 'delhi_central_atm@upi', true, 25000.00, 97.50),
  (28.6110, 77.2050, 'metro_cash_point@upi', true, 10000.00, 95.00)
ON CONFLICT (upi_id) DO NOTHING;
