// Screen text comes from /strings/en.json, so other languages need no code changes.
let strings = {};

export async function loadStrings(lang = 'en') {
  const res = await fetch(`/strings/${lang}.json`);
  strings = await res.json();
}

export function t(key, vars = {}) {
  const text = key.split('.').reduce((node, part) => (node == null ? node : node[part]), strings);
  if (typeof text !== 'string') return key;
  return text.replace(/\{(\w+)\}/g, (_, name) => (name in vars ? String(vars[name]) : `{${name}}`));
}

/** Fill data-t (text), data-t-placeholder, data-t-aria-label and data-t-title in the page. */
export function applyStrings(root = document) {
  for (const el of root.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  for (const el of root.querySelectorAll('[data-t-placeholder]')) el.placeholder = t(el.dataset.tPlaceholder);
  for (const el of root.querySelectorAll('[data-t-aria-label]')) el.setAttribute('aria-label', t(el.dataset.tAriaLabel));
  const title = document.documentElement.dataset.title;
  if (title) document.title = `${t(title)} · ${t('app.name')}`;
}
