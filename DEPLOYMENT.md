# Deployment guide

Cookies are `SameSite=Lax`, so the frontend and API must share a registrable domain.
Use a custom domain with subdomains, for example `borrowbox.example` (frontend) and `api.borrowbox.example` (API).
Hosting the two on unrelated default domains (for example `*.vercel.app` and `*.onrender.com`) will break login.

## 1. MongoDB Atlas
Create a cluster and a database user. Restrict network access to your API host's IPs if your host supports static IPs, otherwise allow `0.0.0.0/0` and rely on a strong database password. Copy the connection string into `MONGODB_URI`.

## 2. Cloudinary
Create an account and copy cloud name, API key, and API secret. The API refuses to start in production without them.

## 3. API (Render, Railway, Fly, or similar)
Root directory `server`, build `npm install`, start `npm start`. Environment variables:
`NODE_ENV=production`, `MONGODB_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` (different, 32+ chars),
`CLIENT_ORIGIN=https://borrowbox.example`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`,
`APP_TIMEZONE` (for example `Asia/Kolkata`), `TRUST_PROXY_HOPS=1` (number of proxies in front of the API), optionally `OTP_SECRET`.
Run a single API instance, or move the login lockout to a shared store first (see SECURITY_AUDIT.md).
Attach `api.borrowbox.example` as a custom domain. Health check path: `/api/health`.

## 4. Frontend (Vercel, Netlify, or similar)
Root directory `client`, build `npm run build`, output `dist`. Set `VITE_API_URL=https://api.borrowbox.example`. Attach `borrowbox.example`. SPA rewrites are already configured (`vercel.json`, `_redirects`).

## 5. First admin
Run `npm --prefix server run create-admin` once against the production database (temporarily export the ADMIN_* variables), then remove them.

## 6. Final verification
Work through the checklist in `PROGRESS.md` on the live custom domain.

## Upgrading from the previous version

* Every user is signed out once. Passwords still work.
* New collections and indexes (sessions, messages, notifications, saved items, wanted posts, pickup points, audit log) are created automatically at startup. TTL indexes delete expired sessions, messages, and notifications.
* Existing approved requests must now be handed over with the six-digit code. The old direct handover route is gone.
* Request payloads no longer include the other student's email.
* Add real pickup points in Admin before announcing the map feature.
* **Rotate the MongoDB Atlas database password** if the old `.env.example` was ever shared, uploaded, or committed.
* Add a Content Security Policy at the frontend host once the API origin is final (see SECURITY_AUDIT.md, risk 8).
