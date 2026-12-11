// Core and security tests. Run: npm test (from /server). Uses an in-memory MongoDB, never your Atlas data.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { boot, shutdown, ctx, client, signup, makeAdmin, listItem, requestItem, approvedLoan, handOver, itemForm, newUser, PASS, PNG, jwtPayload, sha256 } from './helpers.js';

before(boot);
after(shutdown);

/* ---------------- accounts and sessions ---------------- */

test('registration: terms, password policy, duplicates, and mass assignment', async () => {
  const c = client();
  const base = newUser(1);
  assert.equal((await c.call('POST', '/auth/register', { ...base, acceptTerms: false })).status, 400);
  assert.equal((await c.call('POST', '/auth/register', { ...base, password: 'short1' })).status, 400);
  assert.equal((await c.call('POST', '/auth/register', { ...base, password: 'Password1234' })).status, 400, 'common password');
  assert.equal((await c.call('POST', '/auth/register', { ...base, password: 'Studentnumber1x' })).status, 400, 'contains own name');
  const ok = await c.call('POST', '/auth/register', { ...base, role: 'admin', status: 'suspended', tokenVersion: 99 });
  assert.equal(ok.status, 201);
  assert.equal(ok.data.user.role, 'user', 'role cannot be chosen at registration');
  const row = await ctx.M.User.findOne({ email: base.email }).select('+passwordHash').lean();
  assert.equal(row.tokenVersion, 0);
  assert.notEqual(row.passwordHash, PASS);
  assert.match(row.passwordHash, /^\$2[aby]\$/, 'bcrypt hash stored');
  assert.equal((await client().call('POST', '/auth/register', base)).status, 409);
});

