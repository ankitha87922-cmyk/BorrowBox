import { Router } from 'express';
import PickupPoint from '../models/PickupPoint.js';
import { asyncHandler } from '../utils/asyncHandler.js';

// Public, read-only list of verified pickup points. Management lives in routes/admin.js.
const router = Router();

export const serializePoint = (p) => ({
  id: p._id, name: p.name, campus: p.campus, description: p.description,
  latitude: p.latitude ?? null, longitude: p.longitude ?? null,
  mapped: p.latitude != null && p.longitude != null, active: p.active,
});

router.get('/', asyncHandler(async (_req, res) => {
  const points = await PickupPoint.find({ active: true }).sort({ campus: 1, name: 1 }).limit(200);
  res.json({ success: true, points: points.map(serializePoint) });
}));

export default router;
