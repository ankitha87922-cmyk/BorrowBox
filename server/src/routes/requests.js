import { Router } from 'express';
import { z } from 'zod';
import Item from '../models/Item.js';
import PickupPoint from '../models/PickupPoint.js';
import BorrowRequest from '../models/BorrowRequest.js';
import Message, { retentionDeadline } from '../models/Message.js';
import { REQUEST_STATUSES } from '../models/constants.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { objectIdParams } from '../middleware/params.js';
import { limits } from '../middleware/rateLimits.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError } from '../utils/AppError.js';
import { env } from '../config/env.js';
import { generateOtp, hashOtp, otpMatches, OTP_TTL_MS, OTP_MAX_ATTEMPTS, OTP_MAX_GENERATIONS_PER_HOUR } from '../utils/otp.js';
import { addDays, isValidDateOnly, rangesOverlap, todayIn } from '../utils/dates.js';
import { notify, shortTitle } from '../services/notify.js';
import messagesRouter from './messages.js';

const router = Router();
router.use(requireAuth);
objectIdParams(router, 'id');

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MAX_ADVANCE_DAYS = 60;
const OBJECT_ID = /^[a-f\d]{24}$/i;

const asPerson = (u) => {
  if (u === null || u === undefined) return { id: null, name: 'Deleted user', campus: '', deleted: true };
  if (u.name === undefined) return { id: u };
  // Email is deliberately not included. Participants coordinate through the private chat instead.
  return { id: u._id, name: u.name, campus: u.campus };
};

// Everything the client may see about a request. Whitelisted field by field: handover hashes never appear here.
export function serializeRequest(doc, viewerId) {
  const r = doc.toObject();
  const now = Date.now();
  const otp = r.handoverOtp || {};
  const codeActive = Boolean(otp.generatedAt && !otp.usedAt && otp.expiresAt && new Date(otp.expiresAt).getTime() > now && (otp.attempts || 0) < OTP_MAX_ATTEMPTS);
  const ownerId = r.owner?._id ?? r.owner;
  const isOwner = ownerId && String(ownerId) === String(viewerId);
  return {
    id: r._id,
    item: r.item && r.item.title !== undefined
      ? { id: r.item._id, title: r.item.title, status: r.item.status, image: r.item.images?.[0]?.url || null }
      : { id: r.item?._id ?? null, title: r.itemSnapshot?.title ?? 'Deleted item', status: 'deleted', image: null },
    owner: asPerson(r.owner),
    borrower: asPerson(r.borrower),
    role: isOwner ? 'owner' : 'borrower',
    days: r.days, message: r.message, status: r.status, responseNote: r.responseNote,
    requestedStart: r.requestedStart, requestedEnd: r.requestedEnd,
    pickup: r.pickup?.name ? { id: r.pickup.point ?? null, name: r.pickup.name } : null,
    handoverCode: { active: codeActive, expiresAt: codeActive ? otp.expiresAt : null },
    returnRequestedAt: r.returnRequestedAt,
    approvedAt: r.approvedAt, startedAt: r.startedAt, dueDate: r.dueDate, returnedAt: r.returnedAt,
    isOverdue: r.status === 'borrowed' && Boolean(r.dueDate) && new Date(r.dueDate).getTime() < now,
    returnedLate: r.status === 'returned' ? Boolean(r.returnedLate) : false,
    lateByDays: r.status === 'returned' ? r.lateByDays ?? 0 : undefined,
    chat: {
      available: Boolean(r.approvedAt) && ['approved', 'borrowed', 'returned', 'cancelled'].includes(r.status),
      canSend: ['approved', 'borrowed'].includes(r.status),
    },
    createdAt: r.createdAt,
  };
}

const populateAll = (query) => query
  .populate('item', 'title status images')
  .populate('owner', 'name campus')
  .populate('borrower', 'name campus');

