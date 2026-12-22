# ZeroClash

**Appointment booking without double-bookings.** ZeroClash is a small, complete booking product: providers publish their weekly hours and one appointment grid, customers claim open times, and the database itself guarantees that no two customers can ever hold the same slot.

The interface is built around a single idea — **The Day Ledger**: paper, ink, and one honest lime for the time you can still claim. Every time is shown in the provider's own timezone, on the provider's own wall clock.

---

## What is in the box

- **Accounts & sessions** — register or sign in as a customer or a provider. Sessions use an HttpOnly cookie (`zc_session`) and the API also accepts `Authorization: Bearer <token>`. Passwords are hashed with bcrypt. The browser frontend never stores the token in `localStorage`.
- **One grid per provider** — each provider has one appointment length, one buffer after each visit, one timezone, and a minimum-notice window. Start times sit on a fixed grid anchored to local midnight (`slotDurationMinutes + bufferMinutes` apart). There is no multi-service pricing.
- **Weekly availability** — providers publish one or more windows per weekday (local wall-clock times). Slots are computed live from those windows, so hours can change at any time without moving existing bookings.
- **Booking rules** — only customers can book, reschedule, or cancel. Providers set availability and see who booked them.
- **Double-booking proof** — a partial unique index on `{ providerId, startsAt }` where `status: 'confirmed'` makes two confirmed bookings for the same provider and instant impossible, even under concurrent requests. Cancelled and completed bookings leave the index, so a freed slot can be rebooked.
- **Grid lock** — while a provider has any upcoming confirmed booking, their timezone, appointment length, and buffer are locked. Availability hours remain editable. This keeps every promised start time exactly where it was promised.
- **Emails** — confirmation, reschedule, and cancellation notices to both sides, plus exactly one reminder about `REMINDER_HOURS` (default 24) before the appointment. Emails render to the server log when SMTP is not configured.
- **Lifecycle job** — completes past appointments and sends due reminders at most once (guarded by an atomic `reminderSentAt` claim). It runs in-process on `node-cron` and can also be triggered over HTTP for an external scheduler — no paid cron add-on required.
- **Frontend** — React + Vite SPA with a public directory, booking flow, customer appointment ledger (reschedule and cancel with a reason), and a provider workspace (bookings, availability, profile & grid).
- **Docs** — OpenAPI 3 specification served through Swagger UI at `/api/docs` and as raw JSON at `/api/docs.json`.

---

## Tech stack

| Layer | Choice |
| --- | --- |
| Backend | TypeScript, Node.js 22, Express 5, Mongoose 9 (MongoDB), Zod, JWT, bcrypt, Nodemailer, node-cron, Luxon |
| Frontend | React 19, React Router 7, Vite, TypeScript, hand-written CSS, self-hosted Fontsource fonts |
| Tests | Jest + Supertest against a real in-memory MongoDB (`mongodb-memory-server`) |
| Deployment | One free Render Web Service; Express serves the built SPA from `web/dist` |

---

## Repository layout

```
zeroclash/
├─ package.json            npm workspaces root (server + web)
├─ render.yaml             Render Blueprint: one free web service
├─ scripts/local-mongo.mjs starts a local MongoDB for development (no install needed)
├─ server/
│  ├─ src/
│  │  ├─ config/           env parsing, database connection, logger
│  │  ├─ models/           User, ProviderProfile, Booking (with the unique index)
│  │  ├─ modules/          auth, providers, bookings, internal job endpoint
│  │  ├─ services/         slot generation, time helpers, email, notifications
│  │  ├─ jobs/             lifecycle job + node-cron scheduler
│  │  ├─ middleware/       auth, validation, rate limits, error handling
│  │  ├─ docs/openapi.ts   OpenAPI document
│  │  └─ scripts/seed.ts   demo data
│  ├─ tests/               unit + integration suites (Jest, Supertest)
│  └─ .env.example
└─ web/
   └─ src/
      ├─ api/              typed fetch client and shared API types
      ├─ components/       header, slot picker, booking slips, modals…
      ├─ context/          auth + toast providers
      ├─ lib/              timezone/date formatting helpers
      ├─ pages/            home, booking, auth, appointments, provider workspace
      └─ styles.css        "The Day Ledger" design system
```

