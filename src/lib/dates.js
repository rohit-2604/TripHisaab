// Dates are stored as UTC midnight and shown as plain calendar days.

/** Today's date in India, "YYYY-MM-DD". */
export const todayInIndia = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);

/** "YYYY-MM-DD" -> Date at UTC midnight; null/'' -> null. */
export const toDate = (day) => (day ? new Date(`${day}T00:00:00Z`) : null);

/** Date -> "YYYY-MM-DD", or null. */
export const toDay = (date) => (date ? new Date(date).toISOString().slice(0, 10) : null);

const short = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const shortIst = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

/** "2026-12-15" -> "15 Dec". A full Date (a moment in time) is shown in India time. */
export const shortDate = (value) => {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return short.format(toDate(value));
  return shortIst.format(new Date(value));
};
