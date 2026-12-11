// Tests for the ten new features and their interactions. Run: npm test (from /server).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { boot, shutdown, ctx, client, signup, makeAdmin, listItem, requestItem, approvedLoan, handOver, completedLoan, itemForm, PASS, todayUTC, plusDays } from './helpers.js';

before(boot);
after(shutdown);

const codeOtherThan = (code) => (code === '000000' ? '000001' : '000000');
const types = async (c) => new Set((await c.call('GET', '/notifications')).data.notifications.map((n) => n.type));

/* ============ FEATURE 3: handover OTP ============ */

test('OTP: roles, hash-only storage, success starts the due date, replay fails', async () => {
  const owner = await signup(), borrower = await signup(), stranger = await signup(), admin = await makeAdmin();
  const { request } = await approvedLoan(owner, borrower);
  const id = request.id;
  const gen = `/requests/${id}/handover-code`, ver = `/requests/${id}/handover/verify`;

  assert.equal((await owner.call('POST', gen)).status, 403, 'owner cannot create the code');
  assert.equal((await stranger.call('POST', gen)).status, 404);
  assert.equal((await admin.call('POST', gen)).status, 404, 'admin cannot create it either');
  assert.equal((await client().call('POST', gen)).status, 401);

  const g = await borrower.call('POST', gen);
  assert.equal(g.status, 201);
  const code = g.data.code;
  assert.match(code, /^\d{6}$/);
  const raw = await ctx.mongoose.connection.collection('borrowrequests').findOne({ _id: new ctx.mongoose.Types.ObjectId(id) });
  assert.equal(raw.handoverOtp.hash.length, 64);
  assert.ok(Object.values(raw.handoverOtp).every((v) => v !== code), 'the plain code is not stored anywhere');

  for (const c of [owner, borrower]) {
    const view = JSON.stringify((await c.call('GET', `/requests/${id}`)).data);
    assert.ok(!view.includes(raw.handoverOtp.hash) && !view.includes('"code"'), 'no code or hash in request responses');
  }
  assert.equal((await admin.call('GET', `/requests/${id}`)).status, 404);

  assert.equal((await borrower.call('POST', ver, { code })).status, 403, 'borrower cannot verify');
  assert.equal((await stranger.call('POST', ver, { code })).status, 404);
  assert.equal((await admin.call('POST', ver, { code })).status, 404);
  for (const bad of ['12345', 'abcdef', '1234567', '', null, 123456]) assert.equal((await owner.call('POST', ver, { code: bad })).status, 400, String(bad));

  const wrong = await owner.call('POST', ver, { code: codeOtherThan(code) });
  assert.equal(wrong.status, 400);
  assert.match(wrong.data.message, /4 attempts left/);
  assert.equal((await ctx.M.BorrowRequest.findById(id)).status, 'approved', 'a wrong code changes nothing');

  const ok = await owner.call('POST', ver, { code });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.request.status, 'borrowed');
  assert.ok(ok.data.request.dueDate);
  assert.equal((await owner.call('POST', ver, { code })).status, 409, 'replay of a used code');
  assert.equal((await borrower.call('POST', gen)).status, 409, 'no new code once borrowed');
  const after = await ctx.mongoose.connection.collection('borrowrequests').findOne({ _id: new ctx.mongoose.Types.ObjectId(id) });
  assert.equal(after.handoverOtp.hash, undefined, 'the hash is removed after use');
});

test('OTP: there is no route that bypasses verification', async () => {
  const owner = await signup(), borrower = await signup();
  const { request } = await approvedLoan(owner, borrower);
  for (const [m, p] of [['PATCH', 'handover'], ['POST', 'handover'], ['PUT', 'handover'], ['PATCH', 'borrowed'], ['POST', 'start']]) {
    const r = await owner.call(m, `/requests/${request.id}/${p}`, { status: 'borrowed' });
    assert.ok([404, 405].includes(r.status), `${m} ${p} -> ${r.status}`);
  }
  assert.equal((await ctx.M.BorrowRequest.findById(request.id)).status, 'approved');
});

test('OTP: expiry, attempt limit, regeneration, and the hourly cap', async () => {
  const owner = await signup(), borrower = await signup();
  const { request } = await approvedLoan(owner, borrower);
  const id = request.id, gen = `/requests/${id}/handover-code`, ver = `/requests/${id}/handover/verify`;

  const g1 = (await borrower.call('POST', gen)).data.code;
  await ctx.M.BorrowRequest.updateOne({ _id: id }, { 'handoverOtp.expiresAt': new Date(Date.now() - 1000) });
  assert.equal((await owner.call('POST', ver, { code: g1 })).status, 409, 'expired code is refused');
  assert.equal((await ctx.M.BorrowRequest.findById(id)).status, 'approved');

  const g2 = (await borrower.call('POST', gen)).data.code;
  for (let i = 0; i < 5; i++) assert.equal((await owner.call('POST', ver, { code: codeOtherThan(g2) })).status, 400);
  assert.equal((await owner.call('POST', ver, { code: g2 })).status, 409, 'locked after five wrong attempts, even with the right code');

  const g3 = (await borrower.call('POST', gen)).data.code;
  const g4 = (await borrower.call('POST', gen)).data.code;
  if (g3 !== g4) assert.equal((await owner.call('POST', ver, { code: g3 })).status, 400, 'a newer code replaces the older one');
  assert.equal((await borrower.call('POST', gen)).status, 201); // 5th this hour
  assert.equal((await borrower.call('POST', gen)).status, 429, 'sixth code within an hour is refused');
});

