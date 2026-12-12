// Turns engine results into the words people see: person cards, breakdowns and the
// organizer's WhatsApp message. Pure: no Express, no database.
//
// Member screens never use the words balance (except "vendor balance"), net, debit,
// credit or settlement: only owe, get back, pay and paid.

import { formatRupees as R, upiAmount } from './format.js';
import { t } from '../strings/index.js';
import { shortDate } from '../lib/dates.js';

/** upi://pay link with payee UPI ID, name, amount and trip name, each URL-encoded. */
export function upiLink({ upiId, name, amountPaise, note }) {
  const e = encodeURIComponent;
  return `upi://pay?pa=${e(upiId)}&pn=${e(name)}&am=${upiAmount(amountPaise)}&cu=INR&tn=${e(note)}`;
}

export const whatsappLink = (text) => `https://wa.me/?text=${encodeURIComponent(text)}`;

const lookup = (members) => {
  const byId = new Map(members.map((m) => [String(m.id ?? m._id), m]));
  return { byId, nameOf: (id) => byId.get(String(id))?.name ?? '?' };
};

/**
 * One person's card.
 *   tripName, result (from computeTrip), members ({ id|_id, name, upiId }),
 *   payments (raw, with payeeId and paidOn), memberId, shareUrl (trip link, no trailing slash)
 */
export function buildCard({ tripName, result, members, payments = [], memberId, shareUrl }) {
  const id = String(memberId);
  const me = result.people.find((p) => p.memberId === id);
  if (!me) return null;
  const { byId, nameOf } = lookup(members);
  const amount = me.cardPaise;

  let tone;
  let headline;
  const plan = personPlan(result, me);
  if (result.mode === 'unplanned') {
    // Show the whole picture first; the lines below say what to do now and later.
    if (plan.leftPaise > 0) [tone, headline] = ['owe', t('plan.left', { amount: R(plan.leftPaise) })];
    else if (plan.leftPaise < 0) [tone, headline] = ['get', t('card.youGetBack', { amount: R(-plan.leftPaise) })];
    else [tone, headline] = ['even', t('plan.even')];
  } else if (amount < 0) [tone, headline] = ['owe', t('card.youOwe', { amount: R(-amount) })];
  else if (amount > 0) [tone, headline] = ['get', t('card.youGetBack', { amount: R(amount) })];
  else [tone, headline] = ['settled', t('card.allSettled')];

  const lines = [];
  for (const tr of result.transfers) {
    if (tr.fromId === id) {
      const payee = byId.get(tr.toId);
      lines.push({
        kind: 'pay',
        name: payee.name,
        text: t('card.pay', { name: payee.name, amount: R(tr.amountPaise) }),
        toId: tr.toId,
        amountPaise: tr.amountPaise,
        reasons: transferReasons(result, payments, members, tr),
        expected: tr.expected,
        upi: payee.upiId
          ? { id: payee.upiId, link: upiLink({ upiId: payee.upiId, name: payee.name, amountPaise: tr.amountPaise, note: tripName }) }
          : null,
        askUpi: payee.upiId ? null : t('card.askUpi', { name: payee.name }),
      });
    } else if (tr.toId === id) {
      const from = nameOf(tr.fromId);
      lines.push({
        kind: 'receive',
        name: from,
        text: t('card.paysYou', { name: from, amount: R(tr.amountPaise) }),
        fromId: tr.fromId,
        amountPaise: tr.amountPaise,
        expected: tr.expected,
        remind: whatsappLink(
          t('card.remindText', { name: from, trip: tripName, amount: R(tr.amountPaise), link: `${shareUrl}/${tr.fromId}` }),
        ),
      });
    }
  }

  const notes = [];
  for (const due of me.plannedDues) {
    const vars = { cost: due.title, amount: R(due.amountPaise), date: shortDate(due.dueDate) };
    notes.push(t(due.dueDate ? 'card.youPayBalanceOn' : 'card.youPayBalance', vars));
  }
  if (result.mode === 'expected' && lines.length > 0) {
    const reasons = result.dues
      .map((d) => t('card.reason', { name: nameOf(d.plannedPayerId), cost: d.title, amount: R(d.duePaise) }))
      .join('; ');
    notes.push(t('card.expectedBecause', { reasons }));
  }
  if (result.mode === 'unplanned') {
    notes.push(...planLines(plan));
  }
  if (tone === 'settled' && lines.length === 0) notes.push(t('card.nothingToDo'));

  const paidLines = payments
    .filter((p) => p.payeeId != null && (String(p.payerId) === id || String(p.payeeId) === id))
    .sort((a, b) => new Date(a.paidOn) - new Date(b.paidOn))
    .map((p) =>
      String(p.payerId) === id
        ? t('card.paidTo', { name: nameOf(p.payeeId), amount: R(p.amountPaise), date: shortDate(p.paidOn) })
        : t('card.paidYou', { name: nameOf(p.payerId), amount: R(p.amountPaise), date: shortDate(p.paidOn) }),
    );

  return {
    memberId: id,
    name: me.name,
    tone,
    mode: result.mode,
    amountPaise: amount,
    headline,
    lines,
    notes,
    paidLines,
    footer: t('card.footer', { share: R(me.sharePaise), paid: R(putIn(me)) }),
    plan,
    breakdown: buildBreakdown(result, me),
  };
}

