// Small helpers for building pages without innerHTML (user text is always set as text).
import { formatRupees, parseRupees } from '/js/format.js';
import { t } from './i18n.js';

export { formatRupees, parseRupees };
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const params = () => new URLSearchParams(location.search);

/** h('a', { href, class: 'x', onclick }, 'text', child) */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else if (value === true) el.setAttribute(key, '');
    else el.setAttribute(key, value);
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

export const R = (paise) => formatRupees(paise);

/** Paise as a plain number for an input box: 280050 -> "2800.50", 280000 -> "2800". */
export const toInput = (paise) => (paise == null ? '' : paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2));

const dayFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayYearFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
/** "2026-12-15" -> "15 Dec" */
export const shortDay = (day, withYear = false) => (day ? (withYear ? dayYearFmt : dayFmt).format(new Date(`${day}T00:00:00Z`)) : '');
export const dateRange = (start, end) => [shortDay(start), shortDay(end, true)].filter(Boolean).join(' – ');

/** "Updated 2 min ago" */
export function ago(when) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(when).getTime()) / 60000));
  if (minutes < 1) return t('card.justNow');
  if (minutes < 60) return t('card.minAgo', { n: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return t('card.hoursAgo', { n: hours });
  return t('card.daysAgo', { n: Math.round(hours / 24) });
}

export function showError(el, err) {
  el.textContent = err ? err.message || String(err) : '';
  if (err) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/** Disable a form's buttons while saving. */
export async function busy(form, fn) {
  const buttons = $$('button', form);
  buttons.forEach((b) => (b.disabled = true));
  try {
    return await fn();
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = h('textarea', { readonly: true, class: 'offscreen' }, text);
    document.body.append(box);
    box.select();
    const ok = document.execCommand('copy');
    box.remove();
    return ok;
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';
/** An icon from /icons.svg, hidden from screen readers (the text next to it says what it is). */
export function icon(name, cls = '') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', `i ${cls}`.trim());
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `/icons.svg#${name}`);
  svg.append(use);
  return svg;
}
export const svgEl = (tag, attrs = {}) => {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
  return el;
};

export const initials = (name = '') => name.trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
export const avatar = (name, cls = '') => h('span', { class: `avatar ${cls}`.trim(), 'aria-hidden': 'true' }, initials(name));

/** Category icon tile: the category's own colour and icon. */
export const categoryTile = (category = 'other') => h('span', { class: `icon-tile cat-${category}` }, icon(`cat-${category}`));
