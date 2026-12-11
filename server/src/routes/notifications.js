import { Router } from 'express';
import { z } from 'zod';
import Notification from '../models/Notification.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { objectIdParams } from '../middleware/params.js';
import { limits } from '../middleware/rateLimits.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError } from '../utils/AppError.js';

// Every query is scoped to the signed-in user, so another user's notification can never be read, changed, or deleted.
// There is no "create" route: notifications come only from trusted server code (services/notify.js).
const router = Router();
router.use(requireAuth, limits.notifications);
objectIdParams(router, 'id');

const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  unread: z.enum(['true', 'false']).optional(),
});
const PAGE = 20;

const shape = (n) => ({ id: n._id, type: n.type, text: n.text, unread: n.unread, count: n.count, request: n.request ?? null, item: n.item ?? null, wanted: n.wanted ?? null, createdAt: n.lastAt ?? n.createdAt });

router.get('/', validate(listSchema, 'query'), asyncHandler(async (req, res) => {
  const filter = { recipient: req.user._id };
  if (req.query.unread === 'true') filter.unread = true;
  const [rows, total, unread] = await Promise.all([
    Notification.find(filter).sort({ lastAt: -1, _id: -1 }).skip((req.query.page - 1) * PAGE).limit(PAGE),
    Notification.countDocuments(filter),
    Notification.countDocuments({ recipient: req.user._id, unread: true }),
  ]);
  res.json({ success: true, notifications: rows.map(shape), unread, page: req.query.page, pages: Math.max(1, Math.ceil(total / PAGE)), total });
}));

router.get('/unread-count', asyncHandler(async (req, res) => {
  res.json({ success: true, unread: await Notification.countDocuments({ recipient: req.user._id, unread: true }) });
}));

router.patch('/read-all', asyncHandler(async (req, res) => {
  await Notification.updateMany({ recipient: req.user._id, unread: true }, { $set: { unread: false, readAt: new Date() }, $unset: { dedupeKey: 1 } });
  res.json({ success: true, unread: 0 });
}));

router.patch('/:id/read', asyncHandler(async (req, res) => {
  const n = await Notification.findOneAndUpdate({ _id: req.params.id, recipient: req.user._id }, { $set: { unread: false, readAt: new Date() }, $unset: { dedupeKey: 1 } }, { new: true });
  if (!n) throw new AppError('Notification not found.', 404);
  res.json({ success: true, notification: shape(n) });
}));

// Clear all notifications that have already been read.
router.delete('/', asyncHandler(async (req, res) => {
  const r = await Notification.deleteMany({ recipient: req.user._id, unread: false });
  res.json({ success: true, deleted: r.deletedCount });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const r = await Notification.deleteOne({ _id: req.params.id, recipient: req.user._id });
  if (!r.deletedCount) throw new AppError('Notification not found.', 404);
  res.json({ success: true });
}));

export default router;
