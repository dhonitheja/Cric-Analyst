/* For records read back from this browser: anything in them may be damaged. No page code. */
const FIRST = Date.UTC(2000, 0), LAST = Date.UTC(2100, 0);
/** A time that can be shown, or 0. */
export const time = at => (Number.isFinite(at) && at > FIRST && at < LAST ? at : 0);
export const str = (v, max = 600) => (typeof v === 'string' ? v.slice(0, max) : '');
const format = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
export const when = at => (time(at) ? format.format(at) : 'Date unknown');
export const attempt = (fn, or) => { try { return fn(); } catch { return or; } };
/** Keeps a damaged record exactly as it was, in the first free place: key:damaged, then key:damaged:2 and so on. An older one is never
    replaced and the same one is not kept twice. as: another word than damaged, for a sound record that disagrees with the one in use. False if the browser has no room, and then the record must not be written over. */
export const putBy = (key, raw, box = () => localStorage, as = 'damaged') => {
  if (!raw) return true;
  return attempt(() => { for (let i = 1; ; i++) { const k = `${key}:${as}${i > 1 ? `:${i}` : ''}`, old = box().getItem(k); if (old === null) box().setItem(k, raw); if (old === null || old === raw) return true; } }, false);
};

/** A short fingerprint of some text. It notices accidents, not forgery: what comes from other people is signed. */
export function print(s) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
/** A clock for measuring how long ago something was. It never goes back, even when the computer's own clock is corrected. */
export function steady(wall = () => Date.now()) { let last = -Infinity, off = 0; return () => { const t = wall() + off; if (t < last) { off += last - t; return last; } return (last = t); }; }
export const item = key => attempt(() => localStorage.getItem(key), null);
/** Removes a record with every copy of it, because somebody asked for that. */
export const wipe = key => attempt(() => { for (const k of Object.keys(localStorage)) if (k === key || k.startsWith(`${key}:`)) { localStorage.removeItem(k); wrote.delete(k); } });
const wrote = new Map(), EVERY = 25;
/** Treats the stored record as somebody else's from now on, so the next save asks judge() about it. */
export const disown = key => wrote.delete(key);
/** Saves a long record, with a spare copy (key:good) that is at most a tenth, and never more than 25 entries, behind it. make() gives [text, how many entries].
    judge(old) is asked about a stored record that this page did not write: '' to write over it, 'skip' to leave it, or the word to keep it
    under first. False when it was not saved. What was stored before is then still there. */
export function shelve(key, make, judge) {
  return attempt(() => {
    const old = localStorage.getItem(key), was = wrote.get(key), how = old && old !== was?.raw ? judge(old) : '';
    if (how === 'skip') return true;
    if (how && !putBy(key, old, undefined, how)) return false;
    const [raw, n] = make(); let spare = old === null ? -Infinity : was?.spare ?? -Infinity;
    try { localStorage.setItem(key, raw); } catch (e) {
      if (how) throw e;                                                        // the stored record is damaged, so the spare copy matters more
      const good = `${key}:good`, last = localStorage.getItem(good); if (last === null) throw e;
      localStorage.removeItem(good);                                           // full: the newest record is worth more than a spare of an older one
      try { localStorage.setItem(key, raw); spare = -Infinity; } catch (still) { localStorage.setItem(good, last); throw still; }
    }
    if (n - spare >= Math.min(EVERY, 1 + n / 10) || n < spare) try { localStorage.setItem(`${key}:good`, raw); spare = n; } catch { /* no room for a spare */ }
    wrote.set(key, { raw, spare }); return true;
  }, false);
}
