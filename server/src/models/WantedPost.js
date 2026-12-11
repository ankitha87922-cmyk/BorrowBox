import mongoose from 'mongoose';
import { CATEGORIES, WANTED_STATUSES } from './constants.js';

const wantedSchema = new mongoose.Schema({
  author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, required: true, trim: true, minlength: 3, maxlength: 100 },
  titleKey: { type: String, required: true }, // lower-cased title, used to block duplicate posts by the same author
  category: { type: String, enum: CATEGORIES, required: true },
  description: { type: String, required: true, trim: true, minlength: 10, maxlength: 1000 },
  details: { type: String, trim: true, maxlength: 500, default: '' },
  campus: { type: String, required: true, trim: true, maxlength: 100 },
  neededBy: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ }, // optional date-only value
  status: { type: String, enum: WANTED_STATUSES, default: 'active' },
  removedByAdmin: { type: Boolean, default: false },
  removalReason: { type: String, trim: true, maxlength: 300 },
}, { timestamps: true });
wantedSchema.index({ status: 1, removedByAdmin: 1, createdAt: -1 });
wantedSchema.index({ campus: 1, category: 1 });
wantedSchema.index({ author: 1, titleKey: 1 }, { unique: true, partialFilterExpression: { status: 'active' } });

export default mongoose.model('WantedPost', wantedSchema);
