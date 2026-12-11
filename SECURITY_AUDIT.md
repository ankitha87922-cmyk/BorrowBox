# BorrowBox security audit

Scope: the existing application (as received in `BorrowBox-Latest.zip`) and all ten new features.
Method: line-by-line code review, then fixes, then regression tests.

## Verification status (read this first)

| What | Status |
|---|---|
| Pure security logic (OTP hashing and matching, date ranges, password policy, login lockout) | **Executed. 10 of 10 unit tests pass.** |
| Secret scanner and `.gitignore` checks | **Executed. Pass.** A negative control proved the scanner catches the leaked credential pattern. |
| Server source files | Syntax-checked with Node. |
| API integration tests (49 tests in the `api`, `features`, and `ratelimit` suites) | **Written, NOT executed.** They need `npm install` and an in-memory MongoDB download, and the review environment had no network access. |
| Client (React) | **Not compiled and not opened in a browser.** Imports resolve and brackets balance, nothing more. |
| `npm audit` | **Not run** (no network). Locked versions were checked by hand, see "Dependencies". |
| Mobile, tablet, desktop, screen reader, keyboard testing | **Not done.** |

Nothing in this document should be read as "tested in a browser" or "production verified". Run `npm test` in `server/` first and fix whatever it reports.

## Part 1. Existing application: findings and fixes

| ID | Severity | Finding | Where | Fix | Regression test |
|---|---|---|---|---|---|
| S-01 | **Critical** | A real MongoDB Atlas connection string with username and password was in `server/.env.example`, a file Git tracks. The password also contained an unencoded `@`, which breaks the URI. | `server/.env.example` | Value removed. Secret scanner (`npm run check:secrets`) added and wired into the test suite. **You must rotate the Atlas database password and URL-encode special characters (`@` becomes `%40`).** | `secrets.test.js` |
| S-02 | High | Access tokens were not tied to `tokenVersion`, so a stolen token stayed valid for up to 15 minutes after a password change, suspension or role change. | `utils/tokens.js`, `middleware/auth.js` | Access token carries the version, compared to the database on every request. | `api.test.js` password change, suspension, demotion |
| S-03 | High | Refresh tokens could not be revoked. Logout only cleared the browser cookie. No rotation, no replay detection. | `utils/tokens.js`, `models/Session.js`, `routes/auth.js` | Server-side session store (hashed token IDs), rotation on every refresh, 15 s grace for parallel tabs, replay after the grace period revokes every session for the account. | `api.test.js` logout revokes, rotation and replay |
| S-04 | Medium | Brute force was limited per IP only, so a distributed attack on one account was not slowed. | `routes/auth.js` | Per-account lockout (5 failures, 15 min) in addition to the IP limiter. | `api.test.js` lockout, `pure.test.js` |
| S-05 | Medium | Request endpoints answered 403 to non-participants and 404 for missing IDs, so IDs could be probed. | `routes/requests.js` | Non-participants always get 404. | `api.test.js` participants |
| S-06 | Medium | Password rule was 8 characters, letter and number only. | `utils/passwordPolicy.js` | 10+ characters, letter and number, common list, must not contain your name or email name, 72-byte bcrypt limit enforced. | `pure.test.js`, `api.test.js` |
| S-07 | Medium | Account deletion deleted completed transactions, destroying the other student's history. Item deletion did the same. | `routes/auth.js`, `routes/items.js` | Completed loans are kept without the deleted person's details. Title and category are snapshotted on the request. | `features.test.js` deletion |
| S-08 | Medium | No audit trail for administrator actions. Two admins could not be protected from each other's mistakes. | `routes/admin.js`, `models/AuditLog.js` | Append-only audit log, every moderation and user change recorded, admin changes bump `tokenVersion` and end sessions. | `api.test.js` audited demotion |
| S-09 | Low | A disallowed CORS origin produced a 500 error. Unsafe cross-site writes were not checked beyond cookies. | `app.js` | CORS returns no headers for unknown origins. Writes with an unknown `Origin` header get 403 (defence in depth on top of `SameSite=Lax`). | `api.test.js` headers |
| S-10 | Low | API responses could be cached by browsers or proxies. | `app.js` | `Cache-Control: no-store` on `/api`. | `api.test.js` headers |
| S-11 | Low | Nested objects in query strings were parsed. | `app.js` | Simple query parser. Zod validates every query. | `api.test.js` search |
| S-12 | Low | Contact email was shown to the other party on approval. | `routes/requests.js` | Removed. Students coordinate in private chat. | `api.test.js` no emails |
| S-13 | Low | Only a global limiter and one auth limiter existed. | `middleware/rateLimits.js` | Named per-endpoint limiters, per account where the user is known. | `ratelimit.test.js` |
| S-14 | Low | `trust proxy` was fixed at 1. | `config/env.js`, `app.js` | `TRUST_PROXY_HOPS` setting, validated. | n/a (configuration) |
| S-15 | Low | JWT algorithm was not pinned. | `utils/tokens.js` | `HS256` only, on sign and verify. | n/a |
| S-16 | Low | Production logs printed full error objects. | `middleware/errorHandler.js` | Name and message only in production. Stack only in development. | n/a |
| S-17 | Info | Route IDs relied on a database cast error. | all routers | Explicit ObjectId validation on every `:id` parameter. | `api.test.js` |
| S-18 | Info | 25 test images in `server/uploads/` were inside the ZIP. | n/a | Already gitignored. Not shipped again. | `secrets.test.js` checks the ignore rule |

