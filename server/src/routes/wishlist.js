import { Router } from 'express';
import { z } from 'zod';
import Item from '../models/Item.js';
import WishlistEntry from '../models/WishlistEntry.js';
import { MAX_WISHLIST } from '../models/constants.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { objectIdParams } from '../middleware/params.js';
import { limits } from '../middleware/rateLimits.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError } from '../utils/AppError.js';
import { serializeItem } from './items.js';

// The user is always taken from the session, never from the request, so a wishlist cannot be addressed by someone else's ID.
const router = Router();
router.use(requireAuth);
objectIdParams(router, 'itemId');

const addSchema = z.object({ itemId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid item.') });

router.get('/', asyncHandler(async (req, res) => {
  const entries = await WishlistEntry.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(MAX_WISHLIST)
    .populate({ path: 'item', populate: { path: 'owner', select: 'name campus' } });
  // Items removed by a moderator or deleted by the owner are hidden. They reappear if a moderator restores the item.
  const items = entries.filter((e) => e.item && !e.item.removedByAdmin).map((e) => ({ savedAt: e.createdAt, ...serializeItem(e.item) }));
  res.json({ success: true, items });
}));

router.get('/ids', asyncHandler(async (req, res) => {
  const entries = await WishlistEntry.find({ user: req.user._id }).select('item').limit(MAX_WISHLIST);
  res.json({ success: true, ids: entries.map((e) => e.item) });
}));

router.post('/', limits.wishlist, validate(addSchema), asyncHandler(async (req, res) => {
  const item = await Item.findById(req.body.itemId).select('owner removedByAdmin');
  if (!item || item.removedByAdmin) throw new AppError('Item not found.', 404);
  if (String(item.owner) === String(req.user._id)) throw new AppError('You cannot save your own item.', 400);
  if ((await WishlistEntry.countDocuments({ user: req.user._id })) >= MAX_WISHLIST) throw new AppError(`You can save up to ${MAX_WISHLIST} items.`, 409);
  // Idempotent: saving twice is not an error, and the unique index guarantees there is never a duplicate row.
  await WishlistEntry.updateOne({ user: req.user._id, item: item._id }, { $setOnInsert: { user: req.user._id, item: item._id } }, { upsert: true });
  res.status(201).json({ success: true });
}));

router.delete('/:itemId', limits.wishlist, asyncHandler(async (req, res) => {
  await WishlistEntry.deleteOne({ user: req.user._id, item: req.params.itemId });
  res.json({ success: true });
}));

export default router;