---

## Quick start (local)

**Requirements:** Node.js 22+ and npm 10+. MongoDB is optional to install: if `MONGODB_URI` points at a local address and nothing is listening there, the npm scripts below start a local MongoDB automatically using the `mongod` binary cached by `mongodb-memory-server` (stored in `~/.cache/mongodb-binaries`, data in `.local-mongo/db`). You can also point `MONGODB_URI` at your own MongoDB or a free MongoDB Atlas cluster.

```bash
# 1. Install workspace dependencies
npm install

# 2. Configure the server (optional locally — defaults work with local MongoDB)
cp server/.env.example server/.env

# 3. Seed demo data (starts local MongoDB if needed)
npm run seed

# 4. Run API (http://localhost:4000) and SPA (http://localhost:5173) together
npm run dev
```

Open <http://localhost:5173>. The Vite dev server proxies `/api` and `/health` to the Express server. Leave that terminal open while you use the app; press `Ctrl+C` to stop it.

To see the production setup locally, build the SPA and start only the server — Express serves the built frontend itself:

```bash
npm run build
npm start          # http://localhost:4000
```

**Checking that it is running**

- <http://localhost:5173> (dev) or <http://localhost:4000> (built) shows the directory.
- `http://localhost:4000/health` returns `{"status":"ok","database":"connected",...}`.
- `http://localhost:4000/api/docs` shows the API reference.
- If the page does not load, look at the terminal running `npm run dev`: the API logs `ZeroClash is listening on http://localhost:4000` and Vite logs `Local: http://localhost:5173/`.

**Local MongoDB helper**

| Command | What it does |
| --- | --- |
| `npm run db` | Runs a local `mongod` in the foreground on `127.0.0.1:27017` (data in `.local-mongo/db`, log in `.local-mongo/mongod.log`) |
| `node scripts/local-mongo.mjs --ensure` | Starts the same `mongod` in the background if the port is free, then exits (already used by `dev`, `start`, and `seed`) |

The helper skips itself when `NODE_ENV=production` or when `MONGODB_URI` points at a remote host, so deployment on Render with Atlas needs no changes. Set `MONGOD_BIN` to use a specific `mongod` executable, or `MONGO_PORT` (with `--ensure` disabled) if you prefer another port. On Windows, if a stray `mongod` keeps running after a crash, stop it from Task Manager or with `Get-Process mongod | Stop-Process`.

### Demo accounts

All seeded accounts use the password **`Password123!`**. The sign-in page has one-click fill buttons for the first two.

| Role | Email | Notes |
| --- | --- | --- |
| Customer | `customer@zeroclash.dev` | Riya Sharma — has upcoming, completed, and cancellable bookings |
| Provider | `meera@zeroclash.dev` | Dr. Meera Iyer, Cardiologist — Asia/Kolkata (IST), 30 min + 5 min buffer, has a locked grid |
| Provider | `arjun@zeroclash.dev` | Arjun Rao, Strategy consultant — Asia/Kolkata (IST), 45 min + 15 min buffer |
| Provider | `ananya@zeroclash.dev` | Dr. Ananya Nair, Dermatologist — Asia/Kolkata (IST), 30 min + 0 min buffer, empty calendar (grid unlocked) |

All demo providers are India-based and use Indian Standard Time (`Asia/Kolkata`), with Monday–Friday availability. `npm run seed -- --reset` clears the demo collections and recreates them (use `--reset` after upgrading from an older seed that used different provider accounts).

---

## Scripts

Run from the repository root:

