// Per-account brute-force protection. The IP rate limiter alone does not stop a distributed attack on one account.
// In-memory, so it is per server instance. That is acceptable for a single-instance deployment and is documented in SECURITY_AUDIT.md.
export class LoginThrottle {
  constructor({ maxFailures = 5, windowMs = 15 * 60 * 1000, lockMs = 15 * 60 * 1000, maxEntries = 10000, now = () => Date.now() } = {}) {
    Object.assign(this, { maxFailures, windowMs, lockMs, maxEntries, now });
    this.entries = new Map();
  }

  // Returns the number of seconds still locked, or 0 if the account may try.
  lockedFor(key) {
    const e = this.entries.get(key);
    if (!e || !e.lockedUntil) return 0;
    const left = e.lockedUntil - this.now();
    if (left <= 0) { this.entries.delete(key); return 0; }
    return Math.ceil(left / 1000);
  }

  fail(key) {
    const t = this.now();
    let e = this.entries.get(key);
    if (!e || t - e.first > this.windowMs) e = { count: 0, first: t, lockedUntil: 0 };
    e.count += 1;
    if (e.count >= this.maxFailures) e.lockedUntil = t + this.lockMs;
    this.entries.delete(key); // re-insert so Map order tracks recency
    this.entries.set(key, e);
    if (this.entries.size > this.maxEntries) this.entries.delete(this.entries.keys().next().value);
  }

  succeed(key) { this.entries.delete(key); }
}
