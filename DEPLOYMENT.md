# Deployment guide (free hosting)

## Why login used to fail with repeated 401 errors
Login cookies are `SameSite=Lax`. A browser will not send such cookies from one website to an API on a *different* site
(for example a page on `*.vercel.app` calling an API on `*.onrender.com`). Login looked successful, but the very next
request arrived without the cookie, so the server answered 401 every time.

**The fix:** the API server now also serves the built website, so the pages and the API share ONE address.
Cookies then work with no custom domain and no extra cost. Do not host the website and API on two different free domains.

## Recommended free setup (one service)
1. **MongoDB Atlas** (free M0 cluster): see section 1 below.
2. **Cloudinary** (free plan): see section 2 below.
3. **Render** (free web service): New > Blueprint, pick this repository. It reads `render.yaml`.
   Render generates the two JWT secrets for you. Type in `MONGODB_URI` and the three `CLOUDINARY_*` values in the dashboard.
   After the first deploy, copy your service address (for example `https://borrowbox.onrender.com`) into `CLIENT_ORIGIN`, then redeploy.
4. Create the first admin (section 5 below).

Free Render services go to sleep after about 15 minutes without visitors, so the first page load afterwards can take up to a minute.

## Using separate hosts anyway (advanced)
Only works with one custom domain and subdomains (for example `app.example.com` and `api.example.com`). The older steps follow.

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
