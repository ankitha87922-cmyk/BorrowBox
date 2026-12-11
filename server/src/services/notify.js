import Notification from '../models/Notification.js';

// Trusted, server-side notification creation. Callers pass only IDs and short templated text.
// A failure here must never break the action that triggered it.
export async function notify(recipient, type, { text, request, item, wanted, dedupeKey } = {}) {
  try {
    if (!recipient) return;
    const safeText = String(text).replace(/[\u0000-\u001f]/g, ' ').slice(0, 200);
    if (dedupeKey) {
      // Merge into an existing unread notification of the same kind instead of piling up (used for chat messages).
      await Notification.findOneAndUpdate(
        { recipient, dedupeKey, unread: true },
        { $set: { text: safeText, type, request, item, wanted, lastAt: new Date() }, $inc: { count: 1 } },
        { upsert: true }
      ).catch((e) => { if (e.code !== 11000) throw e; });
      return;
    }
    await Notification.create({ recipient, type, text: safeText, request, item, wanted, lastAt: new Date() });
  } catch (error) {
    console.error('Notification failed:', type, error.message);
  }
}

export const shortTitle = (title) => (title.length > 60 ? `${title.slice(0, 57)}...` : title);
