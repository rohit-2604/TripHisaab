// TripHisaab money engine.
//
// One pure function, computeTrip(): members, costs and payments go in; shares,
// card amounts, vendor dues and transfers come out, all in whole paise.
// No Express, no database imports. Nothing it returns is meant to be stored.
//
// Input shapes (ids may be strings or ObjectIds; they are compared as strings):
//   member  { id, name, sortOrder, active? }
//   cost    { id, title, category?, vendor?, totalPaise, dueDate?, splitType: 'equal'|'exact'|'shares',
//             plannedPayerId?, shares: [{ memberId, weight?, exactPaise? }] }
//   payment { id, payerId, amountPaise, costId? , payeeId? }   exactly one of costId / payeeId

import { formatRupees } from './format.js';
import { t } from '../strings/index.js';

export class MoneyError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'MoneyError';
    this.code = code;
    this.details = details;
  }
}

const fail = (code, details = {}, vars = {}) => {
  throw new MoneyError(code, t(`errors.${code}`, vars), details);
};

const id = (value) => (value == null ? null : String(value));

function assertPaise(amount, { allowZero = false } = {}) {
  if (!Number.isSafeInteger(amount)) fail('amountNotWholePaise', { amount });
  if (amount < 0 || (!allowZero && amount === 0)) fail('amountNotPositive', { amount });
}

/** "YYYY-MM-DD" for a Date or date string, or null. */
function dayOf(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

/** Map of member id -> rank (0 = added first). Rank decides leftover paise and ties. */
function rankMembers(members) {
  const ordered = members
    .map((m, index) => ({ id: id(m.id), sortOrder: m.sortOrder ?? index, index }))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.index - b.index);
  return new Map(ordered.map((m, rank) => [m.id, rank]));
}

/**
 * Split total into parts proportional to integer weights. Floors each part, then
 * hands leftover paise one each to people in the order they were added.
 * `parts` must already be sorted by rank.
 */
function splitByWeight(total, parts) {
  const weightSum = parts.reduce((sum, p) => sum + p.weight, 0);
  const amounts = parts.map((p) => Math.floor((total * p.weight) / weightSum));
  let leftover = total - amounts.reduce((a, b) => a + b, 0);
  for (let i = 0; leftover > 0; i = (i + 1) % parts.length, leftover--) amounts[i] += 1;
  return amounts;
}

/**
 * Shares of one cost. Validates the cost and returns Map(memberId -> paise),
 * in the order people were added. Throws MoneyError with screen text on bad input.
 * `rank` is optional; without it the order given in cost.shares is used.
 */
export function splitCost(cost, rank) {
  const total = cost.totalPaise;
  assertPaise(total);

  const shares = cost.shares ?? [];
  if (shares.length === 0) fail('noPeopleInCost');

  const seen = new Set();
  const parts = shares.map((s, index) => {
    const memberId = id(s.memberId);
    if (seen.has(memberId)) fail('personInCostTwice', { memberId });
    seen.add(memberId);
    if (rank && !rank.has(memberId)) fail('unknownPerson', { memberId });
    return { ...s, memberId, rank: rank ? rank.get(memberId) : index };
  });
  parts.sort((a, b) => a.rank - b.rank);

  let amounts;
  switch (cost.splitType ?? 'equal') {
    case 'equal':
      amounts = splitByWeight(total, parts.map(() => ({ weight: 1 })));
      break;
    case 'shares':
      for (const p of parts) {
        if (!Number.isSafeInteger(p.weight) || p.weight <= 0) fail('badWeight', { memberId: p.memberId });
      }
      amounts = splitByWeight(total, parts);
      break;
    case 'exact': {
      amounts = parts.map((p) => {
        assertPaise(p.exactPaise, { allowZero: true });
        return p.exactPaise;
      });
      const assigned = amounts.reduce((a, b) => a + b, 0);
      const gap = total - assigned;
      if (gap > 0) fail('notAssigned', { gapPaise: gap }, { amount: formatRupees(gap) });
      if (gap < 0) fail('overAssigned', { gapPaise: -gap }, { amount: formatRupees(-gap) });
      break;
    }
    default:
      fail('badSplitType', { splitType: cost.splitType });
  }

  return new Map(parts.map((p, i) => [p.memberId, amounts[i]]));
}

