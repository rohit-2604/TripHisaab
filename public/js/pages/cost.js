import { startPage, pageError } from '../page.js';
import { api } from '../api.js';
import { $, $$, h, R, avatar, params, parseRupees, toInput, showError, busy } from '../dom.js';
import { t } from '../i18n.js';
import { evaluate } from '../calc.js';

await startPage({ needsLogin: true });

const tripId = params().get('trip');
const costId = params().get('id');
const form = $('#form');

$('#back').href = `/trip?id=${tripId}`;
$('#people-link').href = `/people?trip=${tripId}`;

let summary;
let existing = null;
try {
  summary = await api('GET', `/api/trips/${tripId}/summary`);
  if (costId) existing = (await api('GET', `/api/costs/${costId}`)).cost;
} catch (err) {
  pageError(err.message);
  throw err;
}

// People who can be in a cost: active ones, plus anyone already in this cost.
const inCost = new Set((existing?.shares ?? []).map((s) => String(s.memberId)));
const members = summary.members.filter((m) => m.active || inCost.has(m.id) || existing?.plannedPayerId === m.id);
if (members.length === 0) {
  $('#no-people').classList.remove('hidden');
  form.classList.add('hidden');
}

// Selects
const personOptions = (emptyKey) => [h('option', { value: '' }, t(emptyKey)), ...members.map((m) => h('option', { value: m.id }, m.name))];
$('#payer').replaceChildren(...personOptions('cost.nobody'));
$('#planned').replaceChildren(...personOptions('cost.notChosen'));

// One row per person: tick box, name, and (for exact / shares) an input.
$('#people').replaceChildren(
  ...members.map((m) =>
    h('div', { class: 'person-pick', dataset: { id: m.id } },
      h('input', { type: 'checkbox', id: `in-${m.id}`, checked: true }),
      h('label', { for: `in-${m.id}`, class: 'check' }, avatar(m.name, 'sm'), m.name),
      h('span', {},
        h('input', { type: 'text', inputmode: 'decimal', class: 'exact hidden', 'aria-label': `${m.name} ₹`, autocomplete: 'off' }),
        h('input', { type: 'number', inputmode: 'numeric', min: '1', step: '1', value: '1', class: 'weight hidden', 'aria-label': `${m.name} ${t('cost.shares')}` }),
        h('span', { class: 'each muted small num' }),
      ),
    ),
  ),
);

const splitType = () => form.splitType.value;
const rows = () => $$('.person-pick');
const picked = () => rows().filter((r) => $('input[type=checkbox]', r).checked);

function refresh() {
  const type = splitType();
  const total = parseRupees(form.total.value);
  $('#shares-help').classList.toggle('hidden', type !== 'shares');
  for (const r of rows()) {
    const on = $('input[type=checkbox]', r).checked;
    $('.exact', r).classList.toggle('hidden', type !== 'exact' || !on);
    $('.weight', r).classList.toggle('hidden', type !== 'shares' || !on);
    $('.each', r).textContent = '';
  }
  const chosen = picked();
  let status = '';
  if (type === 'equal' && total && chosen.length) {
    status = t('cost.eachPays', { amount: R(Math.floor(total / chosen.length)) });
  } else if (type === 'shares' && total && chosen.length) {
    const weights = chosen.map((r) => Math.max(0, parseInt($('.weight', r).value, 10) || 0));
    const sum = weights.reduce((a, b) => a + b, 0);
    if (sum) chosen.forEach((r, i) => ($('.each', r).textContent = R(Math.floor((total * weights[i]) / sum))));
  } else if (type === 'exact' && total) {
    const assigned = chosen.reduce((s, r) => s + (parseRupees($('.exact', r).value) ?? 0), 0);
    const gap = total - assigned;
    status = gap === 0 ? t('cost.allAssigned') : gap > 0 ? t('errors.notAssigned', { amount: R(gap) }) : t('errors.overAssigned', { amount: R(-gap) });
  }
  $('#split-status').textContent = status;

  // What is left to pay after what is already paid and what is being added now.
  const paidNow = form.payer.value ? parseRupees(form.paid.value) ?? 0 : 0;
  const rest = total ? total - existingPaid() - paidNow : null;
  const restLine = $('#rest-amount');
  restLine.classList.toggle('owe', rest > 0);
  restLine.textContent = rest == null ? '' : rest > 0 ? t('cost.restIs', { amount: R(rest) }) : rest === 0 ? t('cost.restNone') : t('errors.overpaid', { amount: R(-rest) });
}

form.addEventListener('input', refresh);
form.addEventListener('change', refresh);
$('#all').addEventListener('click', () => { rows().forEach((r) => ($('input[type=checkbox]', r).checked = true)); refresh(); });
$('#none').addEventListener('click', () => { rows().forEach((r) => ($('input[type=checkbox]', r).checked = false)); refresh(); });
// Choosing who paid fills in the rest of the total, which is the common case.
$('#payer').addEventListener('change', () => {
  const total = parseRupees(form.total.value);
  if (form.payer.value && !form.paid.value && total) form.paid.value = toInput(total - (existingPaid() ?? 0));
});

