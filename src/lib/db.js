import pg from 'pg';
import fs from 'fs';
import path from 'path';

const Pool = pg.Pool || pg;

// Get database configuration
const connectionString =
  process.env.DATABASE_URL ||
  process.env.NEXT_PUBLIC_DATABASE_URL ||
  'postgresql://postgres:postgres@localhost:5432/upi2';

const isSSL = process.env.DATABASE_SSL === 'true';

// Global singleton pool to avoid connection exhaustion in Next.js
let pool;
if (!global._pgPool) {
  global._pgPool = new Pool({
    connectionString,
    ssl: isSSL ? { rejectUnauthorized: false } : false,
    connectionTimeoutMillis: 3000,
    idleTimeoutMillis: 10000,
    max: 20,
  });
}
pool = global._pgPool;

export { pool };

// Local fallback store for offline / dev resilience
const DATA_DIR = path.join(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'db_store.json');

let inMemoryStore = null;
let writeDebounceTimer = null;

function ensureLocalStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    const initialData = {
      users: [],
      defaultwallet: [],
      loc: [],
      notifications: [],
      atm_requests: [],
      transaction_history: [],
    };
    fs.writeFileSync(DATA_FILE, JSON.stringify(initialData, null, 2), 'utf8');
  }
}

function readLocalStore() {
  if (inMemoryStore) return inMemoryStore;
  ensureLocalStore();
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    inMemoryStore = JSON.parse(raw);
    return inMemoryStore;
  } catch (err) {
    inMemoryStore = {
      users: [],
      defaultwallet: [],
      loc: [],
      notifications: [],
      atm_requests: [],
      transaction_history: [],
    };
    return inMemoryStore;
  }
}

function writeLocalStore(data) {
  inMemoryStore = data;
  if (!writeDebounceTimer) {
    writeDebounceTimer = setTimeout(() => {
      try {
        ensureLocalStore();
        fs.writeFileSync(DATA_FILE, JSON.stringify(inMemoryStore, null, 2), 'utf8');
      } catch (err) {
        console.error('Error writing to local db_store.json:', err);
      } finally {
        writeDebounceTimer = null;
      }
    }, 500);
  }
}

// Track whether live PostgreSQL is accessible with caching
let pgAvailable = null;
let lastPgCheckTime = 0;

export async function testConnection() {
  const now = Date.now();
  if (pgAvailable !== null && (now - lastPgCheckTime < 60000)) {
    return pgAvailable;
  }
  lastPgCheckTime = now;
  try {
    const res = await pool.query('SELECT 1 AS alive;');
    pgAvailable = true;
    return true;
  } catch (err) {
    pgAvailable = false;
    return false;
  }
}

let tablesEnsured = false;
// Function to ensure all tables exist in PostgreSQL
export async function ensureAllTables() {
  if (tablesEnsured) return;
  tablesEnsured = true;

  const isAlive = await testConnection();
  if (!isAlive) {
    ensureLocalStore();
    return;
  }

  const schema = `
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

    CREATE TABLE IF NOT EXISTS defaultwallet (
      id SERIAL PRIMARY KEY,
      email VARCHAR(255) UNIQUE NOT NULL,
      defaultWallet TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS loc (
      id SERIAL PRIMARY KEY,
      latitude NUMERIC NOT NULL,
      longitude NUMERIC NOT NULL,
      upi_id VARCHAR(50) UNIQUE NOT NULL,
      is_provider BOOLEAN DEFAULT FALSE,
      available_cash NUMERIC DEFAULT 0,
      reliability_score NUMERIC DEFAULT 100,
      timestamp TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id SERIAL PRIMARY KEY,
      user_id VARCHAR(50) NOT NULL,
      message TEXT NOT NULL,
      type VARCHAR(30) DEFAULT 'INFO',
      request_id INTEGER,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS atm_requests (
      id SERIAL PRIMARY KEY,
      seeker_upi VARCHAR(50) NOT NULL,
      seeker_lat NUMERIC NOT NULL,
      seeker_lng NUMERIC NOT NULL,
      amount NUMERIC NOT NULL DEFAULT 2000,
      provider_upi VARCHAR(50),
      status VARCHAR(30) DEFAULT 'PENDING',
      handover_otp VARCHAR(6),
      payment_mode VARCHAR(30) DEFAULT 'UPI',
      tx_hash VARCHAR(100),
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS transaction_history (
      id SERIAL PRIMARY KEY,
      sender_address VARCHAR(100) NOT NULL,
      recipient_address VARCHAR(100) NOT NULL,
      amount NUMERIC NOT NULL,
      payment_mode VARCHAR(30) DEFAULT 'ETH',
      status VARCHAR(30) DEFAULT 'SUCCESS',
      risk_score NUMERIC DEFAULT 0,
      fraud_flagged BOOLEAN DEFAULT FALSE,
      fraud_reason TEXT,
      timestamp TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
    CREATE INDEX IF NOT EXISTS idx_loc_coords ON loc(latitude, longitude);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
    CREATE INDEX IF NOT EXISTS idx_atm_requests_status ON atm_requests(status);
    CREATE INDEX IF NOT EXISTS idx_tx_history_sender ON transaction_history(sender_address);
    CREATE INDEX IF NOT EXISTS idx_tx_history_recipient ON transaction_history(recipient_address);
  `;

  try {
    await pool.query(schema);
    console.log('PostgreSQL: Schema verified and indexes ensured.');
  } catch (err) {
    console.error('Error initializing PostgreSQL schema:', err);
  }
}

