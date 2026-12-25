/* For records read back from this browser: anything in them may be damaged. No page code. */
const FIRST = Date.UTC(2000, 0), LAST = Date.UTC(2100, 0);
/** A time that can be shown, or 0. */
export const time = at => (Number.isFinite(at) && at > FIRST && at < LAST ? at : 0);
export const str = (v, max = 600) => (typeof v === 'string' ? v.slice(0, max) : '');
const format = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
export const when = at => (time(at) ? format.format(at) : 'Date unknown');
export const attempt = (fn, or) => { try { return fn(); } catch { return or; } };
