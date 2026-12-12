import { describe, it, expect } from 'vitest';
import { computeTrip, splitCost, checkCostPayments, MoneyError, shareOutPayback } from './engine.js';
import { formatRupees, parseRupees, upiAmount } from './format.js';

const R = (rupees) => rupees * 100; // rupees -> paise

const darjeelingMembers = [
  { id: 'aman', name: 'Aman', sortOrder: 0 },
  { id: 'bina', name: 'Bina', sortOrder: 1 },
  { id: 'chirag', name: 'Chirag', sortOrder: 2 },
  { id: 'divya', name: 'Divya', sortOrder: 3 },
];
const everyone = darjeelingMembers.map((m) => ({ memberId: m.id }));

function darjeeling({ planned = false, balancesPaid = false, transfersPaid = false } = {}) {
  const costs = [
    { id: 'train', title: 'Train', totalPaise: R(6000), splitType: 'equal', shares: everyone },
    {
      id: 'homestay',
      title: 'Homestay',
      totalPaise: R(16000),
      splitType: 'equal',
      shares: everyone,
      dueDate: '2026-12-16',
      plannedPayerId: planned ? 'aman' : null,
    },
    {
      id: 'car',
      title: 'Car',
      totalPaise: R(9000),
      splitType: 'equal',
      shares: [{ memberId: 'aman' }, { memberId: 'bina' }, { memberId: 'chirag' }],
      dueDate: '2026-12-15',
      plannedPayerId: planned ? 'bina' : null,
    },
    { id: 'dinner', title: 'Dinner', totalPaise: R(2400), splitType: 'equal', shares: everyone },
  ];
  const payments = [
    { id: 'p1', payerId: 'aman', costId: 'train', amountPaise: R(6000) },
    { id: 'p2', payerId: 'bina', costId: 'homestay', amountPaise: R(4000) },
    { id: 'p3', payerId: 'chirag', costId: 'car', amountPaise: R(3000) },
    { id: 'p4', payerId: 'divya', costId: 'dinner', amountPaise: R(2400) },
  ];
  if (balancesPaid) {
    payments.push(
      { id: 'p5', payerId: 'aman', costId: 'homestay', amountPaise: R(12000) },
      { id: 'p6', payerId: 'bina', costId: 'car', amountPaise: R(6000) },
    );
  }
  if (transfersPaid) {
    payments.push(
      { id: 'p7', payerId: 'chirag', payeeId: 'aman', amountPaise: R(6100) },
      { id: 'p8', payerId: 'divya', payeeId: 'aman', amountPaise: R(2800) },
      { id: 'p9', payerId: 'divya', payeeId: 'bina', amountPaise: R(900) },
    );
  }
  return { members: darjeelingMembers, costs, payments };
}

const cards = (result) => Object.fromEntries(result.people.map((p) => [p.memberId, p.cardPaise]));
const threeTransfers = [
  { fromId: 'chirag', toId: 'aman', amountPaise: R(6100) },
  { fromId: 'divya', toId: 'aman', amountPaise: R(2800) },
  { fromId: 'divya', toId: 'bina', amountPaise: R(900) },
];

describe('T1 equal split with leftover paise', () => {
  it('gives the extra paisa to the first person added', () => {
    const members = [
      { id: 'x', name: 'X', sortOrder: 0 },
      { id: 'y', name: 'Y', sortOrder: 1 },
      { id: 'z', name: 'Z', sortOrder: 2 },
    ];
    // Shares listed out of order on purpose: rounding follows the order people were added.
    const cost = { id: 'c', title: 'Lunch', totalPaise: R(1000), splitType: 'equal', shares: [{ memberId: 'z' }, { memberId: 'x' }, { memberId: 'y' }] };
    const result = computeTrip({ members, costs: [cost], payments: [] });
    expect(result.costs[0].shares).toEqual({ x: 33334, y: 33333, z: 33333 });
  });
});

