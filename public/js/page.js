// Every page starts here: load text, check login, show the page.
import { loadStrings, applyStrings, t } from './i18n.js';
import { session, api } from './api.js';
import { $ } from './dom.js';

export async function startPage({ needsLogin = false, guestOnly = false } = {}) {
  const [, { user }] = await Promise.all([loadStrings(), session()]);
  if (needsLogin && !user) {
    location.replace(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
    return new Promise(() => {});
  }
  if (guestOnly && user) {
    location.replace('/trips');
    return new Promise(() => {});
  }
  applyStrings();
  const logout = $('#logout');
  if (logout) {
    logout.hidden = !user;
    logout.addEventListener('click', async () => {
      await api('POST', '/api/auth/logout');
      location.href = '/login';
    });
  }
  document.body.classList.remove('loading');
  return { user, t };
}

/** Show a fatal error in place of the page content. */
export function pageError(message) {
  const main = document.querySelector('main');
  main.replaceChildren();
  const p = document.createElement('p');
  p.className = 'error';
  p.textContent = message;
  main.append(p);
  document.body.classList.remove('loading');
}

import { h, icon } from './dom.js';
import { t as tr } from './i18n.js';

/**
 * Bottom tab bar. Inside a trip: My trips, Trip, People, Settings. Outside: My trips, Log out.
 * active: 'trips' | 'overview' | 'people' | 'settings'
 */
export function bottomNav({ active, tripId } = {}) {
  const link = (key, iconName, href) =>
    h('a', { href, 'aria-current': active === key ? 'page' : null }, icon(iconName), tr(`nav.${key}`));
  const items = [link('trips', 'home', '/trips')];
  if (tripId) {
    items.push(link('overview', 'pin', `/trip?id=${tripId}`), link('people', 'users', `/people?trip=${tripId}`), link('settings', 'sliders', `/trip?id=${tripId}&view=settings`));
  } else {
    const out = h('button', { type: 'button' }, icon('logout'), tr('nav.logout'));
    out.addEventListener('click', async () => {
      await api('POST', '/api/auth/logout');
      location.href = '/login';
    });
    items.push(out);
  }
  document.body.classList.add('has-nav');
  document.body.append(h('nav', { class: 'bottom-nav', 'aria-label': tr('nav.menu') }, h('div', { class: 'inner' }, ...items)));
}

/** Floating round "+" button. */
export function fab({ href, label }) {
  document.body.append(h('a', { class: 'button fab', href, 'aria-label': label, title: label }, icon('plus')));
}