### Reviewed and found acceptable

* bcrypt cost 12, hashes never returned, never logged (`toPublicJSON`, `select: false`).
* Cookies: `httpOnly`, `secure` in production, `SameSite=Lax`, refresh cookie path-limited to `/api/auth`.
* Ownership checked on every item, image and request mutation. Admin routes protected by `requireAdmin` on the server. A user cannot change their own role or status.
* Mass assignment: Zod strips unknown keys, and update handlers copy an explicit field list.
* Search is regex-escaped (no ReDoS from user patterns). Pagination limits everywhere (max 24 or 100).
* Uploads: real file signature check (JPG, PNG, WebP only), 5 MB, 4 files, memory storage, Cloudinary required in production, storage identifiers come only from our own database.
* Approval uses an atomic conditional update, so two requests cannot both win an item.

## Part 2. The ten features: security review

Each feature was reviewed against the 17-point checklist. Cells show how the point is met. "Test" names the regression test.

| # | Feature | Auth and authorization | Validation and injection | Abuse limits | Privacy | Races | Key test |
|---|---|---|---|---|---|---|---|
| 1 | Show or hide password | n/a (client only) | Toggling only changes `type`. The value is never cleared, stored, logged, or put in a URL. | n/a | Re-hides when the tab is hidden. Button is `type="button"` so it can never submit. | n/a | Manual: not browser tested |
| 2 | Private chat | Participants of that request only, after approval. Everyone else, including admins, gets 404. Suspended users have no valid token. | 1 to 1000 chars, control characters stripped, stored raw and rendered by React as text (never HTML). No edit or delete routes exist. | 20 messages per minute per account, 500 per conversation. | Not in item, dashboard, notification, or admin payloads. Notification text names the sender only. | n/a | `features.test.js` chat suite |
| 3 | Handover code | Only the borrower creates. Only the owner verifies. Admin gets 404. No other route marks a loan as borrowed. | Exactly six digits. | 5 codes per hour per request, 10 creations and 15 verifications per 15 minutes per account, 5 wrong attempts per code. | Only a keyed HMAC is stored. Never in logs, notifications, or any GET. Shown once to the borrower. | Attempt counter increments first (atomic), so parallel guesses cannot beat the limit. Hash cleared on success, so replay fails. | `features.test.js` OTP suite |
| 4 | Saved items | Always the signed-in user. Another user's list cannot be addressed. | ObjectId validated. Removed or missing items rejected. | 120 changes per 15 min, 100 saved max. | Private to the owner. | Unique index. Saving twice is harmless. | wishlist test |
| 5 | Wanted items | Author-only edit, delete, and view of responses (others get 404). Admin moderation enforced server-side. | Lengths, enums, dates validated. Mass assignment ignored. Stored as text. | 5 posts per hour, 10 active per user, 20 responses per hour, 50 per post, duplicate titles blocked by index. | Only name and campus exposed. Responses attach only the responder's own listing. | Unique indexes. | wanted tests |
| 6 | Pickup points and map | Only admins create, edit, deactivate. No public create route. | Coordinates range-checked, both or neither. JSON numbers only (see F-03 below). Names placed with `textContent`. No user-supplied URLs. | Admin only. | No user location is requested, stored, or drawn. Map tiles load only after a click, with an on-screen notice about OpenStreetMap seeing the IP. | Unique name per campus. | pickup test |
| 7 | Impact dashboard | Public but aggregate-only. The endpoint takes no input. | n/a | 60 per 15 min per IP. | Counts only. No names, emails, titles, or per-person data. No environmental estimate is shown (no reliable data). Definitions are shown on the page. | Counts come from one aggregation, items and people deduplicated by ID. | impact test |
| 8 | Availability calendar | Owner only. | Strict `YYYY-MM-DD` validation, no past dates, max 366 days, max one year ahead, 50 ranges. | 40 item changes per hour. | Owner notes visible to the owner only. | Atomic insert rejects overlaps. Re-check after insert closes the race with approvals. Approval re-checks too. | calendar tests |
| 9 | History and reliability | Own records only. No public version. | Query enums and pages validated. | Standard limits. | No scores, no ratings, no cross-user access. | Late flag is computed once, atomically, from server time. | history test |
| 10 | Notifications | Always scoped to the signed-in user. | IDs validated. | 240 per 15 min per account. | No codes, passwords, contact details, or message text. | Chat notifications merge via a partial unique index. | notification tests |

### Defects found in my own new code during review (fixed before delivery)

