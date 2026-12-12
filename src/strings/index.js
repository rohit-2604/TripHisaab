// Loads screen text from en.json. All user-facing text lives in the JSON file
// so other languages can be added without code changes.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const en = require('./en.json');

/** Look up "a.b.c" and fill {placeholders}. Returns the key if text is missing. */
export function t(key, vars = {}) {
  const text = key.split('.').reduce((node, part) => (node == null ? node : node[part]), en);
  if (typeof text !== 'string') return key;
  return text.replace(/\{(\w+)\}/g, (_, name) => (name in vars ? String(vars[name]) : `{${name}}`));
}