/**
 * Check that payments toward one cost don't exceed its total.
 * Throws "Payments are ₹X more than this cost".
 */
export function checkCostPayments(cost, payments) {
  const paid = payments
    .filter((p) => id(p.costId) === id(cost.id))
    .reduce((sum, p) => sum + p.amountPaise, 0);
  if (paid > cost.totalPaise) {
    const over = paid - cost.totalPaise;
    fail('overpaid', { costId: id(cost.id), overPaise: over }, { amount: formatRupees(over) });
  }
  return paid;
}

/**
 * Fewest-steps settle-up: repeatedly match whoever owes most with whoever is
 * owed most and move the smaller amount. Ties go to whoever was added first.
 * Produces at most n - 1 transfers.
 * `amounts` is [{ memberId, amountPaise, rank }] (positive = gets money back).
 */
export function settleUp(amounts) {
  const debtors = amounts.filter((a) => a.amountPaise < 0).map((a) => ({ ...a, left: -a.amountPaise }));
  const creditors = amounts.filter((a) => a.amountPaise > 0).map((a) => ({ ...a, left: a.amountPaise }));
  const biggest = (list) =>
    list.reduce((best, x) => (best == null || x.left > best.left || (x.left === best.left && x.rank < best.rank) ? x : best), null);

  const transfers = [];
  for (;;) {
    const from = biggest(debtors.filter((d) => d.left > 0));
    const to = biggest(creditors.filter((c) => c.left > 0));
    if (!from || !to) break;
    const amount = Math.min(from.left, to.left);
    transfers.push({ fromId: from.memberId, toId: to.memberId, amountPaise: amount });
    from.left -= amount;
    to.left -= amount;
  }
  return transfers;
}

/**
 * While bookings are still unpaid, worked out booking by booking:
 *   - on each booking, everyone's part minus what they paid toward it;
 *   - whoever paid more than their part of that booking gets the extra back from those who
 *     paid less, in proportion to how much less (whole rupees when the extra is whole rupees);
 *   - what is left of each person's part goes toward that booking's unpaid amount;
 *   - then anything already paid directly between two friends is taken off.
 * `bookings` is [{ costId, title, rows: [{ memberId, partPaise, paidPaise }] }] with rows sorted by rank.
 * `people` is member ids sorted by rank; `friendPaid(a, b)` is the net already paid from a to b.
 * Returns { transfers, toward }: a payback transfer carries byCost [{ costId, title, amountPaise }],
 * coversPaise (its fair total) and alreadyPaidPaise; toward maps member id -> [{ costId, title, amountPaise }].
 */
