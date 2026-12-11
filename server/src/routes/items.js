import { Router } from 'express';
import { z } from 'zod';
import Item from '../models/Item.js';
import PickupPoint from '../models/PickupPoint.js';
import BorrowRequest from '../models/BorrowRequest.js';
import Report from '../models/Report.js';
import WishlistEntry from '../models/WishlistEntry.js';
import WantedResponse from '../models/WantedResponse.js';
import Message from '../models/Message.js';
import Notification from '../models/Notification.js';
import { CATEGORIES, CONDITIONS, MAX_IMAGES, MAX_UNAVAILABLE_RANGES } from '../models/constants.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { uploadImages } from '../middleware/upload.js';
import { objectIdParams } from '../middleware/params.js';
import { limits } from '../middleware/rateLimits.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError } from '../utils/AppError.js';
import { escapeRegex } from '../utils/escapeRegex.js';
import { saveImage, deleteImage } from '../utils/imageStorage.js';
import { addDays, daysInclusive, isValidDateOnly, rangesOverlap, todayIn } from '../utils/dates.js';
import { env } from '../config/env.js';
import { notify, shortTitle } from '../services/notify.js';
import { verifyAccess, ACCESS_COOKIE } from '../utils/tokens.js';

const router = Router();
objectIdParams(router, 'id', 'imageId', 'rangeId');

export function serializeItem(item) {
  const o = item.toObject ? item.toObject() : item;
  const owner = o.owner && o.owner._id ? { id: o.owner._id, name: o.owner.name, campus: o.owner.campus } : { id: o.owner };
  return {
    id: o._id, title: o.title, description: o.description, category: o.category, condition: o.condition,
    campus: o.campus, pickupLocation: o.pickupLocation, pickupPointId: o.pickupPoint?._id ?? o.pickupPoint ?? null,
    maxLoanDays: o.maxLoanDays, status: o.status,
    removedByAdmin: o.removedByAdmin, images: o.images.map((i) => ({ id: i._id, url: i.url })),
    owner, createdAt: o.createdAt, updatedAt: o.updatedAt,
  };
}

const OBJECT_ID = /^[a-f\d]{24}$/i;
const fields = {
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(100),
  description: z.string().trim().min(10, 'Description must be at least 10 characters.').max(1500),
  category: z.enum(CATEGORIES, { error: 'Choose a category.' }),
  condition: z.enum(CONDITIONS, { error: 'Choose a condition.' }),
  pickupLocation: z.string().trim().min(2, 'Enter a pickup location.').max(120).optional(),
  pickupPointId: z.union([z.string().regex(OBJECT_ID, 'Invalid pickup point.'), z.literal('')]).optional(),
  maxLoanDays: z.coerce.number().int().min(1, 'Loan period must be at least 1 day.').max(30, 'Loan period can be at most 30 days.'),
};
const createSchema = z.object(fields).refine((d) => d.pickupLocation || d.pickupPointId, { path: ['pickupLocation'], error: 'Choose an official pickup point or enter a pickup location.' });
const updateSchema = z.object({ ...fields, status: z.enum(['available', 'unavailable']) }).partial();

