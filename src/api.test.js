// API tests against the local MongoDB (database MONGODB_TEST_DB + "_api", wiped each run).
import './config.js';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { connectDb, disconnectDb } from './db/connect.js';
import { syncAllIndexes } from './models/index.js';
import { createApp } from './app.js';
import http from 'node:http';
import WebSocket from 'ws';
import { attachLive, watchers, CLOSE_NOT_FOUND, CLOSE_GONE } from './live.js';

let app;
const R = (rupees) => rupees * 100;

/** A logged-in organizer: a supertest agent that keeps cookies and sends the CSRF token. */
async function organizer(email = `o${Date.now()}${Math.random()}@example.com`) {
  const agent = request.agent(app);
  let csrf = (await agent.get('/api/auth/me')).body.csrfToken;
  const res = await agent.post('/api/auth/signup').set('X-CSRF-Token', csrf).send({ name: 'Rohit', email, password: 'longenough' });
  expect(res.status).toBe(201);
  csrf = res.body.csrfToken;
  const send = (method) => (url, body) => agent[method](url).set('X-CSRF-Token', csrf).send(body);
  return { agent, email, get: (url) => agent.get(url), post: send('post'), patch: send('patch'), del: send('delete') };
}

beforeAll(async () => {
  await connectDb({ dbName: `${process.env.MONGODB_TEST_DB || 'triphisaab_test'}_api` });
  await mongoose.connection.dropDatabase();
  await syncAllIndexes();
  app = createApp({ loginLimit: 1000 });
});
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectDb();
});

describe('accounts', () => {
  it('signs up, logs out, logs back in', async () => {
    const o = await organizer('rohit@example.com');
    expect((await o.get('/api/auth/me')).body.user.email).toBe('rohit@example.com');
    expect((await o.post('/api/auth/logout')).status).toBe(200);
    expect((await o.get('/api/auth/me')).body.user).toBeNull();

    const csrf = (await o.get('/api/auth/me')).body.csrfToken;
    const ok = await o.agent.post('/api/auth/login').set('X-CSRF-Token', csrf).send({ email: 'ROHIT@example.com', password: 'longenough' });
    expect(ok.status).toBe(200);
  });

  it('never says which of email or password was wrong', async () => {
    await organizer('known@example.com');
    const agent = request.agent(app);
    const csrf = (await agent.get('/api/auth/me')).body.csrfToken;
    const wrongPass = await agent.post('/api/auth/login').set('X-CSRF-Token', csrf).send({ email: 'known@example.com', password: 'nopenopenope' });
    const wrongEmail = await agent.post('/api/auth/login').set('X-CSRF-Token', csrf).send({ email: 'nobody@example.com', password: 'nopenopenope' });
    expect(wrongPass.status).toBe(401);
    expect(wrongPass.body.error).toBe('Email or password is wrong');
    expect(wrongEmail.body.error).toBe('Email or password is wrong');
  });

  it('rejects short passwords and duplicate emails', async () => {
    await organizer('dup@example.com');
    const agent = request.agent(app);
    const csrf = (await agent.get('/api/auth/me')).body.csrfToken;
    const short = await agent.post('/api/auth/signup').set('X-CSRF-Token', csrf).send({ name: 'A', email: 'a@example.com', password: 'short' });
    expect(short.body.error).toBe('Password must be at least 8 characters');
    const dup = await agent.post('/api/auth/signup').set('X-CSRF-Token', csrf).send({ name: 'A', email: 'Dup@example.com', password: 'longenough' });
    expect(dup.status).toBe(409);
  });

  it('refuses changes without the CSRF token', async () => {
    const o = await organizer();
    const res = await o.agent.post('/api/trips').send({ name: 'No token' });
    expect(res.status).toBe(403);
  });

  it('limits login attempts to 5 a minute', async () => {
    const limited = createApp({ loginLimit: 5 });
    const agent = request.agent(limited);
    const csrf = (await agent.get('/api/auth/me')).body.csrfToken;
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await agent.post('/api/auth/login').set('X-CSRF-Token', csrf).send({ email: 'x@example.com', password: 'whatever1' })).status);
    expect(codes).toEqual([401, 401, 401, 401, 401, 429]);
  });

  it('needs a login for organizer routes', async () => {
    expect((await request(app).get('/api/trips')).status).toBe(401);
  });
});

