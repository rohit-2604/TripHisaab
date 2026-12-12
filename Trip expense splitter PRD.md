# Trip expense splitter PRD

Dec 12, 2026 · @rohit

## Summary

**Working name:** TripHisaab (placeholder; check the name and domain are free before launch).

**Pitch:** Open one link and see, in plain words, whom you pay and who pays you, including what is still owed to the homestay and the car.

TripHisaab is a mobile-first web app for Indian friend and family groups on trips. The organizer adds the people, the bookings and who paid what. Everyone else opens a WhatsApp link and sees a card that says, for example, "You owe ₹3,700: pay Aman ₹2,800 and Bina ₹900". Friends don't download an app or sign up.

**\[Likely\]** It wins on three things the big splitting apps don't offer together:

1. **Bookings paid in parts:** the advance paid, the balance due, the due date, and who will pay it.
2. **A plain-language card for each person**, readable by anyone from a link.
3. **Free with no daily limit**, plus UPI pay buttons and WhatsApp sharing built for India.

## Problem

On a group trip, money is spread across people and across time, and nobody has the full picture until it is too late.

One friend books the train, another pays the homestay advance, a third pays the car advance, and the rest is due at checkout or on the last day. Three things go wrong:

- **Before the trip:** nobody knows how much is still owed to each vendor, by when, or who will pay it.
- **During the trip:** people don't know how much more they should put in.
- **After the trip:** the WhatsApp settle-up chat is long, full of mistakes and awkward, and the person who paid most waits weeks to get money back.

Existing apps mostly solve the third problem. They record bills already paid, not bookings with money still due.

## Users and market

The first users are Indian friend groups of 3 to 10 people planning domestic trips, where one person books and pays most of the advances.

| Persona | Who they are | What they need |
| --- | --- | --- |
| Organizer | The friend who books everything and pays most advances | Add costs fast, see what is due to vendors by date, get money back without chasing |
| Member | Friends, cousins or parents on the trip; may not be comfortable with apps | One clear line: pay whom, how much, by when |
| Household (later) | A couple or family who pay as one | Settle as one unit |

**\[Certain\]** Domestic travel in India is large and growing: 2,948 million domestic tourist visits in 2024, up 17.5% from 2023, according to the tourism ministry's data ([Deccan Herald](https://www.deccanherald.com/amp/story/india%2Ftourism-in-india-accounts-for-140-of-total-international-arrivals-3745477)).

**\[Likely\]** Friend groups in India pay each other by UPI, and trip bookings like homestays and cars with drivers are often paid as an advance plus a balance on arrival. These two habits shape the product.

**\[Guessing\]** College students and young working people are the best first segment: they travel in groups often, are short on money, and care about getting paid back.

## Competitors and our gap

**\[Likely\]** None of the four main options tracks an advance against a booking with a balance due date. That gap, plus plain-language cards and India-first payments, is our wedge.

