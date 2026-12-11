import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env.js';
import { AppError } from './AppError.js';

export const UPLOAD_DIR = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    '..',
    '..',
    'uploads'
);

if (env.hasCloudinary) {
  cloudinary.config({
    cloud_name: env.cloudinary.cloudName,
    api_key: env.cloudinary.apiKey,
    api_secret: env.cloudinary.apiSecret,
    secure: true,
  });
}

// Checks the actual file signature, not just the supplied MIME type.
export function detectImageType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  if (
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff
  ) return 'jpg';

  if (
      buffer.subarray(0, 8).equals(
          Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
      )
  ) return 'png';

  if (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) return 'webp';

  return null;
}

export async function saveImage(file) {
  const type = detectImageType(file?.buffer);

  if (!type) {
    throw new AppError('Only JPG, PNG, or WebP images are allowed.', 400);
  }

  if (env.hasCloudinary) {
    const result = await new Promise((resolve, reject) => {
      cloudinary.uploader
          .upload_stream(
              {
                folder: 'borrowbox/items',
                resource_type: 'image',
                transformation: [
                  { width: 1600, height: 1600, crop: 'limit' },
                ],
              },
              (err, response) => {
                if (err) return reject(err);
                resolve(response);
              }
          )
          .end(file.buffer);
    });

    if (!result?.secure_url || !result?.public_id) {
      throw new AppError('Image upload failed. Please try again.', 502);
    }

    return {
      url: result.secure_url,
      publicId: result.public_id,
    };
  }

  // Development fallback only.
  await fs.mkdir(UPLOAD_DIR, { recursive: true });

  const name = `${crypto.randomUUID()}.${type}`;

  await fs.writeFile(
      path.join(UPLOAD_DIR, name),
      file.buffer,
      { flag: 'wx' }
  );

  return {
    url: `/uploads/${name}`,
    publicId: `local:${name}`,
  };
}

export async function deleteImage(publicId) {
  try {
    if (typeof publicId !== 'string') return;

    if (publicId.startsWith('local:')) {
      const name = publicId.slice(6);

      // Only delete files using our generated UUID filename format.
      if (!/^[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(name)) {
        console.error('Image cleanup skipped: invalid local image ID.');
        return;
      }

      await fs.unlink(path.join(UPLOAD_DIR, name));
    } else if (env.hasCloudinary) {
      await cloudinary.uploader.destroy(publicId);
    }
  } catch (error) {
    console.error('Image cleanup failed:', error.message);
  }
}