describe('T2 shares', () => {
  it('splits ₹9,000 as couple 2, singles 1 each', () => {
    const shares = splitCost({
      totalPaise: R(9000),
      splitType: 'shares',
      shares: [
        { memberId: 'couple', weight: 2 },
        { memberId: 's1', weight: 1 },
        { memberId: 's2', weight: 1 },
      ],
    });
    expect(Object.fromEntries(shares)).toEqual({ couple: R(4500), s1: R(2250), s2: R(2250) });
  });
});

describe('T3 exact split that does not add up', () => {
  it('rejects with the gap shown', () => {
    const cost = {
      totalPaise: R(9500),
      splitType: 'exact',
      shares: [
        { memberId: 'a', exactPaise: R(3000) },
        { memberId: 'b', exactPaise: R(3000) },
        { memberId: 'c', exactPaise: R(3000) },
      ],
    };
    expect(() => splitCost(cost)).toThrow(MoneyError);
    expect(() => splitCost(cost)).toThrow('₹500 not assigned');
  });
});

describe('T4 Darjeeling mid-trip, no planned payers', () => {
  const result = computeTrip(darjeeling(), { today: '2026-12-14' });

  it('owes ₹18,000 to vendors', () => {
    expect(result.totals.duePaise).toBe(R(18000));
    expect(result.dues.map((d) => [d.costId, d.duePaise])).toEqual([
      ['car', R(6000)],
      ['homestay', R(12000)],
    ]);
  });

  it('pays back each extra booking by booking, and the rest goes toward unpaid bookings', () => {
    expect(result.mode).toBe('unplanned');
    expect(cards(result)).toEqual({ aman: -R(3100), bina: -R(5100), chirag: -R(6100), divya: -R(3700) });
    // Aman paid ₹4,500 extra on the train, Divya ₹1,800 extra on dinner. Divya's ₹600 dinner share
    // from Aman is taken off what she owes him for the train.
    expect(result.transfers.map((t) => [t.fromId, t.toId, t.amountPaise])).toEqual([
      ['bina', 'aman', R(1500)],
      ['chirag', 'aman', R(1500)],
      ['divya', 'aman', R(900)],
      ['bina', 'divya', R(600)],
      ['chirag', 'divya', R(600)],
    ]);
    expect(result.people.map((p) => p.towardBookingsPaise)).toEqual([R(7000), R(3000), R(4000), R(4000)]);
  });
});