/**
 * One person's money in plain terms, using full prices:
 *   part      their part of all bookings
 *   putIn     what they have paid so far (to bookings and friends, minus what friends paid back)
 *   left      part minus putIn: still to put in (negative = paid extra, gets it back)
 *   now       to pay friends now (negative = to get back now)
 *   later     the rest: toward bookings nobody has paid yet (no payer chosen), or the
 *             booking balances they were chosen to pay for the group
 * Always: left = now + later.
 */
export function personPlan(result, me) {
  const id = me.memberId;
  let nowPaise = -me.cardPaise;
  let items = [];
  if (result.mode === 'unplanned') {
    const sent = result.transfers.filter((tr) => tr.fromId === id).reduce((sum, tr) => sum + tr.amountPaise, 0);
    const got = result.transfers.filter((tr) => tr.toId === id).reduce((sum, tr) => sum + tr.amountPaise, 0);
    nowPaise = sent - got;
    items = me.towardBookings.map((x) => ({ kind: 'toward', costId: x.costId, title: x.title, amountPaise: x.amountPaise }));
  } else if (result.mode === 'expected') {
    items = me.plannedDues.map((d) => ({ costId: d.costId, title: d.title, kind: 'balance', dueDate: d.dueDate, amountPaise: d.amountPaise }));
  }
  const laterPaise = items.reduce((sum, x) => sum + x.amountPaise, 0);
  const plan = {
    partPaise: me.sharePaise,
    putInPaise: putIn(me),
    leftPaise: me.sharePaise - putIn(me),
    nowPaise,
    later: { items, totalPaise: laterPaise },
    unpaid: result.dues.map((d) => ({ costId: d.costId, title: d.title, amountPaise: d.duePaise })),
  };
  if (plan.leftPaise !== plan.nowPaise + laterPaise) throw new Error(`plan for ${id} does not add up`);
  return plan;
}

/** Plain sentences for a plan: ["Now: pay ₹300", "Then: put ₹1,900 toward ..."]. */
export function planLines(plan) {
  const out = [];
  const item = (x) => t('plan.item', { cost: x.title, amount: R(x.amountPaise) });
  out.push(
    plan.nowPaise > 0 ? t('plan.nowPay', { amount: R(plan.nowPaise) })
    : plan.nowPaise < 0 ? t('plan.nowGet', { amount: R(-plan.nowPaise) })
    : t('plan.nowNothing'),
  );
  if (plan.later.totalPaise) {
    const kind = plan.later.items[0].kind;
    out.push(kind === 'balance'
      ? t('plan.laterBalance', { amount: R(plan.later.totalPaise), list: plan.later.items.map(item).join(', ') })
      : t('plan.laterToward', { amount: R(plan.later.totalPaise), list: plan.later.items.map(item).join(', ') }));
  }
  return out;
}

/**
 * What one payment between friends is for: only the things the person being paid
 * paid extra for (bookings above their part, money lent to friends, booking balances
 * they will pay). The payment is shared across them by size, in whole rupees when it is
 * a whole-rupee amount. Returns [{ label, amountPaise }] adding up exactly to tr.amountPaise.
 */