test('OTP: parallel guessing cannot exceed the attempt limit', async () => {
  const owner = await signup(), borrower = await signup();
  const { request } = await approvedLoan(owner, borrower);
  const id = request.id;
  const code = (await borrower.call('POST', `/requests/${id}/handover-code`)).data.code;
  const guesses = [];
  for (let n = 0; guesses.length < 20; n++) { const g = String(n * 49999 % 1000000).padStart(6, '0'); if (g !== code && !guesses.includes(g)) guesses.push(g); }
  const results = await Promise.all(guesses.map((g) => owner.call('POST', `/requests/${id}/handover/verify`, { code: g })));
  assert.ok(results.filter((r) => r.status === 400).length <= 5, 'at most five guesses were evaluated');
  assert.equal((await ctx.M.BorrowRequest.findById(id)).handoverOtp.attempts, 5);
  assert.equal((await owner.call('POST', `/requests/${id}/handover/verify`, { code })).status, 409);
});

test('OTP: unusable on pending, declined, cancelled, and returned requests', async () => {
  const owner = await signup(), borrower = await signup();
  const item = await listItem(owner);
  const pending = await requestItem(borrower, item.id);
  assert.equal((await borrower.call('POST', `/requests/${pending.id}/handover-code`)).status, 409);
  assert.equal((await owner.call('POST', `/requests/${pending.id}/handover/verify`, { code: '123456' })).status, 409);
  await owner.call('PATCH', `/requests/${pending.id}/decline`, {});
  assert.equal((await borrower.call('POST', `/requests/${pending.id}/handover-code`)).status, 409);

  const loan = await approvedLoan(owner, borrower);
  const code = (await borrower.call('POST', `/requests/${loan.request.id}/handover-code`)).data.code;
  assert.equal((await ctx.M.Item.findById(loan.item.id)).status, 'reserved');
  assert.equal((await borrower.call('PATCH', `/requests/${loan.request.id}/cancel`)).status, 200);
  assert.equal((await owner.call('POST', `/requests/${loan.request.id}/handover/verify`, { code })).status, 409, 'a code from a cancelled request is dead');
  assert.equal((await ctx.M.Item.findById(loan.item.id)).status, 'available', 'cancelling releases the item');

  const done = await completedLoan(owner, borrower);
  assert.equal((await borrower.call('POST', `/requests/${done.request.id}/handover-code`)).status, 409);
});

/* ============ FEATURE 2: private chat ============ */

test('chat: closed before approval, then limited to the two participants', async () => {
  const owner = await signup(), borrower = await signup(), stranger = await signup(), admin = await makeAdmin();
  const item = await listItem(owner);
  const rq = await requestItem(borrower, item.id);
  const path = `/requests/${rq.id}/messages`;
  assert.equal((await borrower.call('GET', path)).status, 403);
  assert.equal((await owner.call('POST', path, { body: 'hello' })).status, 403, 'no chat before approval');
  await owner.call('PATCH', `/requests/${rq.id}/approve`, {});

  assert.equal((await borrower.call('POST', path, { body: 'Can we meet at 5pm?' })).status, 201);
  assert.equal((await owner.call('POST', path, { body: 'Yes, library gate.' })).status, 201);
  const list = (await owner.call('GET', path)).data;
  assert.deepEqual(list.messages.map((m) => m.body), ['Can we meet at 5pm?', 'Yes, library gate.']);
  assert.deepEqual(list.messages.map((m) => m.mine), [false, true]);
  assert.ok(!JSON.stringify(list).includes('@example.test'), 'no contact details in messages');

  for (const c of [stranger, admin]) {
    assert.equal((await c.call('GET', path)).status, 404);
    assert.equal((await c.call('POST', path, { body: 'let me in' })).status, 404);
  }
  assert.equal((await client().call('GET', path)).status, 401);
  assert.equal((await stranger.call('GET', `/requests/${'a'.repeat(24)}/messages`)).status, 404);

  // A participant of a DIFFERENT transaction cannot read this one by changing the ID.
  const o2 = await signup(), b2 = await signup();
  await approvedLoan(o2, b2);
  assert.equal((await b2.call('GET', path)).status, 404);
  assert.equal((await b2.call('POST', path, { body: 'wrong chat' })).status, 404);
});

test('chat: validation, unsafe content stays inert text, no edit or delete', async () => {
  const owner = await signup(), borrower = await signup();
  const { request } = await approvedLoan(owner, borrower);
  const path = `/requests/${request.id}/messages`;
  for (const bad of ['', '   ', '\n\t', 'x'.repeat(1001), null, 5, { $gt: '' }]) assert.equal((await owner.call('POST', path, { body: bad })).status, 400, JSON.stringify(bad));
  assert.equal((await owner.call('POST', path, { body: 'x'.repeat(1000) })).status, 201);
  const xss = '<img src=x onerror=alert(1)><script>alert(2)</script>';
  const sent = await borrower.call('POST', path, { body: xss });
  assert.equal(sent.data.message.body, xss, 'stored verbatim; the interface escapes it when drawing');
  assert.match(sent.headers.get('content-type'), /application\/json/);
  const stripped = await borrower.call('POST', path, { body: 'a\u0000b\u0007c' });
  assert.equal(stripped.data.message.body, 'abc', 'control characters removed');

  const mid = sent.data.message.id;
  for (const [m, p] of [['PATCH', `${path}/${mid}`], ['DELETE', `${path}/${mid}`], ['PUT', `${path}/${mid}`], ['DELETE', path], ['PATCH', path]]) {
    assert.equal((await borrower.call(m, p, { body: 'edited' })).status, 404, `${m} ${p}`);
  }
  assert.equal((await ctx.M.Message.findById(mid)).body, xss);
});

