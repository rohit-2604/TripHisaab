// The PRD's "Wording by situation" table, plus links and the WhatsApp message.
import { describe, it, expect } from 'vitest';
import { computeTrip } from './engine.js';
import { buildCard, planMessage, upiLink } from './card.js';

const R = (rupees) => rupees * 100;
const members = [
  { id: 'aman', name: 'Aman', sortOrder: 0, upiId: 'aman@okaxis' },
  { id: 'bina', name: 'Bina', sortOrder: 1, upiId: 'bina@oksbi' },
  { id: 'chirag', name: 'Chirag', sortOrder: 2 },
  { id: 'divya', name: 'Divya', sortOrder: 3 },
];
const everyone = members.map((m) => ({ memberId: m.id }));

function trip({ planned, balancesPaid, transfers = [] }) {
  const costs = [
    { id: 'train', title: 'Train', totalPaise: R(6000), splitType: 'equal', shares: everyone },
    { id: 'homestay', title: 'homestay', totalPaise: R(16000), splitType: 'equal', shares: everyone, plannedPayerId: planned ? 'aman' : null },
    { id: 'car', title: 'car', totalPaise: R(9000), splitType: 'equal', dueDate: '2026-12-15', shares: everyone.slice(0, 3), plannedPayerId: planned ? 'bina' : null },
    { id: 'dinner', title: 'Dinner', totalPaise: R(2400), splitType: 'equal', shares: everyone },
  ];
  const payments = [
    { payerId: 'aman', costId: 'train', amountPaise: R(6000) },
    { payerId: 'bina', costId: 'homestay', amountPaise: R(4000) },
    { payerId: 'chirag', costId: 'car', amountPaise: R(3000) },
    { payerId: 'divya', costId: 'dinner', amountPaise: R(2400) },
    ...(balancesPaid
      ? [
          { payerId: 'aman', costId: 'homestay', amountPaise: R(12000) },
          { payerId: 'bina', costId: 'car', amountPaise: R(6000) },
        ]
      : []),
    ...transfers,
  ];
  return { members, costs, payments };
}

const cardFor = (input, memberId) =>
  buildCard({ tripName: 'Darjeeling trip', result: computeTrip(input), members, payments: input.payments, memberId, shareUrl: 'https://x.test/t/TOKEN' });

describe('wording by situation', () => {
  it('owes money', () => {
    const c = cardFor(trip({ planned: true }), 'divya');
    expect(c.headline).toBe('You owe ₹3,700');
    expect(c.lines.map((l) => l.text)).toEqual(['Pay Aman ₹2,800', 'Pay Bina ₹900']);
    expect(c.tone).toBe('owe');
  });

  it('gets money back', () => {
    const c = cardFor(trip({ balancesPaid: true }), 'aman');
    expect(c.headline).toBe('You get back ₹8,900');
    expect(c.lines.map((l) => l.text)).toEqual(['Chirag pays you ₹6,100', 'Divya pays you ₹2,800']);
    expect(c.lines[0].remind).toContain('https://wa.me/?text=');
    expect(decodeURIComponent(c.lines[0].remind)).toContain('Hi Chirag, for the Darjeeling trip you pay me ₹6,100. See your card: https://x.test/t/TOKEN/chirag');
  });

  it('is set to pay a vendor balance', () => {
    const aman = cardFor(trip({ planned: true }), 'aman');
    expect(aman.notes[0]).toBe('You pay the rest of homestay: ₹12,000');
    const bina = cardFor(trip({ planned: true }), 'bina');
    expect(bina.notes[0]).toBe('You pay the rest of car: ₹6,000, by 15 Dec');
  });

  it('explains expected transfers', () => {
    const c = cardFor(trip({ planned: true }), 'chirag');
    expect(c.lines[0]).toMatchObject({ text: 'Pay Aman ₹6,100', expected: true });
    expect(c.notes).toContain('This assumes the rest of the bookings get paid: Bina pays the rest of car (₹6,000); Aman pays the rest of homestay (₹12,000)');
  });

  it('has a vendor balance with no payer yet', () => {
    const c = cardFor(trip({}), 'chirag');
    // Part ₹9,100, put in ₹3,000. Aman paid extra for the train and Divya for dinner, so Chirag pays
    // them back his part of those now; his homestay part goes toward the unpaid booking.
    expect(c.headline).toBe('Still to put in ₹6,100');
    expect(c.lines.map((l) => l.amountPaise)).toEqual([R(1500), R(600)]);
    expect(c.plan).toMatchObject({ partPaise: R(9100), putInPaise: R(3000), leftPaise: R(6100), nowPaise: R(2100) });
    expect(c.plan.later.totalPaise).toBe(R(4000));
    expect(c.notes[0]).toBe('Now: pay ₹2,100');
    expect(c.notes[1]).toBe('Then: put ₹4,000 toward your part of the bookings not paid yet (homestay ₹4,000). Give it to whoever pays them.');
    const b = c.breakdown;
    expect(b.putIn.totalPaise - b.sharePaise).toBe(-R(6100));
    expect(b.split).toEqual(c.notes);
  });

  it('is even', () => {
    const settled = trip({
      balancesPaid: true,
      transfers: [
        { payerId: 'chirag', payeeId: 'aman', amountPaise: R(6100), paidOn: '2026-12-16' },
        { payerId: 'divya', payeeId: 'aman', amountPaise: R(2800), paidOn: '2026-12-16' },
        { payerId: 'divya', payeeId: 'bina', amountPaise: R(900), paidOn: '2026-12-17' },
      ],
    });
    const c = cardFor(settled, 'divya');
    expect(c.headline).toBe("You're all settled");
    expect(c.notes).toEqual(['Nothing to pay or collect']);
    expect(c.paidLines).toEqual(['Paid Aman ₹2,800 on 16 Dec', 'Paid Bina ₹900 on 17 Dec']);
    expect(cardFor(settled, 'aman').paidLines).toEqual(['Chirag paid you ₹6,100 on 16 Dec', 'Divya paid you ₹2,800 on 16 Dec']);
  });

  it('ends with share and paid, and a breakdown that adds up', () => {
    const c = cardFor(trip({ planned: true }), 'divya');
    expect(c.footer).toBe('Your fair share ₹6,100 · You have put in ₹2,400');
    expect(c.breakdown.rows).toEqual([
      { title: 'Train', partPaise: R(1500), paidPaise: 0 },
      { title: 'homestay', partPaise: R(4000), paidPaise: 0 },
      { title: 'Dinner', partPaise: R(600), paidPaise: R(2400) },
    ]);
    const b = c.breakdown;
    const putIn = b.putIn.items.reduce((s, it) => s + (it.sign === '+' ? it.amountPaise : -it.amountPaise), 0);
    expect(putIn).toBe(b.putIn.totalPaise);
    expect(b.putIn.totalPaise - b.sharePaise).toBe(b.resultPaise);
    expect(b.sentence).toBe('You still have to put in ₹3,700.');
  });

  it('asks for a UPI ID when the payee has none', () => {
    const input = trip({ planned: true });
    input.members = members.map((m) => ({ ...m, upiId: undefined }));
    const c = buildCard({ tripName: 'Darjeeling trip', result: computeTrip(input), members: input.members, payments: [], memberId: 'divya', shareUrl: '' });
    expect(c.lines[0].upi).toBeNull();
    expect(c.lines[0].askUpi).toBe('Ask Aman for their UPI ID');
  });

  it('never uses banned words on member cards', () => {
    for (const input of [trip({}), trip({ planned: true }), trip({ balancesPaid: true })]) {
      for (const m of members) {
        const c = cardFor(input, m.id);
        const text = [c.headline, ...c.lines.map((l) => l.text), ...c.notes, ...c.paidLines, c.footer].join(' ').toLowerCase();
        // "balance" is allowed only as "the <vendor> balance".
        expect(text.replace(/the \w+ balance/g, '')).not.toMatch(/\b(balance|net|debit|credit|settlement)\b/);
      }
    }
  });
});