export function transferReasons(result, payments, members, tr) {
  const { nameOf } = lookup(members);
  const to = result.people.find((p) => p.memberId === String(tr.toId));
  if (!to || to.cardPaise <= 0) return [];
  const name = to.name;
  if (tr.byCost) return bookingReasons(result, tr, to, nameOf);
  const extras = [];
  for (const c of result.costs) {
    const extra = (c.paidBy[to.memberId] ?? 0) - (c.shares[to.memberId] ?? 0);
    if (extra > 0) extras.push({ label: t('reason.costExtra', { cost: c.title, name, amount: R(extra) }), title: c.title, weight: extra });
  }
  // While bookings are unpaid, paybacks are worked out from bookings only (see shareOutPayback).
  for (const p of result.mode === 'unplanned' ? [] : payments) {
    if (p.payeeId != null && String(p.payerId) === to.memberId) {
      extras.push({ label: t('reason.friendOut', { other: nameOf(p.payeeId), name, amount: R(p.amountPaise) }), title: t('reason.loanTo', { other: nameOf(p.payeeId) }), weight: p.amountPaise });
    }
  }
  if (result.mode === 'expected') {
    for (const d of to.plannedDues) extras.push({ label: t('reason.willPay', { cost: d.title, name, amount: R(d.amountPaise) }), title: d.title, weight: d.amountPaise });
  }
  if (extras.length === 0) return [];
  // The fair share this person covers, before taking off what they already paid directly.
  const covers = tr.coversPaise ?? tr.amountPaise;
  // Each item gets its own fair slice (car ₹1,000 extra / 3 people = ₹333); anything the person
  // being paid owes back (a booking they paid less for) comes off the last items.
  const positive = extras.reduce((sum, x) => sum + x.weight, 0);
  const owed = result.mode === 'unplanned' ? to.paidPaise - to.sharePaise : to.cardPaise;
  const gross = Math.round((covers * positive) / owed);
  const whole = gross % 100 === 0 || covers % 100 === 0;
  const grossRounded = whole ? Math.round(gross / 100) * 100 : gross;
  const amounts = shareByWeight(whole ? grossRounded / 100 : grossRounded, extras.map((x) => x.weight)).map((a) => (whole ? a * 100 : a));
  const short = result.costs.filter((c) => (c.paidBy[to.memberId] ?? 0) < (c.shares[to.memberId] ?? 0)).map((c) => c.title);
  const cuts = amounts.map(() => 0);
  let less = grossRounded - covers;
  for (let i = amounts.length - 1; i >= 0 && less > 0; i--) {
    cuts[i] = Math.min(less, amounts[i]);
    amounts[i] -= cuts[i];
    less -= cuts[i];
  }
  const lines = extras.map((x, i) => ({
    label: cuts[i] > 0 && short.length ? `${x.label} ${t('reason.less', { amount: R(cuts[i]), name, list: short.join(', ') })}` : x.label,
    title: x.title,
    amountPaise: amounts[i],
  }));
  // What they already paid covers the first items, in order; show only what is left.
  let already = tr.alreadyPaidPaise ?? 0;
  const covered = [];
  for (const line of lines) {
    if (already <= 0) break;
    const used = Math.min(already, line.amountPaise);
    covered.push(used === line.amountPaise ? line.title : t('reason.partOf', { cost: line.title }));
    line.amountPaise -= used;
    already -= used;
  }
  const out = lines.filter((l) => l.amountPaise > 0).map(({ label, amountPaise }) => ({ label, amountPaise }));
  if (covered.length) {
    out.unshift({
      label: t('reason.alreadyCovers', { from: nameOf(tr.fromId), name, amount: R(tr.alreadyPaidPaise), list: covered.join(', ') }),
      amountPaise: null,
    });
  }
  return out;
}