export function shareOutPayback(bookings, people, friendPaid = () => 0) {
  const target = new Map(); // "from>to" -> { total, byCost: [] }
  const toward = new Map(people.map((p) => [p, []]));
  for (const b of bookings) {
    const extras = b.rows.filter((r) => r.paidPaise > r.partPaise);
    const shorts = b.rows.filter((r) => r.partPaise > r.paidPaise);
    const shortBy = shorts.map((r) => r.partPaise - r.paidPaise);
    const covered = shorts.map(() => 0);
    if (shorts.length) {
      for (const c of extras) {
        const extra = c.paidPaise - c.partPaise;
        // Share it by what each person still has uncovered on this booking, so nobody covers more than they are short.
        const open = shortBy.map((w, i) => w - covered[i]);
        const idx = open.map((w, i) => (w > 0 ? i : -1)).filter((i) => i >= 0);
        const weights = idx.map((i) => ({ weight: open[i] }));
        const split = (whole) => (whole && extra % 100 === 0 ? splitByWeight(extra / 100, weights).map((r) => r * 100) : splitByWeight(extra, weights));
        let some = split(true);
        if (some.some((p, k) => p > open[idx[k]])) some = split(false);
        const parts = shortBy.map(() => 0);
        idx.forEach((i, k) => (parts[i] = some[k]));
        parts.forEach((amount, i) => {
          if (!amount) return;
          covered[i] += amount;
          const key = `${shorts[i].memberId}>${c.memberId}`;
          const tgt = target.get(key) ?? { total: 0, byCost: [] };
          tgt.total += amount;
          tgt.byCost.push({ costId: b.costId, title: b.title, amountPaise: amount });
          target.set(key, tgt);
        });
      }
    }
    shorts.forEach((r, i) => {
      const left = shortBy[i] - covered[i];
      if (left > 0) toward.get(r.memberId).push({ costId: b.costId, title: b.title, amountPaise: left });
    });
  }
  const transfers = [];
  for (let i = 0; i < people.length; i++) {
    for (let j = i + 1; j < people.length; j++) {
      const [x, y] = [people[i], people[j]];
      const txy = target.get(`${x}>${y}`);
      const tyx = target.get(`${y}>${x}`);
      const flow = (txy?.total ?? 0) - (tyx?.total ?? 0) - friendPaid(x, y);
      if (flow === 0) continue;
      const [from, to, tgt] = flow > 0 ? [x, y, txy] : [y, x, tyx];
      const tr = { fromId: from, toId: to, amountPaise: Math.abs(flow) };
      if (tgt) Object.assign(tr, { byCost: tgt.byCost, coversPaise: tgt.total, alreadyPaidPaise: tgt.total - Math.abs(flow) });
      transfers.push(tr);
    }
  }
  return { transfers, toward };
}

/**
 * The whole trip, worked out.
 *
 * Returns:
 *   mode       'unplanned' | 'expected' | 'final'
 *              unplanned: some vendor due has no planned payer. Anyone who paid more than their part
 *                         gets exactly the extra back now; anyone who paid less pays the rest
 *                         themselves: first to those owed, then toward the unpaid bookings
 *                         (towardBookingsPaise)
 *              expected:  every open due has a planned payer -> transfers are expected
 *              final:     nothing is owed to vendors -> transfers are real
 *   settled    true when there are costs, no vendor dues and every card is zero
 *   people     per person: share, paid, sent, received, actual, card amount and the vendor balances they will pay
 *   costs      per cost: shares and paid-by per person, paid so far, still due
 *   dues       costs with money still owed to the vendor, sorted by due date
 *   transfers  [{ fromId, toId, amountPaise, expected }]
 *   totals     cost, paid to vendors, due to vendors, average per person
 */
