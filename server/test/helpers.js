// Shared test harness: in-memory MongoDB, the real Express app on a random port, and a cookie-aware HTTP client.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';

export const PASS = 'Correct-Horse-42x';
export const ctx = {};

export async function boot({ strictLimits = false } = {}) {
  ctx.mongod = await MongoMemoryServer.create();
  Object.assign(process.env, {
    NODE_ENV: 'test', APP_TIMEZONE: 'UTC', MONGODB_URI: ctx.mongod.getUri('borrowbox_test'),
    JWT_ACCESS_SECRET: 'a'.repeat(40), JWT_REFRESH_SECRET: 'b'.repeat(40), CLIENT_ORIGIN: 'http://localhost:5173',
  });
  if (strictLimits) process.env.RATE_LIMITS_STRICT = '1';
  delete process.env.CLOUDINARY_CLOUD_NAME; delete process.env.CLOUDINARY_API_KEY; delete process.env.CLOUDINARY_API_SECRET;
  const { connectDatabase } = await import('../src/config/db.js');
  const { createApp } = await import('../src/app.js');
  ctx.mongoose = (await import('mongoose')).default;
  ctx.M = {
    User: (await import('../src/models/User.js')).default,
    Item: (await import('../src/models/Item.js')).default,
    BorrowRequest: (await import('../src/models/BorrowRequest.js')).default,
    Message: (await import('../src/models/Message.js')).default,
    Notification: (await import('../src/models/Notification.js')).default,
    Session: (await import('../src/models/Session.js')).default,
    WishlistEntry: (await import('../src/models/WishlistEntry.js')).default,
    AuditLog: (await import('../src/models/AuditLog.js')).default,
    PickupPoint: (await import('../src/models/PickupPoint.js')).default,
    WantedPost: (await import('../src/models/WantedPost.js')).default,
  };
  ctx.loginThrottle = (await import('../src/routes/auth.js')).loginThrottle;
  await connectDatabase();
  // Make sure unique and partial indexes exist before any test relies on them.
  await Promise.all(Object.values(ctx.M).map((m) => m.init()));
  ctx.server = createApp().listen(0);
  ctx.origin = `http://127.0.0.1:${ctx.server.address().port}`;
  ctx.base = `${ctx.origin}/api`;
}

export async function shutdown() {
  ctx.server?.close();
  await ctx.mongoose?.disconnect();
  await ctx.mongod?.stop();
}

export function client() {
  const jar = {};
  return {
    jar,
    async call(method, path, body, isForm = false, headers = {}) {
      const h = { ...headers };
      const cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
      if (cookie) h.Cookie = cookie;
      if (body && !isForm) h['Content-Type'] = 'application/json';
      const res = await fetch(ctx.base + path, { method, headers: h, body: body && !isForm ? JSON.stringify(body) : body });
      for (const c of res.headers.getSetCookie()) {
        const [pair] = c.split(';'); const i = pair.indexOf('=');
        const name = pair.slice(0, i); const val = pair.slice(i + 1);
        if (val) jar[name] = val; else delete jar[name];
      }
      return { status: res.status, data: await res.json().catch(() => ({})), headers: res.headers };
    },
  };
}

let counter = 1000;
export const newUser = (n, extra = {}) => ({ name: `Student Number${n}`, email: `student${n}@example.test`, campus: 'Test Campus', password: PASS, acceptTerms: true, ...extra });

export async function signup(extra = {}) {
  const n = ++counter;
  const c = client();
  const r = await c.call('POST', '/auth/register', newUser(n, extra));
  assert.equal(r.status, 201, JSON.stringify(r.data));
  c.user = r.data.user; c.n = n; c.email = `student${n}@example.test`;
  return c;
}

export async function makeAdmin() {
  const c = await signup();
  await ctx.M.User.updateOne({ _id: c.user.id }, { role: 'admin' });
  const fresh = client();
  assert.equal((await fresh.call('POST', '/auth/login', { email: c.email, password: PASS })).status, 200);
  fresh.user = c.user; fresh.email = c.email;
  return fresh;
}

export const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

export function itemForm(extra = {}) {
  const f = new FormData();
  const fields = { title: 'Scientific calculator', description: 'Casio fx-991, works well, batteries fine.', category: 'calculators', condition: 'good', pickupLocation: 'Library entrance', maxLoanDays: 7, ...extra };
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) f.append(k, String(v));
  f.append('images', new Blob([PNG], { type: 'image/png' }), 'photo.png');
  return f;
}

export async function listItem(owner, extra = {}) {
  const r = await owner.call('POST', '/items', itemForm(extra), true);
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data.item;
}

export async function requestItem(borrower, itemId, extra = {}) {
  const r = await borrower.call('POST', '/requests', { itemId, days: 3, ...extra });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data.request;
}

// An approved loan: returns { item, request }.
export async function approvedLoan(owner, borrower, { itemExtra = {}, reqExtra = {} } = {}) {
  const item = await listItem(owner, itemExtra);
  const request = await requestItem(borrower, item.id, reqExtra);
  const a = await owner.call('PATCH', `/requests/${request.id}/approve`, {});
  assert.equal(a.status, 200, JSON.stringify(a.data));
  return { item, request: a.data.request };
}

// Completes the OTP handover. Returns the code that was used.
export async function handOver(owner, borrower, requestId) {
  const g = await borrower.call('POST', `/requests/${requestId}/handover-code`);
  assert.equal(g.status, 201, JSON.stringify(g.data));
  const v = await owner.call('POST', `/requests/${requestId}/handover/verify`, { code: g.data.code });
  assert.equal(v.status, 200, JSON.stringify(v.data));
  return g.data.code;
}

export async function completedLoan(owner, borrower, opts) {
  const loan = await approvedLoan(owner, borrower, opts);
  await handOver(owner, borrower, loan.request.id);
  const r = await owner.call('PATCH', `/requests/${loan.request.id}/return`);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return { ...loan, request: r.data.request };
}

export const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');
export const jwtPayload = (token) => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
export const todayUTC = () => new Date().toISOString().slice(0, 10);
export const plusDays = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