// Find a user by email
export async function findUserByEmail(email) {
  if (pgAvailable === null) await testConnection();

  if (pgAvailable) {
    try {
      const query = 'SELECT id, username, email, mobile, wallets, location, lendMoney, password FROM users WHERE email = $1;';
      const res = await pool.query(query, [email]);
      return res.rows.length > 0 ? res.rows[0] : null;
    } catch (err) {
      console.warn('PG findUserByEmail failed, using local store:', err.message);
    }
  }

  const store = readLocalStore();
  const found = store.users.find(u => u.email.toLowerCase() === email.toLowerCase());
  return found || null;
}

// Find a user by username
export async function findUserByUsername(username) {
  if (pgAvailable === null) await testConnection();

  if (pgAvailable) {
    try {
      const query = 'SELECT id, username, email, mobile, wallets, location, lendMoney, password FROM users WHERE username = $1;';
      const res = await pool.query(query, [username]);
      return res.rows.length > 0 ? res.rows[0] : null;
    } catch (err) {
      console.warn('PG findUserByUsername failed, using local store:', err.message);
    }
  }

  const store = readLocalStore();
  const cleanUsername = username.replace(/^"(.*)"$/, '$1').trim();
  const found = store.users.find(u => u.username.toLowerCase() === cleanUsername.toLowerCase());
  return found || null;
}

// Find user by email including wallets and default wallet
export async function findUserByEmailWithWallets(email) {
  if (pgAvailable === null) await testConnection();

  if (pgAvailable) {
    try {
      const query = `
        SELECT u.username, u.password, u.wallets, d.defaultWallet AS default_wallet
        FROM users u
        LEFT JOIN defaultwallet d ON u.email = d.email
        WHERE u.email = $1;
      `;
      const res = await pool.query(query, [email]);
      return res.rows.length > 0 ? res.rows[0] : null;
    } catch (err) {
      console.warn('PG findUserByEmailWithWallets failed, using local store:', err.message);
    }
  }

  const store = readLocalStore();
  const user = store.users.find(u => u.email.toLowerCase() === email.toLowerCase());
  if (!user) return null;

  const def = store.defaultwallet.find(d => d.email.toLowerCase() === email.toLowerCase());
  return {
    username: user.username,
    password: user.password,
    wallets: user.wallets,
    default_wallet: def ? def.defaultWallet : null,
  };
}

// Create user
export async function createUser(username, email, mobile, wallets, location, lendMoney, hashedPassword) {
  await ensureAllTables();

  if (pgAvailable) {
    try {
      const query = `
        INSERT INTO users (username, email, mobile, wallets, location, lendMoney, password)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING id, username, email, mobile, wallets, location, lendMoney;
      `;
      const res = await pool.query(query, [username, email, mobile, wallets, location, lendMoney, hashedPassword]);
      return res.rows[0];
    } catch (err) {
      console.warn('PG createUser failed, saving to local store:', err.message);
    }
  }

  const store = readLocalStore();
  const newUser = {
    id: store.users.length + 1,
    username,
    email,
    mobile,
    wallets: typeof wallets === 'string' ? wallets : JSON.stringify(wallets),
    location,
    lendMoney: Boolean(lendMoney),
    password: hashedPassword,
    created_at: new Date().toISOString(),
  };
  store.users.push(newUser);
  writeLocalStore(store);

  return {
    id: newUser.id,
    username: newUser.username,
    email: newUser.email,
    mobile: newUser.mobile,
    wallets: newUser.wallets,
    location: newUser.location,
    lendMoney: newUser.lendMoney,
  };
}