test('chat: private from public APIs, merged notifications that never carry the text, read-only after return', async () => {
  const owner = await signup(), borrower = await signup();
  const { item, request } = await approvedLoan(owner, borrower);
  const path = `/requests/${request.id}/messages`;
  const secret = 'my-secret-pickup-plan-123';
  await borrower.call('POST', path, { body: secret });
  await borrower.call('POST', path, { body: `${secret} second` });

  const pub = JSON.stringify((await client().call('GET', `/items/${item.id}`)).data) + JSON.stringify((await client().call('GET', '/items')).data);
  const dash = JSON.stringify((await owner.call('GET', '/requests?as=owner')).data);
  assert.ok(!pub.includes(secret) && !dash.includes(secret), 'message text appears in no public or dashboard payload');

  const notes = (await owner.call('GET', '/notifications')).data.notifications.filter((n) => n.type === 'chat_message');
  assert.equal(notes.length, 1, 'repeated messages merge into one notification');
  assert.equal(notes[0].count, 2);
  assert.ok(!notes[0].text.includes(secret));
  const before = (await owner.call('GET', '/notifications/unread-count')).data.unread;
  await owner.call('GET', path); // opening the conversation clears its notification
  assert.equal((await owner.call('GET', '/notifications/unread-count')).data.unread, before - 1);

  await handOver(owner, borrower, request.id);
  await owner.call('PATCH', `/requests/${request.id}/return`);
  assert.equal((await owner.call('GET', path)).data.messages.length, 2, 'history stays readable');
  assert.equal((await owner.call('POST', path, { body: 'one more thing' })).status, 409, 'but no new messages after the return');
  const kept = await ctx.M.Message.findOne({ request: request.id });
  assert.ok(kept.retainUntil.getTime() > Date.now() + 80 * 86400000, 'a 90 day deletion date is set');
});

test('chat: a request cancelled before approval never opens; suspended users are cut off', async () => {
  const owner = await signup(), borrower = await signup(), admin = await makeAdmin();
  const item = await listItem(owner);
  const rq = await requestItem(borrower, item.id);
  await borrower.call('PATCH', `/requests/${rq.id}/cancel`);
  assert.equal((await owner.call('GET', `/requests/${rq.id}/messages`)).status, 403);

  const { request } = await approvedLoan(owner, borrower);
  await admin.call('PATCH', `/admin/users/${borrower.user.id}`, { status: 'suspended' });
  assert.equal((await borrower.call('GET', `/requests/${request.id}/messages`)).status, 401);
  assert.equal((await borrower.call('POST', `/requests/${request.id}/messages`, { body: 'hi' })).status, 401);
});

/* ============ FEATURE 4: wishlist ============ */

test('wishlist: private, duplicate-free, validated, and handles removed items', async () => {
  const owner = await signup(), a = await signup(), b = await signup(), admin = await makeAdmin();
  const item = await listItem(owner);
  assert.equal((await client().call('GET', '/wishlist')).status, 401);
  assert.equal((await a.call('POST', '/wishlist', { itemId: item.id })).status, 201);
  assert.equal((await a.call('POST', '/wishlist', { itemId: item.id })).status, 201, 'saving twice is harmless');
  assert.equal(await ctx.M.WishlistEntry.countDocuments({ user: a.user.id, item: item.id }), 1, 'one row only');
  assert.equal((await a.call('GET', '/wishlist')).data.items.length, 1);
  assert.equal((await b.call('GET', '/wishlist')).data.items.length, 0, 'another user sees nothing of it');
  assert.deepEqual((await a.call('GET', '/wishlist/ids')).data.ids, [item.id]);

  assert.equal((await owner.call('POST', '/wishlist', { itemId: item.id })).status, 400, 'own item');
  assert.equal((await a.call('POST', '/wishlist', { itemId: 'nope' })).status, 400);
  assert.equal((await a.call('POST', '/wishlist', { itemId: { $ne: null } })).status, 400);
  assert.equal((await a.call('POST', '/wishlist', { itemId: 'f'.repeat(24) })).status, 404);
  assert.equal((await a.call('DELETE', '/wishlist/not-an-id')).status, 400);

  await b.call('POST', '/wishlist', { itemId: item.id });
  await b.call('DELETE', `/wishlist/${item.id}`);
  assert.equal((await a.call('GET', '/wishlist')).data.items.length, 1, "someone else's removal does not touch mine");

  await admin.call('PATCH', `/admin/items/${item.id}/moderation`, { removed: true, reason: 'Test removal' });
  assert.equal((await a.call('GET', '/wishlist')).data.items.length, 0, 'moderator-removed items are hidden');
  assert.equal((await b.call('POST', '/wishlist', { itemId: item.id })).status, 404, 'and cannot be saved');
  await admin.call('PATCH', `/admin/items/${item.id}/moderation`, { removed: false });
  assert.equal((await a.call('GET', '/wishlist')).data.items.length, 1, 'restored items reappear');
  await owner.call('DELETE', `/items/${item.id}`);
  assert.equal(await ctx.M.WishlistEntry.countDocuments({ item: item.id }), 0, 'deleted items leave no orphan entries');
});

/* ============ FEATURE 5: wanted items ============ */

const post = (extra = {}) => ({ title: `Need a drawing board ${Math.random().toString(36).slice(2, 8)}`, category: 'other', description: 'A3 drawing board for a design assignment this week.', ...extra });

