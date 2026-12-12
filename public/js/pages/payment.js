import { startPage, pageError } from '../page.js';
import { api } from '../api.js';
import { $, h, R, params, parseRupees, toInput, showError, busy, shortDay } from '../dom.js';
import { t } from '../i18n.js';

await startPage({ needsLogin: true });

const q = params();
const tripId = q.get('trip');
const form = $('#form');
$('#back').href = `/trip?id=${tripId}`;
$('#add-cost-link').href = `/cost?trip=${tripId}`;
$('#add-people-link').href = `/people?trip=${tripId}`;

let summary;
try {
  summary = await api('GET', `/api/trips/${tripId}/summary`);
} catch (err) {
  pageError(err.message);
  throw err;
}

// Editing: put this payment's own amount back, so its booking shows what was due without it.
const existing = q.get('id') ? summary.payments.find((p) => p.id === q.get('id')) : null;
if (q.get('id') && !existing) {
  pageError(t('errors.notFound'));
  throw new Error('payment not found');
}
if (existing?.costId) {
  const c = summary.costs.find((x) => x.id === existing.costId);
  c.duePaise += existing.amountPaise;
  c.paidPaise -= existing.amountPaise;
  c.paidBy[existing.payerId] = (c.paidBy[existing.payerId] ?? 0) - existing.amountPaise;
}
const keep = [q.get('from'), q.get('to'), existing?.payerId, existing?.payeeId];
const people = summary.members.filter((m) => m.active || keep.includes(m.id));
const nameOf = (id) => summary.members.find((m) => m.id === id)?.name ?? '?';
const costOf = (id) => summary.costs.find((c) => c.id === id);
const options = (list) => list.map((m) => h('option', { value: m.id }, m.name));
$('#payer').replaceChildren(...options(people));
$('#payee').replaceChildren(...options(people));

// Costs with money still due first; fully paid ones are shown but can't be picked,
// because anything paid toward them would be more than the cost.
const costsDueFirst = [...summary.costs].sort((a, b) => (b.duePaise > 0) - (a.duePaise > 0));
$('#cost').replaceChildren(
  ...costsDueFirst.map((c) =>
    h('option', { value: c.id, disabled: c.duePaise === 0 },
      c.duePaise ? t('payment.costDue', { title: c.title, amount: R(c.duePaise) }) : t('payment.paidInFull', { title: c.title })),
  ),
);
const firstDue = costsDueFirst.find((c) => c.duePaise > 0);
if (firstDue) form.cost.value = firstDue.id;

$('#method').replaceChildren(...['upi', 'cash', 'card', 'bank', 'other'].map((m) => h('option', { value: m }, t(`methods.${m}`))));
form.paidOn.value = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

// Nothing to pay toward (no costs, or all paid in full): offer "To a person" instead.
const noCosts = summary.costs.length === 0;
const nothingDue = !noCosts && !firstDue;
$('#no-costs').classList.toggle('hidden', !noCosts && !nothingDue);
if (nothingDue) $('#no-costs > span').textContent = t('payment.allPaid');
$('#add-cost-link').classList.toggle('hidden', nothingDue);
$('input[name=kind][value=cost]').disabled = noCosts || nothingDue;
if (noCosts || nothingDue) form.kind.value = 'person';
if ((noCosts || nothingDue) && people.length < 2) {
  $('#no-people').classList.remove('hidden');
  $('#save').disabled = true;
}

// "Paid to" starts on someone other than the payer, and moves if the payer changes to them.
function keepPayeeDifferent() {
  if (form.payee.value === form.payer.value) {
    const other = people.find((m) => m.id !== form.payer.value);
    if (other) form.payee.value = other.id;
  }
}

/** A quick-fill button under the amount. */
const pick = (label, paise) =>
  h('button', { type: 'button', class: 'soft small', onclick: () => { form.amount.value = toInput(paise); } }, label);

/**
 * Fill the amount from the split, and show what it is based on:
 *   toward a cost: what is still due (with a button for just the payer's share)
 *   to a person:   what the settle-up says the payer owes that person
 */
let lastAuto = null; // the amount we filled in, so we only replace our own value
function setAuto(paise) {
  if (paise == null) {
    if (form.amount.value === lastAuto) form.amount.value = '';
    lastAuto = null;
    return;
  }
  // Only replace an amount we filled in ourselves, never one the person typed or is editing.
  const ours = form.amount.value === '' || form.amount.value === lastAuto;
  lastAuto = toInput(paise);
  if (ours) form.amount.value = lastAuto;
}

