import { Router } from 'express';
import { z } from 'zod';
import User from '../models/User.js';
import Item from '../models/Item.js';
import BorrowRequest from '../models/BorrowRequest.js';
import Report from '../models/Report.js';
import Message from '../models/Message.js';
import Notification from '../models/Notification.js';
import WishlistEntry from '../models/WishlistEntry.js';
import WantedPost from '../models/WantedPost.js';
import WantedResponse from '../models/WantedResponse.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { limits } from '../middleware/rateLimits.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError } from '../utils/AppError.js';
import { issueSession, clearSession, REFRESH_COOKIE, rotateRefresh, revokeSession, revokeAllSessions } from '../utils/tokens.js';
import { LoginThrottle } from '../utils/loginThrottle.js';
import { passwordProblems } from '../utils/passwordPolicy.js';
import { deleteImage } from '../utils/imageStorage.js';

const router = Router();
export const loginThrottle = new LoginThrottle(); // per-account lockout, exported so tests can reset it

const email = z.string().trim().toLowerCase().email('Enter a valid email address.').max(254);
const anyPassword = z.string().min(1, 'Enter a password.').max(200);

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name.').max(80),
  email,
  campus: z.string().trim().min(2, 'Enter your campus.').max(100),
  password: anyPassword,
  acceptTerms: z.literal(true, { error: 'You must accept the Terms and Conditions and Privacy Policy.' }),
}).superRefine((d, c) => {
  for (const message of passwordProblems(d.password, { email: d.email, name: d.name })) c.addIssue({ code: 'custom', path: ['password'], message });
});

const loginSchema = z.object({ email, password: z.string().min(1, 'Enter your password.').max(200) });
const profileSchema = z.object({ name: z.string().trim().min(2).max(80).optional(), campus: z.string().trim().min(2).max(100).optional() });
const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.').max(200),
  newPassword: anyPassword,
}).superRefine((d, c) => {
  for (const message of passwordProblems(d.newPassword)) c.addIssue({ code: 'custom', path: ['newPassword'], message });
  if (d.newPassword === d.currentPassword) c.addIssue({ code: 'custom', path: ['newPassword'], message: 'Choose a password different from your current one.' });
});
const deleteSchema = z.object({ password: z.string().min(1, 'Enter your password to confirm.').max(200) });

router.post('/register', limits.register, validate(registerSchema), asyncHandler(async (req, res) => {
  const { name, email: address, campus, password } = req.body;
  // Registration has to say when an address is taken, otherwise the person could never fix the problem.
  // This is the one place account existence is visible; it is rate limited per IP (see SECURITY_AUDIT.md).
  if (await User.exists({ email: address })) throw new AppError('An account with this email already exists.', 409);
  const user = await User.create({ name, email: address, campus, passwordHash: await User.hashPassword(password), termsAcceptedAt: new Date() });
  await issueSession(res, user);
  res.status(201).json({ success: true, user: user.toPublicJSON() });
}));

router.post('/login', limits.login, validate(loginSchema), asyncHandler(async (req, res) => {
  const key = req.body.email;
  const locked = loginThrottle.lockedFor(key);
  if (locked) {
    res.set('Retry-After', String(locked));
    throw new AppError('Too many failed attempts for this account. Please wait a few minutes and try again.', 429);
  }
  const user = await User.findOne({ email: key }).select('+passwordHash');
  // Always run one bcrypt comparison so response time does not reveal whether the account exists.
  const ok = user ? await user.verifyPassword(req.body.password) : await User.hashPassword(req.body.password).then(() => false);
  if (!user || !ok) {
    loginThrottle.fail(key);
    throw new AppError('Email or password is incorrect.', 401);
  }
  loginThrottle.succeed(key);
  if (user.status !== 'active') throw new AppError('This account is not active. Please contact the BorrowBox administrators.', 403);
  await issueSession(res, user);
  res.json({ success: true, user: user.toPublicJSON() });
}));

