import { Router } from 'express';
import { z } from 'zod';
import BorrowRequest from '../models/BorrowRequest.js';
import Message from '../models/Message.js';
import Notification from '../models/Notification.js';
import Item from '../models/Item.js';
import { validate } from '../middleware/validate.js';
import { limits } from '../middleware/rateLimits.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError } from '../utils/AppError.js';
import { notify, shortTitle } from '../services/notify.js';

// Mounted under /api/requests/:id/messages, after requireAuth. There are intentionally NO edit or delete routes.
const router = Router({ mergeParams: true });
const MAX_MESSAGES_PER_REQUEST = 500;

const sendSchema = z.object({
  body: z.string()
    // Control characters (except tab and newline) are dropped; HTML is NOT altered here, it is escaped when rendered.
    .transform((v) => v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim())
    .pipe(z.string().min(1, 'Write a message first.').max(1000, 'Messages can be at most 1000 characters.')),
});
const listSchema = z.object({ after: z.string().regex(/^[a-f\d]{24}$/i).optional() });

// Only the owner and borrower of THIS request, and only once it has been approved. Admins get no special access.
async function loadChat(req) {
  const request = await BorrowRequest.findById(req.params.id);
  const uid = String(req.user._id);
  if (!request || (String(request.owner) !== uid && String(request.borrower) !== uid)) throw new AppError('Request not found.', 404);
  if (!request.approvedAt || !['approved', 'borrowed', 'returned', 'cancelled'].includes(request.status)) {
    throw new AppError('Chat opens once the owner approves the request.', 403);
  }
  return { request, canSend: ['approved', 'borrowed'].includes(request.status), other: uid === String(request.owner) ? request.borrower : request.owner };
}

const shape = (m, uid) => ({ id: m._id, body: m.body, createdAt: m.createdAt, mine: String(m.sender?._id ?? m.sender) === uid, sender: { id: m.sender?._id ?? null, name: m.sender?.name ?? 'Deleted user' } });

router.get('/', validate(listSchema, 'query'), asyncHandler(async (req, res) => {
  const { request, canSend } = await loadChat(req);
  const filter = { request: request._id };
  if (req.query.after) filter._id = { $gt: req.query.after };
  const rows = await Message.find(filter).sort({ _id: req.query.after ? 1 : -1 }).limit(100).populate('sender', 'name');
  const messages = (req.query.after ? rows : rows.reverse()).map((m) => shape(m, String(req.user._id)));
  // Reading the conversation clears its chat notification.
  await Notification.updateMany({ recipient: req.user._id, request: request._id, type: 'chat_message', unread: true }, { $set: { unread: false, readAt: new Date() }, $unset: { dedupeKey: 1 } });
  res.json({ success: true, canSend, messages });
}));

router.post('/', limits.messageSend, validate(sendSchema), asyncHandler(async (req, res) => {
  const { request, canSend, other } = await loadChat(req);
  if (!canSend) throw new AppError('This conversation is closed. You can still read it until it is removed.', 409);
  if ((await Message.countDocuments({ request: request._id })) >= MAX_MESSAGES_PER_REQUEST) {
    throw new AppError('This conversation has reached its message limit.', 429);
  }
  const message = await Message.create({ request: request._id, sender: req.user._id, body: req.body.body });
  const item = await Item.findById(request.item).select('title');
  // The notification says who wrote, never what was written.
  await notify(other, 'chat_message', { text: `New message from ${req.user.name} about "${shortTitle(item?.title ?? 'an item')}".`, request: request._id, item: request.item, dedupeKey: `chat:${request._id}` });
  await message.populate('sender', 'name');
  res.status(201).json({ success: true, message: shape(message, String(req.user._id)) });
}));

export default router;