describe('T4b advance paid, nobody chosen for the rest', () => {
  const row = (memberId, part, paid) => ({ memberId, partPaise: R(part), paidPaise: R(paid) });
  it('shares a payback among several people short on that booking', () => {
    // a paid 600 extra, c paid 300 extra; b is 1,000 short, d is 2,000 short.
    const bookings = [{ costId: 'x', title: 'X', rows: [row('a', 1000, 1600), row('b', 1000, 0), row('c', 1000, 1300), row('d', 2000, 0)] }];
    const { transfers, toward } = shareOutPayback(bookings, ['a', 'b', 'c', 'd']);
    expect(transfers.map((tr) => [tr.fromId, tr.toId, tr.amountPaise])).toEqual([
      ['b', 'a', R(200)],
      ['d', 'a', R(400)],
      ['b', 'c', R(100)],
      ['d', 'c', R(200)],
    ]);
    expect(toward.get('b')).toEqual([{ costId: 'x', title: 'X', amountPaise: R(700) }]);
    expect(toward.get('d')).toEqual([{ costId: 'x', title: 'X', amountPaise: R(1400) }]);
  });

  it('takes off what someone already paid that person directly', () => {
    const bookings = [{ costId: 'x', title: 'X', rows: [row('a', 300, 900), row('b', 300, 0), row('c', 300, 0)] }];
    // b already paid a ₹250.
    const paid = (x, y) => (x === 'b' && y === 'a' ? R(250) : x === 'a' && y === 'b' ? -R(250) : 0);
    const { transfers } = shareOutPayback(bookings, ['a', 'b', 'c'], paid);
    expect(transfers.map((t) => [t.fromId, t.toId, t.amountPaise, t.coversPaise, t.alreadyPaidPaise])).toEqual([
      ['b', 'a', R(50), R(300), R(250)],
      ['c', 'a', R(300), R(300), 0],
    ]);
  });

  // Car ₹4,000 split 4 ways (₹1,000 each). Arpan paid a ₹2,000 advance; ₹2,000 is unpaid.
  const people = ['rohit', 'arpan', 'surojit', 'sanket'].map((id, i) => ({ id, name: id, sortOrder: i }));
  const trip = {
    members: people,
    costs: [{ id: 'car', title: 'Car', totalPaise: R(4000), splitType: 'equal', shares: people.map((p) => ({ memberId: p.id })) }],
    payments: [{ id: 'p1', payerId: 'arpan', costId: 'car', amountPaise: R(2000) }],
  };
  const result = computeTrip(trip);

  it('gives Arpan back exactly the extra ₹1,000, and the rest goes toward the car', () => {
    expect(cards(result)).toEqual({ rohit: -R(1000), arpan: R(1000), surojit: -R(1000), sanket: -R(1000) });
    // Everyone who paid less chips in, in whole rupees (the extra rupee goes to whoever was added first).
    expect(result.transfers.map((tr) => [tr.fromId, tr.toId, tr.amountPaise, tr.expected])).toEqual([
      ['rohit', 'arpan', R(334), false],
      ['surojit', 'arpan', R(333), false],
      ['sanket', 'arpan', R(333), false],
    ]);
    expect(result.people.map((p) => p.towardBookingsPaise)).toEqual([R(666), 0, R(667), R(667)]);
  });

  it('ends with everyone paying exactly ₹1,000 once the car is paid', () => {
    trip.payments.push(
      { id: 'p2', payerId: 'rohit', payeeId: 'arpan', amountPaise: R(334) },
      { id: 'p3', payerId: 'surojit', payeeId: 'arpan', amountPaise: R(333) },
      { id: 'p4', payerId: 'sanket', payeeId: 'arpan', amountPaise: R(333) },
      { id: 'p5', payerId: 'rohit', costId: 'car', amountPaise: R(666) },
      { id: 'p6', payerId: 'surojit', costId: 'car', amountPaise: R(667) },
      { id: 'p7', payerId: 'sanket', costId: 'car', amountPaise: R(667) },
    );
    const done = computeTrip(trip);
    expect(done.settled).toBe(true);
  });
});

describe('T5 Darjeeling with planned payers', () => {
  const result = computeTrip(darjeeling({ planned: true }), { today: '2026-12-14' });

  it('shows the three expected transfers', () => {
    expect(result.mode).toBe('expected');
    expect(result.transfers).toEqual(threeTransfers.map((tr) => ({ ...tr, expected: true })));
  });

  it('tells each planned payer which balance they pay', () => {
    const aman = result.people.find((p) => p.memberId === 'aman');
    const bina = result.people.find((p) => p.memberId === 'bina');
    expect(aman.plannedDues).toMatchObject([{ costId: 'homestay', amountPaise: R(12000) }]);
    expect(bina.plannedDues).toMatchObject([{ costId: 'car', amountPaise: R(6000), dueDate: '2026-12-15' }]);
  });
});

describe('T6 Darjeeling final', () => {
  const result = computeTrip(darjeeling({ balancesPaid: true }));

  it('has the final card amounts', () => {
    expect(result.mode).toBe('final');
    expect(result.totals.duePaise).toBe(0);
    expect(cards(result)).toEqual({ aman: R(8900), bina: R(900), chirag: -R(6100), divya: -R(3700) });
  });

  it('has the same three transfers, no longer expected', () => {
    expect(result.transfers).toEqual(threeTransfers.map((tr) => ({ ...tr, expected: false })));
  });
});

