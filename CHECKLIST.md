# TripHisaab build checklist

Source: `Trip expense splitter PRD.md`. Stack changed from the PRD:

| PRD | This build |
| --- | --- |
| PostgreSQL + Prisma | MongoDB + Mongoose (money still stored as integer paise) |
| express-session in Postgres | express-session + connect-mongo |
| EJS templates | Plain HTML + CSS + a little vanilla JS, calling the JSON API |
| Docker: app + Postgres | Docker: app + MongoDB |

Everything else (Node 20+, Express, Zod, bcrypt, Vitest, helmet) stays.

## Step 1 — Money engine (no screens, no DB)
- [x] `src/money/format.js`: Indian rupee formatting (₹1,00,000, no paise when zero), rupee-text → paise parsing, UPI amount (2 decimals)
- [x] `src/strings/en.json` + loader: all text, including engine error messages
- [x] `src/money/engine.js`: one pure function, whole paise in and out, no Express/Mongo imports
  - [x] Shares: equal / exact / weighted; leftover paise one each in the order people were added
  - [x] Paid, sent, received, card amount = paid − share + sent − received
  - [x] Vendor dues = total − payments toward the cost, sorted by due date, overdue flag
  - [x] Expected view: planned payer treated as having paid the open due; any unplanned due → "Still to put in", no transfers
  - [x] Transfers: biggest debtor ↔ biggest creditor, ties to earliest added, ≤ n − 1 transfers
  - [x] Validation errors: "₹500 not assigned", "Payments are ₹500 more than this cost", amount > 0
  - [x] Sum check on every call (shares = totals; cards = −open dues)
- [x] `src/money/engine.test.js`: T1–T10 all passing

## Step 2 — Database models (Mongoose)
- [x] users (email unique), trips (share token unique, status enum), members (name unique per trip, ignoring case; sortOrder), costs (+ embedded shares), payments (exactly one of cost/payee), activity log
- [x] Integer-paise validators on every money field; cost split checked with the engine's own rules
- [x] Indexes (`npm run db:setup` local, `npm run db:setup:prod` Atlas); trip delete removes its people, costs, payments and log
- [x] Local MongoDB 7 for dev/tests (`.env`), Atlas for production (`.env.production`)

## Step 3 — Organizer accounts
- [x] Sign up / log in / log out; bcrypt cost 12; password ≥ 8 chars
- [x] "Email or password is wrong" on any failed login
- [x] 30-day sessions in Mongo; httpOnly, secure, sameSite=lax cookies; CSRF token on every change (X-CSRF-Token header)
- [x] Login rate limit: 5 a minute per IP

## Step 4 — Trips and people
- [x] Create / edit / archive trips (archived hidden, not deleted); name required, dates optional
- [x] My trips list: total cost, due to vendors, status
- [x] Add / edit people; optional phone and UPI ID; people with costs or payments can only be marked inactive
- [x] Every query filtered by owner

## Step 5 — Costs and payments
- [x] Cost form: title, category, total, vendor, due date, who is in (all ticked), split type, "paid now", "who will pay the rest"
- [x] Payment toward a cost or person to person; delete a payment
- [x] PRD error messages; Zod on every body; activity log on every change

## Step 6 — Dashboard, dues and cards (engine-fed)
- [x] Tiles: total cost, paid so far, due to vendors, average per person
- [x] Vendor dues list (Overdue in red + label), planned payer picker
- [x] Who-pays-whom list with Mark paid
- [x] Person card: 4 headlines, Pay/pays-you lines, vendor balance line, expected-with-reason, "Share ₹X · Paid ₹Y", "How is this worked out?", "Updated 2 min ago"
- [x] Member words only: owe, get back, pay, paid
- [x] Activity log, newest first

## Step 7 — Share link and member pages
- [x] 128-bit random token; replace token kills the old link
- [x] `/t/:token` name list, `/t/:token/:memberId` card, breakdown page; read-only; noindex; no phone numbers

## Step 8 — UPI and WhatsApp
- [x] `upi://pay?pa=&pn=&am=&cu=INR&tn=` (URL-encoded); Copy UPI ID always beside it; "Ask Aman for his UPI ID" when missing
- [x] WhatsApp share of who pays whom; Remind on WhatsApp for members who are owed

## Step 9 — Docker and deploy
- [x] Dockerfile, docker-compose (app + mongo), `.env.example`
- [x] Nightly mongodump, kept 7 days (backup service in docker-compose; `scripts/backup.sh` works with any URI)
- [ ] Not yet run: `docker compose up` (Docker Desktop was not running)

## Cross-cutting UX
- [x] 360 px first; tap targets ≥ 44 px; number keypad on amount fields
- [x] Equal-split cost in ≤ 6 taps on one screen
- [x] WCAG AA contrast; colour never the only signal
- [x] Every member page ends with "Planning a trip? Make yours in 1 minute"

## How it was checked
- `npm test`: engine T1–T10, card wording table, models, and the API end to end (Darjeeling trip, CSRF, ownership, share link, rate limit)
- `npm run test:ui`: clicks through every screen in Edge at 360 px and saves screenshots (needs `npm start` running)