| App | What it does well | Where it falls short for trip bookings |
| --- | --- | --- |
| [Splitwise](https://www.moneycrashers.com/splitwise-review/) | Simplifies debts; every member can view and fix expenses; Trip Pass covers a group for 30 days | Free plan allows 4 new expenses a day per member, with ads. Pro is $4.99 a month or $39.99 a year in the US App Store. Groups have no admins, so anyone can edit or delete an expense |
| [Tricount](https://www.tricount.com/en/features) | Free, with no ads or daily expense cap; suggested repayments; payment requests; receipts; offline use | Its features page doesn't mention deposits, advances or planned expenses. Card auto-tracking is tied to bunq, a European bank |
| [Google Pay India groups](https://support.google.com/pay/india/answer/12025420?hl=en) | Split inside UPI groups; shows Owed by you, Owed to you and Settled; settle several expenses with one person at once | Its help page mentions no vendor dues or due dates. **\[Likely\]** Every member needs Google Pay |
| [Settle Up](https://apps.apple.com/app/id737534985) | Members view balances through a link without the app; weights; several payers on one expense; future expenses on Premium | No deposits or advances mentioned. Premium starts at $3.99 a month |

**\[Likely\]** Our edge is narrow and can be copied, so it must be backed by an experience the big apps won't build for India: UPI buttons, WhatsApp sharing, rupee formatting and plain-language cards.

## Goals and success metrics

The product works if any member understands what they owe within 5 seconds of opening the link, and the organizer never does settle-up maths or chases people by hand.

**\[Guessing\]** All targets below are first guesses for the first 3 months after launch. Replace them once real trips are running.

| Metric | Target |
| --- | --- |
| Members who open the trip link, per trip | 70% or more |
| Trips that reach Settled | 60% or more |
| Time to add a cost on a phone | Under 30 seconds |
| Money errors (shares not adding up to the total) | 0 |
| Organizers who create a second trip within 6 months | 40% or more |
| Members who later create their own trip | 10% or more |

## What each person sees

Each person gets one card that answers two questions in plain words: whom do I pay, and who pays me?

&#91;embedded content: person cards · 3 states\]

Red means you pay and green means you get money back. The words always say it too, so colour is never the only signal.

### Card rules

1. The headline is one of four: "You owe ₹X", "You get back ₹X", "Still to put in ₹X" or "You're all settled".
2. Under it, one line per person: "Pay Aman ₹2,800" or "Chirag pays you ₹6,100". Each Pay line has a Pay by UPI button.
3. If this person is set to pay a vendor balance, the card says so: "You pay the car balance ₹6,000 on 15 Dec".
4. While vendor balances are still open, transfers show as expected, with the reason: "after checkout; Aman is paying the ₹12,000 homestay balance". If nobody is set to pay a balance yet, the card shows "Still to put in ₹X" and the organizer is asked who will pay it.
5. Every card ends with "Share ₹X · Paid ₹Y" and a "How is this worked out?" link. The link lists each cost, this person's part and what they paid.
6. Member screens never use the words balance, net, debit, credit or settlement. They use owe, get back, pay and paid.
7. Amounts use Indian grouping (₹1,00,000) and hide paise unless they are not zero.
8. The card shows when it was last updated, for example "Updated 2 min ago".

### Wording by situation

| Situation | Headline | Lines under it |
| --- | --- | --- |
| Owes money | You owe ₹3,700 | Pay Aman ₹2,800 · Pay Bina ₹900 |
| Gets money back | You get back ₹8,900 | Chirag pays you ₹6,100 · Divya pays you ₹2,800 |
| Set to pay a vendor balance | Headline as above | Extra line: You pay the homestay balance ₹12,000 at checkout |
| A vendor balance has no payer yet | Still to put in ₹6,100 | Waiting for the organizer to choose who pays the homestay balance |
| Even | You're all settled | Nothing to pay or collect |
| A payment is marked paid | Headline updates | Paid Aman ₹2,800 on 16 Dec |

### Organizer's WhatsApp message

The organizer shares the whole plan in one tap:

```text
Darjeeling trip: who pays whom
Chirag pays Aman ₹6,100
Divya pays Aman ₹2,800
Divya pays Bina ₹900
See your card: <trip link>
```

## MVP features

The MVP has ten features, all used by one organizer, with read-only cards for members. Each feature lists the checks that prove it works.

1. **Organizer account.** As an organizer, I sign up and log in so my trips stay private.
   - Email is unique. Password is at least 8 characters and stored with bcrypt.
   - A failed login says "Email or password is wrong" and never says which one.
   - Sessions last 30 days. Logging out ends the session.
2. **Trips.** As an organizer, I create a trip with a name, place and dates.
   - Name is required; dates are optional.
   - My trips list shows each trip's total cost, amount due to vendors and status.
   - Archived trips are hidden, not deleted.
3. **People.** As an organizer, I add the people on a trip.
   - Names are unique within a trip. Phone and UPI ID are optional.
   - A person with costs or payments can't be deleted, only marked inactive.
4. **Costs.** As an organizer, I add a booking or expense and choose who shares it.
   - Fields: title, category, total, vendor, due date, who is in (all ticked by default) and split type (equal, exact amounts or shares).
   - Exact amounts that don't add up are rejected with the gap shown, for example "₹500 not assigned".
   - An optional "paid now" line records an advance in the same form.
5. **Payments.** As an organizer, I record money paid toward a cost, or from one person to another.
   - The amount must be above zero.
   - Payments above a cost's total are blocked with "Payments are ₹X more than this cost".
   - Deleting a payment updates every number straight away.
6. **Vendor dues and who pays them.** As an organizer, I see what is still owed to each vendor and choose who will pay it.
   - Every cost with money still due appears in a list sorted by due date. Overdue ones are red and labelled "Overdue".
   - Each due can have a planned payer. Cards then show the expected transfers.
7. **Person cards and settle-up.** As a member, I open my card and see whom to pay and who pays me.
   - Cards follow the rules in "What each person sees".
   - A trip of n people needs at most n − 1 transfers.
   - Card amounts across a fully paid trip add up to zero.
8. **Share link.** As an organizer, I send one link that shows the trip read-only.
   - The link carries a random 128-bit token. The organizer can replace it, and the old link stops working.
   - Members tap their name to see their card. Nothing on the page can be edited.
   - The page tells search engines not to index it.
9. **UPI pay buttons and marking paid.** As a member, I pay with one tap. As the organizer, I mark transfers as paid.
   - Pay by UPI opens a UPI payment link with the payee's UPI ID, name, amount and trip name filled in.
   - If the payee has no UPI ID, the card shows "Ask Aman for his UPI ID" instead of the button. A Copy UPI ID button always sits beside Pay by UPI, for phones where the link doesn't open an app.
   - Marking a transfer paid records a member-to-member payment.
10. **WhatsApp sharing.** As an organizer, I share who pays whom in one tap.
    - The button opens WhatsApp with the message shown in "What each person sees".
    - A member who is owed money gets a Remind on WhatsApp button with a prefilled message.

**Not in the MVP:** member logins, members adding expenses, an "I've paid" button for members, households paying as one, receipt photos, budgets, PDF or CSV export, other currencies, Hindi and Bengali screens, and phone apps.

## Money rules and test cases

The money engine is one pure function. Costs and payments go in; shares, card amounts, vendor dues and transfers come out, all in whole paise.

1. **Share of a cost:** equal split divides the total; exact split uses the typed amounts; shares split divides by weight. Leftover paise from rounding go one each to people in the order they were added to the trip.
2. **Paid:** all payments a person made toward costs.
3. **Card amount:** paid − share + money sent to other members − money received from them. Positive means they get money back; negative means they owe.
4. **Due to vendor:** cost total − payments toward that cost.
5. **Expected view:** an open due with a planned payer is treated as paid by that person. If any open due has no planned payer, cards show "Still to put in" instead of transfers.
6. **Transfers:** match the person who owes most with the person owed most, transfer the smaller amount, and repeat. Ties go to whoever was added to the trip first.
7. **Nothing derived is stored:** card amounts and dues are calculated on every request.

```latex
\text{card}_i = \text{paid}_i - \text{share}_i + \text{sent}_i - \text{received}_i
```

Claude Code should write these tests before any screen:

| Test | Input | Expected |
| --- | --- | --- |
| T1 Equal split, leftover paise | ₹1,000 split by 3 | 33,334 + 33,333 + 33,333 paise; the first person added gets the extra paisa |
| T2 Shares | ₹9,000; a couple with weight 2, two singles with weight 1 | Couple ₹4,500; each single ₹2,250 |
| T3 Exact split doesn't add up | ₹9,500 cost; exact amounts total ₹9,000 | Rejected: "₹500 not assigned" |
| T4 Darjeeling mid-trip, no planned payers | Train ₹6,000 for 4 (Aman paid); homestay ₹16,000 for 4 (Bina paid ₹4,000); car ₹9,000 for Aman, Bina, Chirag (Chirag paid ₹3,000); dinner ₹2,400 for 4 (Divya paid) | Due to vendors ₹18,000. Still to put in: Aman ₹3,100, Bina ₹5,100, Chirag ₹6,100, Divya ₹3,700 |
| T5 Darjeeling with planned payers | T4, plus Aman will pay the ₹12,000 homestay balance and Bina the ₹6,000 car balance | Expected transfers: Chirag pays Aman ₹6,100; Divya pays Aman ₹2,800; Divya pays Bina ₹900 |
| T6 Darjeeling final | T4, plus both balances actually paid by Aman and Bina | Aman +₹8,900, Bina +₹900, Chirag −₹6,100, Divya −₹3,700; the same three transfers, no longer marked expected |
| T7 Kitty with money left over | Bina, Chirag and Divya each give Aman ₹5,000; Aman pays an ₹18,000 hotel split by 4 | Aman −₹1,500; the others +₹500 each; Aman pays ₹500 back to each of the three |
| T8 Overpayment | ₹2,000 cost; payments of ₹2,500 | Rejected: "Payments are ₹500 more than this cost" |
| T9 Fully settled | T6, plus the three transfers recorded | Every card says "You're all settled"; trip status is Settled |
| T10 Sum check | Random trips (property test) | Shares add up to each cost total; card amounts add up to minus the open vendor dues |

## Screens and UX rules

The app has eight screens, designed for a 360 px wide phone first.

1. **Sign up and log in.**
2. **My trips:** one card per trip with name, dates, total cost, amount due to vendors and status (Planning, On trip, Settling, Settled).
3. **Trip dashboard (organizer):** top tiles for total cost, paid so far, due to vendors and average per person; the vendor dues list; the who-pays-whom list with Mark paid; the activity log, newest first.
4. **People:** add, edit, mark inactive; optional phone and UPI ID.
5. **Add or edit cost:** one screen, with "paid now" for advances and "who will pay the rest" for the balance.
6. **Record payment:** toward a cost, or from one person to another.
7. **Trip link page (members):** a list of names; tapping one opens that person's card.
8. **Breakdown:** each cost, this person's part, what they paid, and how the card amount is reached.

UX rules:

- Tap targets are at least 44 px tall. Amount fields open the number keypad.
- Adding a cost takes one screen and no more than 6 taps for an equal split.
- All screen text lives in one strings file so Hindi and Bengali can be added later without code changes.
- Text meets WCAG AA contrast. Colour is never the only signal.
- **\[Guessing\]** Pages load in under 2 seconds on a mid-range phone over 4G.

## Build spec for Claude Code

Build the money engine first and prove it with tests T1–T10. Then add the database and screens on top of it.

### Stack

| Layer | Choice |
| --- | --- |
| Server | Node.js 20 + Express |
| Pages | EJS templates, plain CSS, a little vanilla JS |
| Database | PostgreSQL + Prisma; money stored as integer paise |
| Validation | Zod |
| Auth | express-session with sessions stored in Postgres; bcrypt |
| Tests | Vitest |
| Deploy | Docker: one app container plus Postgres |

### Data model

| Table | Fields | Rules |
| --- | --- | --- |
| users | id, name, email, password\_hash, created\_at | Email unique |
| trips | id, owner\_id, name, place, start\_date, end\_date, share\_token, status, created\_at | share\_token unique; status is planning, on\_trip, settling, settled or archived |
| members | id, trip\_id, name, phone, upi\_id, active, sort\_order | Name unique per trip; sort\_order decides rounding and ties |
| costs | id, trip\_id, title, category, total\_paise, vendor, due\_date, split\_type, planned\_payer\_id, created\_at | split\_type is equal, exact or shares; planned\_payer\_id is optional |
| cost\_shares | cost\_id, member\_id, weight, exact\_paise | One row per person in the cost; shares are calculated, not stored |
| payments | id, trip\_id, payer\_id, cost\_id, payee\_id, amount\_paise, paid\_on, method, note, created\_at | Exactly one of cost\_id and payee\_id is set |
| activity\_log | id, trip\_id, action, detail, created\_at | Written on every change |

### API

| Method | Path | What it does |
| --- | --- | --- |
| POST | `/api/auth/signup`, `/api/auth/login`, `/api/auth/logout` | Organizer account |
| GET, POST | `/api/trips` | List or create trips |
| PATCH | `/api/trips/:id` | Edit or archive a trip |
| GET | `/api/trips/:id/summary` | Everything the dashboard and cards need, from the engine |
| POST, PATCH | `/api/trips/:id/members`, `/api/members/:id` | Add or edit people |
| POST, PATCH, DELETE | `/api/trips/:id/costs`, `/api/costs/:id` | Costs, including the planned payer |
| POST, DELETE | `/api/trips/:id/payments`, `/api/payments/:id` | Payments and transfers marked paid |
| POST | `/api/trips/:id/share-link` | Create or replace the share token |
| GET | `/t/:token`, `/t/:token/:memberId` | Member name list and person card |

### Links and formatting

- UPI pay link: `upi://pay?pa=<UPI ID>&pn=<name>&am=<rupees with 2 decimals>&cu=INR&tn=<trip name>`, with each value URL-encoded. **\[Likely\]** Android phones offer a choice of UPI apps; iPhones may open one app or none, which is why Copy UPI ID is always shown.
- WhatsApp: `https://wa.me/?text=<URL-encoded message>`.
- Rupees: `Intl.NumberFormat('en-IN', {style: 'currency', currency: 'INR'})`, with no decimals when paise are zero.

### Folders

```text
triphisaab/
  prisma/schema.prisma
  src/
    money/engine.js        pure engine; no Express or Prisma imports
    money/engine.test.js   tests T1–T10
    money/format.js        rupee formatting
    routes/                auth, trips, members, costs, payments, public
    views/                 EJS pages and the person card partial
    strings/en.json        all screen text
  public/css/app.css
  Dockerfile
  docker-compose.yml
  .env.example
```

### Build order

1. Engine and tests T1–T10, all passing. No screens.
2. Prisma schema and migrations.
3. Organizer sign-up, login and sessions.
4. Trips and people.
5. Costs and payments, with the error messages from the MVP checks.
6. Dashboard, vendor dues and person cards, all fed by the engine.
7. Share link and member pages.
8. UPI and WhatsApp buttons.
9. Docker and deploy.

Give Claude Code this PRD as `PRD.md` in the repo and one step at a time. A good first prompt: "Read PRD.md. Build step 1 only: src/money/engine.js and tests T1–T10. Stop when every test passes."

## Security, privacy and performance

The share link is the biggest exposure, so it must be unguessable, read-only and free of personal details beyond names.

- **Passwords:** bcrypt with cost 12; at most 5 login attempts a minute per IP address.
- **Sessions:** httpOnly, secure, sameSite=lax cookies; a CSRF token on every form.
- **Input and queries:** every request body checked with Zod; database access only through Prisma, never raw SQL built from user input; security headers with helmet.
- **Access:** every organizer query filters by owner, so nobody can open another organizer's trip by changing an id.
- **Share pages:** random 128-bit token, noindex, no phone numbers shown. UPI IDs appear only on the Pay and Copy buttons.
- **Data kept:** names, optional phone and optional UPI ID. Deleting a trip deletes its people, costs and payments.
- **\[Likely\]** India's Digital Personal Data Protection Act applies once strangers use the app. Check what it requires, and publish a privacy page, before the public beta.
- **Backups:** a nightly Postgres dump, kept for 7 days.
- **\[Guessing\]** Performance: a trip with 20 people and 300 costs calculates in under 50 ms, so the MVP needs no caching.

## Launch plan and pricing

Launch free, grow through the trip link, and test paid ideas only after 100 trips have settled.

1. **Private test:** run your own next trip on it, then 5 to 10 friend groups you know. Fix every money question they ask.
2. **Public beta:** a one-page landing site. Every member page ends with "Planning a trip? Make yours in 1 minute". **\[Likely\]** Each trip shows the app to 3 to 10 new people, and that is the main way it grows.
3. **Grow:** college travel clubs, trekking and backpacker groups, and travel pages on Instagram.

Landing page lines to test:

- "Know who pays whom. Before, during and after the trip."
- "Track the homestay advance and the balance due, not just the bills."
- "Friends just open a link. No app, no sign-up."

**\[Guessing\]** Pricing:

- **Free:** everything in the MVP, with no daily limit. This is the direct answer to Splitwise's free limit of 4 new expenses a day.
- **Paid ideas to test later:** a one-time "Trip Plus" per trip (receipts, PDF export, more than one organizer), and tools for small tour organizers who collect advances from many travellers.
- **No ads on member cards:** they would make the one number that matters harder to read.

## Risks and open questions

The biggest risk is trust: one wrong number on a card and a group stops using the app.

| Risk | What we do about it |
| --- | --- |
| A money bug shows a wrong amount | Engine first, tests T1–T10, and the sum check on every request |
| Members don't trust the numbers | "How is this worked out?" on every card; an activity log of every change |
| The organizer gets tired of typing everything | One-screen cost form; members adding expenses is the first post-MVP feature |
| UPI links behave differently on iPhones and in some apps | Copy UPI ID always shown beside Pay by UPI |
| A big app adds vendor dues | Move fast; keep the India-first experience as the reason to stay |
| The name is already taken | Check domain and trademark before building the landing page |

- [ ] What is the final product name?
- [ ] Should households (couples, families) pay as one, and how soon?
- [ ] Do members need to add their own expenses in the first public version?
- [ ] Which paid feature, if any, should be tested first?
- [ ] Which second language comes first, Hindi or Bengali?

## Sources

- [Splitwise review, Money Crashers (November 2026)](https://www.moneycrashers.com/splitwise-review/)
- [Tricount features](https://www.tricount.com/en/features)
- [Google Pay India help: group expenses](https://support.google.com/pay/india/answer/12025420?hl=en)
- [Settle Up on the App Store](https://apps.apple.com/app/id737534985)
- [Deccan Herald on the India Tourism Data Compendium (September 2025)](https://www.deccanherald.com/amp/story/india%2Ftourism-in-india-accounts-for-140-of-total-international-arrivals-3745477)