| Script | What it does |
| --- | --- |
| `npm run dev` | Ensures local MongoDB is up, then runs API (`tsx watch`) and Vite dev server concurrently |
| `npm run db` | Runs local MongoDB in the foreground on `127.0.0.1:27017` |
| `npm run dev:server` / `npm run dev:web` | Runs just one side |
| `npm run build` | Compiles the server (`server/dist`) and builds the SPA (`web/dist`) |
| `npm start` | Starts the compiled server on port 4000, which also serves the SPA (ensures local MongoDB first) |
| `npm run typecheck` | Strict TypeScript check for both workspaces |
| `npm test` | Runs the server Jest suites against an in-memory MongoDB |
| `npm run seed` | Seeds demo data into `MONGODB_URI` (ensures local MongoDB first) |

---

## How booking works

1. **Availability → slots.** Providers publish windows per weekday in their own timezone (for example Mon 09:00–13:00 and 14:00–17:00). A slot may start at any grid point `local midnight + k × (duration + buffer)` that fits entirely inside a window. Gaps caused by DST shifts are skipped rather than shifted.
2. **Notice & horizon.** Slots that begin sooner than `minNoticeMinutes` from now are hidden. The slots endpoint returns the next 10 open days.
3. **Booking.** `POST /api/v1/bookings` re-validates the requested instant against the provider's current grid and availability. The insert relies on the partial unique index; a race with another customer surfaces as `409 SLOT_UNAVAILABLE`.
4. **Reschedule.** `PATCH /api/v1/bookings/:id/reschedule` atomically moves a confirmed booking to another valid open slot and clears `reminderSentAt` so the new time earns its own reminder. The same unique index protects the new instant.
5. **Cancel.** `PATCH /api/v1/bookings/:id/cancel` stores an optional reason (up to 300 characters), frees the slot, and emails both sides. Cancelling an already-cancelled booking returns `409 BOOKING_ALREADY_CANCELLED`.
6. **Grid lock.** `PUT /api/v1/providers/me/profile` rejects changes to timezone, duration, or buffer while the provider has a confirmed booking ending in the future (`409 GRID_LOCKED`). Specialty, bio, minimum notice, and weekly hours stay editable.
7. **Lifecycle.** Every `REMINDER_CRON` tick (default every 5 minutes, UTC) `runLifecycle()` completes confirmed bookings whose `endsAt` has passed, then atomically claims confirmed bookings starting within `REMINDER_HOURS` that have no `reminderSentAt` yet and sends one reminder. A reminder is claimed before sending, so it is sent **at most once**; a failed SMTP attempt is logged and not retried.

---

## API overview

Base path: `/api/v1`. Errors always look like `{ "error": { "code", "message", "details?" } }`. List endpoints return `{ items, pagination }`.

| Method & path | Access | Purpose |
| --- | --- | --- |
| `POST /auth/register` | public | Create a customer or provider account; sets session cookie |
| `POST /auth/login` | public | Sign in; sets session cookie and returns JWT |
| `POST /auth/logout` | public | Clear the session cookie (`204`) |
| `GET /auth/me` | any signed-in | Current user (`id`, `name`, `email`, `role`) |
| `GET /providers` | public | Paged directory of providers (`page`, `limit`) |
| `GET /providers/:id` | public | Public provider profile and grid |
| `GET /providers/:id/slots` | public | Next open days and bookable start times (optional `from` / `to` ISO bounds) |
| `GET /providers/me/profile` | provider | Own profile, including grid lock state |
| `PUT /providers/me/profile` | provider | Update specialty, bio, notice, and (when unlocked) timezone/duration/buffer |
| `GET /providers/me/availability` | provider | Own weekly windows |
| `PUT /providers/me/availability` | provider | Replace weekly windows |
| `POST /bookings` | customer | Book a slot (`{ providerId, startsAt }`) |
| `GET /bookings` | signed-in | Own bookings (`scope=upcoming\|past\|cancelled\|all`, `page`, `limit`) |
| `GET /bookings/:id` | participant | One booking (customers see only their own) |
| `PATCH /bookings/:id/cancel` | customer (owner) | Cancel with optional `{ reason }` |
| `PATCH /bookings/:id/reschedule` | customer (owner) | Move to `{ startsAt }` |
| `POST /internal/jobs/lifecycle` | `x-cron-secret` header | Run the lifecycle job once (only mounted when `CRON_SECRET` is set) |
| `GET /health` | public | Liveness + database connectivity |

