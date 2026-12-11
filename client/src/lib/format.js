export const CATEGORIES = [
  ['books', 'Books'], ['calculators', 'Calculators'], ['electronics', 'Electronics'], ['sports', 'Sports equipment'],
  ['lab-and-stationery', 'Lab and stationery'], ['tools', 'Tools'], ['kitchen', 'Kitchen'], ['other', 'Other'],
];
export const CONDITIONS = [['like-new', 'Like new'], ['good', 'Good'], ['fair', 'Fair'], ['worn', 'Worn but working']];
const lookup = (pairs) => Object.fromEntries(pairs);
export const categoryLabel = (v) => lookup(CATEGORIES)[v] || v;
export const conditionLabel = (v) => lookup(CONDITIONS)[v] || v;

export const ITEM_STATUS = { available: ['Available', 'success'], reserved: ['Reserved', 'kraft'], borrowed: ['On loan', 'neutral'], unavailable: ['Paused', 'neutral'] };
export const REQUEST_STATUS = {
  pending: ['Pending', 'kraft'], approved: ['Approved, awaiting handover', 'success'], declined: ['Declined', 'danger'],
  cancelled: ['Cancelled', 'neutral'], borrowed: ['On loan', 'success'], returned: ['Returned', 'neutral'],
};

export const formatDate = (value) =>
  value ? new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