const createSchema = z.object({
  itemId: z.string().regex(OBJECT_ID, 'Invalid item.'),
  days: z.coerce.number().int().min(1, 'Choose at least 1 day.').max(30),
  message: z.string().trim().max(300, 'Message must be 300 characters or fewer.').optional().default(''),
  startDate: z.string().optional(),
  pickupPointId: z.string().regex(OBJECT_ID, 'Invalid pickup point.').optional(),
});
const noteSchema = z.object({ note: z.string().trim().max(300).optional().default('') });
const listSchema = z.object({ as: z.enum(['borrower', 'owner']).default('borrower'), status: z.enum(REQUEST_STATUSES).optional() });
const codeSchema = z.object({ code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code.') });

// Non-participants get a 404, so request IDs cannot be probed for existence.
async function loadRequest(req, party) {
  const request = await BorrowRequest.findById(req.params.id);
  const uid = String(req.user._id);
  if (!request || (String(request.owner) !== uid && String(request.borrower) !== uid)) throw new AppError('Request not found.', 404);
  if (party && String(request[party]) !== uid) throw new AppError(`Only the item ${party} can do this.`, 403);
  return request;
}

async function respond(res, requestId, viewerId, statusCode = 200) {
  const populated = await populateAll(BorrowRequest.findById(requestId));
  if (!populated) throw new AppError('Request not found.', 404);
  res.status(statusCode).json({ success: true, request: serializeRequest(populated, viewerId) });
}

const conflictsWithCalendar = (item, start, end) =>
  (item?.unavailableRanges || []).some((r) => rangesOverlap(start, end, r.start, r.end));

// Messages are kept for a fixed period after the transaction ends, then removed by MongoDB (see models/Message.js).
const scheduleChatExpiry = (requestId) => Message.updateMany({ request: requestId, retainUntil: { $exists: false } }, { $set: { retainUntil: retentionDeadline() } });

router.get('/', validate(listSchema, 'query'), asyncHandler(async (req, res) => {
  const filter = { [req.query.as]: req.user._id };
  if (req.query.status) filter.status = req.query.status;
  const requests = await populateAll(BorrowRequest.find(filter).sort({ createdAt: -1 }).limit(100));
  res.json({ success: true, requests: requests.map((r) => serializeRequest(r, req.user._id)) });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  await loadRequest(req);
  await respond(res, req.params.id, req.user._id);
}));

router.post('/', limits.borrowRequest, validate(createSchema), asyncHandler(async (req, res) => {
  const item = await Item.findById(req.body.itemId);
  if (!item || item.removedByAdmin) throw new AppError('Item not found.', 404);
  if (String(item.owner) === String(req.user._id)) throw new AppError('You cannot borrow your own item.', 400);
  if (item.status !== 'available') throw new AppError('This item is not available to request right now.', 409);
  if (req.body.days > item.maxLoanDays) throw new AppError(`The owner allows at most ${item.maxLoanDays} days for this item.`, 400);

  const today = todayIn(env.appTimeZone);
  const start = req.body.startDate ?? today;
  if (!isValidDateOnly(start)) throw new AppError('Choose a valid start date.', 400);
  if (start < today) throw new AppError('The start date cannot be in the past.', 400);
  if (start > addDays(today, MAX_ADVANCE_DAYS)) throw new AppError(`You can request an item up to ${MAX_ADVANCE_DAYS} days ahead.`, 400);
  const end = addDays(start, req.body.days - 1);
  if (conflictsWithCalendar(item, start, end)) throw new AppError('The owner is not lending this item on some of those dates. Check the availability calendar.', 409);

  // Pickup point: the borrower may pick any active official point, otherwise the item's own point is used.
  let pickup = { name: item.pickupLocation };
  const pointId = req.body.pickupPointId || item.pickupPoint;
  if (pointId) {
    const point = await PickupPoint.findOne({ _id: pointId, active: true });
    if (req.body.pickupPointId && !point) throw new AppError('That pickup point is not available.', 400);
    if (point) pickup = { point: point._id, name: point.name };
  }

  if (await BorrowRequest.exists({ item: item._id, borrower: req.user._id, status: 'pending' })) {
    throw new AppError('You already have a pending request for this item.', 409);
  }
  let request;
  try {
    request = await BorrowRequest.create({ item: item._id, owner: item.owner, borrower: req.user._id, days: req.body.days, message: req.body.message, requestedStart: start, requestedEnd: end, pickup, itemSnapshot: { title: item.title, category: item.category } });
  } catch (error) {
    if (error.code === 11000) throw new AppError('You already have a pending request for this item.', 409);
    throw error;
  }
  await notify(item.owner, 'request_received', { text: `${req.user.name} asked to borrow "${shortTitle(item.title)}".`, request: request._id, item: item._id });
  await respond(res, request._id, req.user._id, 201);
}));

router.patch('/:id/approve', validate(noteSchema), asyncHandler(async (req, res) => {
  const request = await loadRequest(req, 'owner');
  if (request.status !== 'pending') throw new AppError('Only pending requests can be approved.', 409);
  const item = await Item.findById(request.item);
  if (!item) throw new AppError('This item no longer exists.', 404);
  if (conflictsWithCalendar(item, request.requestedStart, request.requestedEnd)) {
    throw new AppError('Your availability calendar blocks some of the requested dates. Decline this request or change the calendar first.', 409);
  }

  // Reserve the item atomically: only one request can ever win.
  const reserved = await Item.findOneAndUpdate({ _id: request.item, status: 'available', removedByAdmin: false }, { $set: { status: 'reserved' } }, { new: true });
  if (!reserved) throw new AppError('This item is no longer available.', 409);

  const approved = await BorrowRequest.findOneAndUpdate(
    { _id: request._id, owner: req.user._id, status: 'pending' },
    { $set: { status: 'approved', approvedAt: new Date(), responseNote: req.body.note } },
    { new: true }
  );
  if (!approved) {
    if (await BorrowRequest.exists({ _id: request._id, status: 'pending' })) await Item.updateOne({ _id: request.item, status: 'reserved' }, { $set: { status: 'available' } });
    throw new AppError('This request has already been handled.', 409);
  }

  // Second look at the calendar: closes the race where the owner blocked these dates while this approval was running.
  const fresh = await Item.findById(request.item).select('unavailableRanges');
  if (conflictsWithCalendar(fresh, request.requestedStart, request.requestedEnd)) {
    await BorrowRequest.updateOne({ _id: request._id, status: 'approved' }, { $set: { status: 'pending' }, $unset: { approvedAt: 1 } });
    await Item.updateOne({ _id: request.item, status: 'reserved' }, { $set: { status: 'available' } });
    throw new AppError('Your availability calendar changed while approving. Please review the dates and try again.', 409);
  }

  const losers = await BorrowRequest.find({ item: request.item, status: 'pending', _id: { $ne: request._id } }).select('borrower');
  await BorrowRequest.updateMany({ _id: { $in: losers.map((l) => l._id) }, status: 'pending' }, { $set: { status: 'declined', responseNote: 'The owner approved another request for this item.' } });
  await Promise.all(losers.map((l) => notify(l.borrower, 'request_declined', { text: `Your request for "${shortTitle(item.title)}" was declined because the owner approved another request.`, request: l._id, item: item._id })));
  await notify(request.borrower, 'request_approved', { text: `${req.user.name} approved your request for "${shortTitle(item.title)}". You can now chat and arrange the handover.`, request: request._id, item: item._id });
  await respond(res, request._id, req.user._id);
}));

router.patch('/:id/decline', validate(noteSchema), asyncHandler(async (req, res) => {
  const request = await loadRequest(req, 'owner');
  const declined = await BorrowRequest.findOneAndUpdate({ _id: request._id, owner: req.user._id, status: 'pending' }, { $set: { status: 'declined', responseNote: req.body.note } }, { new: true }).populate('item', 'title');
  if (!declined) throw new AppError('Only pending requests can be declined.', 409);
  await notify(request.borrower, 'request_declined', { text: `Your request for "${shortTitle(declined.item?.title ?? 'an item')}" was declined.`, request: request._id, item: request.item });
  await respond(res, request._id, req.user._id);
}));

router.patch('/:id/cancel', asyncHandler(async (req, res) => {
  const request = await loadRequest(req, 'borrower');
  const cancelled = await BorrowRequest.findOneAndUpdate(
    { _id: request._id, borrower: req.user._id, status: { $in: ['pending', 'approved'] } },
    { $set: { status: 'cancelled' }, $unset: { 'handoverOtp.hash': 1 } },
    { new: false } // returns the document as it was, so we know which state was cancelled
  ).populate('item', 'title');
  if (!cancelled) throw new AppError('This request can no longer be cancelled.', 409);
  if (cancelled.status === 'approved') {
    await Item.updateOne({ _id: request.item, status: 'reserved' }, { $set: { status: 'available' } });
    await scheduleChatExpiry(request._id);
  }
  await notify(request.owner, 'request_cancelled', { text: `${req.user.name} cancelled the request for "${shortTitle(cancelled.item?.title ?? 'an item')}".`, request: request._id, item: request.item });
  await respond(res, request._id, req.user._id);
}));

// Step 1 of handover: the BORROWER generates a code and shows it to the owner in person.
// The plain code is returned once, in this response, to the borrower only. Only a keyed hash is stored.
router.post('/:id/handover-code', limits.otpGenerate, asyncHandler(async (req, res) => {
  const request = await loadRequest(req, 'borrower');
  if (request.status !== 'approved') throw new AppError('A handover code can only be created for an approved request.', 409);

  const code = generateOtp();
  const now = new Date();
  const hourAgo = new Date(now.getTime() - HOUR_MS);
  const newCode = { 'handoverOtp.hash': hashOtp(code, String(request._id), env.otpSecret), 'handoverOtp.expiresAt': new Date(now.getTime() + OTP_TTL_MS), 'handoverOtp.generatedAt': now, 'handoverOtp.attempts': 0 };
  const base = { _id: request._id, borrower: req.user._id, status: 'approved' };

  // At most five codes per hour for one request. Both branches are single atomic updates, so parallel calls cannot bypass the cap.
  // Writing a new hash replaces (and so invalidates) any earlier code.
  let updated = await BorrowRequest.findOneAndUpdate(
    { ...base, 'handoverOtp.generationWindowStart': { $gt: hourAgo }, 'handoverOtp.generationCount': { $lt: OTP_MAX_GENERATIONS_PER_HOUR } },
    { $set: newCode, $inc: { 'handoverOtp.generationCount': 1 }, $unset: { 'handoverOtp.usedAt': 1 } }, { new: true });
  if (!updated) {
    updated = await BorrowRequest.findOneAndUpdate(
      { ...base, $or: [{ 'handoverOtp.generationWindowStart': { $lte: hourAgo } }, { 'handoverOtp.generationWindowStart': { $exists: false } }] },
      { $set: { ...newCode, 'handoverOtp.generationWindowStart': now, 'handoverOtp.generationCount': 1 }, $unset: { 'handoverOtp.usedAt': 1 } }, { new: true });
  }
  if (!updated) {
    if (await BorrowRequest.exists(base)) throw new AppError('You have created too many codes for this request. Please wait an hour and try again.', 429);
    throw new AppError('A handover code can only be created for an approved request.', 409);
  }
  await notify(request.owner, 'handover_code_generated', { text: 'The borrower has created a handover code. Ask them for it when you meet.', request: request._id, item: request.item });
  res.status(201).json({ success: true, code, expiresAt: updated.handoverOtp.expiresAt });
}));

// Step 2 of handover: the OWNER enters the code. This is the ONLY way a request becomes "borrowed".
router.post('/:id/handover/verify', limits.otpVerify, validate(codeSchema), asyncHandler(async (req, res) => {
  const request = await loadRequest(req, 'owner');
  const now = new Date();

  // Count the attempt BEFORE comparing. Parallel guesses therefore cannot exceed the attempt limit.
  const attempt = await BorrowRequest.findOneAndUpdate(
    { _id: request._id, owner: req.user._id, status: 'approved', 'handoverOtp.usedAt': null, 'handoverOtp.expiresAt': { $gt: now }, 'handoverOtp.attempts': { $lt: OTP_MAX_ATTEMPTS } },
    { $inc: { 'handoverOtp.attempts': 1 } }, { new: true }
  ).select('+handoverOtp.hash');
  if (!attempt || !attempt.handoverOtp?.hash) {
    if (request.status !== 'approved') throw new AppError('This request is not waiting for a handover.', 409);
    throw new AppError('There is no valid code. Ask the borrower to create a new one.', 409);
  }
  if (!otpMatches(req.body.code, String(request._id), env.otpSecret, attempt.handoverOtp.hash)) {
    const left = OTP_MAX_ATTEMPTS - attempt.handoverOtp.attempts;
    throw new AppError(left > 0 ? `That code is not correct. ${left} ${left === 1 ? 'attempt' : 'attempts'} left.` : 'That code is not correct, and no attempts are left. Ask the borrower to create a new one.', 400);
  }

  const dueDate = new Date(now.getTime() + request.days * DAY_MS);
  // Verify and transition in one atomic step. Clearing the hash makes the code single-use, even for simultaneous submissions.
  const handedOver = await BorrowRequest.findOneAndUpdate(
    { _id: request._id, owner: req.user._id, status: 'approved', 'handoverOtp.hash': attempt.handoverOtp.hash, 'handoverOtp.usedAt': null },
    { $set: { status: 'borrowed', startedAt: now, dueDate, 'handoverOtp.usedAt': now }, $unset: { 'handoverOtp.hash': 1 } }, { new: true });
  if (!handedOver) throw new AppError('This code has already been used.', 409);

  const itemUpdate = await Item.updateOne({ _id: request.item, status: 'reserved', removedByAdmin: false }, { $set: { status: 'borrowed' } });
  if (itemUpdate.modifiedCount !== 1) {
    await BorrowRequest.updateOne({ _id: request._id, status: 'borrowed' }, { $set: { status: 'approved' }, $unset: { startedAt: 1, dueDate: 1, 'handoverOtp.usedAt': 1 } });
    throw new AppError('The item could not be handed over. Please ask the borrower for a new code.', 409);
  }
  const item = await Item.findById(request.item).select('title');
  await notify(request.borrower, 'handover_completed', { text: `Handover confirmed for "${shortTitle(item?.title ?? 'an item')}". It is due back ${dueDate.toLocaleDateString('en-GB')}.`, request: request._id, item: request.item });
  await respond(res, request._id, req.user._id);
}));

// The borrower tells the owner the item is ready to come back. Informational: only the owner can complete the return.
router.post('/:id/return-request', asyncHandler(async (req, res) => {
  const request = await loadRequest(req, 'borrower');
  const marked = await BorrowRequest.findOneAndUpdate({ _id: request._id, borrower: req.user._id, status: 'borrowed', returnRequestedAt: null }, { $set: { returnRequestedAt: new Date() } }, { new: true });
  if (!marked) {
    if (request.status !== 'borrowed') throw new AppError('Only items on loan can be returned.', 409);
  } else {
    const item = await Item.findById(request.item).select('title');
    await notify(request.owner, 'return_requested', { text: `${req.user.name} is ready to return "${shortTitle(item?.title ?? 'an item')}".`, request: request._id, item: request.item });
  }
  await respond(res, request._id, req.user._id);
}));

router.patch('/:id/return', asyncHandler(async (req, res) => {
  const request = await loadRequest(req, 'owner');
  const returnedAt = new Date(); // server time only; the client cannot influence it
  const lateMs = request.dueDate ? returnedAt.getTime() - new Date(request.dueDate).getTime() : 0;
  const returned = await BorrowRequest.findOneAndUpdate(
    { _id: request._id, owner: req.user._id, status: 'borrowed' },
    { $set: { status: 'returned', returnedAt, returnedLate: lateMs > 0, lateByDays: lateMs > 0 ? Math.ceil(lateMs / DAY_MS) : 0 } }, { new: true });
  if (!returned) throw new AppError('Only items on loan can be marked as returned.', 409);

  const itemUpdate = await Item.updateOne({ _id: request.item, status: 'borrowed' }, { $set: { status: 'available' } });
  if (itemUpdate.modifiedCount !== 1 && (await Item.exists({ _id: request.item }))) {
    await BorrowRequest.updateOne({ _id: request._id, status: 'returned' }, { $set: { status: 'borrowed' }, $unset: { returnedAt: 1, returnedLate: 1, lateByDays: 1 } });
    throw new AppError('The item could not be marked as returned. Please try again.', 409);
  }
  await scheduleChatExpiry(request._id);
  const item = await Item.findById(request.item).select('title');
  await notify(request.borrower, 'return_completed', { text: `${req.user.name} confirmed the return of "${shortTitle(item?.title ?? 'an item')}". Thank you.`, request: request._id, item: request.item });
  await respond(res, request._id, req.user._id);
}));

router.use('/:id/messages', messagesRouter);

export default router;