function autofill() {
  const hint = $('#amount-hint');
  const picks = $('#amount-picks');
  picks.replaceChildren();
  hint.textContent = '';

  if (form.kind.value === 'cost') {
    const cost = costOf(form.cost.value);
    if (!cost || !cost.duePaise) return setAuto(null);
    setAuto(cost.duePaise);
    hint.textContent = t(existing?.costId === cost.id ? 'payment.dueHintEdit' : 'payment.dueHint', { due: R(cost.duePaise), total: R(cost.totalPaise) });
    // What is left of the payer's own part of this booking, after what they already paid toward it.
    const payer = form.payer.value;
    const part = cost.shares[payer] ?? 0;
    const paid = cost.paidBy[payer] ?? 0;
    const partLeft = Math.min(Math.max(part - paid, 0), cost.duePaise);
    if (partLeft > 0 && partLeft < cost.duePaise) {
      picks.append(
        pick(t('payment.payAll', { amount: R(cost.duePaise) }), cost.duePaise),
        pick(t('payment.payShare', { name: nameOf(payer), amount: R(partLeft) }), partLeft),
      );
    }
    if (paid > 0 && paid >= part) {
      hint.append(h('span', { class: 'block mt' }, t('payment.partCovered', {
        name: nameOf(payer), cost: cost.title, paid: R(paid), part: R(part), extra: R(paid - part),
      })));
    }
    return;
  }

  const from = form.payer.value;
  const to = form.payee.value;
  const transfer = summary.transfers.find((tr) => tr.fromId === from && tr.toId === to);
  if (transfer) {
    setAuto(transfer.amountPaise);
    hint.textContent = t('payment.suggested', { from: nameOf(from), to: nameOf(to), amount: R(transfer.amountPaise) });
  } else {
    setAuto(null);
    if (summary.transfers.length) hint.textContent = t('payment.noSuggestion', { from: nameOf(from), to: nameOf(to) });
  }
}

function showKind() {
  const toPerson = form.kind.value === 'person';
  $('#cost-field').classList.toggle('hidden', toPerson);
  $('#payee-field').classList.toggle('hidden', !toPerson);
}

form.addEventListener('change', (e) => {
  if (e.target.name === 'payer') keepPayeeDifferent();
  if (e.target.name === 'kind') showKind();
  if (['kind', 'cost', 'payer', 'payee'].includes(e.target.name)) autofill();
});

// Prefilled from "Mark paid" or a vendor due.
if (q.get('to')) {
  form.kind.value = 'person';
  form.payer.value = q.get('from');
  form.payee.value = q.get('to');
}
if (q.get('cost') && costOf(q.get('cost'))?.duePaise) form.cost.value = q.get('cost');
if (q.get('from') && !q.get('to')) form.payer.value = q.get('from');
keepPayeeDifferent();
showKind();
autofill();
if (q.get('amount')) form.amount.value = toInput(Number(q.get('amount')));

if (existing) {
  document.title = `${t('payment.editTitle')} · ${t('app.name')}`;
  $('h1.title').textContent = t('payment.editTitle');
  $('#save').textContent = t('payment.saveChanges');
  $('input[name=kind][value=cost]').disabled = false;
  form.kind.value = existing.costId ? 'cost' : 'person';
  form.payer.value = existing.payerId;
  if (existing.costId) form.cost.value = existing.costId;
  else form.payee.value = existing.payeeId;
  showKind();
  autofill();
  form.amount.value = toInput(existing.amountPaise);
  lastAuto = null; // the saved amount is the person's own
  form.paidOn.value = existing.paidOn;
  form.method.value = existing.method;
  form.note.value = existing.note ?? '';
  $('#no-costs').classList.add('hidden');
  $('#no-people').classList.add('hidden');
  $('#save').disabled = false;
  const del = $('#delete');
  del.classList.remove('hidden');
  del.addEventListener('click', async () => {
    if (!confirm(t('payment.deleteConfirm'))) return;
    try {
      await api('DELETE', `/api/payments/${existing.id}`);
      location.href = `/trip?id=${tripId}`;
    } catch (err) {
      showError($('#error'), err);
    }
  });
}

// The whole payment as one plain sentence: "Arpan paid ₹750 for return ticket on 12 Dec".
function sentence({ payerId, costId, payeeId, amountPaise, paidOn }) {
  const vars = { payer: nameOf(payerId), amount: amountPaise != null ? R(amountPaise) : '₹…', date: paidOn ? shortDay(paidOn) : '' };
  return costId
    ? t('payment.sentenceCost', { ...vars, cost: costOf(costId)?.title ?? '?' })
    : t('payment.sentencePerson', { ...vars, payee: nameOf(payeeId) });
}
function showSentence() {
  const toPerson = form.kind.value === 'person';
  $('#sentence').textContent = t(existing ? 'payment.willSaveEdit' : 'payment.willSave', {
    text: sentence({
      payerId: form.payer.value,
      costId: toPerson ? null : form.cost.value,
      payeeId: toPerson ? form.payee.value : null,
      amountPaise: parseRupees(form.amount.value),
      paidOn: form.paidOn.value,
    }),
  });
}
form.addEventListener('input', showSentence);
form.addEventListener('change', showSentence);
if (existing) {
  $('#was').textContent = t('payment.youAreChanging', { text: sentence(existing) });
  $('#was').classList.remove('hidden');
}
showSentence();

form.addEventListener('submit', (e) => {
  e.preventDefault();
  busy(form, async () => {
    try {
      const amountPaise = parseRupees(form.amount.value);
      if (amountPaise == null) throw new Error(t('errors.badAmount'));
      const toPerson = form.kind.value === 'person';
      await api(existing ? 'PATCH' : 'POST', existing ? `/api/payments/${existing.id}` : `/api/trips/${tripId}/payments`, {
        payerId: form.payer.value,
        costId: toPerson ? null : form.cost.value,
        payeeId: toPerson ? form.payee.value : null,
        amountPaise,
        paidOn: form.paidOn.value,
        method: form.method.value,
        note: form.note.value,
      });
      location.href = `/trip?id=${tripId}`;
    } catch (err) {
      showError($('#error'), err);
    }
  });
});