| ID | Defect | Fix |
|---|---|---|
| F-01 | A first draft of OTP verification compared the code before counting the attempt. Parallel guesses could exceed the limit. | Attempt is counted first in one atomic update, then compared. Regression test fires 20 parallel guesses. |
| F-02 | Chat notifications would have created one row per message, flooding the recipient. | Merged into one unread notification with a counter. |
| F-03 | Pickup coordinates were validated with number coercion, which turns `null` and `""` into `0`, silently placing a point at 0, 0. | JSON numbers only. Regression test clears coordinates and checks they stay empty. |
| F-04 | Secret scanner treated a blank `KEY=` plus the next line as a value (false positive). | Pattern restricted to the same line. |
| F-05 | Two assertions in my own tests were wrong (checked the wrong item, and expected 404 where 403 is correct). | Corrected. |

## Part 3. Interaction review

* **Chat needs approval.** Closed while pending, declined, or cancelled before approval. Read-only after return or cancellation, deleted 90 days after the transaction ends.
* **Handover needs the code.** The only route to `borrowed` is `POST /requests/:id/handover/verify`. A test confirms the old `PATCH /handover` and similar routes return 404.
* **Calendar and requests.** Server checks start date, range, and calendar on request creation and again on approval. Approved and active loans cannot be overwritten by calendar changes.
* **Wishlist and moderation.** Moderator-removed items disappear from saved lists and return if restored. Deleted items remove their saved entries.
* **Wanted responses** never bypass permissions. They notify the author and link a listing, nothing more. The author still sends a normal request.
* **Pickup point snapshot.** The request keeps the point name even if an admin deactivates or renames it later.
* **History, impact, notifications** read the same trusted records. Unfinished requests never count.
* **Suspension** invalidates tokens at once, so every endpoint (chat, saved items, wanted, notifications, history) stops working.
* **Account deletion** removes messages, notifications, saved items, wanted posts and responses, listings, photos, unfinished requests, and reports. Completed loans remain, detached from the deleted person.

## Part 4. Decisions you may want to change

* **Administrators cannot read private messages**, and no API exposes them. This is documented in the Privacy Policy. Consequence: admins cannot investigate abuse inside a chat. A "report a conversation" feature (participant chooses to share it) is the usual next step. It was not built.
* **Contact email is no longer shared** after approval. This is a deliberate change to existing behaviour for privacy. Chat replaces it.
* **Retention:** chat 90 days after the transaction ends, notifications 90 days, sessions 7 days.
* **Handover codes** are shown once, to the borrower only, and cannot be retrieved later.

## Part 5. Remaining risks and limits (honest list)

1. **Tests not yet run.** Highest priority. Expect to fix a few things on first run.
2. **Login lockout is in memory.** It resets on restart and is per server instance. Fine for one instance. For several, move it to MongoDB or Redis.
3. **Registration reveals whether an email is registered.** Unavoidable without email verification. Mitigated by the per-IP limit.
4. **No email verification or password reset exists**, so reset forms (Feature 1) do not exist either.
5. **No two-factor authentication for admins.** A compromised admin account can suspend users and remove content. Use a long unique password. Consider adding 2FA.
6. **No MongoDB transactions.** Multi-step changes use atomic conditional updates with compensating rollbacks. A server crash between two steps could leave an item `reserved` with no active request. A cleanup job is not included.
7. **Polling, not real time.** Chat refreshes every 5 s and notifications every 30 s while the tab is visible.
8. **Frontend hosting headers.** `client/vercel.json` adds nosniff, frame, referrer, and permissions headers. A Content Security Policy needs your final API origin, so it is not set yet. Suggested: `default-src 'self'; img-src 'self' data: https://res.cloudinary.com https://tile.openstreetmap.org; connect-src 'self' https://api.YOURDOMAIN; style-src 'self' 'unsafe-inline'`.
9. **OpenStreetMap tiles** are fine for a small pilot. Their usage policy does not allow heavy production traffic. Use a commercial tile provider if usage grows.
10. **Calendar dates use `APP_TIMEZONE`.** Students in other time zones see the campus date.
11. **Cloudinary image URLs are public**, as are listing photos. Photos of removed listings stay in Cloudinary until the owner deletes the listing.
12. **After deploying this version every user is signed out once** (old tokens lack the new fields). Existing passwords still work.

## Dependencies

`npm audit` could not be run offline. Locked versions were inspected: express 4.22.3, cookie 0.7.2, path-to-regexp 0.1.13, send 0.19.2, body-parser 1.20.9, qs 6.16.2, multer 2.5.0, mongoose 8.24.12, jsonwebtoken 9.0.3, bcrypt 6.0.0, zod 4.6.7, helmet 7.2.0, express-rate-limit 7.5.1, vite 6.4.6, esbuild 0.25.12, react 18.3.1, react-router-dom 7.18.7. None sits in a version range I know to be vulnerable, but that is not a substitute for the real advisory database.

Run, in both `server/` and `client/`:

    npm audit
    npm outdated

Apply fixes with `npm audit fix` (not `--force`), then re-run `npm test` and `npm run build`. `leaflet` 1.9.4 is a new client dependency. Run `npm install` in `client/` to update the lockfile.
