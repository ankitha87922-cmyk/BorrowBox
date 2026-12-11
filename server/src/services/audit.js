import AuditLog from '../models/AuditLog.js';

// Records an administrator action. Failure to write the log must not hide the fact that the action happened,
// but it is reported loudly so it cannot go unnoticed.
export async function audit(actor, action, targetType, targetId, summary = '') {
  try {
    await AuditLog.create({ actor: actor._id || actor, action, targetType, targetId, summary: String(summary).slice(0, 300) });
  } catch (error) {
    console.error('AUDIT LOG WRITE FAILED:', action, targetType, String(targetId), error.message);
  }
}
