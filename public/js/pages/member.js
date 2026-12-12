// Read-only trip link: /t/:token (names), /t/:token/:memberId (card), .../breakdown.
import { loadStrings, applyStrings, t } from '../i18n.js';
import { $, h, R, ago, dateRange, copyText, icon, avatar } from '../dom.js';
import { watchTrip, flash } from '../live.js';

await loadStrings();
applyStrings();

const [, , token, memberId, sub] = location.pathname.split('/');
const base = `/t/${token}`;
const view = $('#view');

async function get(url) {
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(res.status === 404 ? t('card.notFound') : t('app.somethingWrong'));
  return res.json();
}

function header(trip, updatedAt) {
  $('#trip-name').textContent = trip.name;
  $('#trip-where').textContent = [trip.place, dateRange(trip.startDate, trip.endDate)].filter(Boolean).join(' · ');
  $('#updated').textContent = t('card.updated', { when: ago(updatedAt) });
  document.title = `${trip.name} · ${t('app.name')}`;
}

function names(data) {
  header(data.trip, data.updatedAt);
  view.replaceChildren(
    h('h2', {}, t('card.pickName')),
    h('div', { class: 'names' }, ...data.people.map((p) => h('a', { href: `${base}/${p.id}` }, avatar(p.name), h('span', {}, p.name), icon('chevron-right')))),
  );
}

function payButtons(line) {
  if (!line.upi) return h('p', { class: 'note' }, line.askUpi);
  const copyLabel = h('span', {}, t('card.copyUpi'));
  const copy = h('button', { type: 'button', class: 'secondary' }, icon('copy', 'sm'), copyLabel);
  copy.addEventListener('click', async () => {
    if (await copyText(line.upi.id)) {
      copyLabel.textContent = t('card.upiCopied');
      setTimeout(() => (copyLabel.textContent = t('card.copyUpi')), 2000);
    }
  });
  return h('div', { class: 'buttons' }, h('a', { class: 'button', href: line.upi.link }, icon('send', 'sm'), t('card.payByUpi')), copy);
}

function card(data) {
  const c = data.card;
  header(data.trip, data.updatedAt);
  $('#back').href = base;
  $('#back').classList.remove('hidden');
  const expectedTag = (line) => (line.expected ? h('span', { class: 'tag' }, t('card.expected')) : null);

  view.replaceChildren(
    h('section', { class: `card ${c.tone}` },
      h('div', { class: 'who' }, avatar(c.name, 'sm'), c.name),
      h('div', { class: 'headline' }, c.headline),
      ...c.lines.map((line) =>
        h('div', { class: 'line' },
          h('div', { class: 'head' }, avatar(line.name, 'sm'), h('div', { class: 'text' }, line.text, ' ', expectedTag(line))),
          line.reasons?.length
            ? h('div', { class: 'reasons' },
                h('p', { class: 'small strong' }, t('reason.intro', { amount: R(line.amountPaise), name: line.name })),
                h('ul', {}, ...line.reasons.map((r) => h('li', { class: r.amountPaise == null ? 'note-line' : '' }, h('span', {}, r.label), r.amountPaise == null ? null : h('span', { class: 'num' }, r.amountPaise < 0 ? `−${R(-r.amountPaise)}` : R(r.amountPaise))))))
            : null,
          line.kind === 'pay'
            ? payButtons(line)
            : h('div', { class: 'buttons' }, h('a', { class: 'button secondary', href: line.remind, target: '_blank', rel: 'noopener' }, icon('message', 'sm'), t('card.remind'))),
        ),
      ),
      ...c.notes.map((n) => h('p', { class: 'note' }, n)),
      ...c.paidLines.map((p) => h('p', { class: 'paid' }, icon('check', 'sm'), p)),
      h('div', { class: 'foot' },
        h('p', { class: 'num' }, c.footer),
        h('p', {}, h('a', { href: `${base}/${c.memberId}/breakdown` }, t('card.howWorkedOut'))),
      ),
    ),
  );
}

function breakdown(data) {
  const c = data.card;
  const b = c.breakdown;
  header(data.trip, data.updatedAt);
  $('#back').href = `${base}/${c.memberId}`;
  $('#back').classList.remove('hidden');
  const signed = (n) => (n < 0 ? `−${R(-n)}` : R(n));
  view.replaceChildren(
    h('h2', {}, t('breakdown.title', { name: c.name })),

    // 1. Fair share: your part of each cost
    h('h3', { class: 'mt' }, t('breakdown.step1')),
    h('p', { class: 'muted small' }, t('breakdown.step1Help')),
    h('table', { class: 'breakdown mt' },
      h('thead', {}, h('tr', {}, h('th', {}, t('breakdown.cost')), h('th', { class: 'num' }, t('breakdown.yourPart')))),
      h('tbody', {},
        ...b.rows.filter((r) => r.partPaise).map((r) => h('tr', {}, h('td', {}, r.title), h('td', { class: 'num' }, R(r.partPaise)))),
        h('tr', {}, h('th', {}, t('breakdown.step1')), h('th', { class: 'num' }, R(b.sharePaise))),
      ),
    ),

    // 2. What you have put in
    h('h3', { class: 'mt' }, t('breakdown.step2')),
    h('table', { class: 'breakdown mt' },
      h('tbody', {},
        ...b.putIn.items.map((it) => h('tr', {}, h('td', {}, it.label), h('td', { class: 'num' }, `${it.sign} ${R(it.amountPaise)}`))),
        h('tr', {}, h('th', {}, t('breakdown.putInTotal')), h('th', { class: 'num' }, signed(b.putIn.totalPaise))),
      ),
    ),

    // 3. Put in minus fair share
    h('h3', { class: 'mt' }, t('breakdown.step3')),
    h('div', { class: 'panel mt' },
      h('p', { class: 'num flush' }, `${signed(b.putIn.totalPaise)} − ${R(b.sharePaise)} = ${signed(b.resultPaise)}`),
      h('p', {}, b.sentence),
      h('p', { class: `big-result ${c.tone}` }, c.headline),
    ),
    // 4. Now and later (only while a booking still needs money and nobody is chosen to pay it)
    ...(b.split.length ? [h('h3', { class: 'mt' }, t('breakdown.step4')), h('div', { class: 'panel mt' }, ...b.split.map((n) => h('p', {}, n)))] : []),
    h('p', {}, h('a', { href: `${base}/${c.memberId}` }, t('breakdown.back'))),
  );
}

/** quiet: a live refresh; if it fails, keep what is on screen. */
let shownAt = null; // the trip's updatedAt this page was drawn with
let liveSocket = true; // whether the server takes WebSockets
async function show({ quiet = false } = {}) {
  try {
    if (!memberId) names(await get(`/api/public/${token}`));
    else {
      const data = await get(`/api/public/${token}/${memberId}`);
      shownAt = data.updatedAt;
      liveSocket = data.liveSocket !== false;
      if (sub === 'breakdown') breakdown(data);
      else card(data);
    }
    return true;
  } catch (err) {
    if (!quiet) view.replaceChildren(h('p', { class: 'error' }, err.message));
    return false;
  }
}

await show();
document.body.classList.remove('loading');
// Redraw as soon as the trip's owner changes anything.
watchTrip(token, {
  socket: liveSocket,
  since: shownAt,
  onChange: async () => {
    if (await show({ quiet: true })) flash(t('views.justUpdated'));
  },
  onGone: () => view.replaceChildren(h('p', { class: 'error' }, t('card.notFound'))),
});
