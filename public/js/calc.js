// A small, safe calculator for the "Full price" field: + − × ÷ and decimals, no eval.
// evaluate('1500 + 2 × 1250') -> 4000. Returns null while the sum is unfinished or invalid.

const OPS = { '+': 1, '−': 1, '×': 2, '÷': 2 };
const NORMAL = { '-': '−', '*': '×', x: '×', X: '×', '/': '÷' };

/** Splits "12.5+3×4" into ['12.5', '+', '3', '×', '4']. */
export function tokens(text) {
  const out = [];
  let num = '';
  for (const raw of String(text).replace(/,/g, '')) {
    const ch = NORMAL[raw] ?? raw;
    if (/[0-9.]/.test(ch)) num += ch;
    else if (ch in OPS) {
      if (num) out.push(num);
      num = '';
      out.push(ch);
    } else if (!/\s/.test(ch)) return null;
  }
  if (num) out.push(num);
  return out;
}

/** Works out the sum with × and ÷ before + and −. Rounds the answer to whole paise. */
export function evaluate(text) {
  const list = tokens(text);
  if (!list || list.length === 0) return null;
  // Must alternate number, operator, number ...
  for (let i = 0; i < list.length; i++) {
    const isNum = !(list[i] in OPS);
    if (isNum !== (i % 2 === 0)) return null;
    if (isNum && !/^(\d+\.?\d*|\.\d+)$/.test(list[i])) return null;
  }
  if (list.length % 2 === 0) return null;

  // First × and ÷, then + and −, left to right.
  const terms = [Number(list[0])];
  const signs = [];
  for (let i = 1; i < list.length; i += 2) {
    const op = list[i];
    const n = Number(list[i + 1]);
    if (op === '×') terms[terms.length - 1] *= n;
    else if (op === '÷') {
      if (n === 0) return null;
      terms[terms.length - 1] /= n;
    } else {
      signs.push(op);
      terms.push(n);
    }
  }
  let result = terms[0];
  signs.forEach((op, i) => (result = op === '+' ? result + terms[i + 1] : result - terms[i + 1]));
  if (!Number.isFinite(result)) return null;
  return Math.round(result * 100) / 100;
}
