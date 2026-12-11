# BorrowBox progress

Status key: **CODED** means written but not run. **VERIFIED** means executed successfully. Only the items marked VERIFIED have been run.

## Audit and hardening
- [x] Credential removed from `.env.example`, secret scanner added (VERIFIED, scanner and its test pass)
- [x] Session store, rotation, replay detection, token versioning, per-account lockout (CODED, tests written)
- [x] Per-endpoint rate limits, CSRF origin check, no-store, strict CSP for the API (CODED, tests written)
- [x] Audit log, last-admin protection, history-preserving account deletion (CODED, tests written)

## The ten features (all CODED, none browser-tested)
- [x] 1 Show/hide password
- [x] 2 Private transaction chat (90-day retention)
- [x] 3 Six-digit handover OTP (HMAC hash, 10 min, 5 attempts, single use)
- [x] 4 Saved items
- [x] 5 Wanted items with moderation
- [x] 6 Pickup points and opt-in OpenStreetMap map (admin-managed, nothing invented)
- [x] 7 Impact page (aggregate counts, methodology shown, no environmental claims)
- [x] 8 Availability calendar
- [x] 9 Borrowing history (factual, private, immutable)
- [x] 10 Notifications (polling, database-backed)

## Testing
- [x] Logic unit tests: 10 of 10 pass (VERIFIED)
- [x] Secret scan tests: pass (VERIFIED)
- [ ] API integration tests: 49 written, NOT RUN. Run `npm --prefix server test`
- [ ] `npm audit` in `server/` and `client/` (PENDING)
- [ ] `npm run build` in `client/` (PENDING, client has never been compiled)
- [ ] Manual browser test of every page at mobile, tablet, desktop widths (PENDING)
- [ ] Keyboard and screen reader pass (PENDING)

## Launch checklist (Section 22 I)
All deployment items remain PENDING. Nothing has been deployed or verified in production.
Also pending: legal placeholders filled in, real pickup points added, MongoDB password rotated, Content Security Policy at the frontend host.