export function computeTrip({ members = [], costs = [], payments = [] }, { today } = {}) {
  const rank = rankMembers(members);
  const todayDay = dayOf(today ?? new Date());

  const people = new Map(
    members.map((m) => [
      id(m.id),
      {
        memberId: id(m.id),
        name: m.name,
        active: m.active !== false,
        rank: rank.get(id(m.id)),
        sharePaise: 0,
        paidPaise: 0,
        sentPaise: 0,
        receivedPaise: 0,
        actualPaise: 0,
        towardBookingsPaise: 0,
        towardBookings: [],
        cardPaise: 0,
        plannedDues: [],
      },
    ]),
  );
  const person = (memberId) => {
    const p = people.get(id(memberId));
    if (!p) fail('unknownPerson', { memberId: id(memberId) });
    return p;
  };

  // Shares of each cost.
  const costRows = costs.map((cost, index) => {
    const shares = splitCost(cost, rank);
    for (const [memberId, amount] of shares) person(memberId).sharePaise += amount;
    if (cost.plannedPayerId != null) person(cost.plannedPayerId);
    return {
      costId: id(cost.id),
      title: cost.title,
      category: cost.category ?? null,
      vendor: cost.vendor ?? null,
      dueDate: dayOf(cost.dueDate),
      plannedPayerId: id(cost.plannedPayerId),
      totalPaise: cost.totalPaise,
      shares,
      paidBy: new Map(),
      paidPaise: 0,
      duePaise: 0,
      index,
    };
  });
  const costById = new Map(costRows.map((c) => [c.costId, c]));

  // Payments toward costs and between people.
  for (const payment of payments) {
    assertPaise(payment.amountPaise);
    const payer = person(payment.payerId);
    const hasCost = payment.costId != null;
    const hasPayee = payment.payeeId != null;
    if (hasCost === hasPayee) fail('paymentTarget', { paymentId: id(payment.id) });

    if (hasCost) {
      const cost = costById.get(id(payment.costId));
      if (!cost) fail('unknownCost', { costId: id(payment.costId) });
      payer.paidPaise += payment.amountPaise;
      cost.paidPaise += payment.amountPaise;
      cost.paidBy.set(payer.memberId, (cost.paidBy.get(payer.memberId) ?? 0) + payment.amountPaise);
    } else {
      const payee = person(payment.payeeId);
      if (payee === payer) fail('payingSelf', { memberId: payer.memberId });
      payer.sentPaise += payment.amountPaise;
      payee.receivedPaise += payment.amountPaise;
    }
  }

  // Vendor dues.
  for (const cost of costRows) {
    const over = cost.paidPaise - cost.totalPaise;
    if (over > 0) fail('overpaid', { costId: cost.costId, overPaise: over }, { amount: formatRupees(over) });
    cost.duePaise = cost.totalPaise - cost.paidPaise;
  }
  const dues = costRows
    .filter((c) => c.duePaise > 0)
    .sort((a, b) => {
      if (a.dueDate !== b.dueDate) {
        if (a.dueDate == null) return 1;
        if (b.dueDate == null) return -1;
        return a.dueDate < b.dueDate ? -1 : 1;
      }
      return a.index - b.index;
    })
    .map((c) => ({
      costId: c.costId,
      title: c.title,
      vendor: c.vendor,
      dueDate: c.dueDate,
      totalPaise: c.totalPaise,
      paidPaise: c.paidPaise,
      duePaise: c.duePaise,
      plannedPayerId: c.plannedPayerId,
      overdue: c.dueDate != null && todayDay != null && c.dueDate < todayDay,
    }));

  // Card amounts.
  for (const p of people.values()) {
    p.actualPaise = p.paidPaise - p.sharePaise + p.sentPaise - p.receivedPaise;
    p.cardPaise = p.actualPaise;
  }

  const mode = dues.length === 0 ? 'final' : dues.some((d) => d.plannedPayerId == null) ? 'unplanned' : 'expected';

  for (const due of dues) {
    if (due.plannedPayerId == null) continue;
    const payer = person(due.plannedPayerId);
    payer.plannedDues.push({ costId: due.costId, title: due.title, vendor: due.vendor, dueDate: due.dueDate, amountPaise: due.duePaise });
    if (mode === 'expected') payer.cardPaise += due.duePaise;
  }

  const ordered = [...people.values()].sort((a, b) => a.rank - b.rank);
  // Net already paid from a to b between friends.
  const friendNet = new Map();
  for (const pay of payments) {
    if (pay.payeeId == null) continue;
    const [a, b] = [id(pay.payerId), id(pay.payeeId)];
    friendNet.set(`${a}>${b}`, (friendNet.get(`${a}>${b}`) ?? 0) + pay.amountPaise);
    friendNet.set(`${b}>${a}`, (friendNet.get(`${b}>${a}`) ?? 0) - pay.amountPaise);
  }
  const friendPaid = (a, b) => friendNet.get(`${a}>${b}`) ?? 0;

  let transfers;
  if (mode === 'unplanned') {
    const bookings = costRows.map((c) => ({
      costId: c.costId,
      title: c.title,
      rows: ordered.map((p) => ({ memberId: p.memberId, partPaise: c.shares.get(p.memberId) ?? 0, paidPaise: c.paidBy.get(p.memberId) ?? 0 })),
    }));
    const out = shareOutPayback(bookings, ordered.map((p) => p.memberId), friendPaid);
    transfers = out.transfers;
    for (const p of ordered) {
      p.towardBookings = out.toward.get(p.memberId);
      p.towardBookingsPaise = p.towardBookings.reduce((sum, x) => sum + x.amountPaise, 0);
    }
  } else {
    transfers = settleUp(ordered.map((p) => ({ memberId: p.memberId, amountPaise: p.cardPaise, rank: p.rank })));
  }
  transfers = transfers.map((tr) => ({ ...tr, expected: mode === 'expected' }));

  const totalCost = costRows.reduce((s, c) => s + c.totalPaise, 0);
  const totalDue = dues.reduce((s, d) => s + d.duePaise, 0);
  const headcount = ordered.filter((p) => p.active || p.sharePaise > 0).length;

  const result = {
    mode,
    settled: costRows.length > 0 && dues.length === 0 && ordered.every((p) => p.cardPaise === 0),
    people: ordered.map(({ rank: _rank, ...p }) => p),
    costs: costRows.map(({ index: _i, shares, paidBy, ...c }) => ({
      ...c,
      shares: Object.fromEntries(shares),
      paidBy: Object.fromEntries(paidBy),
    })),
    dues,
    transfers,
    totals: {
      costPaise: totalCost,
      paidPaise: totalCost - totalDue,
      duePaise: totalDue,
      averagePerPersonPaise: headcount ? Math.round(totalCost / headcount) : 0,
    },
  };

  sumCheck(result);
  return result;
}