test('wanted: ownership, validation, mass assignment, privacy', async () => {
  const author = await signup(), other = await signup(), admin = await makeAdmin();
  assert.equal((await client().call('GET', '/wanted')).status, 401);
  const body = post({ details: 'Any size works', neededBy: plusDays(5) });
  const made = await author.call('POST', '/wanted', { ...body, author: other.user.id, removedByAdmin: true, status: 'fulfilled' });
  assert.equal(made.status, 201, JSON.stringify(made.data));
  const id = made.data.post.id;
  const row = await ctx.M.WantedPost.findById(id);
  assert.equal(String(row.author), author.user.id);
  assert.equal(row.removedByAdmin, false); assert.equal(row.status, 'active');
  assert.equal(row.campus, 'Test Campus', 'campus defaults to the author’s');

  assert.equal((await author.call('POST', '/wanted', body)).status, 409, 'same title twice');
  for (const bad of [{ title: 'ab' }, { description: 'short' }, { category: 'weapons' }, { title: 'x'.repeat(101) }, { description: 'x'.repeat(1001) }, { details: 'x'.repeat(501) }, { neededBy: '2027-02-29' }, { title: { $ne: 1 } }]) {
    assert.equal((await author.call('POST', '/wanted', post(bad))).status, 400, JSON.stringify(bad).slice(0, 40));
  }
  const xss = post({ title: '<script>alert(1)</script> board', description: '"><img src=x onerror=alert(1)> needed urgently' });
  assert.equal((await author.call('POST', '/wanted', xss)).data.post.title, xss.title, 'stored as inert text');

  assert.equal((await other.call('PATCH', `/wanted/${id}`, { title: 'Stolen title' })).status, 404);
  assert.equal((await other.call('DELETE', `/wanted/${id}`)).status, 404);
  assert.equal((await other.call('GET', `/wanted/${id}/responses`)).status, 404);
  assert.equal((await author.call('PATCH', `/wanted/${id}`, { title: 'New drawing board title', removedByAdmin: false, author: other.user.id })).status, 200);
  assert.equal(String((await ctx.M.WantedPost.findById(id)).author), author.user.id);

  const listing = JSON.stringify((await other.call('GET', '/wanted')).data);
  assert.ok(!listing.includes('@example.test') && !listing.includes(author.user.id), 'no email or account id leaks through wanted APIs');
  assert.ok((await other.call('GET', '/wanted?q=new drawing')).data.posts.some((p) => p.id === id));
  assert.equal((await other.call('GET', '/wanted?q=.*')).data.posts.length, 0, 'regex characters are literal');
  assert.equal((await other.call('GET', '/wanted/bad-id')).status, 400);

  assert.equal((await other.call('PATCH', `/admin/wanted/${id}/moderation`, { removed: true, reason: 'x' })).status, 403);
  assert.equal((await admin.call('PATCH', `/admin/wanted/${id}/moderation`, { removed: true })).status, 400, 'a reason is required');
  assert.equal((await admin.call('PATCH', `/admin/wanted/${id}/moderation`, { removed: true, reason: 'Inappropriate' })).status, 200);
  assert.equal((await other.call('GET', `/wanted/${id}`)).status, 404, 'removed posts are not public');
  assert.ok(!(await other.call('GET', '/wanted')).data.posts.some((p) => p.id === id));
  assert.equal((await author.call('PATCH', `/wanted/${id}`, { title: 'Try to edit again' })).status, 403, 'authors cannot undo a moderator removal');
  assert.ok(await ctx.M.AuditLog.exists({ action: 'wanted.remove', targetId: id }));
  assert.equal((await author.call('PATCH', `/wanted/${made.data.post.id}`, {})).status, 403);
});

test('wanted: responses follow normal BorrowBox rules and notify without private data', async () => {
  const author = await signup(), helper = await signup(), other = await signup();
  const p = (await author.call('POST', '/wanted', post())).data.post;
  const item = await listItem(helper);
  const otherItem = await listItem(other);

  assert.equal((await author.call('POST', `/wanted/${p.id}/responses`, { message: 'mine' })).status, 400, 'not your own post');
  assert.equal((await helper.call('POST', `/wanted/${p.id}/responses`, {})).status, 400, 'something is required');
  assert.equal((await helper.call('POST', `/wanted/${p.id}/responses`, { itemId: otherItem.id })).status, 400, "cannot attach someone else's item");
  assert.equal((await helper.call('POST', `/wanted/${p.id}/responses`, { itemId: item.id, message: 'I have one you can borrow.' })).status, 201);
  assert.equal((await helper.call('POST', `/wanted/${p.id}/responses`, { message: 'again' })).status, 409, 'one response each');
  assert.equal((await other.call('POST', `/wanted/${'e'.repeat(24)}/responses`, { message: 'hi' })).status, 404);

  const list = (await author.call('GET', `/wanted/${p.id}/responses`)).data.responses;
  assert.equal(list.length, 1);
  assert.equal(list[0].item.id, item.id);
  assert.ok(!JSON.stringify(list).includes('@example.test'), 'responders stay private beyond name and campus');
  assert.ok((await types(author)).has('wanted_response'));

  // The author still has to use the standard request flow: nothing was granted by responding.
  assert.equal(await ctx.M.BorrowRequest.countDocuments({ item: item.id }), 0);
  assert.equal((await author.call('POST', '/requests', { itemId: item.id, days: 2 })).status, 201);
});

/* ============ FEATURE 6: pickup points ============ */