/** Booking by booking (while bookings are unpaid): each line is this person's share of the extra paid. */
function bookingReasons(result, tr, to, nameOf) {
  const extraOn = (costId) => {
    const c = result.costs.find((x) => x.costId === costId);
    return (c.paidBy[to.memberId] ?? 0) - (c.shares[to.memberId] ?? 0);
  };
  const lines = tr.byCost.map((x) => ({
    label: t('reason.costExtra', { cost: x.title, name: to.name, amount: R(extraOn(x.costId)) }),
    title: x.title,
    amountPaise: x.amountPaise,
  }));
  let already = tr.alreadyPaidPaise ?? 0;
  const covered = [];
  for (const line of lines) {
    if (already <= 0) break;
    const used = Math.min(already, line.amountPaise);
    covered.push(used === line.amountPaise ? line.title : t('reason.partOf', { cost: line.title }));
    line.amountPaise -= used;
    already -= used;
  }
  const out = lines.filter((l) => l.amountPaise > 0).map(({ label, amountPaise }) => ({ label, amountPaise }));
  if (covered.length) {
    out.unshift({
      label: t('reason.alreadyCovers', { from: nameOf(tr.fromId), name: to.name, amount: R(tr.alreadyPaidPaise), list: covered.join(', ') }),
      amountPaise: null,
    });
  }
  return out;
}

/** Split a whole number by weights: floor each, then one extra each from the first. */
function shareByWeight(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  const out = weights.map((w) => Math.floor((total * w) / sum));
  let left = total - out.reduce((a, b) => a + b, 0);
  for (let i = 0; left > 0; i = (i + 1) % out.length, left--) out[i] += 1;
  return out;
}

/** What someone has put in: paid for bookings, plus paid to friends, minus paid back by friends. */
export const putIn = (p) => p.paidPaise + p.sentPaise - p.receivedPaise;

/**
 * "How is this worked out?" in three plain steps:
 *   1. fair share (your part of each cost)   2. what you have put in   3. put in minus fair share
 */
export function buildBreakdown(result, me) {
  const id = me.memberId;
  const rows = result.costs
    .filter((c) => (c.shares[id] ?? 0) > 0 || (c.paidBy[id] ?? 0) > 0)
    .map((c) => ({ title: c.title, partPaise: c.shares[id] ?? 0, paidPaise: c.paidBy[id] ?? 0 }));
  const sharePaise = me.sharePaise;
  const planned = result.mode === 'expected' ? me.plannedDues.reduce((s, d) => s + d.amountPaise, 0) : 0;
  const items = [
    { label: t('breakdown.paidToVendors'), sign: '+', amountPaise: me.paidPaise },
    { label: t('breakdown.sentToFriends'), sign: '+', amountPaise: me.sentPaise },
    { label: t('breakdown.receivedFromFriends'), sign: '−', amountPaise: me.receivedPaise },
  ];
  if (planned) items.push({ label: t('breakdown.willPayBalances'), sign: '+', amountPaise: planned });
  const total = putIn(me) + planned;
  const diff = total - sharePaise; // equals me.cardPaise
  const sentence = diff < 0 ? t('breakdown.resultOwe', { amount: R(-diff) }) : diff > 0 ? t('breakdown.resultGet', { amount: R(diff) }) : t('breakdown.resultEven');
  const plan = personPlan(result, me);
  // In 'expected' mode the balances they will pay are already counted in step 2.
  const split = result.mode === 'unplanned' && plan.later.totalPaise !== 0 ? planLines(plan) : [];
  return {
    split,
    rows,
    sharePaise,
    putIn: { items, totalPaise: total },
    resultPaise: diff,
    sentence,
  };
}

/** The organizer's "who pays whom" message for WhatsApp. */
export function planMessage({ tripName, result, members, shareUrl }) {
  const { nameOf } = lookup(members);
  const out = [];
  out.push(t(result.mode === 'unplanned' ? 'whatsapp.headerSoFar' : 'whatsapp.header', { trip: tripName }));
  for (const tr of result.transfers) {
    out.push(t('whatsapp.line', { from: nameOf(tr.fromId), to: nameOf(tr.toId), amount: R(tr.amountPaise) }));
  }
  if (result.transfers.length === 0) out.push(t(result.mode === 'unplanned' ? 'whatsapp.nothingSoFar' : 'whatsapp.settled'));
  if (result.mode === 'unplanned') {
    const unpaid = result.dues.map((d) => t('plan.item', { cost: d.title, amount: R(d.duePaise) })).join(', ');
    out.push(t('whatsapp.towardHeader', { list: unpaid }));
    for (const p of result.people) if (p.towardBookingsPaise) out.push(t('whatsapp.putInLine', { name: p.name, amount: R(p.towardBookingsPaise) }));
  }
  out.push(t('whatsapp.footer', { link: shareUrl }));
  return out.join('\n');
}
