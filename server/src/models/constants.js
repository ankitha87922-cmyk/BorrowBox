export const CATEGORIES = ['books', 'calculators', 'electronics', 'sports', 'lab-and-stationery', 'tools', 'kitchen', 'other'];
export const CATEGORY_LABELS = {
  books: 'Books',
  calculators: 'Calculators',
  electronics: 'Electronics',
  sports: 'Sports equipment',
  'lab-and-stationery': 'Lab and stationery',
  tools: 'Tools',
  kitchen: 'Kitchen',
  other: 'Other',
};
export const CONDITIONS = ['like-new', 'good', 'fair', 'worn'];
export const ITEM_STATUSES = ['available', 'reserved', 'borrowed', 'unavailable'];
export const REQUEST_STATUSES = ['pending', 'approved', 'declined', 'cancelled', 'borrowed', 'returned'];
export const REPORT_REASONS = ['inaccurate', 'prohibited', 'unsafe', 'spam', 'other'];
export const MAX_IMAGES = 4;

export const NOTIFICATION_TYPES = [
  'request_received', 'request_approved', 'request_declined', 'request_cancelled',
  'handover_code_generated', 'handover_completed', 'return_requested', 'return_completed',
  'chat_message', 'wanted_response', 'availability_changed', 'item_removed',
];
export const WANTED_STATUSES = ['active', 'fulfilled'];
export const MAX_UNAVAILABLE_RANGES = 50;
export const MAX_WISHLIST = 100;
export const CHAT_RETENTION_DAYS = 90;
export const NOTIFICATION_RETENTION_DAYS = 90;
