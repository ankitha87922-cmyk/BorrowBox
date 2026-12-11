import { Router } from 'express';
import { z } from 'zod';
import Item from '../models/Item.js';
import WantedPost from '../models/WantedPost.js';
import WantedResponse from '../models/WantedResponse.js';
import { CATEGORIES } from '../models/constants.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { objectIdParams } from '../middleware/params.js';
import { limits } from '../middleware/rateLimits.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError } from '../utils/AppError.js';
import { escapeRegex } from '../utils/escapeRegex.js';
import { isValidDateOnly } from '../utils/dates.js';
import { notify, shortTitle } from '../services/notify.js';

// Wanted-item posts. Posts show only the author's name and campus. No email or other account data is ever returned.
// A response never opens a side channel: the author follows the responder's listing and uses the normal borrow request flow.
const router = Router();
router.use(requireAuth);
objectIdParams(router, 'id');

const MAX_ACTIVE_PER_USER = 10;
const MAX_RESPONSES_PER_POST = 50;

const plain = (max, min = 0) => z.string().trim().min(min).max(max);
const fields = {
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(100),
  category: z.enum(CATEGORIES, { error: 'Choose a category.' }),
  description: z.string().trim().min(10, 'Description must be at least 10 characters.').max(1000),
  details: plain(500).optional().default(''),
  campus: plain(100, 2).optional(),
  neededBy: z.string().refine(isValidDateOnly, 'Enter a valid date.').optional(),
};
const createSchema = z.object(fields);
const updateSchema = z.object({ ...fields, details: plain(500).optional(), status: z.enum(['active', 'fulfilled']) }).partial();
const listSchema = z.object({
  q: z.string().trim().max(60).optional(),
  category: z.enum(CATEGORIES).optional(),
  campus: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(24).default(12),
});
const respondSchema = z.object({
  itemId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid item.').optional(),
  message: plain(300).optional().default(''),
});

const shape = (p, viewerId, extra = {}) => ({
  id: p._id, title: p.title, category: p.category, description: p.description, details: p.details, campus: p.campus,
  neededBy: p.neededBy ?? null, status: p.status, removedByAdmin: p.removedByAdmin,
  author: { name: p.author?.name ?? 'Deleted user', campus: p.author?.campus ?? '' },
  mine: String(p.author?._id ?? p.author) === String(viewerId), createdAt: p.createdAt, ...extra,
});
const titleKey = (t) => t.toLowerCase().replace(/\s+/g, ' ');

async function loadOwn(req) {
  const post = await WantedPost.findById(req.params.id);
  if (!post || String(post.author) !== String(req.user._id)) throw new AppError('Post not found.', 404); // 404: do not reveal other people's posts
  return post;
}

router.get('/', validate(listSchema, 'query'), asyncHandler(async (req, res) => {
  const { q, category, campus, page, limit } = req.query;
  const filter = { status: 'active', removedByAdmin: false }; // only active, unmoderated posts are public
  if (category) filter.category = category;
  if (campus) filter.campus = new RegExp(`^${escapeRegex(campus)}$`, 'i');
  if (q) { const rx = new RegExp(escapeRegex(q), 'i'); filter.$or = [{ title: rx }, { description: rx }]; }
  const [posts, total] = await Promise.all([
    WantedPost.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('author', 'name campus'),
    WantedPost.countDocuments(filter),
  ]);
  res.json({ success: true, posts: posts.map((p) => shape(p, req.user._id)), page, pages: Math.max(1, Math.ceil(total / limit)), total });
}));

router.get('/mine', asyncHandler(async (req, res) => {
  const posts = await WantedPost.find({ author: req.user._id }).sort({ createdAt: -1 }).limit(100).populate('author', 'name campus');
  const counts = await WantedResponse.aggregate([{ $match: { post: { $in: posts.map((p) => p._id) } } }, { $group: { _id: '$post', n: { $sum: 1 } } }]);
  const byPost = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
  res.json({ success: true, posts: posts.map((p) => shape(p, req.user._id, { responseCount: byPost[String(p._id)] || 0 })) });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const post = await WantedPost.findById(req.params.id).populate('author', 'name campus');
  const mine = post && String(post.author?._id) === String(req.user._id);
  if (!post || (!mine && (post.removedByAdmin || post.status !== 'active'))) throw new AppError('Post not found.', 404);
  res.json({ success: true, post: shape(post, req.user._id) });
}));

