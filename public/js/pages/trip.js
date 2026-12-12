import { startPage, pageError, bottomNav, fab } from '../page.js';
import { api } from '../api.js';
import { $, $$, h, R, icon, svgEl, avatar, categoryTile, params, dateRange, shortDay, showError, busy, copyText } from '../dom.js';
import { t } from '../i18n.js';
import { watchTrip, flash } from '../live.js';

// The shared link /t/:token shows these same pages, view only: anyone can look, only the
// trip's owner (logged in, on /trip?id=…) can change anything.
const token = location.pathname.match(/^\/t\/([A-Za-z0-9_-]{22})\/?$/)?.[1] ?? null;
const viewOnly = Boolean(token);
// Ask for the trip's data now, while the page's text and login check load.
const firstLoad = viewOnly
  ? api('GET', `/api/public/${token}/summary`)
  : params().get('id') ? api('GET', `/api/trips/${params().get('id')}/summary`) : null;
firstLoad?.catch(() => {}); // handled when awaited below
await startPage({ needsLogin: !viewOnly });
if (viewOnly) {
  for (const el of $$('.edit-only')) el.remove();
  $('#share-top').replaceWith(h('span'));
}

const tripId = params().get('id');
// One trip, several pages: the overview with a menu, and one page per part.
const VIEWS = ['overview', 'bookings', 'people', 'settle', 'payments', 'activity', ...(viewOnly ? [] : ['settings'])];
const view = VIEWS.includes(params().get('view')) ? params().get('view') : location.hash === '#settings' && !viewOnly ? 'settings' : 'overview';
const home = viewOnly ? `/t/${token}` : `/trip?id=${tripId}`;
const viewUrl = (v) => (v === 'overview' ? home : `${home}${viewOnly ? '?' : '&'}view=${v}`);
for (const el of $$('[data-view]')) el.hidden = el.dataset.view !== view;
if (view === 'overview' && viewOnly) $('#back').replaceWith(h('span'));
if (view !== 'overview') {
  $('#back').href = viewUrl('overview');
  $('#back').setAttribute('aria-label', t('views.backToTrip'));
}
const errorBox = $('#error');
const CATEGORIES = ['stay', 'travel', 'transport', 'food', 'activity', 'shopping', 'other']; // fixed colour order
let s; // summary

if (!viewOnly) {
  $('#add-cost').href = `/cost?trip=${tripId}`;
  $('#add-payment').href = `/payment?trip=${tripId}`;
  $('#add-cost-2').href = `/cost?trip=${tripId}`;
  $('#add-payment-2').href = `/payment?trip=${tripId}`;
  $('#share-top').href = viewUrl('settings');
  $('#step-share-link').href = viewUrl('settings');
  bottomNav({ active: view === 'settings' ? 'settings' : 'overview', tripId });
  fab({ href: `/cost?trip=${tripId}`, label: t('nav.addCost') });
}

const nameOf = (id) => s.members.find((m) => m.id === id)?.name ?? '?';
const show = (listId, emptyId, items) => {
  $(listId).replaceChildren(...items);
  $(listId).classList.toggle('hidden', items.length === 0);
  $(emptyId)?.classList.toggle('hidden', items.length > 0);
};
const txn = (tile, title, meta, end, attrs = {}) =>
  h(attrs.href ? 'a' : 'div', { class: 'txn', ...attrs }, tile, h('div', { class: 'body' }, h('div', { class: 'title' }, title), meta ? h('div', { class: 'meta' }, meta) : null), end);

/** quiet: a live refresh; if it fails, keep showing what we have (the next change retries). */
async function load({ quiet = false, first = null } = {}) {
  try {
    s = await (first ?? api('GET', viewOnly ? `/api/public/${token}/summary` : `/api/trips/${tripId}/summary`));
  } catch (err) {
    if (!quiet) pageError(err.message);
    return;
  }
  render();
}