/**
 * Runs on every computeTrip call. A wrong number on a card is the biggest risk,
 * so refuse to return anything that doesn't add up.
 */
export function sumCheck(result) {
  const problems = [];
  for (const cost of result.costs) {
    const shareSum = Object.values(cost.shares).reduce((a, b) => a + b, 0);
    if (shareSum !== cost.totalPaise) problems.push(`shares of ${cost.costId} add to ${shareSum}, not ${cost.totalPaise}`);
  }
  const actualSum = result.people.reduce((s, p) => s + p.actualPaise, 0);
  if (actualSum !== -result.totals.duePaise) problems.push(`cards add to ${actualSum}, not -${result.totals.duePaise}`);
  const cardSum = result.people.reduce((s, p) => s + p.cardPaise, 0);
  if (result.mode === 'unplanned') {
    // Everyone owed is paid in full by the transfers; nobody puts a negative amount toward bookings.
    // Doing every payment leaves each person with exactly what they put toward the bookings.
    for (const p of result.people) {
      const out = result.transfers.reduce((sum, tr) => sum + (tr.fromId === p.memberId ? tr.amountPaise : tr.toId === p.memberId ? -tr.amountPaise : 0), 0);
      if (p.cardPaise + out + p.towardBookingsPaise !== 0) problems.push(`${p.memberId} does not add up`);
      if (p.towardBookings.some((x) => x.amountPaise <= 0)) problems.push(`${p.memberId} has a bad amount toward a booking`);
    }
    for (const c of result.costs) {
      const toward = result.people.reduce((sum, p) => sum + p.towardBookings.filter((x) => x.costId === c.costId).reduce((a, x) => a + x.amountPaise, 0), 0);
      if (toward !== c.duePaise) problems.push(`${toward} goes toward ${c.costId}, not ${c.duePaise}`);
    }
    const toward = result.people.reduce((s, p) => s + p.towardBookingsPaise, 0);
    if (toward !== result.totals.duePaise) problems.push(`${toward} goes toward bookings, not ${result.totals.duePaise}`);
  } else if (cardSum !== 0) problems.push(`cards add to ${cardSum}, not 0`);
  // Settling up uses at most n − 1 payments; paybacks while bookings are unpaid at most one per pair.
  const n = result.people.length;
  const maxTransfers = result.mode === 'unplanned' ? (n * (n - 1)) / 2 : Math.max(0, n - 1);
  if (result.transfers.length > maxTransfers) problems.push('too many transfers');
  if (problems.length) fail('sumCheckFailed', { problems });
}
