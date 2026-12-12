# TripHisaab

Trip expense splitter for Indian friend groups: bookings paid in parts, a plain-language card per person, UPI and WhatsApp buttons. Product spec: `Trip expense splitter PRD.md`. Progress: `CHECKLIST.md`.

Stack: Node + Express, MongoDB (Mongoose), plain HTML/CSS/JS pages calling a JSON API.

## Run locally

Needs Node 20+ and MongoDB on `127.0.0.1:27017`.

```sh
npm install
cp .env.example .env        # local settings
npm run db:setup            # build indexes
npm run dev                 # http://localhost:3000
```

## Test

```sh
npm test                    # engine, card wording, models, API (uses the local triphisaab_test databases)
npm start                   # in another terminal, then:
npm run test:ui             # clicks through the screens in Edge at 360 px; screenshots in ui-shots/
```

## Production

Settings go in `.env.production` (git-ignored): `MONGODB_URI`, `MONGODB_DB`, `SESSION_SECRET` (32+ random characters), and optionally `APP_URL` (used in share links). Serve it over HTTPS: login cookies are secure-only.

- Atlas: `npm run db:setup:prod`, then `docker build -t triphisaab . && docker run -d --env-file .env.production -p 3000:3000 triphisaab`
- Self-hosted MongoDB with nightly backups: `docker compose up -d --build`
- If `mongodb+srv://` fails with `querySrv ECONNREFUSED` on your machine, set `DNS_SERVERS=1.1.1.1,8.8.8.8`.

## Layout

```
src/money/       engine.js (pure money maths), card.js (card wording), format.js (rupees; also served to the browser)
src/models/      Mongoose models
src/routes/      auth, trips, members, costs, payments, public (trip link)
src/services/    loading trip data, summaries for the dashboard and cards
src/strings/     en.json: all screen text
public/          HTML pages, css/app.css, js/ (one script per page)
```