test('responses and cookies never contain passwords or hashes; cookies are httpOnly', async () => {
  const c = client();
  const res = await fetch(`${ctx.base}/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(newUser(2)) });
  const text = await res.text();
  assert.ok(!text.includes(PASS) && !/passwordHash|\$2b\$/.test(text));
  const cookies = res.headers.getSetCookie();
  assert.ok(cookies.length >= 2);
  for (const ck of cookies) { assert.match(ck, /HttpOnly/i); assert.match(ck, /SameSite=Lax/i); }
  assert.ok(cookies.find((x) => x.startsWith('bb_refresh')).includes('Path=/api/auth'), 'refresh cookie is path-restricted');
  assert.ok(c);
});

test('login errors are identical for unknown accounts and wrong passwords', async () => {
  const u = await signup();
  const wrong = await client().call('POST', '/auth/login', { email: u.email, password: 'Wrong-Password-1' });
  const none = await client().call('POST', '/auth/login', { email: 'nobody.here@example.test', password: 'Wrong-Password-1' });
  assert.equal(wrong.status, 401); assert.equal(none.status, 401);
  assert.equal(wrong.data.message, none.data.message);
});

test('per-account lockout after repeated failures, even with the right password afterwards', async () => {
  const u = await signup();
  ctx.loginThrottle.succeed(u.email);
  for (let i = 0; i < 5; i++) assert.equal((await client().call('POST', '/auth/login', { email: u.email, password: `Wrong-Password-${i}` })).status, 401);
  const locked = await client().call('POST', '/auth/login', { email: u.email, password: PASS });
  assert.equal(locked.status, 429);
  assert.ok(locked.headers.get('retry-after'));
  ctx.loginThrottle.succeed(u.email);
});

test('NoSQL operators in login are rejected', async () => {
  const c = client();
  assert.equal((await c.call('POST', '/auth/login', { email: { $gt: '' }, password: { $gt: '' } })).status, 400);
  assert.equal((await c.call('POST', '/auth/login', { email: 'a@b.test', password: { $ne: null } })).status, 400);
});

test('password change invalidates other sessions and old access tokens immediately', async () => {
  const a = await signup();
  const other = client();
  await other.call('POST', '/auth/login', { email: a.email, password: PASS });
  assert.equal((await other.call('GET', '/auth/me')).status, 200);
  const oldAccess = other.jar.bb_access;
  const ch = await a.call('PATCH', '/auth/me/password', { currentPassword: PASS, newPassword: 'Another-Strong-77z' });
  assert.equal(ch.status, 200, JSON.stringify(ch.data));
  assert.equal((await other.call('GET', '/auth/me')).status, 401, 'other device is signed out');
  assert.equal((await other.call('POST', '/auth/refresh')).status, 401, 'and cannot refresh');
  const replay = client(); replay.jar.bb_access = oldAccess;
  assert.equal((await replay.call('GET', '/auth/me')).status, 401, 'a captured access token is dead');
  assert.equal((await a.call('GET', '/auth/me')).status, 200, 'this device stays signed in');
  assert.equal((await a.call('PATCH', '/auth/me/password', { currentPassword: 'Another-Strong-77z', newPassword: 'Another-Strong-77z' })).status, 400, 'must differ');
});

test('logout revokes the refresh token on the server', async () => {
  const u = await signup();
  const stolen = u.jar.bb_refresh;
  await u.call('POST', '/auth/logout');
  const thief = client(); thief.jar.bb_refresh = stolen;
  assert.equal((await thief.call('POST', '/auth/refresh')).status, 401);
});

test('refresh rotates tokens, tolerates parallel refreshes, and treats later replay as theft', async () => {
  const u = await signup();
  const first = u.jar.bb_refresh;
  const a = client(); a.jar.bb_refresh = first;
  const b = client(); b.jar.bb_refresh = first;
  assert.equal((await a.call('POST', '/auth/refresh')).status, 200);
  assert.notEqual(a.jar.bb_refresh, first, 'a new refresh token was issued');
  assert.equal((await b.call('POST', '/auth/refresh')).status, 200, 'second tab within the grace period still works');
  // Age the rotation beyond the grace period, then replay the original token.
  await ctx.M.Session.updateOne({ jtiHash: sha256(jwtPayload(first).jti) }, { replacedAt: new Date(Date.now() - 60000) });
  const thief = client(); thief.jar.bb_refresh = first;
  assert.equal((await thief.call('POST', '/auth/refresh')).status, 401);
  assert.equal(await ctx.M.Session.countDocuments({ user: u.user.id }), 0, 'every session for the account was revoked');
  assert.equal((await a.call('POST', '/auth/refresh')).status, 401, 'the legitimate token also stops working');
});

test('suspension and role changes take effect immediately', async () => {
  const admin = await makeAdmin();
  const u = await signup();
  assert.equal((await u.call('GET', '/auth/me')).status, 200);
  assert.equal((await admin.call('PATCH', `/admin/users/${u.user.id}`, { status: 'suspended' })).status, 200);
  assert.equal((await u.call('GET', '/auth/me')).status, 401, 'access token no longer valid');
  assert.equal((await u.call('POST', '/auth/refresh')).status, 401);
  assert.equal((await client().call('POST', '/auth/login', { email: u.email, password: PASS })).status, 403);
  assert.equal((await admin.call('PATCH', `/admin/users/${u.user.id}`, { status: 'active', role: 'admin' })).status, 200);
  assert.equal((await admin.call('PATCH', `/admin/users/${admin.user.id}`, { role: 'user' })).status, 400, 'cannot demote self');
  const audit = await ctx.M.AuditLog.find({ targetId: u.user.id }).lean();
  assert.equal(audit.length, 2, 'both admin actions were audited');
});

test('a demoted administrator loses access at once, and the action is audited', async () => {
  const first = await makeAdmin(), second = await makeAdmin();
  assert.equal((await second.call('GET', '/admin/stats')).status, 200);
  assert.equal((await first.call('PATCH', `/admin/users/${second.user.id}`, { role: 'user' })).status, 200);
  assert.equal((await second.call('GET', '/admin/stats')).status, 401, 'their old tokens no longer work');
  const relog = client();
  await relog.call('POST', '/auth/login', { email: second.email, password: PASS });
  assert.equal((await relog.call('GET', '/admin/stats')).status, 403, 'and a fresh login has no admin rights');
  assert.ok(await ctx.M.AuditLog.exists({ actor: first.user.id, action: 'user.update', targetId: second.user.id }));
});

test('profile and item updates ignore forbidden fields', async () => {
  const u = await signup();
  const r = await u.call('PATCH', '/auth/me', { name: 'New Name', role: 'admin', status: 'active', email: 'x@y.test' });
  assert.equal(r.status, 200);
  assert.equal(r.data.user.role, 'user');
  assert.equal(r.data.user.email, u.email);
  const item = await listItem(u);
  const other = await signup();
  await u.call('PATCH', `/items/${item.id}`, { title: 'Renamed item', owner: other.user.id, removedByAdmin: true, campus: 'Elsewhere' });
  const fresh = await ctx.M.Item.findById(item.id).lean();
  assert.equal(fresh.title, 'Renamed item');
  assert.equal(String(fresh.owner), u.user.id);
  assert.equal(fresh.removedByAdmin, false);
  assert.equal(fresh.campus, 'Test Campus');
});

/* ---------------- authorization ---------------- */

test('request endpoints: only participants, and non-participants see 404 (no ID probing)', async () => {
  const owner = await signup(), borrower = await signup(), stranger = await signup();
  const item = await listItem(owner);
  const rq = await requestItem(borrower, item.id);
  assert.equal((await stranger.call('GET', `/requests/${rq.id}`)).status, 404);
  assert.equal((await stranger.call('PATCH', `/requests/${rq.id}/approve`, {})).status, 404);
  assert.equal((await stranger.call('PATCH', `/requests/${rq.id}/cancel`)).status, 404);
  assert.equal((await borrower.call('PATCH', `/requests/${rq.id}/approve`, {})).status, 403);
  assert.equal((await owner.call('PATCH', `/requests/${rq.id}/cancel`)).status, 403);
  assert.equal((await owner.call('GET', '/requests/not-an-id')).status, 400);
  assert.equal((await owner.call('GET', `/requests/${'f'.repeat(24)}`)).status, 404);
  const mine = await stranger.call('GET', '/requests?as=owner');
  assert.equal(mine.data.requests.length, 0);
  const body = JSON.stringify((await owner.call('GET', `/requests/${rq.id}`)).data);
  assert.ok(!body.includes('@example.test'), 'no email addresses in request payloads');
});

test('items: only the owner edits, deletes, and manages photos', async () => {
  const owner = await signup(), other = await signup();
  const item = await listItem(owner);
  assert.equal((await other.call('PATCH', `/items/${item.id}`, { title: 'Hijacked title' })).status, 403);
  assert.equal((await other.call('DELETE', `/items/${item.id}`)).status, 403);
  assert.equal((await other.call('DELETE', `/items/${item.id}/images/${item.images[0].id}`)).status, 403);
  assert.equal((await client().call('POST', '/items', itemForm(), true)).status, 401);
  assert.equal((await owner.call('PATCH', `/items/${item.id}`, { status: 'unavailable' })).status, 200);
  const browse = await client().call('GET', '/items?q=calculator');
  assert.ok(!browse.data.items.some((i) => i.id === item.id), 'paused items are hidden from browse');
});

test('admin API is closed to everyone but admins', async () => {
  const user = await signup(), admin = await makeAdmin();
  for (const path of ['/admin/stats', '/admin/users', '/admin/items', '/admin/reports', '/admin/wanted', '/admin/audit', '/admin/pickup-points']) {
    assert.equal((await client().call('GET', path)).status, 401, path);
    assert.equal((await user.call('GET', path)).status, 403, path);
    assert.equal((await admin.call('GET', path)).status, 200, path);
  }
  assert.equal((await user.call('PATCH', `/admin/users/${user.user.id}`, { role: 'admin' })).status, 403, 'no self-promotion');
});

test('search input is escaped and operators in the query string do nothing', async () => {
  const owner = await signup();
  await listItem(owner, { title: 'Alpha lab coat' });
  const c = client();
  assert.equal((await c.call('GET', '/items?q=.*')).data.items.length, 0, 'a regex wildcard is treated as plain text');
  assert.equal((await c.call('GET', '/items?q=(a+)+$')).status, 200, 'catastrophic patterns are harmless');
  assert.equal((await c.call('GET', '/items?category[$ne]=books')).status, 200);
  assert.equal((await c.call('GET', '/items?limit=9999')).status, 400);
  assert.equal((await c.call('GET', '/items?page=0')).status, 400);
  assert.equal((await c.call('GET', '/items/not-an-id')).status, 400);
  assert.ok((await c.call('GET', '/items?q=ALPHA')).data.items.length >= 1);
});

/* ---------------- uploads ---------------- */

test('uploads reject non-images, spoofed types, and too many files', async () => {
  const u = await signup();
  const f = itemForm(); f.delete('images');
  f.append('images', new Blob([Buffer.from('plain text pretending to be a png file!!')], { type: 'image/png' }), 'x.png');
  assert.equal((await u.call('POST', '/items', f, true)).status, 400, 'bad signature');
  const g = itemForm(); g.delete('images');
  g.append('images', new Blob([PNG], { type: 'image/svg+xml' }), 'x.svg');
  assert.equal((await u.call('POST', '/items', g, true)).status, 400, 'svg not allowed');
  const h = itemForm(); h.delete('images');
  for (let i = 0; i < 5; i++) h.append('images', new Blob([PNG], { type: 'image/png' }), `${i}.png`);
  assert.equal((await u.call('POST', '/items', h, true)).status, 400, 'more than four files');
  const big = itemForm(); big.delete('images');
  big.append('images', new Blob([PNG, Buffer.alloc(6 * 1024 * 1024)], { type: 'image/png' }), 'big.png');
  assert.equal((await u.call('POST', '/items', big, true)).status, 400, 'over 5 MB');
});

/* ---------------- transport and headers ---------------- */

test('security headers, no caching of API data, and cross-site writes are refused', async () => {
  const res = await fetch(`${ctx.base}/health`);
  assert.equal(res.headers.get('x-powered-by'), null);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.match(res.headers.get('content-security-policy') || '', /default-src 'none'/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  const evil = await fetch(`${ctx.base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: '{}' });
  assert.equal(evil.status, 403);
  assert.equal(evil.headers.get('access-control-allow-origin'), null);
  const ok = await fetch(`${ctx.base}/health`, { headers: { Origin: 'http://localhost:5173' } });
  assert.equal(ok.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  const big = await fetch(`${ctx.base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'a@b.test', password: 'x'.repeat(200000) }) });
  assert.equal(big.status, 413, 'oversized body refused');
});

test('errors do not leak internals', async () => {
  const c = client();
  const r = await c.call('GET', '/nope');
  assert.equal(r.status, 404);
  assert.ok(!JSON.stringify(r.data).includes('stack'));
  const bad = await fetch(`${ctx.base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"email": ' });
  assert.equal(bad.status, 400);
});

/* ---------------- borrow flow ---------------- */

test('request, approve, OTP handover, return: the complete lifecycle', async () => {
  const owner = await signup(), borrower = await signup(), rival = await signup();
  const item = await listItem(owner);
  assert.equal((await owner.call('POST', '/requests', { itemId: item.id, days: 3 })).status, 400, 'own item');
  assert.equal((await borrower.call('POST', '/requests', { itemId: item.id, days: 99 })).status, 400, 'over max days');
  const rq = await requestItem(borrower, item.id);
  const rq2 = await requestItem(rival, item.id);
  assert.equal((await borrower.call('POST', '/requests', { itemId: item.id, days: 2 })).status, 409, 'duplicate pending');
  const approved = await owner.call('PATCH', `/requests/${rq.id}/approve`, {});
  assert.equal(approved.status, 200);
  assert.equal((await rival.call('GET', `/requests/${rq2.id}`)).data.request.status, 'declined', 'competing request auto-declined');
  assert.equal((await owner.call('PATCH', `/requests/${rq.id}/approve`, {})).status, 409, 'cannot approve twice');
  assert.equal((await rival.call('POST', '/requests', { itemId: item.id, days: 1 })).status, 409, 'item reserved');
  await handOver(owner, borrower, rq.id);
  const after = (await owner.call('GET', `/requests/${rq.id}`)).data.request;
  assert.equal(after.status, 'borrowed');
  const due = new Date(after.dueDate).getTime(), started = new Date(after.startedAt).getTime();
  assert.equal(Math.round((due - started) / 86400000), 3, 'due date is counted from the verified handover');
  assert.equal((await borrower.call('PATCH', `/requests/${rq.id}/return`)).status, 403, 'only the owner completes a return');
  assert.equal((await borrower.call('POST', `/requests/${rq.id}/return-request`)).status, 200);
  assert.equal((await owner.call('PATCH', `/requests/${rq.id}/return`)).data.request.status, 'returned');
  assert.equal((await owner.call('PATCH', `/requests/${rq.id}/return`)).status, 409, 'cannot return twice');
  assert.equal((await borrower.call('PATCH', `/requests/${rq.id}/cancel`)).status, 409, 'a finished loan cannot be cancelled');
  assert.equal((await owner.call('GET', '/dashboard')).data.stats.available, 1);
});

test('concurrent approvals: exactly one request can win the item', async () => {
  const owner = await signup(), a = await signup(), b = await signup();
  const item = await listItem(owner);
  const ra = await requestItem(a, item.id), rb = await requestItem(b, item.id);
  const results = await Promise.all([owner.call('PATCH', `/requests/${ra.id}/approve`, {}), owner.call('PATCH', `/requests/${rb.id}/approve`, {})]);
  assert.equal(results.filter((r) => r.status === 200).length, 1);
  assert.equal(await ctx.M.BorrowRequest.countDocuments({ item: item.id, status: 'approved' }), 1);
});