test('pickup points: admin-only, validated, never invented, consistent in transactions', async () => {
  const admin = await makeAdmin(), user = await signup(), borrower = await signup();
  assert.equal((await client().call('GET', '/pickup-points')).data.points.filter((p) => p.name.startsWith('Seeded')).length, 0, 'nothing is bundled');
  assert.equal((await user.call('POST', '/admin/pickup-points', { name: 'Fake gate', campus: 'Test Campus' })).status, 403);
  assert.equal((await client().call('POST', '/pickup-points', { name: 'Fake gate', campus: 'Test Campus' })).status, 404, 'no public create route');

  for (const bad of [{ latitude: 91, longitude: 10 }, { latitude: 10, longitude: 181 }, { latitude: 10 }, { longitude: 10 }, { latitude: 'abc', longitude: 1 }, { name: 'x' }]) {
    assert.equal((await admin.call('POST', '/admin/pickup-points', { name: 'Gate A', campus: 'Test Campus', ...bad })).status, 400, JSON.stringify(bad));
  }
  const unmapped = await admin.call('POST', '/admin/pickup-points', { name: 'Library gate', campus: 'Test Campus', description: 'Main library entrance' });
  assert.equal(unmapped.status, 201);
  assert.equal(unmapped.data.point.mapped, false, 'listed but flagged as needing coordinates');
  const mapped = await admin.call('POST', '/admin/pickup-points', { name: 'Admin block', campus: 'Test Campus', latitude: 12.5, longitude: 77.5 });
  assert.equal(mapped.data.point.mapped, true);
  const cleared = await admin.call('PATCH', `/admin/pickup-points/${mapped.data.point.id}`, { latitude: null, longitude: null });
  assert.equal(cleared.data.point.mapped, false);
  assert.equal(cleared.data.point.latitude, null, 'clearing coordinates does not turn them into 0,0');
  assert.equal((await admin.call('POST', '/admin/pickup-points', { name: 'Library gate', campus: 'Test Campus' })).status, 409, 'no duplicates');

  const pointId = unmapped.data.point.id;
  const item = await listItem(user, { pickupLocation: undefined, pickupPointId: pointId });
  assert.equal(item.pickupPointId, pointId);
  assert.equal(item.pickupLocation, 'Library gate');
  assert.equal((await user.call('POST', '/items', itemForm({ pickupLocation: undefined, pickupPointId: 'f'.repeat(24) }), true)).status, 400, 'unknown point');
  assert.equal((await user.call('POST', '/items', itemForm({ pickupLocation: undefined, pickupPointId: 'zzz' }), true)).status, 400);

  const rq = await requestItem(borrower, item.id);
  assert.equal(rq.pickup.name, 'Library gate', 'the transaction records the agreed point');
  assert.equal((await borrower.call('POST', '/requests', { itemId: item.id, days: 1, pickupPointId: 'f'.repeat(24) })).status, 400);

  const del = await admin.call('DELETE', `/admin/pickup-points/${pointId}`);
  assert.equal(del.data.deactivated, true, 'a point in use is deactivated, not deleted');
  assert.equal((await borrower.call('GET', `/requests/${rq.id}`)).data.request.pickup.name, 'Library gate', 'existing transactions are unchanged');
  assert.ok(!(await client().call('GET', '/pickup-points')).data.points.some((p) => p.id === pointId));
  assert.equal((await user.call('POST', '/items', itemForm({ pickupLocation: undefined, pickupPointId: pointId }), true)).status, 400);
  assert.ok(await ctx.M.AuditLog.exists({ action: 'pickup.deactivate' }));
});

/* ============ FEATURE 8: availability calendar ============ */

test('calendar: owner-only, strict validation, overlap rules', async () => {
  const owner = await signup(), other = await signup();
  const item = await listItem(owner);
  const path = `/items/${item.id}/availability`;
  const add = (c, start, end, note) => c.call('POST', path, { start, end, note });

  assert.equal((await client().call('POST', path, { start: plusDays(5), end: plusDays(6) })).status, 401);
  assert.equal((await add(other, plusDays(5), plusDays(6))).status, 403);
  for (const [s, e] of [['2027-02-29', '2027-03-02'], [plusDays(5), '2027-13-01'], ['garbage', 'x'], [plusDays(6), plusDays(5)], [plusDays(-1), plusDays(2)], [plusDays(5), plusDays(500)], [todayUTC(), plusDays(400)]]) {
    assert.equal((await add(owner, s, e)).status, 400, `${s} ${e}`);
  }
  assert.equal((await owner.call('POST', path, { start: { $gt: '' }, end: plusDays(3) })).status, 400);
  assert.equal((await add(owner, plusDays(10), plusDays(12), 'Exam week')).status, 201);
  assert.equal((await add(owner, plusDays(12), plusDays(14))).status, 409, 'shares one day');
  assert.equal((await add(owner, plusDays(9), plusDays(10))).status, 409);
  assert.equal((await add(owner, plusDays(11), plusDays(11))).status, 409, 'inside an existing range');
  assert.equal((await add(owner, plusDays(13), plusDays(14))).status, 201, 'adjacent is fine');

  const pub = (await client().call('GET', path)).data;
  assert.equal(pub.unavailable.length, 2);
  assert.ok(pub.unavailable.every((r) => r.note === undefined), 'owner notes are private');
  assert.equal((await owner.call('GET', path)).data.unavailable.find((r) => r.start === plusDays(10)).note, 'Exam week');

  const rangeId = pub.unavailable[0].id;
  assert.equal((await other.call('DELETE', `${path}/${rangeId}`)).status, 403);
  assert.equal((await owner.call('DELETE', `${path}/not-an-id`)).status, 400);
  assert.equal((await owner.call('DELETE', `${path}/${rangeId}`)).status, 200);
  assert.equal((await owner.call('DELETE', `${path}/${rangeId}`)).status, 404);
});