function existingPaid() {
  if (!existing) return 0;
  return summary.costs.find((c) => c.id === costId)?.paidPaise ?? 0;
}

// Edit: fill the form.
if (existing) {
  document.documentElement.dataset.title = 'cost.editTitle';
  $('#heading').textContent = t('cost.editTitle');
  document.title = `${t('cost.editTitle')} · ${t('app.name')}`;
  form.title.value = existing.title;
  form.total.value = toInput(existing.totalPaise);
  form.category.value = existing.category;
  form.vendor.value = existing.vendor ?? '';
  form.dueDate.value = existing.dueDate ? existing.dueDate.slice(0, 10) : '';
  form.planned.value = existing.plannedPayerId ?? '';
  for (const radio of $$('input[name=splitType]')) radio.checked = radio.value === existing.splitType;
  const byId = new Map(existing.shares.map((s) => [String(s.memberId), s]));
  for (const r of rows()) {
    const share = byId.get(r.dataset.id);
    $('input[type=checkbox]', r).checked = Boolean(share);
    if (share?.exactPaise != null) $('.exact', r).value = toInput(share.exactPaise);
    if (share?.weight) $('.weight', r).value = share.weight;
  }
  const paid = existingPaid();
  if (paid) $('#paid-so-far').textContent = t('dashboard.paidOf', { paid: R(paid), total: R(existing.totalPaise) });
  $('#delete').classList.remove('hidden');
}
refresh();

function collect() {
  const type = splitType();
  const totalPaise = parseRupees(form.total.value);
  if (totalPaise == null) throw new Error(t('errors.badAmount'));
  const shares = picked().map((r) => {
    const share = { memberId: r.dataset.id };
    if (type === 'exact') {
      const v = parseRupees($('.exact', r).value || '0');
      if (v == null) throw new Error(t('errors.badAmount'));
      share.exactPaise = v;
    }
    if (type === 'shares') share.weight = parseInt($('.weight', r).value, 10);
    return share;
  });
  let paidNow = null;
  if (form.payer.value && form.paid.value.trim()) {
    const amountPaise = parseRupees(form.paid.value);
    if (amountPaise == null) throw new Error(t('errors.badAmount'));
    paidNow = { payerId: form.payer.value, amountPaise };
  }
  return {
    title: form.title.value,
    category: form.category.value,
    totalPaise,
    vendor: form.vendor.value,
    dueDate: form.dueDate.value,
    splitType: type,
    shares,
    plannedPayerId: form.planned.value || null,
    paidNow,
  };
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  busy(form, async () => {
    try {
      const body = collect();
      if (existing) await api('PATCH', `/api/costs/${costId}`, body);
      else await api('POST', `/api/trips/${tripId}/costs`, body);
      location.href = `/trip?id=${tripId}`;
    } catch (err) {
      showError($('#error'), err);
    }
  });
});

$('#delete').addEventListener('click', async () => {
  if (!confirm(t('cost.deleteConfirm'))) return;
  try {
    await api('DELETE', `/api/costs/${costId}`);
    location.href = `/trip?id=${tripId}`;
  } catch (err) {
    showError($('#error'), err);
  }
});

if (!existing) form.title.focus();

// Calculator for the full price.
{
  const panel = $('#calc');
  const open = $('#calc-open');
  const use = $('#calc-use');
  let expr = '';
  const draw = () => {
    $('#calc-expr').textContent = expr || '0';
    const value = evaluate(expr);
    $('#calc-result').textContent = value == null ? '' : `= ${R(Math.round(value * 100))}`;
    use.disabled = !(value > 0);
    use.textContent = value > 0 ? t('cost.calcUse', { amount: R(Math.round(value * 100)) }) : t('cost.calcEmpty');
  };
  open.addEventListener('click', () => {
    const show = panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !show);
    open.setAttribute('aria-expanded', String(show));
    if (show) {
      expr = form.total.value.replace(/[^0-9.+\-*\/×÷−]/g, '');
      draw();
    }
  });
  $('.calc-keys').addEventListener('click', (e) => {
    const key = e.target.closest('button')?.dataset.key;
    if (!key) return;
    if (key === 'clear') expr = '';
    else if (key === 'back') expr = expr.slice(0, -1);
    else if ('+−×÷'.includes(key)) expr = /[+−×÷]$/.test(expr) ? expr.slice(0, -1) + key : expr ? expr + key : expr;
    else expr += key;
    draw();
  });
  use.addEventListener('click', () => {
    const value = evaluate(expr);
    if (!(value > 0)) return;
    form.total.value = String(value);
    form.total.dispatchEvent(new Event('input', { bubbles: true }));
    panel.classList.add('hidden');
    open.setAttribute('aria-expanded', 'false');
    form.total.focus();
  });
}