function render() {
  const { trip, totals } = s;
  const heading = view === 'overview' ? trip.name : t(`views.${view}`);
  document.title = `${heading} · ${trip.name} · ${t('app.name')}`;
  $('#name').textContent = heading;
  $('#card-name').textContent = trip.name;
  $('#status').textContent = t(`status.${trip.status}`);
  $('#status').className = `pill ${trip.status}`;
  $('#where').textContent = [trip.place, dateRange(trip.startDate, trip.endDate)].filter(Boolean).join(' · ');
  $('#settled').classList.toggle('hidden', !s.settled);
  if (viewOnly) {
    // Say plainly that this page can't be changed; the owner gets a way to the editable one.
    $('#view-only').replaceChildren(t('views.viewOnly'), ' ', t('views.live'),
      s.isOwner ? h('a', { class: 'block-link', href: `/trip?id=${s.trip.id}${view === 'overview' ? '' : `&view=${view}`}` }, t('views.editThisTrip')) : '');
    $('#view-only').classList.remove('hidden');
  } else {
    // Getting started: shown until there is at least one cost.
    $('#getting-started').classList.toggle('hidden', s.costs.length > 0);
    $('#step-people-link').href = `/people?trip=${tripId}`;
    $('#step-costs-link').href = `/cost?trip=${tripId}`;
    $('#step-people').classList.toggle('done', s.members.length >= 2);
    $('#step-costs').classList.toggle('done', s.costs.length > 0);
  }

  const pct = totals.costPaise ? Math.round((100 * totals.paidPaise) / totals.costPaise) : 0;
  const active = s.members.filter((m) => m.active).length;
  $('#pct').textContent = t('trips.paidPct', { pct });
  $('#people-count').textContent = active === 1 ? t('trips.peopleOne') : t('trips.people', { n: active });
  $('#progress').setAttribute('aria-valuenow', pct);
  $('#progress').setAttribute('aria-label', t('trips.paidPct', { pct }));
  $('#progress').classList.toggle('done', pct === 100);
  $('#progress > span').style.width = `${totals.costPaise ? (100 * totals.paidPaise) / totals.costPaise : 0}%`;
  $('#tile-total').textContent = R(totals.costPaise);
  $('#tile-paid').textContent = R(totals.paidPaise);
  $('#tile-due').textContent = R(totals.duePaise);
  $('#tile-due').classList.toggle('amount-owe', totals.duePaise > 0);
  $('#tile-avg').textContent = R(totals.averagePerPersonPaise);

  renderDues();
  renderDonut();
  renderTransfers();
  renderCards();
  renderMenu();
  renderPayments();

  show('#activity', '#no-activity', s.activity.map((a) =>
    h('li', {}, h('div', {}, a.detail), h('div', { class: 'muted small' }, new Date(a.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })))));

  if (viewOnly) return;
  $('#share-url').value = trip.shareUrl;
  const form = $('#trip-form');
  form.name.value = trip.name;
  form.place.value = trip.place;
  form.startDate.value = trip.startDate ?? '';
  form.endDate.value = trip.endDate ?? '';
  $('#archive').textContent = t(trip.archived ? 'dashboard.unarchive' : 'dashboard.archive');
}

// The overview's menu: one big row per page, with a one-line summary.
function renderMenu() {
  const due = s.totals.duePaise;
  const people = s.members.filter((m) => m.active).length;
  const items = [
    ['bookings', 'receipt', s.costs.length ? (due ? t('views.bookingsDue', { n: s.costs.length, amount: R(due) }) : t('views.bookingsPaid', { n: s.costs.length })) : t('views.bookingsNone')],
    ['people', 'users', t('views.peopleSub', { n: people })],
    ['settle', 'send', s.transfers.length ? t('views.settleSub', { n: s.transfers.length }) : t('dashboard.nobodyOwes')],
    ['payments', 'wallet', t(viewOnly ? 'views.paymentsSubView' : 'views.paymentsSub', { n: s.payments.length })],
    ['activity', 'clock', t('views.activitySub')],
    ...(viewOnly ? [] : [['settings', 'sliders', t('views.settingsSub')]]),
  ];
  $('#menu').replaceChildren(...items.map(([v, ic, sub]) =>
    h('a', { class: 'menu-item', href: viewUrl(v) },
      h('span', { class: 'icon-tile tint-violet' }, icon(ic)),
      h('span', { class: 'body' }, h('span', { class: 'title' }, t(`views.${v}`)), h('span', { class: 'meta' }, sub)),
      icon('chevron-right'))));
}