test('calendar: simultaneous overlapping additions keep exactly one', async () => {
  const owner = await signup();
  const item = await listItem(owner);
  const rs = await Promise.all([1, 2, 3, 4, 5].map((i) => owner.call('POST', `/items/${item.id}/availability`, { start: plusDays(20 + i), end: plusDays(30) })));
  assert.equal(rs.filter((r) => r.status === 201).length, 1);
  assert.equal((await ctx.M.Item.findById(item.id)).unavailableRanges.length, 1);
});

test('calendar: requests are checked on the server and approved loans are protected', async () => {
  const owner = await signup(), borrower = await signup(), second = await signup();
  const item = await listItem(owner);
  await owner.call('POST', `/items/${item.id}/availability`, { start: plusDays(10), end: plusDays(12) });
  const ask = (c, extra) => c.call('POST', '/requests', { itemId: item.id, days: 3, ...extra });

  assert.equal((await ask(borrower, { startDate: plusDays(10) })).status, 409, 'starts inside the blocked range');
  assert.equal((await ask(borrower, { startDate: plusDays(8) })).status, 409, 'runs into the blocked range');
  assert.equal((await ask(borrower, { startDate: plusDays(-1) })).status, 400, 'past date');
  assert.equal((await ask(borrower, { startDate: '2027-02-29' })).status, 400);
  assert.equal((await ask(borrower, { startDate: 'tomorrow' })).status, 400);
  assert.equal((await ask(borrower, { startDate: plusDays(200) })).status, 400, 'too far ahead');
  const ok = await ask(borrower, { startDate: plusDays(20) });
  assert.equal(ok.status, 201);
  assert.equal(ok.data.request.requestedEnd, plusDays(22));

  // A second borrower asks for dates that will later be blocked, while still pending.
  const pending = await ask(second, { startDate: plusDays(40) });
  assert.equal((await owner.call('POST', `/items/${item.id}/availability`, { start: plusDays(41), end: plusDays(41) })).status, 201, 'pending requests do not stop the owner');
  assert.ok((await types(second)).has('availability_changed'), 'the borrower is told');
  assert.equal((await owner.call('PATCH', `/requests/${pending.data.request.id}/approve`, {})).status, 409, 'but it can no longer be approved');

  // Approved dates cannot be taken away.
  assert.equal((await owner.call('PATCH', `/requests/${ok.data.request.id}/approve`, {})).status, 200);
  assert.equal((await owner.call('POST', `/items/${item.id}/availability`, { start: plusDays(22), end: plusDays(25) })).status, 409);
  assert.equal((await owner.call('POST', `/items/${item.id}/availability`, { start: plusDays(23), end: plusDays(25) })).status, 201);

  // Active loans cannot be disturbed either.
  const o2 = await signup(), b2 = await signup();
  const loan = await approvedLoan(o2, b2);
  await handOver(o2, b2, loan.request.id);
  assert.equal((await o2.call('POST', `/items/${loan.item.id}/availability`, { start: todayUTC(), end: plusDays(1) })).status, 409);
});

/* ============ FEATURE 9: history ============ */

test('history: own records only, server-recorded lateness, no edits', async () => {
  const owner = await signup(), borrower = await signup(), stranger = await signup(), admin = await makeAdmin();
  await completedLoan(owner, borrower);
  const late = await approvedLoan(owner, borrower);
  await handOver(owner, borrower, late.request.id);
  await ctx.M.BorrowRequest.updateOne({ _id: late.request.id }, { dueDate: new Date(Date.now() - 36 * 3600 * 1000) });
  const done = await owner.call('PATCH', `/requests/${late.request.id}/return`, { returnedLate: false, lateByDays: 0, returnedAt: '2000-01-01' });
  assert.equal(done.data.request.returnedLate, true, 'client-supplied values are ignored');
  assert.equal(done.data.request.lateByDays, 2);

  const mine = (await borrower.call('GET', '/history?as=borrowed')).data;
  assert.equal(mine.records.length, 2);
  assert.equal(mine.records.filter((r) => r.returnedLate).length, 1);
  assert.equal((await owner.call('GET', '/history?as=lent')).data.records.length, 2);
  assert.equal((await owner.call('GET', '/history?as=borrowed')).data.records.length, 0, 'lending is not borrowing');
  assert.equal((await stranger.call('GET', '/history?as=borrowed')).data.records.length, 0);
  assert.ok(!JSON.stringify(mine).includes('@example.test'));

  const s = (await borrower.call('GET', '/history/summary')).data.summary;
  assert.deepEqual([s.borrowed.completed, s.borrowed.onTime, s.borrowed.late], [2, 1, 1]);
  assert.equal((await owner.call('GET', '/history/summary')).data.summary.lent.returnedLate, 1);
  assert.equal((await client().call('GET', '/history')).status, 401);
  assert.equal((await owner.call('GET', '/history?as=everyone')).status, 400);
  assert.equal((await owner.call('GET', '/history?page=-1')).status, 400);

  const id = late.request.id;
  for (const c of [owner, borrower]) for (const p of ['return', 'approve', 'decline', 'cancel']) assert.equal((await c.call('PATCH', `/requests/${id}/${p}`, {})).status === 200, false, p);
  for (const [m, p] of [['PATCH', `/history/${id}`], ['DELETE', `/history/${id}`], ['PATCH', `/admin/requests/${id}`], ['PUT', `/requests/${id}`], ['DELETE', `/requests/${id}`]]) {
    assert.equal((await admin.call(m, p, { returnedLate: false })).status, 404, `${m} ${p}`);
  }
  assert.equal((await ctx.M.BorrowRequest.findById(id)).returnedLate, true);
});

