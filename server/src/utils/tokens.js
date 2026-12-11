import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import Session from '../models/Session.js';
import User from '../models/User.js';

export const ACCESS_COOKIE = 'bb_access';
export const REFRESH_COOKIE = 'bb_refresh';
const ACCESS_MS = 15 * 60 * 1000;
const REFRESH_MS = 7 * 24 * 60 * 60 * 1000;
export const ROTATION_GRACE_MS = 15 * 1000; // parallel requests from one browser may refresh with the same token

const baseCookie = { httpOnly: true, secure: env.isProduction, sameSite: 'lax' };
const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');

// Creates a new server-side session and sets both cookies. A fresh token id is generated every time,
// so a token that an attacker planted or captured before login can never become an authenticated session.
export async function issueSession(res, user) {
  const jti = crypto.randomBytes(24).toString('base64url');
  await Session.create({ user: user._id, jtiHash: sha256(jti), expiresAt: new Date(Date.now() + REFRESH_MS) });
  const access = jwt.sign({ sub: String(user._id), v: user.tokenVersion }, env.jwtAccessSecret, { expiresIn: '15m', algorithm: 'HS256' });
  const refresh = jwt.sign({ sub: String(user._id), v: user.tokenVersion, jti }, env.jwtRefreshSecret, { expiresIn: '7d', algorithm: 'HS256' });
  res.cookie(ACCESS_COOKIE, access, { ...baseCookie, path: '/', maxAge: ACCESS_MS });
  res.cookie(REFRESH_COOKIE, refresh, { ...baseCookie, path: '/api/auth', maxAge: REFRESH_MS });
}

export function clearSession(res) {
  res.clearCookie(ACCESS_COOKIE, { ...baseCookie, path: '/' });
  res.clearCookie(REFRESH_COOKIE, { ...baseCookie, path: '/api/auth' });
}

export const verifyAccess = (token) => jwt.verify(token, env.jwtAccessSecret, { algorithms: ['HS256'] });
export const verifyRefresh = (token) => jwt.verify(token, env.jwtRefreshSecret, { algorithms: ['HS256'] });

// Rotates a refresh token. Returns the user, or null if the token is invalid or was replayed.
export async function rotateRefresh(token) {
  let payload;
  try { payload = verifyRefresh(token); } catch { return null; }
  if (!payload.jti) return null;
  const hash = sha256(payload.jti);
  const session = await Session.findOne({ jtiHash: hash, user: payload.sub });
  const user = await User.findById(payload.sub);
  if (!user || user.status !== 'active' || user.tokenVersion !== payload.v) return null;

  if (!session) {
    // A valid signature but no live session means this token was already rotated away or revoked.
    // Treat it as theft: end every session for the account.
    await revokeAllSessions(user._id, { bumpVersion: true });
    return null;
  }
  if (session.replacedAt) {
    if (Date.now() - session.replacedAt.getTime() > ROTATION_GRACE_MS) {
      await revokeAllSessions(user._id, { bumpVersion: true });
      return null;
    }
  } else {
    session.replacedAt = new Date();
    await session.save();
  }
  return user;
}

export async function revokeSession(token) {
  try {
    const payload = verifyRefresh(token);
    if (payload.jti) await Session.deleteOne({ jtiHash: sha256(payload.jti), user: payload.sub });
  } catch { /* an invalid token has nothing to revoke */ }
}

// Called on password change, suspension, role change, and account deletion.
export async function revokeAllSessions(userId, { bumpVersion = false } = {}) {
  await Session.deleteMany({ user: userId });
  if (bumpVersion) await User.updateOne({ _id: userId }, { $inc: { tokenVersion: 1 } });
}