const listSchema = z.object({
  q: z.string().trim().max(60).optional(),
  category: z.enum(CATEGORIES).optional(),
  condition: z.enum(CONDITIONS).optional(),
  campus: z.string().trim().max(100).optional(),
  availability: z.enum(['available', 'all']).default('all'),
  sort: z.enum(['newest', 'oldest', 'title']).default('newest'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(24).default(12),
});
const SORTS = { newest: { createdAt: -1 }, oldest: { createdAt: 1 }, title: { title: 1 } };

const rangeSchema = z.object({
  start: z.string().refine(isValidDateOnly, 'Enter a valid start date.'),
  end: z.string().refine(isValidDateOnly, 'Enter a valid end date.'),
  note: z.string().trim().max(100, 'Note must be 100 characters or fewer.').optional().default(''),
}).superRefine((d, c) => {
  if (isValidDateOnly(d.start) && isValidDateOnly(d.end)) {
    if (d.end < d.start) c.addIssue({ code: 'custom', path: ['end'], message: 'The end date cannot be before the start date.' });
    else if (daysInclusive(d.start, d.end) > 366) c.addIssue({ code: 'custom', path: ['end'], message: 'A single range can cover at most 366 days.' });
  }
});

async function loadOwnedItem(req) {
  const item = await Item.findById(req.params.id);
  if (!item || item.removedByAdmin) throw new AppError('Item not found.', 404);
  if (String(item.owner) !== String(req.user._id)) throw new AppError('You can only change your own items.', 403);
  return item;
}

async function resolvePickupPoint(id) {
  const point = await PickupPoint.findOne({ _id: id, active: true });
  if (!point) throw new AppError('That pickup point is not available.', 400);
  return point;
}

router.get('/mine', requireAuth, asyncHandler(async (req, res) => {
  const items = await Item.find({ owner: req.user._id }).sort({ createdAt: -1 }).limit(200).populate('owner', 'name campus');
  res.json({ success: true, items: items.map(serializeItem) });
}));

router.get('/', validate(listSchema, 'query'), asyncHandler(async (req, res) => {
  const { q, category, condition, campus, availability, sort, page, limit } = req.query;
  const filter = { removedByAdmin: false, status: availability === 'available' ? 'available' : { $ne: 'unavailable' } };
  if (category) filter.category = category;
  if (condition) filter.condition = condition;
  if (campus) filter.campus = new RegExp(`^${escapeRegex(campus)}$`, 'i');
  if (q) { const rx = new RegExp(escapeRegex(q), 'i'); filter.$or = [{ title: rx }, { description: rx }]; }

  const [items, total] = await Promise.all([
    Item.find(filter).sort(SORTS[sort]).skip((page - 1) * limit).limit(limit).populate('owner', 'name campus'),
    Item.countDocuments(filter),
  ]);
  res.json({ success: true, items: items.map(serializeItem), page, pages: Math.max(1, Math.ceil(total / limit)), total });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const item = await Item.findById(req.params.id).populate('owner', 'name campus');
  if (!item || item.removedByAdmin) throw new AppError('Item not found.', 404);
  res.json({ success: true, item: serializeItem(item) });
}));

// Public calendar for an item. Owner notes are visible to the owner only.
router.get('/:id/availability', asyncHandler(async (req, res) => {
  const item = await Item.findById(req.params.id).select('owner status unavailableRanges removedByAdmin maxLoanDays');
  if (!item || item.removedByAdmin) throw new AppError('Item not found.', 404);
  let viewerIsOwner = false;
  // Availability is public, but if the caller is signed in as the owner they also get their private notes.
  try {
    const token = req.cookies?.[ACCESS_COOKIE];
    if (token) viewerIsOwner = String(verifyAccess(token).sub) === String(item.owner);
  } catch { /* not signed in: treat as a public viewer */ }
  const today = todayIn(env.appTimeZone);
  const active = await BorrowRequest.findOne({ item: item._id, status: 'borrowed' }).select('dueDate');
  res.json({
    success: true,
    today,
    status: item.status,
    maxLoanDays: item.maxLoanDays,
    onLoanUntil: active?.dueDate ?? null,
    unavailable: item.unavailableRanges
        .filter((r) => r.end >= today)
        .sort((a, b) => (a.start < b.start ? -1 : 1))
        .map((r) => ({ id: r._id, start: r.start, end: r.end, ...(viewerIsOwner ? { note: r.note } : {}) })),
  });
}));

router.post('/', requireAuth, limits.itemWrite, uploadImages, validate(createSchema), asyncHandler(async (req, res) => {
  if (!req.files?.length) throw new AppError('Add at least one photo of the item.', 400);
  const data = { ...req.body };
  if (data.pickupPointId) {
    const point = await resolvePickupPoint(data.pickupPointId);
    data.pickupPoint = point._id;
    data.pickupLocation = point.name;
  }
  delete data.pickupPointId;
  const saved = [];
  try {
    for (const file of req.files) saved.push(await saveImage(file));
  } catch (error) {
    await Promise.all(saved.map((s) => deleteImage(s.publicId)));
    throw error;
  }
  const item = await Item.create({ ...data, owner: req.user._id, campus: req.user.campus, images: saved });
  await item.populate('owner', 'name campus');
  res.status(201).json({ success: true, item: serializeItem(item) });
}));

router.patch('/:id', requireAuth, limits.itemWrite, validate(updateSchema), asyncHandler(async (req, res) => {
  const item = await loadOwnedItem(req);
  if (req.body.status && !['available', 'unavailable'].includes(item.status)) {
    throw new AppError('You cannot pause an item that is reserved or on loan.', 409);
  }
  const { pickupPointId, ...rest } = req.body;
  if (pickupPointId) {
    const point = await resolvePickupPoint(pickupPointId);
    item.pickupPoint = point._id;
    rest.pickupLocation = point.name;
  } else if (pickupPointId === '') {
    item.pickupPoint = undefined;
  }
  // Explicit field list: owner, campus, removal flags and calendar can never be set through this route.
  for (const k of ['title', 'description', 'category', 'condition', 'pickupLocation', 'maxLoanDays', 'status']) {
    if (rest[k] !== undefined) item[k] = rest[k];
  }
  await item.save();
  await item.populate('owner', 'name campus');
  res.json({ success: true, item: serializeItem(item) });
}));

router.post('/:id/availability', requireAuth, limits.itemWrite, validate(rangeSchema), asyncHandler(async (req, res) => {
  const item = await loadOwnedItem(req);
  const { start, end, note } = req.body;
  const today = todayIn(env.appTimeZone);
  if (start < today) throw new AppError('The start date cannot be in the past.', 400);
  if (end > addDays(today, 366)) throw new AppError('You can block dates up to one year ahead.', 400);

  const blocking = async () => {
    const live = await BorrowRequest.find({ item: item._id, status: { $in: ['approved', 'borrowed'] } }).select('status requestedStart requestedEnd startedAt dueDate');
    return live.some((r) => {
      const s = r.status === 'borrowed' ? todayIn(env.appTimeZone, r.startedAt) : r.requestedStart;
      const e = r.status === 'borrowed' ? todayIn(env.appTimeZone, r.dueDate) : r.requestedEnd;
      return s && e && rangesOverlap(start, end, s, e);
    });
  };
  if (await blocking()) throw new AppError('Those dates overlap an approved or active borrowing, so they cannot be blocked.', 409);

  const updated = await Item.findOneAndUpdate(
      { _id: item._id, owner: req.user._id, removedByAdmin: false, unavailableRanges: { $not: { $elemMatch: { start: { $lte: end }, end: { $gte: start } } } }, [`unavailableRanges.${MAX_UNAVAILABLE_RANGES - 1}`]: { $exists: false } },
      { $push: { unavailableRanges: { start, end, note } } }, { new: true });
  if (!updated) throw new AppError(`That range overlaps one you already blocked, or you have reached the limit of ${MAX_UNAVAILABLE_RANGES} ranges.`, 409);
  const created = updated.unavailableRanges[updated.unavailableRanges.length - 1];

  if (await blocking()) {
    await Item.updateOne({ _id: item._id }, { $pull: { unavailableRanges: { _id: created._id } } });
    throw new AppError('A borrowing was approved for those dates while you were saving. Nothing was changed.', 409);
  }

  const pending = await BorrowRequest.find({ item: item._id, status: 'pending' }).select('borrower requestedStart requestedEnd');
  await Promise.all(pending.filter((r) => r.requestedStart && rangesOverlap(start, end, r.requestedStart, r.requestedEnd))
      .map((r) => notify(r.borrower, 'availability_changed', { text: `The owner blocked some dates for "${shortTitle(item.title)}". Your pending request may not be approved.`, request: r._id, item: item._id })));
  res.status(201).json({ success: true, range: { id: created._id, start, end, note } });
}));

// Updated: only delete when the requested range exists.
router.delete('/:id/availability/:rangeId', requireAuth, limits.itemWrite, asyncHandler(async (req, res) => {
  await loadOwnedItem(req);

  const r = await Item.updateOne(
      {
        _id: req.params.id,
        owner: req.user._id,
        unavailableRanges: {
          $elemMatch: { _id: req.params.rangeId },
        },
      },
      {
        $pull: { unavailableRanges: { _id: req.params.rangeId } },
      }
  );

  if (!r.matchedCount) {
    throw new AppError('Range not found.', 404);
  }

  res.json({ success: true });
}));

router.post('/:id/images', requireAuth, limits.itemWrite, uploadImages, asyncHandler(async (req, res) => {
  const item = await loadOwnedItem(req);
  if (!req.files?.length) throw new AppError('Choose at least one image.', 400);
  if (item.images.length + req.files.length > MAX_IMAGES) throw new AppError(`An item can have at most ${MAX_IMAGES} photos.`, 400);
  const saved = [];
  try {
    for (const file of req.files) saved.push(await saveImage(file));
  } catch (error) {
    await Promise.all(saved.map((s) => deleteImage(s.publicId)));
    throw error;
  }
  item.images.push(...saved);
  await item.save();
  await item.populate('owner', 'name campus');
  res.json({ success: true, item: serializeItem(item) });
}));

router.delete('/:id/images/:imageId', requireAuth, limits.itemWrite, asyncHandler(async (req, res) => {
  const item = await loadOwnedItem(req);
  const image = item.images.id(req.params.imageId);
  if (!image) throw new AppError('Image not found.', 404);
  if (item.images.length === 1) throw new AppError('An item needs at least one photo.', 400);
  await deleteImage(image.publicId);
  image.deleteOne();
  await item.save();
  await item.populate('owner', 'name campus');
  res.json({ success: true, item: serializeItem(item) });
}));

router.delete('/:id', requireAuth, limits.itemWrite, asyncHandler(async (req, res) => {
  const item = await loadOwnedItem(req);
  if (await BorrowRequest.exists({ item: item._id, status: { $in: ['approved', 'borrowed'] } })) {
    throw new AppError('This item has an approved or active loan. Finish the loan first.', 409);
  }
  await Promise.all(item.images.map((i) => deleteImage(i.publicId)));
  const open = await BorrowRequest.find({ item: item._id, status: { $ne: 'returned' } }).select('_id');
  const openIds = open.map((r) => r._id);
  await Message.deleteMany({ request: { $in: openIds } });
  await Notification.deleteMany({ $or: [{ item: item._id }, { request: { $in: openIds } }] });
  await BorrowRequest.deleteMany({ _id: { $in: openIds } });
  await WishlistEntry.deleteMany({ item: item._id });
  await WantedResponse.updateMany({ item: item._id }, { $unset: { item: 1 } });
  await Report.deleteMany({ item: item._id });
  await item.deleteOne();
  res.json({ success: true });
}));

export default router;