/* ============ FEATURE 7: impact ============ */

test('impact: anonymous, aggregate, counts only valid completed borrowings', async () => {
  const get = async () => (await client().call('GET', '/impact')).data.impact;
  const before = await get();
  const owner = await signup(), borrower = await signup();

  await approvedLoan(owner, borrower, { itemExtra: { category: 'kitchen' } }); // approved only
  const pendingItem = await listItem(owner); await requestItem(borrower, pendingItem.id); // pending only
  const cancelled = await approvedLoan(owner, borrower); await borrower.call('PATCH', `/requests/${cancelled.request.id}/cancel`);
  const unchanged = await get();
  assert.equal(unchanged.completedBorrowings, before.completedBorrowings, 'unfinished requests are never counted');

  const kitchenBefore = before.byCategory.find((c) => c.category === 'kitchen')?.count ?? 0;
  const loan = await completedLoan(owner, borrower, { itemExtra: { category: 'kitchen' } });
  const after = await get();
  assert.equal(after.completedBorrowings, before.completedBorrowings + 1);
  assert.equal(after.uniqueItemsShared, before.uniqueItemsShared + 1);
  assert.equal(after.studentsParticipating, before.studentsParticipating + 2);
  assert.equal(after.byCategory.find((c) => c.category === 'kitchen').count, kitchenBefore + 1);
  assert.equal(after.byMonth.length, 12);
  assert.equal(after.byMonth.reduce((n, m) => n + m.count, 0) - before.byMonth.reduce((n, m) => n + m.count, 0), 1);
  assert.ok(after.methodology.length >= 5 && after.methodology.some((m) => /carbon/i.test(m)), 'definitions are published, and no carbon figure is claimed');

  // The same item borrowed again counts as one more borrowing but not as another unique item.
  const again = await requestItem(borrower, loan.item.id);
  await owner.call('PATCH', `/requests/${again.id}/approve`, {});
  await handOver(owner, borrower, again.id); await owner.call('PATCH', `/requests/${again.id}/return`);
  const third = await get();
  assert.equal(third.completedBorrowings, after.completedBorrowings + 1);
  assert.equal(third.uniqueItemsShared, after.uniqueItemsShared, 'no double counting of items');
  assert.equal(third.studentsParticipating, after.studentsParticipating, 'no double counting of people');

  const text = JSON.stringify(third);
  assert.ok(!text.includes('@') && !/Student Number/.test(text) && !text.includes(owner.user.id), 'no personal data');
  assert.equal((await client().call('GET', '/impact?completed=99999')).data.impact.completedBorrowings, third.completedBorrowings, 'query input cannot change results');
});

/* ============ FEATURE 10: notifications ============ */

test('notifications: generated by real events, private, and free of secrets', async () => {
  const owner = await signup(), borrower = await signup(), stranger = await signup();
  const item = await listItem(owner);
  const rq = await requestItem(borrower, item.id);
  assert.ok((await types(owner)).has('request_received'));
  await owner.call('PATCH', `/requests/${rq.id}/approve`, {});
  assert.ok((await types(borrower)).has('request_approved'));
  const code = (await borrower.call('POST', `/requests/${rq.id}/handover-code`)).data.code;
  await owner.call('POST', `/requests/${rq.id}/handover/verify`, { code });
  await borrower.call('POST', `/requests/${rq.id}/return-request`);
  await owner.call('PATCH', `/requests/${rq.id}/return`);
  assert.deepEqual([...await types(owner)].filter((t) => ['request_received', 'handover_code_generated', 'return_requested'].includes(t)).sort(), ['handover_code_generated', 'request_received', 'return_requested']);
  assert.deepEqual([...await types(borrower)].filter((t) => ['request_approved', 'handover_completed', 'return_completed'].includes(t)).sort(), ['handover_completed', 'request_approved', 'return_completed']);
  for (const c of [owner, borrower]) {
    const all = JSON.stringify((await c.call('GET', '/notifications')).data);
    assert.ok(!all.includes(`"${code}"`) && !new RegExp(`\\b${code}\\b`).test(all), 'the handover code appears in no notification');
    assert.ok(!all.includes('@example.test'));
  }
  assert.equal(((await stranger.call('GET', '/notifications')).data.notifications).length, 0);

  const item2 = await listItem(owner);
  const r2 = await requestItem(borrower, item2.id);
  await owner.call('PATCH', `/requests/${r2.id}/decline`, {});
  assert.ok((await types(borrower)).has('request_declined'));
  const loan = await approvedLoan(owner, borrower);
  await borrower.call('PATCH', `/requests/${loan.request.id}/cancel`);
  assert.ok((await types(owner)).has('request_cancelled'));
});

