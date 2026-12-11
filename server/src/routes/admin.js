import { Router } from 'express';
import { z } from 'zod';
import User from '../models/User.js';
import Item from '../models/Item.js';
import BorrowRequest from '../models/BorrowRequest.js';
import Report from '../models/Report.js';
import PickupPoint from '../models/PickupPoint.js';
import WantedPost from '../models/WantedPost.js';
import WantedResponse from '../models/WantedResponse.js';
import AuditLog from '../models/AuditLog.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { objectIdParams } from '../middleware/params.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError } from '../utils/AppError.js';
import { escapeRegex } from '../utils/escapeRegex.js';
import { revokeAllSessions } from '../utils/tokens.js';
import { audit } from '../services/audit.js';
import { notify, shortTitle } from '../services/notify.js';
import { serializeItem } from './items.js';
import { serializePoint } from './pickupPoints.js';

// Authorization is enforced here, on the server, for every route below. Hiding the admin link in the UI is not relied upon.
// Admins can NOT read private chat messages or handover codes through any endpoint (see SECURITY_AUDIT.md).
const router = Router();
router.use(requireAuth, requireAdmin);
objectIdParams(router, 'id');

const PAGE = 20;
const pageSchema = z.object({
  q: z.string().trim().max(60).optional(),
  page: z.coerce.number().int().min(1).default(1),
  status: z.string().trim().max(20).optional(),
});
const pages = (total) => Math.max(1, Math.ceil(total / PAGE));

router.get('/stats', asyncHandler(async (_req, res) => {
  const now = new Date();
  const [users, suspended, items, availableItems, removedItems, pending, borrowed, returned, overdue, openReports, wantedActive, pickupPoints] = await Promise.all([
    User.countDocuments(), User.countDocuments({ status: 'suspended' }),
    Item.countDocuments(), Item.countDocuments({ status: 'available', removedByAdmin: false }), Item.countDocuments({ removedByAdmin: true }),
    BorrowRequest.countDocuments({ status: 'pending' }), BorrowRequest.countDocuments({ status: 'borrowed' }), BorrowRequest.countDocuments({ status: 'returned' }),
    BorrowRequest.countDocuments({ status: 'borrowed', dueDate: { $lt: now } }), Report.countDocuments({ status: 'open' }),
    WantedPost.countDocuments({ status: 'active', removedByAdmin: false }), PickupPoint.countDocuments({ active: true }),
  ]);
  res.json({ success: true, stats: { users, suspended, items, availableItems, removedItems, pending, borrowed, returned, overdue, openReports, wantedActive, pickupPoints } });
}));

/* ---------- users ---------- */
router.get('/users', validate(pageSchema, 'query'), asyncHandler(async (req, res) => {
  const { q, page } = req.query;
  const filter = q ? { $or: [{ name: new RegExp(escapeRegex(q), 'i') }, { email: new RegExp(escapeRegex(q), 'i') }] } : {};
  const [users, total] = await Promise.all([User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * PAGE).limit(PAGE), User.countDocuments(filter)]);
  res.json({ success: true, users: users.map((u) => u.toPublicJSON()), page, pages: pages(total), total });
}));

const userUpdate = z.object({ status: z.enum(['active', 'suspended']).optional(), role: z.enum(['user', 'admin']).optional() })
  .refine((d) => d.status !== undefined || d.role !== undefined, { error: 'Provide a status or role to update.' });

router.patch('/users/:id', validate(userUpdate), asyncHandler(async (req, res) => {
  if (String(req.params.id) === String(req.user._id)) throw new AppError('You cannot change your own role or status.', 400);
  const user = await User.findById(req.params.id);
  if (!user) throw new AppError('User not found.', 404);
  const { status, role } = req.body;
  const losesAdmin = user.role === 'admin' && user.status === 'active' && (role === 'user' || status === 'suspended');
  if (losesAdmin && (await User.countDocuments({ role: 'admin', status: 'active', _id: { $ne: user._id } })) < 1) {
    throw new AppError('There must always be at least one active administrator.', 409);
  }
  const changed = (status !== undefined && status !== user.status) || (role !== undefined && role !== user.role);
  const before = `${user.role}/${user.status}`;
  if (status !== undefined) user.status = status;
  if (role !== undefined) user.role = role;
  if (changed) {
    user.tokenVersion += 1; // every existing access token for this account stops working at once
    await user.save();
    await revokeAllSessions(user._id);
    await audit(req.user, 'user.update', 'User', user._id, `${before} -> ${user.role}/${user.status}`);
  }
  res.json({ success: true, user: user.toPublicJSON() });
}));