router.post('/logout', asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE];
  if (token) await revokeSession(token); // the refresh token stops working server-side, not just in this browser
  clearSession(res);
  res.json({ success: true });
}));

router.post('/refresh', limits.refresh, asyncHandler(async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE];
  if (!token) throw new AppError('Please log in to continue.', 401);
  const user = await rotateRefresh(token);
  if (!user) { clearSession(res); throw new AppError('Please log in again.', 401); }
  await issueSession(res, user);
  res.json({ success: true, user: user.toPublicJSON() });
}));

router.get('/me', requireAuth, (req, res) => res.json({ success: true, user: req.user.toPublicJSON() }));

router.patch('/me', requireAuth, validate(profileSchema), asyncHandler(async (req, res) => {
  if (req.body.name !== undefined) req.user.name = req.body.name; // explicit field list: role and status can never be set here
  if (req.body.campus !== undefined) req.user.campus = req.body.campus;
  await req.user.save();
  res.json({ success: true, user: req.user.toPublicJSON() });
}));

router.patch('/me/password', requireAuth, limits.password, validate(passwordSchema), asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!(await user.verifyPassword(req.body.currentPassword))) throw new AppError('Current password is incorrect.', 400);
  user.passwordHash = await User.hashPassword(req.body.newPassword);
  user.tokenVersion += 1; // every access token issued before this moment stops working immediately
  await user.save();
  await revokeAllSessions(user._id); // and so does every refresh token on every device
  await issueSession(res, user); // this device stays signed in
  res.json({ success: true });
}));

router.delete('/me', requireAuth, limits.password, validate(deleteSchema), asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!(await user.verifyPassword(req.body.password))) throw new AppError('Password is incorrect.', 400);
  if (user.role === 'admin' && (await User.countDocuments({ role: 'admin', status: 'active' })) <= 1) {
    throw new AppError('You are the only administrator. Promote another admin first.', 409);
  }
  const activeLoan = await BorrowRequest.exists({ status: { $in: ['approved', 'borrowed'] }, $or: [{ owner: user._id }, { borrower: user._id }] });
  if (activeLoan) throw new AppError('Finish your active loans (approved or borrowed items) before deleting your account.', 409);

  const uid = user._id;
  const items = await Item.find({ owner: uid }).select('images');
  const itemIds = items.map((i) => i._id);
  await Promise.all(items.flatMap((i) => i.images.map((img) => deleteImage(img.publicId))));

  // Transactions that are not finished are removed. Completed loans are kept with the person's details detached,
  // so the other student's history and the campus statistics stay accurate. Messages are always deleted.
  const involved = await BorrowRequest.find({ $or: [{ owner: uid }, { borrower: uid }, { item: { $in: itemIds } }] }).select('_id status');
  const requestIds = involved.map((r) => r._id);
  await Message.deleteMany({ request: { $in: requestIds } });
  await Notification.deleteMany({ $or: [{ recipient: uid }, { request: { $in: requestIds } }, { item: { $in: itemIds } }] });
  await BorrowRequest.deleteMany({ _id: { $in: requestIds }, status: { $ne: 'returned' } });

  const myPosts = await WantedPost.find({ author: uid }).select('_id');
  await WantedResponse.deleteMany({ $or: [{ responder: uid }, { post: { $in: myPosts.map((p) => p._id) } }, { item: { $in: itemIds } }] });
  await WantedPost.deleteMany({ author: uid });
  await WishlistEntry.deleteMany({ $or: [{ user: uid }, { item: { $in: itemIds } }] });
  await Report.deleteMany({ $or: [{ reporter: uid }, { item: { $in: itemIds } }] });
  await Item.deleteMany({ owner: uid });
  await revokeAllSessions(uid);
  await user.deleteOne();
  clearSession(res);
  res.json({ success: true });
}));

export default router;