// Every booking: who paid how much, and what is still to pay (unpaid ones first).
function renderDues() {
  const dueOrder = new Map(s.dues.map((d, i) => [d.costId, i]));
  const ordered = [...s.costs].sort((x, y) => (dueOrder.get(x.id) ?? Infinity) - (dueOrder.get(y.id) ?? Infinity));
  show('#dues', '#no-dues', ordered.map((c) => {
    const d = s.dues.find((x) => x.costId === c.id);
    const pct = Math.round((100 * c.paidPaise) / c.totalPaise);
    const bar = h('span', {});
    bar.style.width = `${(100 * c.paidPaise) / c.totalPaise}%`;
    // Each person: their part of this booking, and what they paid toward it.
    const ids = s.members.map((m) => m.id).filter((id) => c.shares[id] || c.paidBy[id]);
    const table = h('table', { class: 'split booking-split' },
      h('thead', {}, h('tr', {}, h('th', {}, t('dashboard.colPerson')), h('th', { class: 'num' }, t('dashboard.colPart')), h('th', { class: 'num' }, t('dashboard.colPaid')))),
      h('tbody', {},
        ...ids.map((id) => h('tr', {},
          h('td', {}, nameOf(id)),
          h('td', { class: 'num' }, R(c.shares[id] ?? 0)),
          h('td', { class: `num ${c.paidBy[id] ? 'paid-cell' : 'muted'}` }, R(c.paidBy[id] ?? 0)))),
        h('tr', { class: 'total-row' }, h('th', {}, t('dashboard.colTotal')), h('th', { class: 'num' }, R(c.totalPaise)), h('th', { class: 'num' }, R(c.paidPaise))),
        d ? h('tr', { class: 'still' }, h('th', { colspan: '2' }, t('dashboard.stillToPay')), h('th', { class: 'num' }, R(d.duePaise))) : null,
      ),
    );

    const meta = [
      d?.overdue ? h('span', { class: 'pill overdue' }, icon('alert', 'sm'), t('dashboard.overdue')) : null,
      d ? ` ${d.dueDate ? t('dashboard.dueOn', { date: shortDay(d.dueDate) }) : t('dashboard.noDueDate')} · ` : '',
      t('dashboard.fullPrice', { amount: R(c.totalPaise) }),
    ];
    const end = d
      ? h('div', { class: 'amt amount-owe' }, R(d.duePaise), h('span', { class: 'sub' }, t('dashboard.toPay')))
      : h('div', { class: 'amt amount-get' }, icon('check', 'sm'), t('dashboard.fullyPaid'));

    // Anyone who paid more than their part of this booking paid for the others.
    const extras = ids
      .filter((id) => (c.paidBy[id] ?? 0) > (c.shares[id] ?? 0))
      .map((id) => h('p', { class: 'small get-note' }, t('dashboard.paidExtra', { name: nameOf(id), extra: R(c.paidBy[id] - (c.shares[id] ?? 0)) })));
    const parts = [
      txn(categoryTile(c.category), [c.title, c.vendor ? h('span', { class: 'muted' }, ` · ${c.vendor}`) : null], meta, end),
      h('div', { class: `progress ${d ? '' : 'done'}`, role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': t('trips.paidPct', { pct }) }, bar),
      table,
      ...extras,
      viewOnly ? null : h('p', { class: 'small' }, h('a', { href: `/cost?trip=${tripId}&id=${c.id}` }, icon('edit', 'sm'), ' ', t('views.editBooking'))),
    ];
    if (d && viewOnly) {
      // Just say who pays the rest; choosing is for the owner.
      parts.push(h('p', { class: 'small' }, d.plannedPayerId
        ? t('dashboard.willPay', { name: nameOf(d.plannedPayerId), amount: R(d.duePaise) })
        : t('views.restNotDecided', { amount: R(d.duePaise) })));
    } else if (d) {
      // Someone who already paid more than their part of this booking can't be chosen to pay the rest.
      const extraOf = (id) => (id ? (c.paidBy[id] ?? 0) - (c.shares[id] ?? 0) : 0);
      const choice = (id, label) => {
        const chosen = (d.plannedPayerId ?? '') === (id ?? '');
        const extra = extraOf(id);
        if (extra > 0 && !chosen) {
          return h('button', { type: 'button', class: 'paid-extra', disabled: true, title: t('dashboard.alreadyPaidExtra', { name: label, extra: R(extra) }) },
            label, h('span', { class: 'extra-tag' }, t('dashboard.extraTag', { extra: R(extra) })));
        }
        return h('button', { type: 'button', 'aria-pressed': String(chosen), onclick: () => setPlannedPayer(d.costId, id) },
          label, extra > 0 ? h('span', { class: 'extra-tag' }, t('dashboard.extraTag', { extra: R(extra) })) : null);
      };
      const chosenExtra = extraOf(d.plannedPayerId);
      parts.push(
        h('p', { class: 'ask' }, t('dashboard.needsPayer', { amount: R(d.duePaise), cost: d.title })),
        h('div', { class: 'choices', role: 'group', 'aria-label': t('dashboard.needsPayer', { amount: R(d.duePaise), cost: d.title }) },
          ...s.members.filter((m) => m.active || m.id === d.plannedPayerId).map((m) => choice(m.id, m.name)),
          choice(null, t('dashboard.chooseLater')),
        ),
        d.plannedPayerId ? h('p', { class: 'small' }, t('dashboard.willPay', { name: nameOf(d.plannedPayerId), amount: R(d.duePaise) })) : null,
        chosenExtra > 0 ? h('p', { class: 'small warn-note' }, t('dashboard.chosenPaidExtra', { name: nameOf(d.plannedPayerId), extra: R(chosenExtra) })) : null,
        h('a', { class: 'button soft wide mt', href: `/payment?trip=${tripId}&cost=${d.costId}${d.plannedPayerId ? `&from=${d.plannedPayerId}` : ''}` }, t('dashboard.recordPayment')),
      );
    }
    return h('li', { class: d?.overdue ? 'overdue-row' : '' }, ...parts);
  }));
}

async function setPlannedPayer(costId, plannedPayerId) {
  const c = s.costs.find((x) => x.id === costId);
  try {
    await api('PATCH', `/api/costs/${costId}`, {
      title: c.title,
      category: c.category,
      totalPaise: c.totalPaise,
      vendor: c.vendor ?? '',
      dueDate: c.dueDate,
      splitType: c.splitType,
      shares: c.inputShares,
      plannedPayerId,
    });
    await load();
  } catch (err) {
    showError(errorBox, err);
  }
}

// Donut: share of the total by category. Names and amounts are always in the legend,
// so colour is never the only way to tell categories apart.
function renderDonut() {
  const byCat = new Map();
  for (const c of s.costs) byCat.set(c.category ?? 'other', (byCat.get(c.category ?? 'other') ?? 0) + c.totalPaise);
  const parts = CATEGORIES.filter((c) => byCat.get(c) > 0).map((c) => ({ cat: c, paise: byCat.get(c) }));
  const total = parts.reduce((a, p) => a + p.paise, 0);
  $('#money-section').classList.toggle('hidden', total === 0);
  if (!total) return;

  const svg = $('#donut');
  const r = 45;
  const C = 2 * Math.PI * r;
  const gap = parts.length > 1 ? 1.6 : 0; // 2 px of surface between segments
  const label = svgEl('text', { x: 60, y: 55, 'text-anchor': 'middle', class: 'center-label' });
  const value = svgEl('text', { x: 60, y: 72, 'text-anchor': 'middle', class: 'center-value' });
  const pctOf = (p) => Math.round((100 * p) / total);
  const setCenter = (p) => {
    label.textContent = p ? t(`categories.${p.cat}`) : t('dashboard.donutTotal');
    value.textContent = R(p ? p.paise : total);
    $$('.seg', svg).forEach((el) => el.classList.toggle('active', p && el.dataset.cat === p.cat));
    $$('#legend li').forEach((el) => el.classList.toggle('active', p && el.dataset.cat === p.cat));
  };

  let offset = 0;
  const segs = parts.map((p) => {
    const len = (p.paise / total) * C;
    const seg = svgEl('circle', {
      cx: 60, cy: 60, r, class: `seg cat-${p.cat}`, 'data-cat': p.cat,
      'stroke-dasharray': `${Math.max(len - gap, 0.5)} ${C}`, 'stroke-dashoffset': -offset, transform: 'rotate(-90 60 60)',
    });
    const tip = svgEl('title');
    tip.textContent = `${t(`categories.${p.cat}`)}: ${R(p.paise)} (${pctOf(p.paise)}%)`;
    seg.append(tip);
    seg.addEventListener('mouseenter', () => setCenter(p));
    seg.addEventListener('click', () => setCenter(p));
    offset += len;
    return seg;
  });
  svg.replaceChildren(...segs, label, value);
  svg.setAttribute('aria-label', parts.map((p) => `${t(`categories.${p.cat}`)} ${R(p.paise)}`).join(', '));
  svg.addEventListener('mouseleave', () => setCenter(null));

  $('#legend').replaceChildren(...parts.map((p) => {
    const li = h('li', { class: `cat-${p.cat}`, tabindex: '0', dataset: { cat: p.cat } },
      h('span', { class: 'sw' }), h('span', { class: 'n' }, t(`categories.${p.cat}`)),
      h('span', { class: 'v' }, R(p.paise), h('span', { class: 'muted small' }, ` ${pctOf(p.paise)}%`)));
    for (const ev of ['mouseenter', 'focus', 'click']) li.addEventListener(ev, () => setCenter(p));
    li.addEventListener('mouseleave', () => setCenter(null));
    li.addEventListener('blur', () => setCenter(null));
    return li;
  }));
  setCenter(null);
}

function renderTransfers() {
  const note = $('#plan-note');
  note.classList.toggle('hidden', s.mode === 'final');
  if (s.mode === 'unplanned') {
    note.textContent = t('dashboard.soFarNote');
  } else note.textContent = t('dashboard.expectedNote');
  show('#transfers', '#no-transfers', s.transfers.map((tr) =>
    h('li', {},
      txn(avatar(nameOf(tr.fromId)),
        t('whatsapp.line', { from: nameOf(tr.fromId), to: nameOf(tr.toId), amount: R(tr.amountPaise) }),
        tr.expected ? h('span', { class: 'tag' }, t('card.expected')) : null,
        viewOnly ? null : h('button', { type: 'button', class: 'soft', onclick: () => markPaid(tr) }, icon('check', 'sm'), t('dashboard.markPaid')),
        { class: 'txn stack' }),
    )));
  if (!viewOnly) $('#whatsapp').href = s.whatsapp.link;
}

async function markPaid(tr) {
  if (!confirm(t('dashboard.markPaidConfirm', { from: nameOf(tr.fromId), to: nameOf(tr.toId), amount: R(tr.amountPaise) }))) return;
  try {
    await api('POST', `/api/trips/${tripId}/payments`, { payerId: tr.fromId, payeeId: tr.toId, amountPaise: tr.amountPaise, method: 'upi' });
    await load();
  } catch (err) {
    showError(errorBox, err);
  }
}

/** One of the two columns: heading with its total, then one line per item. */
function column(title, total, tone, items) {
  return h('div', { class: `col ${tone}` },
    h('div', { class: 'col-head' }, h('span', {}, title), h('strong', { class: 'num' }, total)),
    h('ul', {}, ...items));
}
/** "car travel: Arpan paid ₹1,000 extra" -> "car travel" for the narrow column. */
const shortReason = (label) => label.split(':')[0];

// Each person: part of all bookings, put in so far, still to put in = now + later.
function renderCards() {
  const people = s.members.filter((m) => m.plan && (m.active || m.sharePaise || m.paidPaise));
  const row = (label, value, cls = '') => h('div', { class: `plan-row ${cls}` }, h('span', {}, label), h('span', { class: 'num' }, value));
  $('#cards').replaceChildren(...people.map((m) => {
    const p = m.plan;
    const left =
      p.leftPaise > 0 ? row(t('dashboard.stillToPutIn'), R(p.leftPaise), 'owe strong')
      : p.leftPaise < 0 ? row(t('dashboard.putInExtra'), R(-p.leftPaise), 'get strong')
      : row(t('dashboard.personSettled'), R(0), 'strong');
    const rows = [row(t('plan.part'), R(p.partPaise)), row(t('plan.putIn'), R(p.putInPaise)), left];

    // Two columns side by side: what goes toward bookings, and what goes to friends.
    const bookingsCol = p.later.totalPaise
      ? column(t(p.later.items[0].kind === 'toward' ? 'split2.toward' : 'split2.restOf'), R(p.later.totalPaise), 'owe',
          p.later.items.map((x) => h('li', {}, h('span', {}, x.title), h('span', { class: 'num' }, R(x.amountPaise)))))
      : column(t('split2.toward'), R(0), '', [h('li', { class: 'muted' }, h('span', {}, t('split2.nothing')))]);
    const paying = s.transfers.filter((tr) => tr.fromId === m.id);
    const getting = s.transfers.filter((tr) => tr.toId === m.id);
    const friendsCol = paying.length
      ? column(t('split2.payBack'), R(p.nowPaise), 'owe', paying.flatMap((tr) => [
          h('li', { class: 'who' }, h('span', {}, t('split2.to', { name: nameOf(tr.toId) })), h('span', { class: 'num' }, R(tr.amountPaise))),
          ...(tr.reasons ?? []).map((r) => h('li', { class: r.amountPaise == null ? 'note-line' : 'sub' },
            h('span', {}, r.amountPaise == null ? r.label : shortReason(r.label)), r.amountPaise == null ? null : h('span', { class: 'num' }, R(r.amountPaise)))),
        ]))
      : getting.length
        ? column(t('split2.getBack'), R(-p.nowPaise), 'get', getting.map((tr) =>
            h('li', { class: 'who' }, h('span', {}, t('split2.from', { name: nameOf(tr.fromId) })), h('span', { class: 'num' }, R(tr.amountPaise)))))
        : column(t('split2.payBack'), R(0), '', [h('li', { class: 'muted' }, h('span', {}, t('split2.nothing')))]);
    // Bookings column plus friends column = what is left: owes, gets back but still owes, or ends up extra.
    const nums = { toward: R(p.later.totalPaise), friends: R(Math.abs(p.nowPaise)), total: R(Math.abs(p.leftPaise)) };
    const sum = p.nowPaise >= 0 ? t('split2.sumOwe', nums)
      : p.leftPaise > 0 ? t('split2.sumGetOwe', nums)
      : p.leftPaise < 0 ? t('split2.sumGet', nums)
      : t('split2.sumEven', nums);
    rows.push(h('div', { class: 'two-cols' }, bookingsCol, friendsCol), h('p', { class: 'small muted sum-line' }, sum));
    // Everything this person paid or received, each with a pencil to fix it.
    const costTitle = (id) => s.costs.find((c) => c.id === id)?.title ?? '?';
    const mine = s.payments.filter((pay) => pay.payerId === m.id || pay.payeeId === m.id);
    const paidList = h('details', { class: 'paid-list', open: true },
      h('summary', {}, t('views.whatPaid', { n: mine.length })),
      mine.length
        ? h('ul', {}, ...mine.map((pay) => {
            const text = pay.costId ? t('views.paidFor', { cost: costTitle(pay.costId) })
              : pay.payerId === m.id ? t('views.paidFriend', { name: nameOf(pay.payeeId) })
              : t('views.gotFrom', { name: nameOf(pay.payerId) });
            const sign = pay.payeeId === m.id ? '−' : '';
            return h('li', {},
              h('span', {}, text, h('span', { class: 'muted' }, ` · ${shortDay(pay.paidOn)}`)),
              h('span', { class: 'num' }, `${sign}${R(pay.amountPaise)}`),
              viewOnly ? null : h('a', { class: 'button quiet', href: `/payment?trip=${tripId}&id=${pay.id}`, 'aria-label': t('views.editThis', { what: text, amount: R(pay.amountPaise) }) }, icon('edit', 'sm')));
          }))
        : h('p', { class: 'muted small' }, t('views.nothingPaid')));
    return h('li', { class: 'person-plan' },
      h('a', { class: 'plan-name', href: `${s.trip.shareUrl}/${m.id}`, target: '_blank', rel: 'noopener', 'aria-label': t('dashboard.openCard', { name: m.name }) }, avatar(m.name, 'sm'), m.name),
      ...rows.slice(0, 2), paidList, ...rows.slice(2));
  }));
}


// Payments grouped by day, newest first, with each day's total.
function renderPayments() {
  const costOf = (id) => s.costs.find((c) => c.id === id);
  const days = new Map();
  for (const p of [...s.payments].reverse()) {
    if (!days.has(p.paidOn)) days.set(p.paidOn, []);
    days.get(p.paidOn).push(p);
  }
  const items = [];
  for (const [day, list] of days) {
    items.push(h('li', { class: 'list-head' }, h('span', {}, shortDay(day, true)), h('span', { class: 'num' }, R(list.reduce((a, p) => a + p.amountPaise, 0)))));
    for (const p of list) {
      const cost = p.costId ? costOf(p.costId) : null;
      const title = cost ? cost.title : `${nameOf(p.payerId)} → ${nameOf(p.payeeId)}`;
      const meta = [cost ? nameOf(p.payerId) : null, t(`methods.${p.method}`), p.note].filter(Boolean).join(' • ');
      const edit = h('a', { class: 'button quiet', href: `/payment?trip=${tripId}&id=${p.id}`, 'aria-label': `${t('payment.editPayment')}: ${title} ${R(p.amountPaise)}` }, icon('edit', 'sm'));
      const del = h('button', { type: 'button', class: 'quiet', 'aria-label': `${t('app.delete')}: ${title} ${R(p.amountPaise)}`, onclick: () => deletePayment(p) }, icon('trash', 'sm'));
      items.push(h('li', {},
        txn(cost ? categoryTile(cost.category) : h('span', { class: 'icon-tile tint-green' }, icon('send')), title, meta,
          h('div', { class: 'end' }, h('span', { class: 'amt' }, R(p.amountPaise)), viewOnly ? null : h('div', { class: 'row-actions' }, edit, del)))));
    }
  }
  show('#payments', '#no-payments', items);
}

async function deletePayment(p) {
  if (!confirm(t('payment.deleteConfirm'))) return;
  try {
    await api('DELETE', `/api/payments/${p.id}`);
    await load();
  } catch (err) {
    showError(errorBox, err);
  }
}

if (!viewOnly) {
$('#copy-link').addEventListener('click', async (e) => {
  const label = e.currentTarget.querySelector('span');
  if (await copyText($('#share-url').value)) {
    label.textContent = t('dashboard.copied');
    setTimeout(() => (label.textContent = t('dashboard.copyLink')), 2000);
  }
});
$('#replace-link').addEventListener('click', async () => {
  if (!confirm(t('dashboard.replaceLinkConfirm'))) return;
  try {
    await api('POST', `/api/trips/${tripId}/share-link`);
    await load();
  } catch (err) {
    showError(errorBox, err);
  }
});

const tripForm = $('#trip-form');
tripForm.addEventListener('submit', (e) => {
  e.preventDefault();
  busy(tripForm, async () => {
    try {
      await api('PATCH', `/api/trips/${tripId}`, {
        name: tripForm.name.value,
        place: tripForm.place.value,
        startDate: tripForm.startDate.value,
        endDate: tripForm.endDate.value,
      });
      showError($('#trip-error'), null);
      await load();
    } catch (err) {
      showError($('#trip-error'), err);
    }
  });
});
$('#archive').addEventListener('click', async () => {
  try {
    await api('PATCH', `/api/trips/${tripId}`, { archived: !s.trip.archived });
    await load();
  } catch (err) {
    showError($('#trip-error'), err);
  }
});
$('#delete-trip').addEventListener('click', async () => {
  if (!confirm(t('dashboard.deleteTripConfirm'))) return;
  try {
    await api('DELETE', `/api/trips/${tripId}`);
    location.href = '/trips';
  } catch (err) {
    showError($('#trip-error'), err);
  }
});
}

await load({ first: firstLoad });
// On the share link, redraw as soon as the owner changes anything.
if (viewOnly) {
  watchTrip(token, {
    socket: s?.liveSocket !== false,
    since: s?.updatedAt,
    onChange: async () => {
      await load({ quiet: true });
      flash(t('views.justUpdated'));
    },
    onGone: () => pageError(t('card.notFound')),
  });
}
