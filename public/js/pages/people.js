import { startPage, pageError, bottomNav } from '../page.js';
import { api } from '../api.js';
import { $, h, icon, avatar, params, showError, busy } from '../dom.js';
import { t } from '../i18n.js';

await startPage({ needsLogin: true });

const tripId = params().get('trip');
const form = $('#form');
let editing = null; // member being edited, or null when adding

$('#back').href = `/trip?id=${tripId}`;
bottomNav({ active: 'people', tripId });

async function load() {
  let summary;
  try {
    summary = await api('GET', `/api/trips/${tripId}/summary`);
  } catch (err) {
    return pageError(err.message);
  }
  const members = summary.members;
  $('#trip-name').textContent = `${summary.trip.name} · ${t('people.count', { n: members.filter((m) => m.active).length })}`;
  $('#people').replaceChildren(...members.map(row));
  $('#people').classList.toggle('hidden', members.length === 0);
  $('#empty').classList.toggle('hidden', members.length > 0);
}

function row(m) {
  const details = [m.upiId, m.phone].filter(Boolean).join(' • ') || t('people.nothing');
  const action = (iconName, label, fn) => h('button', { class: 'quiet', type: 'button', 'aria-label': `${label}: ${m.name}`, title: label, onclick: fn }, icon(iconName, 'sm'));
  return h('li', {},
    h('div', { class: 'txn' },
      avatar(m.name),
      h('div', {},
        h('h3', { class: 'title' }, m.name, m.active ? null : h('span', { class: 'pill ml' }, t('people.inactive'))),
        h('div', { class: 'meta' }, details),
      ),
      h('div', { class: 'row' },
        action('edit', t('app.edit'), () => startEdit(m)),
        action('trash', t('app.delete'), () => remove(m)),
      ),
    ),
    h('div', { class: 'select-all' },
      h('button', { class: 'quiet small', type: 'button', onclick: () => toggleActive(m) }, t(m.active ? 'people.markInactive' : 'people.markActive')),
    ),
  );
}

function startEdit(m) {
  editing = m;
  form.name.value = m.name;
  form.upiId.value = m.upiId;
  form.phone.value = m.phone;
  $('#form-title').textContent = `${t('app.edit')}: ${m.name}`;
  $('#save').textContent = t('app.save');
  $('#cancel').classList.remove('hidden');
  form.scrollIntoView({ block: 'start', behavior: 'smooth' });
  form.name.focus();
}

function resetForm() {
  editing = null;
  form.reset();
  $('#form-title').textContent = t('people.add');
  $('#save').textContent = t('people.add');
  $('#cancel').classList.add('hidden');
  showError($('#error'), null);
}

async function toggleActive(m) {
  try {
    await api('PATCH', `/api/members/${m.id}`, { active: !m.active });
    await load();
  } catch (err) {
    showError($('#error'), err);
  }
}

async function remove(m) {
  if (!confirm(t('app.confirmDelete'))) return;
  try {
    await api('DELETE', `/api/members/${m.id}`);
    await load();
  } catch (err) {
    showError($('#error'), err);
  }
}

$('#cancel').addEventListener('click', resetForm);
form.addEventListener('submit', (e) => {
  e.preventDefault();
  busy(form, async () => {
    const body = { name: form.name.value, upiId: form.upiId.value.trim(), phone: form.phone.value.trim() };
    try {
      if (editing) await api('PATCH', `/api/members/${editing.id}`, body);
      else await api('POST', `/api/trips/${tripId}/members`, body);
      resetForm();
      await load();
      form.name.focus();
    } catch (err) {
      showError($('#error'), err);
    }
  });
});

await load();
if (params().get('new')) form.name.focus();
