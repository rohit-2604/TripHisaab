// Clicks through the real screens in Edge at phone size (360 px) and saves screenshots.
// Usage: start the app (npm start), then: node scripts/ui-smoke.js [baseUrl] [outDir]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const base = process.argv[2] || 'http://localhost:3000';
const out = process.argv[3] || 'ui-shots';
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' });
const context = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await context.newPage();
const problems = [];
page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
page.on('dialog', (d) => d.accept());
const shot = (name) => page.screenshot({ path: path.join(out, `${name}.png`), fullPage: true });
const ready = () => page.waitForFunction(() => !document.body.classList.contains('loading'));
const step = (msg) => console.log(`- ${msg}`);

const email = `ui${Date.now()}@example.com`;
await page.goto(base);
await ready();
await shot('00-onboarding');
await page.click('#next');
await page.click('#next');
await shot('00-onboarding-last');
await page.goto(`${base}/signup`);
await ready();
await shot('01-signup');
await page.fill('#name', 'Rohit');
await page.fill('#email', email);
await page.fill('#password', 'longenough');
await page.click('button:has-text("Create account")');
await page.waitForURL('**/trips');
await ready();
step('signed up');

await page.click('#new-trip');
await page.fill('#name', 'Darjeeling trip');
await page.fill('#place', 'Darjeeling');
await page.fill('#start', '2026-12-13');
await page.fill('#end', '2026-12-17');
await page.click('button:has-text("Create trip")');
await page.waitForURL('**/people?**');
await ready();
const tripId = new URL(page.url()).searchParams.get('trip');
step('trip created');

for (const [name, upi] of [['Aman', 'aman@okaxis'], ['Bina', 'bina@oksbi'], ['Chirag', ''], ['Divya', '']]) {
  await page.fill('#name', name);
  await page.fill('#upi', upi);
  await page.click('#save');
  await page.waitForSelector(`#people h3:has-text("${name}")`);
}
await shot('02-people');
step('people added');

async function addCost({ title, total, payer, paid, due, skip = [], category = 'other' }) {
  await page.goto(`${base}/cost?trip=${tripId}`);
  await ready();
  await page.fill('#title', title);
  await page.fill('#total', total);
  await page.click(`.chips label.cat-${category}`);
  for (const name of skip) await page.click(`label:has-text("${name}")`);
  if (payer) {
    await page.selectOption('#payer', { label: payer });
    if (paid) await page.fill('#paid', paid);
  }
  if (due) await page.fill('#due', due);
  await page.click('#save');
  await page.waitForURL(`**/trip?id=${tripId}`);
  await ready();
}
await addCost({ title: 'Train', category: 'travel', total: '6000', payer: 'Aman' });
await addCost({ title: 'Homestay', category: 'stay', total: '16000', payer: 'Bina', paid: '4000', due: '2026-12-17' });
await addCost({ title: 'Car', category: 'transport', total: '9000', payer: 'Chirag', paid: '3000', due: '2026-12-15', skip: ['Divya'] });
await addCost({ title: 'Dinner', category: 'food', total: '2400', payer: 'Divya' });
await shot('03-dashboard-unplanned');
step(`dashboard tiles: ${(await page.locator('.header-card .mini-stats .value').allTextContents()).join(' | ')}`);
step(`menu: ${(await page.locator('#menu .menu-item .title').allTextContents()).join(' | ')}`);
await page.goto(`${base}/trip?id=${tripId}&view=people`);
await ready();
await page.locator('#cards').screenshot({ path: path.join(out, '03b-each-person.png') });
await page.goto(`${base}/trip?id=${tripId}&view=bookings`);
await ready();
await shot('03c-bookings');

// Exact split that doesn't add up shows the gap.
await page.goto(`${base}/cost?trip=${tripId}`);
await ready();
await page.fill('#title', 'Jeep');
await page.fill('#total', '9500');
await page.check('input[value=exact]', { force: true });
const exacts = page.locator('.person-pick .exact');
for (let i = 0; i < 3; i++) await exacts.nth(i).fill('3000');
await page.click('.person-pick label:has-text("Divya")');
step(`exact split hint: ${await page.textContent('#split-status')}`);
await page.click('#save');
await page.waitForSelector('#error:not(:empty)');
step(`exact split error: ${await page.textContent('#error')}`);
await shot('04-cost-exact-error');

