import mongoose from 'mongoose';
import { AppError } from '../utils/AppError.js';

// Rejects malformed ObjectIds before they reach the database. Use as router.param(name, objectIdParam).
export function objectIdParam(_req, _res, next, value, name) {
  if (typeof value !== 'string' || !/^[a-f\d]{24}$/i.test(value) || !mongoose.isValidObjectId(value)) {
    return next(new AppError(`Invalid ${name === 'id' ? '' : `${name} `}ID.`.replace('  ', ' '), 400));
  }
  next();
}
export function objectIdParams(router, ...names) {
  names.forEach((n) => router.param(n, objectIdParam));
}
