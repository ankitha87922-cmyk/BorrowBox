import { Router } from 'express';
import { z } from 'zod';
import Item from '../models/Item.js';
import Report from '../models/Report.js';
import { REPORT_REASONS } from '../models/constants.js';
import { requireAuth } from '../middleware/auth.js';
import { limits } from '../middleware/rateLimits.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError } from '../utils/AppError.js';

const router = Router();

const schema = z.object({
  itemId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid item.'),
  reason: z.enum(REPORT_REASONS, { error: 'Choose a reason.' }),
  details: z.string().trim().max(500, 'Details must be 500 characters or fewer.').optional().default(''),
});

router.post('/', requireAuth, limits.report, validate(schema), asyncHandler(async (req, res) => {
  const item = await Item.findById(req.body.itemId);
  if (!item || item.removedByAdmin) throw new AppError('Item not found.', 404);
  if (String(item.owner) === String(req.user._id)) throw new AppError('You cannot report your own item.', 400);
  if (await Report.exists({ item: item._id, reporter: req.user._id, status: 'open' })) {
    throw new AppError('You already have an open report for this item.', 409);
  }
  await Report.create({ item: item._id, reporter: req.user._id, reason: req.body.reason, details: req.body.details });
  res.status(201).json({ success: true });
}));

export default router;