router.post('/', limits.wantedCreate, validate(createSchema), asyncHandler(async (req, res) => {
  if ((await WantedPost.countDocuments({ author: req.user._id, status: 'active' })) >= MAX_ACTIVE_PER_USER) {
    throw new AppError(`You can have at most ${MAX_ACTIVE_PER_USER} active wanted posts. Close one first.`, 409);
  }
  let post;
  try {
    post = await WantedPost.create({ ...req.body, campus: req.body.campus || req.user.campus, author: req.user._id, titleKey: titleKey(req.body.title) });
  } catch (error) {
    if (error.code === 11000) throw new AppError('You already have an active post with this title.', 409);
    throw error;
  }
  await post.populate('author', 'name campus');
  res.status(201).json({ success: true, post: shape(post, req.user._id) });
}));

router.patch('/:id', limits.itemWrite, validate(updateSchema), asyncHandler(async (req, res) => {
  const post = await loadOwn(req);
  if (post.removedByAdmin) throw new AppError('A moderator removed this post, so it cannot be edited.', 403);
  const allowed = ['title', 'category', 'description', 'details', 'campus', 'neededBy', 'status']; // explicit list: no mass assignment
  for (const k of allowed) if (req.body[k] !== undefined) post[k] = req.body[k];
  if (req.body.title) post.titleKey = titleKey(req.body.title);
  try { await post.save(); } catch (error) {
    if (error.code === 11000) throw new AppError('You already have an active post with this title.', 409);
    throw error;
  }
  await post.populate('author', 'name campus');
  res.json({ success: true, post: shape(post, req.user._id) });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const post = await loadOwn(req);
  await WantedResponse.deleteMany({ post: post._id });
  await post.deleteOne();
  res.json({ success: true });
}));

router.post('/:id/responses', limits.wantedRespond, validate(respondSchema), asyncHandler(async (req, res) => {
  const post = await WantedPost.findById(req.params.id);
  if (!post || post.removedByAdmin || post.status !== 'active') throw new AppError('Post not found.', 404);
  if (String(post.author) === String(req.user._id)) throw new AppError('You cannot respond to your own post.', 400);
  if (!req.body.itemId && !req.body.message) throw new AppError('Add a message or choose one of your listings.', 400);

  let item = null;
  if (req.body.itemId) {
    // The linked listing must belong to the responder, so nobody can attach someone else's item.
    item = await Item.findOne({ _id: req.body.itemId, owner: req.user._id, removedByAdmin: false, status: 'available' });
    if (!item) throw new AppError('Choose one of your own listings that is currently available.', 400);
  }
  if ((await WantedResponse.countDocuments({ post: post._id })) >= MAX_RESPONSES_PER_POST) throw new AppError('This post has received the maximum number of responses.', 409);
  try {
    await WantedResponse.create({ post: post._id, responder: req.user._id, item: item?._id, message: req.body.message });
  } catch (error) {
    if (error.code === 11000) throw new AppError('You have already responded to this post.', 409);
    throw error;
  }
  await notify(post.author, 'wanted_response', { text: `${req.user.name} responded to your wanted post "${shortTitle(post.title)}".`, wanted: post._id, item: item?._id });
  res.status(201).json({ success: true });
}));

// Only the post's author can see the responses.
router.get('/:id/responses', asyncHandler(async (req, res) => {
  const post = await loadOwn(req);
  const rows = await WantedResponse.find({ post: post._id }).sort({ createdAt: -1 }).limit(MAX_RESPONSES_PER_POST)
    .populate('responder', 'name campus').populate('item', 'title status removedByAdmin');
  res.json({
    success: true,
    responses: rows.map((r) => ({
      id: r._id, message: r.message, createdAt: r.createdAt,
      responder: { name: r.responder?.name ?? 'Deleted user', campus: r.responder?.campus ?? '' },
      item: r.item && !r.item.removedByAdmin ? { id: r.item._id, title: r.item.title, status: r.item.status } : null,
    })),
  });
}));

export default router;
