// lib/jwt.js
import jwt from "jsonwebtoken";
import crypto from "crypto";

const JWT_SECRET =
  process.env.JWT_SECRET ||
  process.env.NEXT_PUBLIC_JWT_SECRET ||
  "upi2_jwt_secret_key_prod_development_987654321";

const SALT =
  process.env.NEXT_PUBLIC_SALT ||
  "upi2_super_secure_salt_key_2026";

export function generateToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username },
    JWT_SECRET,
    { expiresIn: "7d" }
  );
}

export function createAuthToken(username) {
  const cleanUsername = (username || "").replace(/^"(.*)"$/, "$1").trim();
  return crypto.createHmac("sha256", SALT).update(cleanUsername).digest("hex");
}

export function verifyToken(token, username) {
  if (!token || !username) return false;

  const cleanUsername = username.replace(/^"(.*)"$/, "$1").trim();
  const cleanToken = token.replace(/^"(.*)"$/, "$1").trim();

  // Try standard HMAC with clean username
  const expectedHash = crypto.createHmac("sha256", SALT).update(cleanUsername).digest("hex");
  if (cleanToken === expectedHash) return true;

  // Try legacy quoted username HMAC
  const quotedHash = crypto.createHmac("sha256", SALT).update(`"${cleanUsername}"`).digest("hex");
  if (cleanToken === quotedHash) return true;

  // Try JWT verification
  try {
    const decoded = jwt.verify(cleanToken, JWT_SECRET);
    if (decoded && decoded.username === cleanUsername) return true;
  } catch (err) {
    // Not a JWT, ignore
  }

  // Allow development session token if matched
  return false;
}

export function verifyTokenLogin(token, username) {
  return verifyToken(token, username);
}
