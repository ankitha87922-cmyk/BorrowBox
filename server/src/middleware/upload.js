import multer from 'multer';
import { AppError } from '../utils/AppError.js';
import { MAX_IMAGES } from '../models/constants.js';

const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp']);

export const uploadImages = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: MAX_IMAGES },
  fileFilter: (_req, file, cb) =>
    ALLOWED.has(file.mimetype) ? cb(null, true) : cb(new AppError('Only JPG, PNG, or WebP images are allowed.', 400)),
}).array('images', MAX_IMAGES);