Interactive docs: **`/api/docs`** — raw OpenAPI JSON: **`/api/docs.json`**.

### Example: book a slot with curl

```bash
# sign in (stores the cookie)
curl -c cookies.txt -H "Content-Type: application/json" \
  -d '{"email":"customer@zeroclash.dev","password":"Password123!"}' \
  http://localhost:4000/api/v1/auth/login

# find an open time
curl "http://localhost:4000/api/v1/providers/<providerId>/slots"

# claim it
curl -b cookies.txt -H "Content-Type: application/json" \
  -d '{"providerId":"<providerId>","startsAt":"2026-12-24T05:00:00.000Z"}' \
  http://localhost:4000/api/v1/bookings
```

---

## Environment variables

All variables are optional in development except a reachable `MONGODB_URI` if you are not running MongoDB locally. See [`server/.env.example`](server/.env.example) for commented defaults.

| Variable | Default | Notes |
| --- | --- | --- |
| `NODE_ENV` | `development` | `production` requires a private `JWT_SECRET` and forces Secure cookies |
| `PORT` | `4000` | Render injects its own `PORT` |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/zeroclash` | MongoDB connection string |
| `JWT_SECRET` | dev-only fallback | Minimum 32 characters; **must** be set in production |
| `JWT_EXPIRES_IN_DAYS` | `7` | Session lifetime |
| `BCRYPT_ROUNDS` | `10` | Password hashing cost (4–15) |
| `COOKIE_NAME` | `zc_session` | Session cookie name |
| `COOKIE_SECURE` | `false` | Always treated as `true` in production |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated extra allowed origins; same-origin always works |
| `PUBLIC_APP_URL` | `http://localhost:5173` | Base URL used for links in emails |
| `SMTP_HOST` | _(empty)_ | Leave empty to log emails instead of sending |
| `SMTP_PORT` | `587` | SMTP port |
| `SMTP_SECURE` | `false` | `true` for implicit TLS (usually port 465) |
| `SMTP_USER` / `SMTP_PASS` | _(empty)_ | SMTP credentials |
| `EMAIL_FROM` | `ZeroClash <no-reply@zeroclash.local>` | From header on outgoing mail |
| `REMINDER_HOURS` | `24` | How far ahead the single reminder goes out |
| `REMINDER_CRON` | `*/5 * * * *` | In-process lifecycle schedule (UTC) |
| `CRON_SECRET` | _(unset)_ | 16+ characters. Enables `POST /api/v1/internal/jobs/lifecycle`; unset means the route returns 404 |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error`, or `silent` |

---

## Tests

```bash
npm test
```

The suites run serially against a real MongoDB binary managed by `mongodb-memory-server` (downloaded once and cached), so no local database is required. Current coverage:

- `tests/unit/slots.test.ts` — grid math, windows, buffers, notice, DST gaps
- `tests/integration/auth.test.ts` — registration, login, cookies, `/me`, logout, validation
- `tests/integration/providers.test.ts` — directory, profile, availability, grid lock
- `tests/integration/slots.test.ts` — slot listing and timezone handling
- `tests/integration/bookings.test.ts` — booking, uniqueness under races, reschedule, cancel, permissions
- `tests/integration/lifecycle.test.ts` — completion, at-most-once reminders, internal endpoint secret checks

---

## Deploying to Render (free tier)

ZeroClash is designed for a single free **Render Web Service** plus a free **MongoDB Atlas** cluster. No paid Render Cron Job, queue, or Redis is needed.

### 1. Database — MongoDB Atlas free cluster

1. Create a free M0 cluster on [MongoDB Atlas](https://www.mongodb.com/cloud/atlas).
2. Add a database user and allow access from anywhere (`0.0.0.0/0`) or Render's egress addresses.
3. Copy the SRV connection string, e.g. `mongodb+srv://user:pass@cluster0.xxxxx.mongodb.net/zeroclash?retryWrites=true&w=majority`.