/* ---------- items ---------- */
router.get('/items', validate(pageSchema, 'query'), asyncHandler(async (req, res) => {
  const { q, page, status } = req.query;
  const filter = {};
  if (q) filter.title = new RegExp(escapeRegex(q), 'i');
  if (status === 'removed') filter.removedByAdmin = true;
  const [items, total] = await Promise.all([
    Item.find(filter).sort({ createdAt: -1 }).skip((page - 1) * PAGE).limit(PAGE).populate('owner', 'name campus'),
    Item.countDocuments(filter),
  ]);
  res.json({ success: true, items: items.map(serializeItem), page, pages: pages(total), total });
}));

const moderationSchema = z.object({ removed: z.boolean(), reason: z.string().trim().max(300).optional().default('') });
router.patch('/items/:id/moderation', validate(moderationSchema), asyncHandler(async (req, res) => {
  const item = await Item.findById(req.params.id);
  if (!item) throw new AppError('Item not found.', 404);
  if (req.body.removed && !req.body.reason) throw new AppError('Enter a reason for removing this item.', 400);
  const wasRemoved = item.removedByAdmin;
  item.removedByAdmin = req.body.removed;
  item.removalReason = req.body.removed ? req.body.reason : undefined;
  await item.save();
  if (req.body.removed) {
    const pending = await BorrowRequest.find({ item: item._id, status: 'pending' }).select('borrower');
    await BorrowRequest.updateMany({ _id: { $in: pending.map((p) => p._id) } }, { $set: { status: 'declined', responseNote: 'This listing was removed by a moderator.' } });
    await Promise.all(pending.map((p) => notify(p.borrower, 'request_declined', { text: `Your request for "${shortTitle(item.title)}" was declined because the listing was removed.`, request: p._id, item: item._id })));
    if (!wasRemoved) await notify(item.owner, 'item_removed', { text: `A moderator removed your listing "${shortTitle(item.title)}". Open your dashboard to see the reason.`, item: item._id });
  }
  await audit(req.user, req.body.removed ? 'item.remove' : 'item.restore', 'Item', item._id, req.body.reason);
  await item.populate('owner', 'name campus');
  res.json({ success: true, item: serializeItem(item) });
}));

/* ---------- reports ---------- */
router.get('/reports', validate(pageSchema, 'query'), asyncHandler(async (req, res) => {
  const { page, status } = req.query;
  const filter = { status: status === 'resolved' ? 'resolved' : 'open' };
  const [reports, total] = await Promise.all([
    Report.find(filter).sort({ createdAt: -1 }).skip((page - 1) * PAGE).limit(PAGE).populate('item', 'title removedByAdmin').populate('reporter', 'name email'),
    Report.countDocuments(filter),
  ]);
  res.json({
    success: true, page, pages: pages(total), total,
    reports: reports.map((r) => ({
      id: r._id, reason: r.reason, details: r.details, status: r.status, resolutionNote: r.resolutionNote, createdAt: r.createdAt,
      item: r.item ? { id: r.item._id, title: r.item.title, removedByAdmin: r.item.removedByAdmin } : null,
      reporter: r.reporter ? { name: r.reporter.name, email: r.reporter.email } : null,
    })),
  });
}));

router.patch('/reports/:id/resolve', validate(z.object({ note: z.string().trim().max(300).optional().default('') })), asyncHandler(async (req, res) => {
  const report = await Report.findOneAndUpdate({ _id: req.params.id, status: 'open' }, { $set: { status: 'resolved', resolutionNote: req.body.note, resolvedBy: req.user._id, resolvedAt: new Date() } }, { new: true });
  if (!report) throw new AppError('Open report not found.', 404);
  await audit(req.user, 'report.resolve', 'Report', report._id, req.body.note);
  res.json({ success: true });
}));

/* ---------- pickup points (admin-only create, edit, deactivate) ---------- */
// JSON numbers only (no coercion): coercion would turn null or '' into 0, which is a real place on the map.
const coord = (min, max, label) => z.union([z.null(), z.number({ error: `${label} must be a number.` }).min(min, `${label} must be between ${min} and ${max}.`).max(max, `${label} must be between ${min} and ${max}.`)]).optional();
const pointFields = {
  name: z.string().trim().min(2, 'Enter a name.').max(80),
  campus: z.string().trim().min(2, 'Enter a campus.').max(100),
  description: z.string().trim().max(300).optional().default(''),
  latitude: coord(-90, 90, 'Latitude'),
  longitude: coord(-180, 180, 'Longitude'),
  active: z.boolean().optional(),
};
const bothOrNeither = (d) => (d.latitude == null) === (d.longitude == null);
const coordError = { path: ['latitude'], error: 'Provide both latitude and longitude, or leave both empty.' };

