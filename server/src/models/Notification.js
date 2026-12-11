import mongoose from 'mongoose';
import { NOTIFICATION_TYPES, NOTIFICATION_RETENTION_DAYS } from './constants.js';

// Created only by trusted server code (see services/notify.js). There is no API that creates notifications.
const notificationSchema = new mongoose.Schema({
  recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, enum: NOTIFICATION_TYPES, required: true },
  text: { type: String, required: true, maxlength: 200 }, // never contains codes, passwords, contact details, or message text
  request: { type: mongoose.Schema.Types.ObjectId, ref: 'BorrowRequest' },
  item: { type: mongoose.Schema.Types.ObjectId, ref: 'Item' },
  wanted: { type: mongoose.Schema.Types.ObjectId, ref: 'WantedPost' },
  unread: { type: Boolean, default: true },
  readAt: Date,
  count: { type: Number, default: 1 }, // used to merge repeated chat messages into one notification
  dedupeKey: String,
  lastAt: { type: Date, default: Date.now }, // last activity; merged chat notifications move to the top of the list
}, { timestamps: { createdAt: true, updatedAt: false } });
notificationSchema.index({ recipient: 1, lastAt: -1 });
notificationSchema.index({ recipient: 1, unread: 1 });
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: NOTIFICATION_RETENTION_DAYS * 86400 });
notificationSchema.index({ recipient: 1, dedupeKey: 1 }, { unique: true, partialFilterExpression: { unread: true, dedupeKey: { $type: 'string' } } });

export default mongoose.model('Notification', notificationSchema);
