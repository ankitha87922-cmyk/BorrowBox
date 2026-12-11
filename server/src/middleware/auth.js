import User from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { ACCESS_COOKIE, verifyAccess } from '../utils/tokens.js';

// Loads the user from the database on every request, so suspensions and role changes apply immediately,
// and rejects access tokens issued before the last password change, suspension, or role change.
export async function requireAuth(req, _res, next) {
  try {
    const token = req.cookies?.[ACCESS_COOKIE];
    if (!token) throw new AppError('Please log in to continue.', 401);
    let payload;
    try {
      payload = verifyAccess(token);
    } catch {
      throw new AppError('Your session has expired. Please log in again.', 401);
    }
    const user = await User.findById(payload.sub);
    if (!user) throw new AppError('Please log in to continue.', 401);
    if (payload.v !== user.tokenVersion) throw new AppError('Your session has ended. Please log in again.', 401);
    if (user.status !== 'active') {
      throw new AppError('This account is not active. Please contact the BorrowBox administrators.', 403);
    }
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

export const requireAdmin = (req, _res, next) =>
  req.user?.role === 'admin' ? next() : next(new AppError('You do not have permission to do this.', 403));