router.get('/pickup-points', asyncHandler(async (_req, res) => {
  const points = await PickupPoint.find().sort({ campus: 1, name: 1 }).limit(300);
  res.json({ success: true, points: points.map(serializePoint) });
}));

router.post('/pickup-points', validate(z.object(pointFields).refine(bothOrNeither, coordError)), asyncHandler(async (req, res) => {
  const { latitude, longitude, ...rest } = req.body;
  const point = await PickupPoint.create({ ...rest, ...(latitude != null ? { latitude, longitude } : {}), createdBy: req.user._id });
  await audit(req.user, 'pickup.create', 'PickupPoint', point._id, point.name);
  res.status(201).json({ success: true, point: serializePoint(point) });
}));

router.patch('/pickup-points/:id', validate(z.object(pointFields).partial().refine((d) => !('latitude' in d || 'longitude' in d) || bothOrNeither(d), coordError)), asyncHandler(async (req, res) => {
  const point = await PickupPoint.findById(req.params.id);
  if (!point) throw new AppError('Pickup point not found.', 404);
  for (const k of ['name', 'campus', 'description', 'active']) if (req.body[k] !== undefined) point[k] = req.body[k];
  if ('latitude' in req.body) { point.latitude = req.body.latitude ?? undefined; point.longitude = req.body.longitude ?? undefined; }
  await point.save();
  await audit(req.user, 'pickup.update', 'PickupPoint', point._id, point.name);
  res.json({ success: true, point: serializePoint(point) });
}));

router.delete('/pickup-points/:id', asyncHandler(async (req, res) => {
  const point = await PickupPoint.findById(req.params.id);
  if (!point) throw new AppError('Pickup point not found.', 404);
  // Points used by listings or transactions are only deactivated, so existing records stay consistent.
  if (await Item.exists({ pickupPoint: point._id }) || await BorrowRequest.exists({ 'pickup.point': point._id })) {
    point.active = false;
    await point.save();
    await audit(req.user, 'pickup.deactivate', 'PickupPoint', point._id, point.name);
    return res.json({ success: true, deactivated: true });
  }
  await point.deleteOne();
  await audit(req.user, 'pickup.delete', 'PickupPoint', point._id, point.name);
  res.json({ success: true, deleted: true });
}));

/* ---------- wanted-item moderation ---------- */
router.get('/wanted', validate(pageSchema, 'query'), asyncHandler(async (req, res) => {
  const { q, page, status } = req.query;
  const filter = {};
  if (q) filter.title = new RegExp(escapeRegex(q), 'i');
  if (status === 'removed') filter.removedByAdmin = true;
  const [posts, total] = await Promise.all([WantedPost.find(filter).sort({ createdAt: -1 }).skip((page - 1) * PAGE).limit(PAGE).populate('author', 'name campus'), WantedPost.countDocuments(filter)]);
  res.json({
    success: true, page, pages: pages(total), total,
    posts: posts.map((p) => ({ id: p._id, title: p.title, category: p.category, description: p.description, status: p.status, removedByAdmin: p.removedByAdmin, removalReason: p.removalReason ?? '', author: { name: p.author?.name ?? 'Deleted user', campus: p.author?.campus ?? '' }, createdAt: p.createdAt })),
  });
}));

router.patch('/wanted/:id/moderation', validate(moderationSchema), asyncHandler(async (req, res) => {
  const post = await WantedPost.findById(req.params.id);
  if (!post) throw new AppError('Post not found.', 404);
  if (req.body.removed && !req.body.reason) throw new AppError('Enter a reason for removing this post.', 400);
  post.removedByAdmin = req.body.removed;
  post.removalReason = req.body.removed ? req.body.reason : undefined;
  await post.save();
  if (req.body.removed) await WantedResponse.deleteMany({ post: post._id });
  await audit(req.user, req.body.removed ? 'wanted.remove' : 'wanted.restore', 'WantedPost', post._id, req.body.reason);
  res.json({ success: true });
}));

/* ---------- audit trail (read only) ---------- */
router.get('/audit', validate(pageSchema, 'query'), asyncHandler(async (req, res) => {
  const [rows, total] = await Promise.all([AuditLog.find().sort({ createdAt: -1 }).skip((req.query.page - 1) * PAGE).limit(PAGE).populate('actor', 'name'), AuditLog.countDocuments()]);
  res.json({ success: true, page: req.query.page, pages: pages(total), total, entries: rows.map((e) => ({ id: e._id, action: e.action, targetType: e.targetType, targetId: e.targetId, summary: e.summary, actor: e.actor?.name ?? 'Deleted user', createdAt: e.createdAt })) });
}));

export default router;
