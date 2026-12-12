import { startPage, bottomNav } from '../page.js';
import { api } from '../api.js';
import { $, h, R, icon, initials, dateRange, showError, busy } from '../dom.js';
import { t } from '../i18n.js';

const { user } = await startPage({ needsLogin: true });

$('#me-initials').textContent = initials(user.name);
$('#hello').textContent = t('app.hello', { name: user.name.split(' ')[0] });
bottomNav({ active: 'trips' });

// Floating "+" opens the new trip form.
const fabButton = h('button', { type: 'button', class: 'fab', id: 'new-trip', 'aria-label': t('nav.newTrip'), title: t('nav.newTrip') }, icon('plus'));
document.body.append(fabButton);

const form = $('#trip-form');
const FILTERS = ['all', 'planning', 'on_trip', 'settling', 'settled'];
let filter = 'all';
let showArchived = false;
let trips = [];

$('#filters').replaceChildren(
  ...FILTERS.map((f) => {
    const b = h('button', { type: 'button', 'aria-pressed': String(f === filter), dataset: { f } }, f === 'all' ? t('trips.all') : t(`status.${f}`));
    b.addEventListener('click', () => {
      filter = f;
      for (const other of $('#filters').children) other.setAttribute('aria-pressed', String(other.dataset.f === f));
      render();
    });
    return b;
  }),
);
$('#search').addEventListener('input', render);

function tripCard(trip) {
  const pct = trip.totalPaise ? Math.round((100 * (trip.totalPaise - trip.duePaise)) / trip.totalPaise) : 0;
  const people = trip.peopleCount === 1 ? t('trips.peopleOne') : t('trips.people', { n: trip.peopleCount });
  const when = [trip.place, dateRange(trip.startDate, trip.endDate)].filter(Boolean).join(' · ');
  return h('article', { class: 'trip-card' },
    h('div', { class: 'row spread' }, h('h3', {}, trip.name), h('span', { class: `pill ${trip.status}` }, t(`status.${trip.status}`))),
    when ? h('p', { class: 'when' }, icon('calendar', 'sm'), when) : null,
    h('div', { class: 'mini-stats' },
      h('div', {}, h('div', { class: 'label' }, t('trips.statTotal')), h('div', { class: 'value' }, R(trip.totalPaise))),
      h('div', {}, h('div', { class: 'label' }, t('trips.statPaid')), h('div', { class: 'value amount-get' }, R(trip.totalPaise - trip.duePaise))),
      h('div', {}, h('div', { class: 'label' }, t('trips.statDue')), h('div', { class: `value ${trip.duePaise ? 'amount-owe' : ''}` }, R(trip.duePaise))),
    ),
    h('div', { class: 'progress-row' }, h('span', {}, t('trips.paidPct', { pct })), h('span', { class: 'accent' }, people)),
    h('div', { class: `progress ${pct === 100 ? 'done' : ''}`, role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': t('trips.paidPct', { pct }) },
      h('span')),
    h('div', { class: 'pair' },
      h('a', { class: 'button soft', href: `/trip?id=${trip.id}#settings` }, icon('edit', 'sm'), t('trips.settings')),
      h('a', { class: 'button soft', href: `/trip?id=${trip.id}` }, t('trips.viewTrip'), icon('chevron-right', 'sm')),
    ),
  );
}

function render() {
  const q = $('#search').value.trim().toLowerCase();
  const shown = trips.filter(
    (tr) => (filter === 'all' || tr.status === filter) && (!q || `${tr.name} ${tr.place}`.toLowerCase().includes(q)),
  );
  $('#trips').replaceChildren(...shown.map(tripCard));
  // Progress widths through CSSOM (allowed by the content security policy, unlike style attributes).
  shown.forEach((tr, i) => {
    const pct = tr.totalPaise ? (100 * (tr.totalPaise - tr.duePaise)) / tr.totalPaise : 0;
    $('#trips').children[i].querySelector('.progress > span').style.width = `${pct}%`;
  });
  $('#empty').textContent = trips.length ? t('trips.noMatch') : t('trips.empty');
  $('#empty').classList.toggle('hidden', shown.length > 0);
}

async function load() {
  ({ trips } = await api('GET', `/api/trips${showArchived ? '?archived=1' : ''}`));
  $('#count').textContent = trips.length === 1 ? t('trips.countOne') : t('trips.count', { n: trips.length });
  render();
}

fabButton.addEventListener('click', () => {
  form.classList.remove('hidden');
  form.name.focus();
});
$('#cancel').addEventListener('click', () => form.classList.add('hidden'));
$('#toggle-archived').addEventListener('click', (e) => {
  showArchived = !showArchived;
  e.target.textContent = t(showArchived ? 'trips.hideArchived' : 'trips.showArchived');
  load();
});

form.addEventListener('submit', (e) => {
  e.preventDefault();
  busy(form, async () => {
    try {
      const { trip } = await api('POST', '/api/trips', {
        name: form.name.value,
        place: form.place.value,
        startDate: form.startDate.value,
        endDate: form.endDate.value,
      });
      location.href = `/people?trip=${trip.id}&new=1`;
    } catch (err) {
      showError($('#error'), err);
    }
  });
});

await load();
