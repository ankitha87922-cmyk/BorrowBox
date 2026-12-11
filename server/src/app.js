import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import mongoSanitize from 'express-mongo-sanitize';
import { env } from './config/env.js';
import { limits } from './middleware/rateLimits.js';
import { AppError } from './utils/AppError.js';
import healthRoutes from './routes/health.js';
import authRoutes from './routes/auth.js';
import itemRoutes from './routes/items.js';
import requestRoutes from './routes/requests.js';
import dashboardRoutes from './routes/dashboard.js';
import reportRoutes from './routes/reports.js';
import adminRoutes from './routes/admin.js';
import notificationRoutes from './routes/notifications.js';
import wishlistRoutes from './routes/wishlist.js';
import wantedRoutes from './routes/wanted.js';
import pickupRoutes from './routes/pickupPoints.js';
import historyRoutes from './routes/history.js';
import impactRoutes from './routes/impact.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import { UPLOAD_DIR } from './utils/imageStorage.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function createApp() {
  const app = express();

  // Trust exactly the number of proxies in front of the API (TRUST_PROXY_HOPS). Trusting too many lets clients spoof their IP
  // and sidestep rate limits; trusting none behind a proxy makes every user share the proxy's IP.
  app.set('trust proxy', env.isProduction ? env.trustProxyHops : false);
  app.set('query parser', 'simple'); // no nested objects in query strings (blocks ?field[$ne]=x style input)
  app.disable('x-powered-by');

  // This server only returns JSON and images, so the policy is the strictest possible.
  app.use(helmet({
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"], formAction: ["'none'"] } },
    crossOriginResourcePolicy: { policy: 'cross-origin' }, // the frontend is on another origin and must be able to load images
    referrerPolicy: { policy: 'no-referrer' },
  }));

  app.use(cors({
    origin(origin, callback) {
      // No Origin header means a same-origin or non-browser request. Anything else must be on the allow-list.
      callback(null, !origin || env.clientOrigins.includes(origin));
    },
    credentials: true,
  }));

  // CSRF defence in depth (cookies are already SameSite=Lax): browsers always send Origin on cross-site writes.
  app.use('/api', (req, _res, next) => {
    const origin = req.headers.origin;
    if (!SAFE_METHODS.has(req.method) && origin && !env.clientOrigins.includes(origin)) {
      return next(new AppError('This request was blocked because it came from an unknown website.', 403));
    }
    next();
  });

  app.use(compression());
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use(cookieParser());
  app.use(mongoSanitize());
  if (!env.isProduction && !env.isTest) app.use(morgan('dev')); // request line only: bodies, cookies, and headers are never logged

  // API responses can contain private data, so no browser or proxy cache may keep them.
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.use('/api', limits.global);

  app.use('/api/health', healthRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/items', itemRoutes);
  app.use('/api/requests', requestRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/wishlist', wishlistRoutes);
  app.use('/api/wanted', wantedRoutes);
  app.use('/api/pickup-points', pickupRoutes);
  app.use('/api/history', historyRoutes);
  app.use('/api/impact', impactRoutes);
  app.use('/api/admin', adminRoutes);

  // Development-only local image folder. Production uses Cloudinary (enforced in config/env.js).
  if (!env.isProduction) app.use('/uploads', express.static(UPLOAD_DIR, { dotfiles: 'deny', index: false }));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