describe('the Darjeeling trip, end to end', () => {
  let o;
  let tripId;
  const ids = {};
  const cost = {};

  beforeAll(async () => {
    o = await organizer();
    tripId = (await o.post('/api/trips', { name: 'Darjeeling trip', place: 'Darjeeling', startDate: '2026-12-13', endDate: '2026-12-17' })).body.trip.id;
    for (const [name, upiId, phone] of [['Aman', 'aman@okaxis', '9876543210'], ['Bina', 'bina@oksbi', ''], ['Chirag', '', ''], ['Divya', '', '']]) {
      const res = await o.post(`/api/trips/${tripId}/members`, { name, upiId, phone });
      expect(res.status).toBe(201);
      ids[name] = res.body.member.id;
    }
  });

  const all = () => Object.values(ids).map((memberId) => ({ memberId }));
  const summary = async () => (await o.get(`/api/trips/${tripId}/summary`)).body;

  it('rejects a duplicate name, ignoring case', async () => {
    const res = await o.post(`/api/trips/${tripId}/members`, { name: 'aman' });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Someone on this trip already has that name');
  });

  it('adds the four costs with their advances', async () => {
    const add = async (body) => {
      const res = await o.post(`/api/trips/${tripId}/costs`, body);
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      return res.body.cost.id;
    };
    cost.train = await add({ title: 'Train', category: 'travel', totalPaise: R(6000), shares: all(), paidNow: { payerId: ids.Aman, amountPaise: R(6000) } });
    cost.homestay = await add({ title: 'Homestay', category: 'stay', totalPaise: R(16000), dueDate: '2026-12-17', shares: all(), paidNow: { payerId: ids.Bina, amountPaise: R(4000) } });
    cost.car = await add({
      title: 'Car',
      category: 'transport',
      totalPaise: R(9000),
      dueDate: '2026-12-15',
      shares: [{ memberId: ids.Aman }, { memberId: ids.Bina }, { memberId: ids.Chirag }],
      paidNow: { payerId: ids.Chirag, amountPaise: R(3000) },
    });
    cost.dinner = await add({ title: 'Dinner', category: 'food', totalPaise: R(2400), shares: all(), paidNow: { payerId: ids.Divya, amountPaise: R(2400) } });

    const s = await summary();
    expect(s.totals.duePaise).toBe(R(18000));
    expect(s.mode).toBe('unplanned');
    expect(s.dues.map((d) => d.title)).toEqual(['Car', 'Homestay']);
    expect(s.whatsapp.text).toContain('Still to put toward unpaid bookings');
    expect(s.whatsapp.text).toContain('Chirag: ₹4,000');
  });

  it('rejects exact amounts that do not add up', async () => {
    const res = await o.post(`/api/trips/${tripId}/costs`, {
      title: 'Jeep',
      totalPaise: R(9500),
      splitType: 'exact',
      shares: [{ memberId: ids.Aman, exactPaise: R(4500) }, { memberId: ids.Bina, exactPaise: R(4500) }],
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('₹500 not assigned');
  });

  it('rejects overpayment', async () => {
    const res = await o.post(`/api/trips/${tripId}/payments`, { payerId: ids.Aman, costId: cost.car, amountPaise: R(6500) });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Payments are ₹500 more than this cost');
  });

  it('shows expected transfers once planned payers are chosen', async () => {
    const current = (await o.get(`/api/costs/${cost.homestay}`)).body.cost;
    const edit = async (id, plannedPayerId) => {
      const c = (await o.get(`/api/costs/${id}`)).body.cost;
      const res = await o.patch(`/api/costs/${id}`, {
        title: c.title,
        category: c.category,
        totalPaise: c.totalPaise,
        dueDate: c.dueDate?.slice(0, 10),
        splitType: c.splitType,
        shares: c.shares.map((s) => ({ memberId: String(s.memberId) })),
        plannedPayerId,
      });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
    };
    expect(current.title).toBe('Homestay');
    await edit(cost.homestay, ids.Aman);
    await edit(cost.car, ids.Bina);

    const s = await summary();
    expect(s.mode).toBe('expected');
    const names = Object.fromEntries(s.members.map((m) => [m.id, m.name]));
    expect(s.transfers.map((tr) => `${names[tr.fromId]}>${names[tr.toId]} ${tr.amountPaise / 100}`)).toEqual([
      'Chirag>Aman 6100',
      'Divya>Aman 2800',
      'Divya>Bina 900',
    ]);
    expect(s.whatsapp.text).toBe(
      ['Darjeeling trip: who pays whom', 'Chirag pays Aman ₹6,100', 'Divya pays Aman ₹2,800', 'Divya pays Bina ₹900', `See your card: ${s.trip.shareUrl}`].join('\n'),
    );
  });

  it('shows member cards through the share link, read-only and without phone numbers', async () => {
    const s = await summary();
    const token = s.trip.shareUrl.split('/t/')[1];
    const list = await request(app).get(`/api/public/${token}`);
    expect(list.status).toBe(200);
    expect(list.headers['x-robots-tag']).toContain('noindex');
    expect(list.body.people.map((p) => p.name)).toEqual(['Aman', 'Bina', 'Chirag', 'Divya']);
    expect(JSON.stringify(list.body)).not.toContain('9876543210');

    const divya = (await request(app).get(`/api/public/${token}/${ids.Divya}`)).body.card;
    expect(divya.headline).toBe('You owe ₹3,700');
    expect(divya.lines.map((l) => l.text)).toEqual(['Pay Aman ₹2,800', 'Pay Bina ₹900']);
    expect(divya.lines[0].upi.link).toBe('upi://pay?pa=aman%40okaxis&pn=Aman&am=2800.00&cu=INR&tn=Darjeeling%20trip');
    expect(divya.footer).toBe('Your fair share ₹6,100 · You have put in ₹2,400');

    const chiragPays = (await request(app).get(`/api/public/${token}/${ids.Chirag}`)).body.card;
    expect(chiragPays.lines[0].text).toBe('Pay Aman ₹6,100');

    const bina = (await request(app).get(`/api/public/${token}/${ids.Bina}`)).body.card;
    expect(bina.notes).toContain('You pay the rest of Car: ₹6,000, by 15 Dec');

    const page = await request(app).get(`/t/${token}`);
    expect(page.status).toBe(200);
    expect(page.headers['x-robots-tag']).toContain('noindex');

    const nothing = await request(app).post(`/api/public/${token}`).send({});
    expect(nothing.status).toBe(403);
  });

  it('tells people on the share link straight away when the owner changes something', async () => {
    const server = http.createServer(app);
    attachLive(server);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `ws://127.0.0.1:${server.address().port}/ws`;
    // A socket plus a queue of what it received, so nothing is missed between awaits.
    const open = (token) => {
      const ws = new WebSocket(`${base}?token=${token}`);
      const inbox = [];
      let waiting = null; // the one next() call waiting for an event, if any
      const arrive = (event) => {
        if (waiting) {
          const resolve = waiting;
          waiting = null;
          resolve(event);
        } else inbox.push(event);
      };
      ws.on('message', (m) => arrive(JSON.parse(String(m))));
      ws.on('close', (code) => arrive({ closed: code }));
      const next = () => (inbox.length ? Promise.resolve(inbox.shift()) : new Promise((resolve) => (waiting = resolve)));
      return { ws, next };
    };
    try {
      const s = await summary();
      const token = s.trip.shareUrl.split('/t/')[1];
      const viewer = open(token);
      expect(await viewer.next()).toEqual({ type: 'ready' });
      expect(watchers(tripId)).toBe(1);

      // The owner saves the trip: the viewer hears "changed", and nothing else (no trip data).
      expect((await o.patch(`/api/trips/${tripId}`, { name: s.trip.name })).status).toBe(200);
      expect(await viewer.next()).toEqual({ type: 'changed' });

      // A made-up or malformed link is refused.
      expect(await open('A'.repeat(22)).next()).toEqual({ closed: CLOSE_NOT_FOUND });
      expect(await open('nope').next()).toEqual({ closed: CLOSE_NOT_FOUND });

      // Replacing the link cuts off everyone still on the old one.
      expect((await o.post(`/api/trips/${tripId}/share-link`)).status).toBe(200);
      expect(await viewer.next()).toEqual({ type: 'gone' });
      expect(await viewer.next()).toEqual({ closed: CLOSE_GONE });
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('shows the whole trip on the share link, view only; only the owner can change it', async () => {
    const s = await summary();
    const token = s.trip.shareUrl.split('/t/')[1];
    // Anyone, not logged in: the whole trip, without phone numbers, UPI IDs or the WhatsApp text.
    const pub = await request(app).get(`/api/public/${token}/summary`);
    expect(pub.status).toBe(200);
    expect(pub.headers['x-robots-tag']).toContain('noindex');
    expect(pub.body).toMatchObject({ viewOnly: true, isOwner: false });
    expect(pub.body.costs.map((c) => c.title)).toEqual(s.costs.map((c) => c.title));
    expect(pub.body.transfers).toEqual(s.transfers);
    expect(pub.body.members.map((m) => m.plan)).toEqual(s.members.map((m) => m.plan));
    const text = JSON.stringify(pub.body);
    expect(text).not.toContain('9876543210');
    expect(text).not.toContain('okaxis');
    expect(pub.body.whatsapp).toBeUndefined();
    // Where there are no WebSockets, pages check when the trip last changed: it matches the
    // summary, and moves when the owner changes something.
    const v1 = (await request(app).get(`/api/public/${token}/version`)).body.updatedAt;
    expect(v1).toBe(pub.body.updatedAt);
    await new Promise((r) => setTimeout(r, 5));
    expect((await o.patch(`/api/trips/${tripId}`, { name: s.trip.name })).status).toBe(200);
    expect((await request(app).get(`/api/public/${token}/version`)).body.updatedAt).not.toBe(v1);
    expect((await request(app).get(`/api/public/${'A'.repeat(22)}/version`)).status).toBe(404);
    // The owner, logged in, is told they can edit.
    expect((await o.get(`/api/public/${token}/summary`)).body.isOwner).toBe(true);
    // The trip page itself is served for the link.
    expect((await request(app).get(`/t/${token}?view=people`)).text).toContain('/js/pages/trip.js');

    // Someone else, even logged in, can't read the owner's trip or change anything in it.
    const other = await organizer();
    expect((await other.get(`/api/trips/${tripId}/summary`)).status).toBe(404);
    expect((await other.patch(`/api/trips/${tripId}`, { name: 'Hacked' })).status).toBe(404);
    expect((await other.post(`/api/trips/${tripId}/costs`, { title: 'X', totalPaise: R(100), splitType: 'equal', shares: [{ memberId: ids.Aman }] })).status).toBe(404);
    expect((await other.del(`/api/payments/${s.payments[0].id}`)).status).toBe(404);
    expect((await other.patch(`/api/costs/${s.costs[0].id}`, { title: 'X' })).status).toBe(404);
    expect((await summary()).trip.name).toBe(s.trip.name);
  });

  it('settles: balances paid, transfers marked paid', async () => {
    const pay = async (body) => expect((await o.post(`/api/trips/${tripId}/payments`, body)).status).toBe(201);
    await pay({ payerId: ids.Aman, costId: cost.homestay, amountPaise: R(12000) });
    await pay({ payerId: ids.Bina, costId: cost.car, amountPaise: R(6000) });
    let s = await summary();
    expect(s.mode).toBe('final');
    for (const tr of s.transfers) await pay({ payerId: tr.fromId, payeeId: tr.toId, amountPaise: tr.amountPaise });
    s = await summary();
    expect(s.settled).toBe(true);
    expect(s.trip.status).toBe('settled');
    expect(s.activity[0].detail).toBe('Divya paid Bina ₹900');
  });

  it("won't delete a person with costs; inactive instead", async () => {
    const res = await o.del(`/api/members/${ids.Aman}`);
    expect(res.status).toBe(409);
    expect((await o.patch(`/api/members/${ids.Aman}`, { active: false })).body.member.active).toBe(false);
  });

  it('replacing the share link stops the old one working', async () => {
    const oldToken = (await summary()).trip.shareUrl.split('/t/')[1];
    await o.post(`/api/trips/${tripId}/share-link`);
    expect((await request(app).get(`/api/public/${oldToken}`)).status).toBe(404);
    const newToken = (await summary()).trip.shareUrl.split('/t/')[1];
    expect((await request(app).get(`/api/public/${newToken}`)).status).toBe(200);
  });

  it("hides the trip from other organizers", async () => {
    const other = await organizer();
    expect((await other.get(`/api/trips/${tripId}/summary`)).status).toBe(404);
    expect((await other.patch(`/api/members/${ids.Bina}`, { name: 'Hacked' })).status).toBe(404);
    expect((await other.del(`/api/costs/${cost.train}`)).status).toBe(404);
    expect((await other.get('/api/trips')).body.trips).toEqual([]);
  });

  it('lists the trip with its totals, hides it when archived, and deletes it', async () => {
    let list = (await o.get('/api/trips')).body.trips;
    expect(list[0]).toMatchObject({ name: 'Darjeeling trip', totalPaise: R(33400), duePaise: 0, status: 'settled' });
    await o.patch(`/api/trips/${tripId}`, { archived: true });
    expect((await o.get('/api/trips')).body.trips).toEqual([]);
    expect((await o.get('/api/trips?archived=1')).body.trips).toHaveLength(1);
    expect((await o.del(`/api/trips/${tripId}`)).status).toBe(200);
    expect((await o.get(`/api/trips/${tripId}/summary`)).status).toBe(404);
  });
});

describe('editing a payment', () => {
  it('changes who paid and how much, and refuses paying more than the cost', async () => {
    const o = await organizer();
    const tripId = (await o.post('/api/trips', { name: 'Edit test', place: 'Kalimpong' })).body.trip.id;
    const ids = {};
    for (const name of ['Arpan', 'Sanket']) ids[name] = (await o.post(`/api/trips/${tripId}/members`, { name })).body.member.id;
    const shares = Object.values(ids).map((memberId) => ({ memberId }));
    const costId = (await o.post(`/api/trips/${tripId}/costs`, { title: 'return ticket', totalPaise: R(1500), shares })).body.cost.id;
    const paymentId = (await o.post(`/api/trips/${tripId}/payments`, { payerId: ids.Sanket, costId, amountPaise: R(750), paidOn: '2026-12-12' })).body.payment.id;

    // Sanket did not pay it, Arpan did.
    const edit = await o.patch(`/api/payments/${paymentId}`, { payerId: ids.Arpan, costId, amountPaise: R(750), paidOn: '2026-12-12', method: 'cash' });
    expect(edit.status, JSON.stringify(edit.body)).toBe(200);
    const s = (await o.get(`/api/trips/${tripId}/summary`)).body;
    expect(s.payments).toHaveLength(1);
    expect(s.payments[0]).toMatchObject({ payerId: ids.Arpan, amountPaise: R(750), method: 'cash' });
    expect(s.activity[0].detail).toBe('Changed payment: Sanket paid ₹750 toward return ticket → Arpan paid ₹750 toward return ticket');

    const tooMuch = await o.patch(`/api/payments/${paymentId}`, { payerId: ids.Arpan, costId, amountPaise: R(2000), paidOn: '2026-12-12' });
    expect(tooMuch.status).toBe(400);
    expect(tooMuch.body.error).toBe('Payments are ₹500 more than this cost');

    // Someone else's payment can't be edited.
    const other = await organizer();
    expect((await other.patch(`/api/payments/${paymentId}`, { payerId: ids.Arpan, costId, amountPaise: R(750) })).status).toBe(404);
  });
});
