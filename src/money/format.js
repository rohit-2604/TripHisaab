// Rupee formatting and parsing. All money inside the app is integer paise.

const withPaise = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const wholeRupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/** 10000000 -> "₹1,00,000"; 280050 -> "₹2,800.50". Negative amounts get a leading "-". */
export function formatRupees(paise) {
  if (!Number.isSafeInteger(paise)) throw new TypeError(`Not whole paise: ${paise}`);
  const abs = Math.abs(paise);
  const text = abs % 100 === 0 ? wholeRupees.format(abs / 100) : withPaise.format(abs / 100);
  return paise < 0 ? `-${text}` : text;
}

/** Amount for a UPI link: rupees with exactly 2 decimals, e.g. 280000 -> "2800.00". */
export function upiAmount(paise) {
  if (!Number.isSafeInteger(paise) || paise <= 0) throw new TypeError(`Not a positive paise amount: ${paise}`);
  const rupees = Math.floor(paise / 100);
  const rest = String(paise % 100).padStart(2, '0');
  return `${rupees}.${rest}`;
}

/**
 * Parse typed rupees into paise without floating-point maths.
 * Accepts "2800", "2,800", "₹2,800.5", "2800.50". Returns null if it isn't a valid amount.
 */
export function parseRupees(input) {
  if (typeof input === 'number') input = String(input);
  if (typeof input !== 'string') return null;
  const cleaned = input.replace(/[₹,\s]/g, '').replace(/^Rs\.?/i, '');
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const paise = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(paise) ? paise : null;
}
