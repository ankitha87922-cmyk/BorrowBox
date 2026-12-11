# BorrowBox

A campus item-sharing platform. Students list items they can lend and request items they need.

Stack: React + Vite, Node.js + Express, MongoDB Atlas + Mongoose, JWT in httpOnly cookies, bcrypt, Lucide icons, Cloudinary for images, Leaflet and OpenStreetMap for the pickup map.

## Features

Listings, search and filters, borrow requests, approval, **six-digit OTP handover**, return management, dashboards, admin tools, plus:
show/hide password, private transaction chat, saved items, wanted-item posts, admin-managed pickup points with map, availability calendar, campus impact page, borrowing history, and persistent notifications.

## Structure

- `server/` Express API: `src/models`, `src/routes`, `src/middleware`, `src/services`, `src/utils`, `scripts`, `test`
- `client/` React app: `src/pages`, `src/components`, `src/context`, `src/lib`, `src/styles`
- `SECURITY_AUDIT.md` findings, fixes, per-feature review, remaining risks
- `DEPLOYMENT.md` production steps. `PROGRESS.md` status and launch checklist.

## Local setup

1. Node.js 20 or newer.
2. `npm run install:all`
3. Copy `server/.env.example` to `server/.env` and fill it in. If your Atlas password contains `@`, `:`, `/` or `?`, URL-encode it (`@` becomes `%40`).
4. Create the first admin: set `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` in `server/.env`, run `npm --prefix server run create-admin`, then delete the password line.
5. `npm run dev:server` and `npm run dev:client`, then open http://localhost:5173
6. Sign in as admin and add real campus pickup points under Admin, Pickup points. None are bundled.

## Tests

    npm --prefix server test           # unit, secret scan, and API integration tests (in-memory MongoDB)
    npm --prefix server run test:unit  # only the dependency-free logic tests
    npm --prefix server run check:secrets

The first integration run downloads a MongoDB binary and needs network access.

## Before launch

Fill in every highlighted `[PLACEHOLDER]` on the Privacy Policy and Terms pages. Rotate any database password that was ever in a committed file. Work through `PROGRESS.md`.
