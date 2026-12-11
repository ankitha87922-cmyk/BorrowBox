import mongoose from 'mongoose';
import { CATEGORIES, CONDITIONS, ITEM_STATUSES } from './constants.js';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const rangeSchema = new mongoose.Schema(
  {
    start: { type: String, required: true, match: DATE_ONLY },
    end: { type: String, required: true, match: DATE_ONLY },
    note: { type: String, trim: true, maxlength: 100, default: '' },
  },
  { _id: true }
);

const imageSchema = new mongoose.Schema(
  { url: { type: String, required: true }, publicId: { type: String, required: true } },
  { _id: true }
);

const itemSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, minlength: 3, maxlength: 100 },
    description: { type: String, required: true, trim: true, minlength: 10, maxlength: 1500 },
    category: { type: String, enum: CATEGORIES, required: true },
    condition: { type: String, enum: CONDITIONS, required: true },
    campus: { type: String, required: true, trim: true, maxlength: 100 },
    pickupLocation: { type: String, required: true, trim: true, maxlength: 120 },
    pickupPoint: { type: mongoose.Schema.Types.ObjectId, ref: 'PickupPoint' },
    // Dates the owner is not lending the item. Inclusive, date-only, in the campus time zone.
    unavailableRanges: { type: [rangeSchema], default: [], validate: [(v) => v.length <= 50, 'Too many unavailable ranges.'] },
    maxLoanDays: { type: Number, required: true, min: 1, max: 30 },
    images: { type: [imageSchema], default: [] },
    // available: can be requested. reserved: request approved, waiting for handover.
    // borrowed: with a borrower. unavailable: paused by the owner.
    status: { type: String, enum: ITEM_STATUSES, default: 'available' },
    removedByAdmin: { type: Boolean, default: false, index: true },
    removalReason: { type: String, trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

itemSchema.index({ category: 1, status: 1, createdAt: -1 });
itemSchema.index({ campus: 1, createdAt: -1 });

export default mongoose.model('Item', itemSchema);