// Set or update default wallet
export async function setDefaultWallet(email, defaultWallet) {
  await ensureAllTables();

  if (pgAvailable) {
    try {
      const query = `
        INSERT INTO defaultwallet (email, defaultWallet)
        VALUES ($1, $2)
        ON CONFLICT (email)
        DO UPDATE SET defaultWallet = $2
        RETURNING email, defaultWallet;
      `;
      const res = await pool.query(query, [email, defaultWallet]);
      return res.rows[0];
    } catch (err) {
      console.warn('PG setDefaultWallet failed, saving to local store:', err.message);
    }
  }

  const store = readLocalStore();
  const existingIndex = store.defaultwallet.findIndex(d => d.email.toLowerCase() === email.toLowerCase());
  if (existingIndex >= 0) {
    store.defaultwallet[existingIndex].defaultWallet = defaultWallet;
  } else {
    store.defaultwallet.push({ id: store.defaultwallet.length + 1, email, defaultWallet });
  }
  writeLocalStore(store);
  return { email, defaultWallet };
}

// Update user wallets JSON (used for linking bank accounts / wallets)
export async function updateUserWallets(username, wallets) {
  await ensureAllTables();
  const cleanUsername = String(username).replace(/^"(.*)"$/, '$1').trim();
  const serialized = typeof wallets === 'string' ? wallets : JSON.stringify(wallets);

  if (pgAvailable) {
    try {
      const query = 'UPDATE users SET wallets = $1 WHERE username = $2 RETURNING username, wallets;';
      const res = await pool.query(query, [serialized, cleanUsername]);
      if (res.rows[0]) return res.rows[0];
    } catch (err) {
      console.warn('PG updateUserWallets failed, updating local store:', err.message);
    }
  }

  const store = readLocalStore();
  const idx = store.users.findIndex(u => u.username.toLowerCase() === cleanUsername.toLowerCase());
  if (idx >= 0) {
    store.users[idx].wallets = serialized;
    writeLocalStore(store);
    return { username: store.users[idx].username, wallets: serialized };
  }
  return null;
}

// Upsert location and provider data
export async function upsertLocation(latitude, longitude, upiId, isProvider = false, availableCash = 0, reliabilityScore = 100) {
  await ensureAllTables();
  const cleanUpi = upiId.replace(/^"(.*)"$/, '$1').trim();

  if (pgAvailable) {
    try {
      const query = `
        INSERT INTO loc (latitude, longitude, upi_id, is_provider, available_cash, reliability_score, timestamp)
        VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP)
        ON CONFLICT (upi_id)
        DO UPDATE SET 
          latitude = $1, 
          longitude = $2, 
          is_provider = $4,
          available_cash = $5,
          reliability_score = $6,
          timestamp = CURRENT_TIMESTAMP
        RETURNING *;
      `;
      const res = await pool.query(query, [latitude, longitude, cleanUpi, isProvider, availableCash, reliabilityScore]);
      return res.rows[0];
    } catch (err) {
      console.warn('PG upsertLocation failed, saving to local store:', err.message);
    }
  }

  const store = readLocalStore();
  const idx = store.loc.findIndex(l => l.upi_id === cleanUpi);
  const record = {
    id: idx >= 0 ? store.loc[idx].id : store.loc.length + 1,
    latitude: Number(latitude),
    longitude: Number(longitude),
    upi_id: cleanUpi,
    is_provider: Boolean(isProvider),
    available_cash: Number(availableCash || 0),
    reliability_score: Number(reliabilityScore || 100),
    timestamp: new Date().toISOString(),
  };
  if (idx >= 0) {
    store.loc[idx] = record;
  } else {
    store.loc.push(record);
  }
  writeLocalStore(store);
  return record;
}

