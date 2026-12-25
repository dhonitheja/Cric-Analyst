/* For records read back from this browser: anything in them may be damaged. No page code. */
const FIRST = Date.UTC(2000, 0), LAST = Date.UTC(2100, 0);
/** A time that can be shown, or 0. */
export const time = at => (Number.isFinite(at) && at > FIRST && at < LAST ? at : 0);
export const str = (v, max = 600) => (typeof v === 'string' ? v.slice(0, max) : '');
const format = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
export const when = at => (time(at) ? format.format(at) : 'Date unknown');
export const attempt = (fn, or) => { try { return fn(); } catch { return or; } };
/** Keeps a damaged record exactly as it was, in the first free place: key:damaged, then key:damaged:2 and so on. An older one is never
    replaced and the same one is not kept twice. False if the browser has no room, and then the record must not be written over. */
export const putBy = (key, raw, box = () => localStorage) => {
  if (!raw) return true;
  return attempt(() => { for (let i = 1; ; i++) { const k = `${key}:damaged${i > 1 ? `:${i}` : ''}`, old = box().getItem(k); if (old === null) box().setItem(k, raw); if (old === null || old === raw) return true; } }, false);
};