// Choose who pays the vendor balances, on the Bookings page.
await page.goto(`${base}/trip?id=${tripId}&view=bookings`);
await ready();
await page.locator('#dues > li').nth(0).locator('.choices button', { hasText: 'Bina' }).click();
await page.waitForSelector('#dues > li:nth-child(1) .choices button[aria-pressed=true]:has-text("Bina")');
await page.locator('#dues > li').nth(1).locator('.choices button', { hasText: 'Aman' }).click();
await page.waitForSelector('#dues > li:nth-child(2) .choices button[aria-pressed=true]:has-text("Aman")');
// "Add a payment" under a booking opens with the chosen person as the payer.
await page.locator('#dues > li').nth(0).locator('a', { hasText: 'Add a payment' }).click();
await page.waitForSelector('#payer option', { state: 'attached' });
const chosenPayer = await page.$eval('#payer', (el) => el.selectedOptions[0].textContent);
const chosenCost = await page.$eval('#cost', (el) => el.selectedOptions[0].textContent);
step(`payment from booking: ${chosenPayer} | ${chosenCost} | ₹${await page.inputValue('#amount')}`);
if (chosenPayer !== 'Bina') problems.push(`payer should be Bina, got ${chosenPayer}`);
await page.goto(`${base}/trip?id=${tripId}&view=settle`);
await ready();
await page.waitForSelector('#transfers .title');
step(`who pays whom: ${(await page.locator('#transfers .title').allTextContents()).join(' | ')}`);
await shot('05-dashboard-expected');
await page.goto(`${base}/trip?id=${tripId}&view=bookings`);
await ready();
await shot('05b-bookings-page');
await page.goto(`${base}/trip?id=${tripId}&view=payments`);
await ready();
await shot('05c-payments-page');
await page.goto(`${base}/trips`);
await ready();
await shot('05d-my-trips');
await page.goto(`${base}/cost?trip=${tripId}`);
await ready();
await page.fill('#title', 'Car travel');
await page.click('#calc-open');
for (const k of ['1', '5', '00', '+', '2', '5', '00']) await page.click(`.calc-keys button[data-key="${k}"]`);
step(`calculator: ${await page.textContent('#calc-expr')} ${await page.textContent('#calc-result')} | ${await page.textContent('#calc-use')}`);
await page.screenshot({ path: path.join(out, '05f-calculator.png'), fullPage: false });
await page.click('#calc-use');
if ((await page.inputValue('#total')) !== '4000') problems.push(`calculator gave ${await page.inputValue('#total')}`);
await page.selectOption('#payer', { label: 'Bina' });
await page.fill('#paid', '2000');
step(`cost form rest line: ${await page.textContent('#rest-amount')}`);
await shot('05e-cost-form');
await page.goto(`${base}/trip?id=${tripId}&view=settings`);
await ready();

const shareUrl = await page.inputValue('#share-url');
// The share link: the whole trip, view only. Check it logged out, as a friend would see it.
const guest = await (await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })).newPage();
guest.on('console', (m) => m.type() === 'error' && problems.push(`guest console: ${m.text()}`));
guest.on('pageerror', (e) => problems.push(`guest page error: ${e.message}`));
const guestReady = () => guest.waitForFunction(() => !document.body.classList.contains('loading'));
const editControls = () => guest.$$eval('.fab, .bottom-nav, #add-cost, #add-payment, .choices, .row-actions, .paid-list a.button, #transfers button, a[href*="/cost?"], a[href*="/payment?"], #trip-form', (els) => els.length);
for (const v of ['', '?view=bookings', '?view=people', '?view=settle', '?view=payments', '?view=activity']) {
  await guest.goto(shareUrl + v);
  await guestReady();
  await guest.waitForSelector('#view-only:not(.hidden)');
  const n = await editControls();
  if (n) problems.push(`share link${v || ' overview'}: ${n} edit controls showing`);
  if (await guest.$('.view-only-note a')) problems.push(`share link${v}: guest sees the owner's edit link`);
}
await guest.goto(shareUrl + '?view=settings');
await guestReady();
if (!(await guest.isVisible('#menu'))) problems.push('share link: settings view not refused');
step(`share link menu: ${(await guest.locator('#menu .title').allTextContents()).join(', ')}`);
await guest.goto(shareUrl);
await guestReady();
step(`share link note: ${await guest.textContent('#view-only')}`);
await guest.screenshot({ path: `${out}/06-share-overview.png`, fullPage: true });
await guest.goto(shareUrl + '?view=people');
await guestReady();
await guest.screenshot({ path: `${out}/06b-share-people.png`, fullPage: true });
const divyaCard = await guest.getAttribute('.plan-name:has-text("Divya")', 'href');
await guest.goto(divyaCard);
await guest.waitForSelector('.card');
step(`Divya's card: ${await guest.textContent('.card .headline')} / ${(await guest.locator('.card .line .text').allTextContents()).join(' | ')}`);
step(`pay link: ${await guest.getAttribute('.card .line a.button', 'href')}`);
await guest.screenshot({ path: `${out}/07-member-card-divya.png`, fullPage: true });
await guest.click('text=How is this worked out?');
await guest.waitForSelector('table.breakdown');
await guest.screenshot({ path: `${out}/08-breakdown-divya.png`, fullPage: true });

// The owner opening the link is offered the editable page.
await page.goto(shareUrl + '?view=bookings');
await ready();
const ownerLink = await page.getAttribute('.view-only-note a', 'href');
step(`owner on share link: edit link -> ${ownerLink}`);
if (ownerLink !== `/trip?id=${tripId}&view=bookings`) problems.push(`owner edit link is ${ownerLink}`);

// Tap targets: anything clickable shorter than 44 px?
await page.goto(`${base}/trip?id=${tripId}`);
await ready();
const small = await page.evaluate(() =>
  [...document.querySelectorAll('a, button, input, select, summary')]
    .filter((el) => el.offsetParent && el.getBoundingClientRect().height < 44 && !['checkbox', 'radio'].includes(el.type))
    .map((el) => `${el.tagName.toLowerCase()} "${(el.textContent || el.id).trim().slice(0, 30)}" ${Math.round(el.getBoundingClientRect().height)}px`),
);
step(`tap targets under 44px on dashboard: ${small.length ? small.join('; ') : 'none'}`);

await browser.close();
console.log(problems.length ? `\nProblems:\n${problems.join('\n')}` : '\nNo console errors.');