describe('T7 kitty with money left over', () => {
  it('pays ₹500 back to each of the three', () => {
    const members = darjeelingMembers;
    const result = computeTrip({
      members,
      costs: [{ id: 'hotel', title: 'Hotel', totalPaise: R(18000), splitType: 'equal', shares: everyone }],
      payments: [
        { id: 'k1', payerId: 'bina', payeeId: 'aman', amountPaise: R(5000) },
        { id: 'k2', payerId: 'chirag', payeeId: 'aman', amountPaise: R(5000) },
        { id: 'k3', payerId: 'divya', payeeId: 'aman', amountPaise: R(5000) },
        { id: 'h1', payerId: 'aman', costId: 'hotel', amountPaise: R(18000) },
      ],
    });
    expect(cards(result)).toEqual({ aman: -R(1500), bina: R(500), chirag: R(500), divya: R(500) });
    expect(result.transfers).toEqual([
      { fromId: 'aman', toId: 'bina', amountPaise: R(500), expected: false },
      { fromId: 'aman', toId: 'chirag', amountPaise: R(500), expected: false },
      { fromId: 'aman', toId: 'divya', amountPaise: R(500), expected: false },
    ]);
  });
});

describe('T8 overpayment', () => {
  const cost = { id: 'c', title: 'Cab', totalPaise: R(2000), splitType: 'equal', shares: [{ memberId: 'aman' }] };
  const payments = [{ id: 'p', payerId: 'aman', costId: 'c', amountPaise: R(2500) }];

  it('is rejected by the payment check', () => {
    expect(() => checkCostPayments(cost, payments)).toThrow('Payments are ₹500 more than this cost');
  });

  it('is rejected by the engine too', () => {
    expect(() => computeTrip({ members: darjeelingMembers, costs: [cost], payments })).toThrow(
      'Payments are ₹500 more than this cost',
    );
  });
});

describe('T9 fully settled', () => {
  it('has every card at zero and the trip settled', () => {
    const result = computeTrip(darjeeling({ balancesPaid: true, transfersPaid: true }));
    expect(Object.values(cards(result)).every((v) => v === 0)).toBe(true);
    expect(result.transfers).toEqual([]);
    expect(result.settled).toBe(true);
  });

  it('is not settled before then', () => {
    expect(computeTrip(darjeeling({ balancesPaid: true })).settled).toBe(false);
    expect(computeTrip({ members: darjeelingMembers, costs: [], payments: [] }).settled).toBe(false);
  });
});

// Small seeded random generator so failures can be reproduced.
function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function randomTrip(rand) {
  const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
  const pick = (list) => list[int(0, list.length - 1)];
  const members = Array.from({ length: int(2, 12) }, (_, i) => ({ id: `m${i}`, name: `M${i}`, sortOrder: i }));

  const costs = [];
  const payments = [];
  for (let c = 0; c < int(0, 15); c++) {
    const inCost = members.filter(() => rand() < 0.7);
    if (inCost.length === 0) inCost.push(pick(members));
    const totalPaise = int(1, 5_000_000);
    const splitType = pick(['equal', 'exact', 'shares']);
    let shares;
    if (splitType === 'exact') {
      let left = totalPaise;
      shares = inCost.map((m, i) => {
        const amount = i === inCost.length - 1 ? left : int(0, left);
        left -= amount;
        return { memberId: m.id, exactPaise: amount };
      });
    } else {
      shares = inCost.map((m) => ({ memberId: m.id, weight: int(1, 4) }));
    }
    const cost = { id: `c${c}`, title: `Cost ${c}`, totalPaise, splitType, shares };
    if (rand() < 0.5) cost.plannedPayerId = pick(members).id;
    costs.push(cost);

    // Pay some, all or none of it.
    let left = rand() < 0.4 ? totalPaise : int(0, totalPaise);
    while (left > 0) {
      const amount = rand() < 0.5 ? left : int(1, left);
      payments.push({ id: `p${payments.length}`, payerId: pick(members).id, costId: cost.id, amountPaise: amount });
      left -= amount;
    }
  }
  for (let i = 0; i < int(0, 5); i++) {
    const [a, b] = [pick(members), pick(members)];
    if (a !== b) payments.push({ id: `p${payments.length}`, payerId: a.id, payeeId: b.id, amountPaise: int(1, 1_000_000) });
  }
  return { members, costs, payments };
}