// Find nearby providers or users
export async function findNearbyLocations(latitude, longitude, radiusKm = 15, providersOnly = false) {
  await ensureAllTables();

  const lat = Number(latitude);
  const lng = Number(longitude);

  if (pgAvailable) {
    try {
      let query = `
        SELECT id, latitude, longitude, upi_id, is_provider, available_cash, reliability_score, timestamp
        FROM loc
        WHERE ABS(latitude - $1) <= 0.15 AND ABS(longitude - $2) <= 0.15
      `;
      if (providersOnly) {
        query += ` AND (is_provider = TRUE OR available_cash > 0)`;
      }
      query += ` LIMIT 30;`;
      const res = await pool.query(query, [lat, lng]);
      return res.rows;
    } catch (err) {
      console.warn('PG findNearbyLocations failed, querying local store:', err.message);
    }
  }

  const store = readLocalStore();
  return store.loc.filter(loc => {
    const latDiff = Math.abs(Number(loc.latitude) - lat);
    const lngDiff = Math.abs(Number(loc.longitude) - lng);
    const isNearby = latDiff <= 0.15 && lngDiff <= 0.15;
    if (!isNearby) return false;
    if (providersOnly) {
      return loc.is_provider || Number(loc.available_cash) > 0;
    }
    return true;
  });
}

// Add notification
export async function addNotification(userId, message, type = 'INFO', requestId = null) {
  await ensureAllTables();

  if (pgAvailable) {
    try {
      const query = `
        INSERT INTO notifications (user_id, message, type, request_id)
        VALUES ($1, $2, $3, $4)
        RETURNING *;
      `;
      const res = await pool.query(query, [userId, message, type, requestId]);
      return res.rows[0];
    } catch (err) {
      console.warn('PG addNotification failed, saving to local store:', err.message);
    }
  }

  const store = readLocalStore();
  const notification = {
    id: store.notifications.length + 1,
    user_id: userId,
    message,
    type,
    request_id: requestId,
    created_at: new Date().toISOString(),
  };
  store.notifications.unshift(notification);
  writeLocalStore(store);
  return notification;
}

// Get notifications
export async function getNotifications(userId = null) {
  await ensureAllTables();

  if (pgAvailable) {
    try {
      let query = 'SELECT * FROM notifications ';
      const params = [];
      if (userId) {
        query += 'WHERE user_id = $1 OR user_id = \'ALL\' ';
        params.push(userId);
      }
      query += 'ORDER BY created_at DESC LIMIT 50;';
      const res = await pool.query(query, params);
      return res.rows;
    } catch (err) {
      console.warn('PG getNotifications failed, querying local store:', err.message);
    }
  }

  const store = readLocalStore();
  let list = store.notifications;
  if (userId) {
    const cleanUser = userId.replace(/^"(.*)"$/, '$1').trim();
    list = list.filter(n => n.user_id === cleanUser || n.user_id === 'ALL');
  }
  return list.slice(0, 50);
}

