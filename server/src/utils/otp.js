// Handover one-time codes. Pure functions, no database access, so they can be unit tested.
import crypto from 'node:crypto';

export const OTP_TTL_MS = 10 * 60 * 1000; // a code is valid for 10 minutes
export const OTP_MAX_ATTEMPTS = 5; // wrong guesses allowed per code
export const OTP_MAX_GENERATIONS_PER_HOUR = 5; // new codes per request per hour

// Cryptographically secure, uniformly distributed six-digit code.
export function generateOtp() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

export const isWellFormedOtp = (value) => typeof value === 'string' && /^\d{6}$/.test(value);

// Only this hash is stored. A plain SHA-256 of a 6-digit number could be reversed instantly
// from a leaked database, so the hash is keyed with a server secret and bound to the request.
export function hashOtp(code, requestId, secret) {
  return crypto.createHmac('sha256', secret).update(`handover:v1:${requestId}:${code}`).digest('hex');
}

export function otpMatches(code, requestId, secret, storedHash) {
  if (!isWellFormedOtp(code) || typeof storedHash !== 'string') return false;
  const a = Buffer.from(hashOtp(code, requestId, secret), 'hex');
  const b = Buffer.from(storedHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