describe('T10 sum check (property test)', () => {
  it('holds for 2,000 random trips', () => {
    const rand = mulberry32(20261212);
    for (let n = 0; n < 2000; n++) {
      const trip = randomTrip(rand);
      const result = computeTrip(trip);

      for (const cost of result.costs) {
        const sum = Object.values(cost.shares).reduce((a, b) => a + b, 0);
        expect(sum).toBe(cost.totalPaise);
      }
      const actualSum = result.people.reduce((s, p) => s + p.actualPaise, 0);
      expect(actualSum + result.totals.duePaise).toBe(0);

      {
        const n = trip.members.length;
        expect(result.transfers.length).toBeLessThanOrEqual(result.mode === 'unplanned' ? (n * (n - 1)) / 2 : n - 1);
        // Doing every transfer brings every card to zero, except what goes toward unpaid bookings.
        const left = new Map(result.people.map((p) => [p.memberId, p.cardPaise]));
        for (const tr of result.transfers) {
          expect(tr.amountPaise).toBeGreaterThan(0);
          left.set(tr.fromId, left.get(tr.fromId) + tr.amountPaise);
          left.set(tr.toId, left.get(tr.toId) - tr.amountPaise);
        }
        for (const p of result.people) expect(left.get(p.memberId) + p.towardBookingsPaise).toBe(0);
        const toward = result.people.reduce((sum, p) => sum + p.towardBookingsPaise, 0);
        expect(toward).toBe(result.mode === 'unplanned' ? result.totals.duePaise : 0);
      }
    }
  });
});

describe('other engine checks', () => {
  it('rejects zero and fractional amounts', () => {
    const base = { members: darjeelingMembers, costs: [] };
    expect(() => computeTrip({ ...base, payments: [{ payerId: 'aman', payeeId: 'bina', amountPaise: 0 }] })).toThrow(
      'The amount must be above zero',
    );
    expect(() => computeTrip({ ...base, payments: [{ payerId: 'aman', payeeId: 'bina', amountPaise: 10.5 }] })).toThrow(MoneyError);
  });

  it('rejects a payment with both or neither of cost and payee', () => {
    const base = { members: darjeelingMembers, costs: [] };
    expect(() => computeTrip({ ...base, payments: [{ payerId: 'aman', amountPaise: 100 }] })).toThrow(MoneyError);
  });

  it('marks dues before today as overdue', () => {
    const result = computeTrip(darjeeling(), { today: '2026-12-16' });
    expect(result.dues.find((d) => d.costId === 'car').overdue).toBe(true);
    expect(result.dues.find((d) => d.costId === 'homestay').overdue).toBe(false);
  });

  it('reports exact splits over the total', () => {
    expect(() =>
      splitCost({ totalPaise: R(100), splitType: 'exact', shares: [{ memberId: 'a', exactPaise: R(150) }] }),
    ).toThrow('₹50 more than the total');
  });
});

describe('format', () => {
  it('uses Indian grouping and hides zero paise', () => {
    expect(formatRupees(R(100000))).toBe('₹1,00,000');
    expect(formatRupees(R(2800))).toBe('₹2,800');
    expect(formatRupees(280050)).toBe('₹2,800.50');
    expect(formatRupees(-R(3700))).toBe('-₹3,700');
  });

  it('parses typed rupees without floating point', () => {
    expect(parseRupees('₹2,800')).toBe(280000);
    expect(parseRupees('2800.5')).toBe(280050);
    expect(parseRupees('0.1')).toBe(10);
    expect(parseRupees('abc')).toBe(null);
    expect(parseRupees('1.234')).toBe(null);
  });

  it('writes UPI amounts with 2 decimals', () => {
    expect(upiAmount(R(2800))).toBe('2800.00');
    expect(upiAmount(5)).toBe('0.05');
  });
});