describe('links and messages', () => {
  it('builds the UPI link with every value encoded', () => {
    expect(upiLink({ upiId: 'aman@okaxis', name: 'Aman K', amountPaise: 280050, note: 'Goa & Gokarna' })).toBe(
      'upi://pay?pa=aman%40okaxis&pn=Aman%20K&am=2800.50&cu=INR&tn=Goa%20%26%20Gokarna',
    );
  });

  it("writes the organizer's WhatsApp message", () => {
    const result = computeTrip(trip({ planned: true }));
    expect(planMessage({ tripName: 'Darjeeling trip', result, members, shareUrl: 'https://x.test/t/TOKEN' })).toBe(
      'Darjeeling trip: who pays whom\nChirag pays Aman ₹6,100\nDivya pays Aman ₹2,800\nDivya pays Bina ₹900\nSee your card: https://x.test/t/TOKEN',
    );
  });
});

describe('what a payment to a friend is for', () => {
  it('lists the bookings behind it and adds up exactly', async () => {
    const { computeTrip } = await import('./engine.js');
    const { transferReasons } = await import('./card.js');
    const people = ['rohit', 'arpan', 'surojit', 'sanket'].map((id, i) => ({ id, name: id[0].toUpperCase() + id.slice(1), sortOrder: i }));
    const all = people.map((p) => ({ memberId: p.id }));
    const cost = (id, title, total) => ({ id, title, totalPaise: total * 100, splitType: 'equal', shares: all });
    const trip = {
      members: people,
      costs: [cost('car', 'car travel', 4000), cost('kol', 'Kolakham', 4800), cost('ris', 'Rishop', 4800), cost('lava', 'Lava', 4400)],
      payments: [
        { id: 'a', payerId: 'arpan', costId: 'car', amountPaise: 200000 },
        { id: 'b', payerId: 'surojit', payeeId: 'arpan', amountPaise: 50000 },
        { id: 'c', payerId: 'arpan', costId: 'kol', amountPaise: 100000 },
        { id: 'd', payerId: 'arpan', costId: 'ris', amountPaise: 180000 },
        { id: 'e', payerId: 'arpan', costId: 'lava', amountPaise: 200000 },
      ],
    };
    const result = computeTrip(trip);
    const lines = (from) => {
      const tr = result.transfers.find((x) => x.fromId === from);
      const reasons = transferReasons(result, trip.payments, people, tr);
      const total = reasons.reduce((sum, r) => sum + (r.amountPaise ?? 0), 0);
      expect(total).toBe(tr.amountPaise);
      return [tr.amountPaise, reasons.map((r) => [r.label, r.amountPaise])];
    };
    // Booking by booking: Arpan's extra is shared by the three who are short on it
    // (car ₹1,000 → 334/333/333, Rishop ₹600 → 200 each, Lava ₹900 → 300 each).
    expect(lines('rohit')).toEqual([83400, [
      ['car travel: Arpan paid ₹1,000 extra', 33400],
      ['Rishop: Arpan paid ₹600 extra', 20000],
      ['Lava: Arpan paid ₹900 extra', 30000],
    ]]);
    // Surojit already paid Arpan ₹500, so the car is not asked for again.
    expect(lines('surojit')).toEqual([33300, [
      ['Surojit already paid Arpan ₹500. That covers car travel, part of Rishop.', null],
      ['Rishop: Arpan paid ₹600 extra', 3300],
      ['Lava: Arpan paid ₹900 extra', 30000],
    ]]);

  });
});