### 2. Web service — Blueprint or manual

**Blueprint:** push this repository to GitHub (it is already committed on the `main` branch), then in Render choose **New → Blueprint** and point it at the repo. [`render.yaml`](render.yaml) defines one free Node web service:

- Build command: `npm ci --include=dev && npm run build` (the `--include=dev` is required because `NODE_ENV=production` makes npm skip build-time dev dependencies such as TypeScript and Vite)
- Start command: `npm start`
- Health check: `/health`
- `JWT_SECRET` is generated automatically by Render (`generateValue: true`).

Render prompts you for the `sync: false` values during Blueprint creation: `MONGODB_URI`, `PUBLIC_APP_URL`, `CORS_ORIGINS`, and the optional SMTP / `CRON_SECRET` keys (leave optional ones blank if unused). If you do not know the final URL yet, fill in `https://<service-name>.onrender.com` after the first deploy in **Environment** and redeploy — the app works without it, only email links depend on it.

**Manual:** create a Web Service with the same build/start commands and health check path, runtime Node, Node version `22`.

Set these environment variables in the Render dashboard:

| Key | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `MONGODB_URI` | Your Atlas SRV string (with a database name) |
| `JWT_SECRET` | A long random string (generated automatically by the Blueprint; otherwise `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`) |
| `PUBLIC_APP_URL` | `https://<your-service>.onrender.com` |
| `CORS_ORIGINS` | `https://<your-service>.onrender.com` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Your SMTP provider (optional; without them emails are logged) |
| `CRON_SECRET` | Optional 16+ character secret for the external lifecycle trigger |

`NODE_ENV=production` makes the session cookie `Secure` and refuses to boot with the development `JWT_SECRET`. Because the SPA is served from the same origin as the API, no cross-origin cookie configuration is required.

### 3. Seed demo data (optional, one time)

From your machine, point the seed script at Atlas:

```bash
MONGODB_URI="mongodb+srv://..." npm run seed
# PowerShell: $env:MONGODB_URI="mongodb+srv://..."; npm run seed
```

Or register accounts through the deployed UI. Providers start with an onboarding checklist in their workspace.

### 4. Reminders on the free tier

The compiled server schedules the lifecycle job in-process with `node-cron` (default every 5 minutes, UTC). That works with no extra services. Two caveats on Render's free plan:

- Free web services **spin down after inactivity**, and the in-process timer pauses while the instance sleeps. It resumes on the next wake-up.
- A wake-up takes tens of seconds, so a reminder may arrive a little later than its exact tick.

If you want the timer to fire independently of the web instance, add a **free external scheduler** (for example a cron-job.org job, a GitHub Actions `schedule`, or any uptime pinger that can send a POST) and point it at:

```
POST https://<your-service>.onrender.com/api/v1/internal/jobs/lifecycle
x-cron-secret: <CRON_SECRET>
```

Running it every 5–15 minutes keeps the instance warm and guarantees due reminders and completions are processed. The endpoint is safe to call repeatedly and concurrently: claims are atomic, so each reminder is still sent at most once. If `CRON_SECRET` is not set, the route is not mounted and responds `404`. Wrong or missing secrets receive `401 CRON_UNAUTHORIZED`.

The same free-tier sleep caveat applies to any request, so the first visit after a quiet period may take a few seconds to wake the service.

---

## Behaviour notes & limits

- **At-most-once reminders.** A reminder is claimed in the database before the email is handed to SMTP. If SMTP fails transiently, the reminder is logged as failed and not retried, so customers never get duplicates.
- **Times are always the provider's.** Slots, emails, and every screen render in the provider's IANA timezone with its UTC offset. Customers anywhere see the same wall clock the provider does.
- **One grid per provider.** Appointment length and buffer are provider-wide; there are no per-service durations or prices.
- **No payments or video links.** ZeroClash is a scheduling ledger, not a payment processor.
- **Demo seed is not idempotent across schema changes.** Use `npm run seed -- --reset` to rebuild demo data cleanly.