test('notifications: read state, counts, isolation, and no way to forge them', async () => {
  const owner = await signup(), borrower = await signup(), stranger = await signup();
  const item = await listItem(owner);
  await requestItem(borrower, item.id);
  const first = (await owner.call('GET', '/notifications')).data;
  assert.equal(first.unread, 1);
  assert.equal((await owner.call('GET', '/notifications/unread-count')).data.unread, 1);
  const nid = first.notifications[0].id;

  assert.equal((await stranger.call('PATCH', `/notifications/${nid}/read`)).status, 404);
  assert.equal((await stranger.call('DELETE', `/notifications/${nid}`)).status, 404);
  assert.equal((await owner.call('PATCH', '/notifications/not-an-id/read')).status, 400);
  assert.equal((await client().call('GET', '/notifications')).status, 401);
  assert.equal((await owner.call('GET', '/notifications/unread-count')).data.unread, 1, 'a stranger changed nothing');

  assert.equal((await owner.call('PATCH', `/notifications/${nid}/read`)).status, 200);
  assert.equal((await owner.call('GET', '/notifications/unread-count')).data.unread, 0);
  assert.equal((await owner.call('GET', '/notifications?unread=true')).data.notifications.length, 0);
  assert.equal((await owner.call('GET', '/notifications')).data.notifications.length, 1, 'history is kept');

  for (const [m, p] of [['POST', '/notifications'], ['PUT', '/notifications']]) {
    assert.equal((await borrower.call(m, p, { recipient: owner.user.id, text: 'You won a prize', type: 'request_received' })).status, 404, `${m} ${p}`);
  }
  assert.equal((await borrower.call('POST', '/admin/notifications', { text: 'x' })).status, 403, 'and admin routes stay closed');
  assert.equal((await owner.call('DELETE', '/notifications')).data.deleted, 1, 'read notifications can be cleared');
  assert.equal((await owner.call('GET', '/notifications')).data.notifications.length, 0);

  await requestItem(borrower, await listItem(owner).then((i) => i.id));
  assert.equal((await owner.call('PATCH', '/notifications/read-all')).data.unread, 0);
});

test('notifications: a suspended account loses access', async () => {
  const admin = await makeAdmin(), u = await signup();
  await admin.call('PATCH', `/admin/users/${u.user.id}`, { status: 'suspended' });
  assert.equal((await u.call('GET', '/notifications')).status, 401);
  assert.equal((await u.call('GET', '/wishlist')).status, 401);
  assert.equal((await u.call('GET', '/wanted')).status, 401);
  assert.equal((await u.call('GET', '/history')).status, 401);
});

/* ============ cross-feature: account deletion and moderation ============ */

test('account deletion removes private data but keeps the other student’s completed history', async () => {
  const leaver = await signup(), friend = await signup();
  const friendItem = await listItem(friend);
  await leaver.call('POST', '/wishlist', { itemId: friendItem.id });
  const wanted = await leaver.call('POST', '/wanted', post());
  const loan = await approvedLoan(leaver, friend);
  await friend.call('POST', `/requests/${loan.request.id}/messages`, { body: 'see you at the gate' });
  await handOver(leaver, friend, loan.request.id);

  assert.equal((await leaver.call('DELETE', '/auth/me', { password: PASS })).status, 409, 'blocked while a loan is active');
  await leaver.call('PATCH', `/requests/${loan.request.id}/return`);
  assert.equal((await leaver.call('DELETE', '/auth/me', { password: 'Wrong-Password-9' })).status, 400);
  assert.equal((await leaver.call('DELETE', '/auth/me', { password: PASS })).status, 200);

  assert.equal(await ctx.M.User.countDocuments({ _id: leaver.user.id }), 0);
  assert.equal(await ctx.M.WishlistEntry.countDocuments({ user: leaver.user.id }), 0);
  assert.equal(await ctx.M.WantedPost.countDocuments({ author: leaver.user.id }), 0);
  assert.equal(await ctx.M.Notification.countDocuments({ recipient: leaver.user.id }), 0);
  assert.equal(await ctx.M.Message.countDocuments({ request: loan.request.id }), 0, 'chat is deleted');
  assert.equal(await ctx.M.Item.countDocuments({ owner: leaver.user.id }), 0);
  assert.equal(await ctx.M.Session.countDocuments({ user: leaver.user.id }), 0);
  assert.equal((await client().call('POST', '/auth/login', { email: leaver.email, password: PASS })).status, 401);
  assert.ok(wanted.data.post.id);

  const hist = (await friend.call('GET', '/history?as=borrowed')).data.records.find((r) => r.id === loan.request.id);
  assert.ok(hist, 'the completed loan stays in the borrower’s history');
  assert.equal(hist.otherParty, 'Deleted user');
  assert.equal(hist.item.title, 'Scientific calculator', 'item title preserved from the snapshot');
  assert.equal((await friend.call('GET', `/requests/${loan.request.id}`)).status, 200);
});

test('moderator removal cascades: pending requests declined, owner and borrowers notified, listing hidden', async () => {
  const admin = await makeAdmin(), owner = await signup(), borrower = await signup();
  const item = await listItem(owner);
  const rq = await requestItem(borrower, item.id);
  assert.equal((await owner.call('PATCH', `/admin/items/${item.id}/moderation`, { removed: true, reason: 'x' })).status, 403);
  assert.equal((await admin.call('PATCH', `/admin/items/${item.id}/moderation`, { removed: true, reason: 'Breaks the rules' })).status, 200);
  assert.equal((await client().call('GET', `/items/${item.id}`)).status, 404);
  assert.equal((await borrower.call('GET', `/requests/${rq.id}`)).data.request.status, 'declined');
  assert.ok((await types(owner)).has('item_removed'));
  assert.ok((await types(borrower)).has('request_declined'));
  assert.equal((await borrower.call('POST', '/requests', { itemId: item.id, days: 1 })).status, 404);
  assert.equal((await borrower.call('POST', '/reports', { itemId: item.id, reason: 'spam' })).status, 404);
});