// Create Anytime ATM Request
export async function createAtmRequest(seekerUpi, seekerLat, seekerLng, amount = 2000, paymentMode = 'UPI') {
  await ensureAllTables();
  const cleanSeeker = seekerUpi.replace(/^"(.*)"$/, '$1').trim();
  const otp = Math.floor(1000 + Math.random() * 9000).toString(); // 4-digit handover PIN

  if (pgAvailable) {
    try {
      const query = `
        INSERT INTO atm_requests (seeker_upi, seeker_lat, seeker_lng, amount, status, handover_otp, payment_mode)
        VALUES ($1, $2, $3, $4, 'PENDING', $5, $6)
        RETURNING *;
      `;
      const res = await pool.query(query, [cleanSeeker, seekerLat, seekerLng, amount, otp, paymentMode]);
      return res.rows[0];
    } catch (err) {
      console.warn('PG createAtmRequest failed, saving to local store:', err.message);
    }
  }

  const store = readLocalStore();
  const req = {
    id: store.atm_requests.length + 1,
    seeker_upi: cleanSeeker,
    seeker_lat: Number(seekerLat),
    seeker_lng: Number(seekerLng),
    amount: Number(amount),
    provider_upi: null,
    status: 'PENDING',
    handover_otp: otp,
    payment_mode: paymentMode,
    tx_hash: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  store.atm_requests.unshift(req);
  writeLocalStore(store);
  return req;
}

// Get ATM Requests
export async function getAtmRequests(filters = {}) {
  await ensureAllTables();

  if (pgAvailable) {
    try {
      let query = 'SELECT * FROM atm_requests WHERE 1=1 ';
      const params = [];
      if (filters.status) {
        params.push(filters.status);
        query += `AND status = $${params.length} `;
      }
      if (filters.seeker_upi) {
        params.push(filters.seeker_upi);
        query += `AND seeker_upi = $${params.length} `;
      }
      if (filters.provider_upi) {
        params.push(filters.provider_upi);
        query += `AND provider_upi = $${params.length} `;
      }
      query += 'ORDER BY created_at DESC LIMIT 50;';
      const res = await pool.query(query, params);
      return res.rows;
    } catch (err) {
      console.warn('PG getAtmRequests failed, querying local store:', err.message);
    }
  }

  const store = readLocalStore();
  let list = store.atm_requests;
  if (filters.status) {
    list = list.filter(r => r.status === filters.status);
  }
  if (filters.seeker_upi) {
    list = list.filter(r => r.seeker_upi === filters.seeker_upi);
  }
  if (filters.provider_upi) {
    list = list.filter(r => r.provider_upi === filters.provider_upi);
  }
  return list.slice(0, 50);
}

// Update ATM Request status
export async function updateAtmRequest(id, updates = {}) {
  await ensureAllTables();

  if (pgAvailable) {
    try {
      const setClauses = [];
      const params = [id];
      Object.entries(updates).forEach(([key, val]) => {
        params.push(val);
        setClauses.push(`${key} = $${params.length}`);
      });
      params.push(new Date().toISOString());
      setClauses.push(`updated_at = $${params.length}`);

      const query = `
        UPDATE atm_requests 
        SET ${setClauses.join(', ')} 
        WHERE id = $1 
        RETURNING *;
      `;
      const res = await pool.query(query, params);
      return res.rows[0];
    } catch (err) {
      console.warn('PG updateAtmRequest failed, updating local store:', err.message);
    }
  }

  const store = readLocalStore();
  const req = store.atm_requests.find(r => Number(r.id) === Number(id));
  if (!req) return null;

  Object.assign(req, updates, { updated_at: new Date().toISOString() });
  writeLocalStore(store);
  return req;
}

// Save transaction
export async function saveTransactionRecord(senderAddress, recipientAddress, amount, paymentMode = 'ETH', status = 'SUCCESS', riskScore = 0, fraudFlagged = false, fraudReason = '') {
  await ensureAllTables();

  if (pgAvailable) {
    try {
      const query = `
        INSERT INTO transaction_history (sender_address, recipient_address, amount, payment_mode, status, risk_score, fraud_flagged, fraud_reason)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING *;
      `;
      const res = await pool.query(query, [senderAddress, recipientAddress, amount, paymentMode, status, riskScore, fraudFlagged, fraudReason]);
      return res.rows[0];
    } catch (err) {
      console.warn('PG saveTransactionRecord failed, saving to local store:', err.message);
    }
  }

  const store = readLocalStore();
  const tx = {
    id: store.transaction_history.length + 1,
    sender_address: senderAddress,
    recipient_address: recipientAddress,
    amount: Number(amount),
    payment_mode: paymentMode,
    status,
    risk_score: Number(riskScore || 0),
    fraud_flagged: Boolean(fraudFlagged),
    fraud_reason: fraudReason || '',
    timestamp: new Date().toISOString(),
  };
  store.transaction_history.unshift(tx);
  writeLocalStore(store);
  return tx;
}

// Get transactions for addresses or users
export async function getTransactionsByAccounts(accounts = []) {
  await ensureAllTables();

  if (pgAvailable) {
    try {
      const query = `
        SELECT * FROM transaction_history 
        WHERE sender_address = ANY($1) OR recipient_address = ANY($1)
        ORDER BY timestamp DESC;
      `;
      const res = await pool.query(query, [accounts]);
      return res.rows;
    } catch (err) {
      console.warn('PG getTransactionsByAccounts failed, querying local store:', err.message);
    }
  }

  const store = readLocalStore();
  const lowerAccounts = accounts.map(a => a.toLowerCase());
  return store.transaction_history.filter(tx =>
    lowerAccounts.includes(tx.sender_address.toLowerCase()) ||
    lowerAccounts.includes(tx.recipient_address.toLowerCase())
  );
}