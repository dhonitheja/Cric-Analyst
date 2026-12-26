/* A private club: up to ten friends, one six-letter code, no server of ours. Every browser keeps the whole notebook of signed entries
   and swaps what the others are missing, encrypted, through the same free relays as a match. So the club works whenever any two
   members are online, and nobody can write as somebody else: an entry carries its author's signature. */
import { BLOCKED, RELAYS, mqtt, secrets } from './link.js';
import { attempt, item, print, putBy, shelve, steady, time, wipe } from '../shared/safe.js';

const utf = new TextEncoder(), SIGN = { name: 'ECDSA', namedCurve: 'P-256' }, HASH = { name: 'ECDSA', hash: 'SHA-256' };
export const LIMITS = { entry: 6000, author: 1500, members: 10, authors: 40, perMinute: 60 };
const DAY = 864e5, SETTLED = 6e4, clock = steady();
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))), raw = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const idOf = async pub => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', utf.encode(pub))).slice(0, 10), x => x.toString(16).padStart(2, '0')).join('');

let self, ownKey = '';
/** This browser's guest identity: a key pair made on the first visit. The private half never leaves the browser. */
export const identity = () => (self ??= (async () => {
  const old = ownKey = item('identity'), use = async k => ({ id: await idOf(k.pub), pub: k.pub, key: await crypto.subtle.importKey('jwk', k.key, SIGN, false, ['sign']) });
  let kept = attempt(() => JSON.parse(old), null); if (kept?.key) try { return await use(kept); } catch { /* damaged: made again below */ }
  {
    const pair = await crypto.subtle.generateKey(SIGN, true, ['sign', 'verify']);
    kept = { key: await crypto.subtle.exportKey('jwk', pair.privateKey), pub: b64(await crypto.subtle.exportKey('raw', pair.publicKey)) };
    ownKey = JSON.stringify(kept); if (putBy('identity', old)) try { localStorage.setItem('identity', JSON.stringify(kept)); } catch { /* lasts for this visit */ }
  }
  return use(kept);
})());

/** Writes the identity again if it is gone, because somebody cleared this browser's storage while a page was open. */
export const keepIdentity = () => { if (ownKey && item('identity') === null) attempt(() => localStorage.setItem('identity', ownKey)); };

const words = (code, e) => utf.encode(JSON.stringify([code, e.a, e.n, e.t, e.at, e.b]));
/** An entry that can be read, whether it was sent here or kept here. What it says is checked again when the club is worked out (club.js). */
export const sound = e => !!e && typeof e.a === 'string' && Number.isInteger(e.n) && e.n > 0 && Number.isSafeInteger(e.t) && e.t > 0 && time(e.at) > 0 && typeof e.b?.k === 'string';
/** The notebook. An entry: a author, n its number among that author's, t its place in the order, at the time, b what it says, p public key, s signature. */
export class Notebook {
  constructor(code, entries = []) { this.code = code; this.by = new Map(); this.since = new Map(); this.keys = new Map(); this.refused = new Map(); entries.filter(sound).forEach(e => this.put(e)); }
  put(e) { const l = this.by.get(e.a); if (l) l.push(e); else this.by.set(e.a, [e]); }
  /** Everyone with a seat: whoever last said who they are, and has not left since. */
  get seated() { return [...this.by].filter(([, l]) => l.findLast(e => e.b.k === 'me' || e.b.k === 'leave')?.b.k === 'me').map(([a]) => a); }
  /** Whether this entry would take the seat of somebody who has been here a while, by claiming an older place. Nobody who read the club
      before joining writes one. Members who all arrive together are left to club.js, so that every browser decides alike.
      ponytail: browsers check this for themselves. Clubs stay paused until a server keeps the membership. */
  pushes(e) {
    if (e.b.k !== 'me') return false;
    const rows = [...this.by.values()].flat().filter(x => x.b.k === 'me' || x.b.k === 'leave');
    const sit = list => { const s = new Set(); for (const { a, b } of list.sort((x, y) => x.t - y.t || (x.a < y.a ? -1 : 1))) if (b.k === 'leave') s.delete(a); else if (s.size < LIMITS.members && typeof b.name === 'string' && b.name.trim()) s.add(a); return s; };
    const was = sit([...rows]), is = sit([...rows, e]); return !was.has(e.a) && [...was].some(a => !is.has(a) && clock() - (this.since.get(a) ?? 0) > SETTLED);
  }
  /** Adds entries from this browser's own copies. Those that do not follow on are passed over. */
  take(entries) { for (const e of entries.filter(sound).sort((x, y) => x.t - y.t || x.n - y.n)) if (e.n === (this.by.get(e.a)?.length ?? 0) + 1) this.put(e); }
  get have() { return Object.fromEntries([...this.by].map(([a, l]) => [a, l.length])); }
  get all() { return [...this.by.values()].flat().sort((x, y) => x.t - y.t || (x.a < y.a ? -1 : 1)); }
  get last() { return Math.max(0, ...[...this.by.values()].map(l => l.at(-1)?.t ?? 0)); }
  /** What someone who has this much is missing. */
  missing(have) { return [...this.by].flatMap(([a, l]) => l.slice(Number.isInteger(have?.[a]) && have[a] >= 0 ? have[a] : 0)).sort((x, y) => x.t - y.t); }
  async make(me, b, at = Date.now()) {
    const e = { a: me.id, n: (this.by.get(me.id)?.length ?? 0) + 1, t: this.last + 1, at, b, p: me.pub };
    e.s = b64(await crypto.subtle.sign(HASH, me.key, words(this.code, e)));
    this.put(e); return e;
  }
  /** Keeps an entry only if it is the author's next one and the signature is right. */
  async accept(e) {
    const list = this.by.get(e?.a) ?? [], prev = list.at(-1);
    if (!sound(e) || typeof e.p !== 'string' || typeof e.s !== 'string' || e.at > Date.now() + DAY) return false;
    if (e.n !== list.length + 1 || e.n > LIMITS.author || e.t <= (prev?.t ?? 0) || e.t > this.last + 5000 || (!prev && this.by.size >= LIMITS.authors) || JSON.stringify(e.b).length > LIMITS.entry) return false;
    if (this.refused.has(e.a) || this.pushes(e)) { if (this.refused.size < 100) this.refused.set(e.a, 1); return false; }
    let key = this.keys.get(e.p);
    try {
      if (e.a !== (key?.id ?? await idOf(e.p))) return false;
      key ??= { id: e.a, use: await crypto.subtle.importKey('raw', raw(e.p), SIGN, false, ['verify']) };
      if (!await crypto.subtle.verify(HASH, key.use, raw(e.s), words(this.code, e))) return false;
    } catch { return false; }
    if ((this.by.get(e.a)?.length ?? 0) !== e.n - 1) return false;                                                   // the other relay's copy got in first
    if (!prev) this.since.set(e.a, clock()); this.keys.set(e.p, key);
    this.put({ a: e.a, n: e.n, t: e.t, at: e.at, b: e.b, p: e.p, s: e.s });      // exactly as signed, or nobody else could check it
    return true;
  }
}

/* ---------- clubs kept in this browser: club:CODE is the newest, club:CODE:good a spare copy, club:CODE:mark a fingerprint of the newest, club:CODE:met that others were here ---------- */
const shelf = code => `club:${code}`, list = raw => { const l = attempt(() => JSON.parse(raw), null); return Array.isArray(l) ? l : null; };
/** Everything both copies hold. short: something written here could not be saved, so others may have more of our own entries than we do. begun: this browser started the club and nothing is written in it yet. sure: the newest is exactly as it was written, so its signatures need not be checked again. */
export function savedClub(code) {
  const raw = item(shelf(code)), main = list(raw), sure = written(code, raw, main), m = item(`${shelf(code)}:mark`); if (sure) return { entries: main.filter(sound), sure, back: false, begun: !main.length && m === print(raw), short: m === '?' };
  const good = list(item(`${shelf(code)}:good`)) ?? [], fine = (main ?? []).filter(sound);
  return { entries: [...fine, ...good.filter(sound)], sure, back: main ? fine.length < main.length : !!raw || good.length > 0 };
}
/** Whether this is a list as a page wrote it. Clubs saved before there were marks have none, and are taken as they are. '?' and '!': see store. */
const written = (code, raw, l) => { const m = item(`${shelf(code)}:mark`); return !!l && l.every(sound) && (m === null || m === '?' || m === '!' || m === print(raw)); };
/** Saves the club, together with whatever another tab saved in the meantime. */
const store = (code, book) => {
  let text; const ok = shelve(shelf(code), () => { const { all } = book; return [text = JSON.stringify(all), all.length]; }, raw => {
    const old = list(raw), whole = !!old && old.every(sound), ours = written(code, raw, old), has = e => JSON.stringify(book.by.get(e.a)?.[e.n - 1]) === JSON.stringify(e);
    if (ours) book.take(old);
    return whole && old.every(has) ? '' : ours ? 'other' : 'damaged';
  });
  attempt(() => localStorage.setItem(`${shelf(code)}:mark`, ok ? print(text) : book.by.size > 1 || book.met || item(`${shelf(code)}:met`) ? '?' : '!'));   // !: nobody else was ever here, so nobody has more of ours. Shorter than the one before, so there is room for it
  return ok;
};
export const myClubs = () => { try { const l = JSON.parse(localStorage.getItem('clubs')); return Array.isArray(l) ? l.filter(c => /^[A-Z]{6}$/.test(c)) : []; } catch { return []; } };
export const keepClubs = list => { try { localStorage.setItem('clubs', JSON.stringify([...new Set(list)])); } catch { /* lasts for this visit */ } };
export const forgetClub = code => { keepClubs(myClubs().filter(c => c !== code)); wipe(shelf(code)); };

export const UNREAD = 'Not sent: this browser has to read the club first, and nobody who has it is here. Ask a friend to open the page.';
/** on: {change(entries), online(ids), state('joining' | 'waiting' | 'live' | 'off'), kept(whether this browser is saving the club), ready(), back(), outside()}.
    outside: somebody here says this browser has no place in the club.
    Somebody new reads the club before writing in it (state 'waiting' until then), so nobody takes a place that is older than it should be.
    fresh: this browser is starting the club, so there is nothing to read. ready: writing is possible. back: the newest saved copy was
    damaged and a spare or the other members made it good. Returns {send, close, ready, why}: why the last send() gave false. */
export function openClub(code, on, { relays = RELAYS, relay = mqtt, me = identity(), keep = true, beat = 8000, fresh = false, locks = globalThis.navigator?.locks } = {}) {
  const saved = keep ? savedClub(code) : { entries: [], sure: true, back: false };
  let book = new Notebook(code), safe, nets = [], stopped = false, closing = false, ups = 0, lastHi = 0, who, work = Promise.resolve(), out = Promise.resolve(), told = '', saver = 0;
  book.take(saved.entries);
  const seen = new Map(), sent = [], api = { why: '', ready: false };
  const save = () => { clearTimeout(saver); saver = 0; if (closing || !keep) return; const ok = store(code, book); on.kept?.(ok); }, changed = soon => { if (soon) saver ||= setTimeout(save, 300); else save(); on.change(book.all); };
  const roll = () => { const now = clock(), ids = [...seen].filter(([, at]) => now - at < beat * 2.6).map(([id]) => id).sort(); for (const [id, at] of seen) if (now - at > beat * 10) seen.delete(id); if (ids.join() !== told) { told = ids.join(); on.online(ids); } };
  const felt = new Set(), once = bytes => { const key = String(bytes.slice(0, 12)); if (felt.has(key)) return false; felt.add(key); if (felt.size > 1000) felt.delete(felt.values().next().value); return true; };
  const post = d => { out = out.then(async () => {
    if (stopped || !safe) return;
    const iv = crypto.getRandomValues(new Uint8Array(12)), sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, safe.key, utf.encode(JSON.stringify(d))));
    const bytes = new Uint8Array(12 + sealed.length); bytes.set(iv); bytes.set(sealed, 12); once(bytes); nets.forEach(n => n.send(`${safe.topic}/club`, bytes));
  }).catch(() => {}); };
  /** no: people this browser will not take in, so that nobody keeps offering them. */
  const hi = ask => { lastHi = clock(); post({ hi: who.id, have: book.have, ask, ...(!caught && { late: 1 }), ...(book.refused.size && { no: [...book.refused.keys()] }) }); };
  const pages = (list, more) => { for (const e of list) aired.set(`${e.a}/${e.n}`, clock()); for (let i = 0; i < list.length; i += 12) post({ from: who.id, add: list.slice(i, i + 12), ...(more && i + 12 >= list.length && { more }) }); };

  /* ----- reading the club before writing in it ----- */
  let caught = false, level, lonely = 0, moved = clock(), raised = 0, goal = {}, guided = false; /* guided: somebody who has read the club has said how much there is */ const ready = new Promise(r => { level = r; });
  const behind = have => Object.entries(have).some(([a, n]) => n > (book.by.get(a)?.length ?? 0) && !book.refused.has(a));
  const settle = () => { if (caught) return; caught = api.ready = true; level(); if (ups) on.state('live'); on.ready?.(); };

  /* ----- telling others what they are missing ----- */
  // Everyone hears who is behind. The first of those present answers after a moment. The next in line waits longer, and leaves out what it hears go by.
  // Right after opening nobody knows who is present yet, so the line is all the members.
  const owed = new Map(), aired = new Map(); let serving = 0, since = 0;
  const arm = () => { if (serving && clock() - since > beat) return; since ||= clock(); clearTimeout(serving); const now = clock(), early = now - ups < beat * 1.2, line = [...new Set([...book.seated.filter(id => early || now - (seen.get(id) ?? 0) < beat * 2.6), who.id])].filter(id => !owed.has(id)).sort(); serving = setTimeout(serve, beat * (.02 + .06 * Math.min(line.indexOf(who.id), 12))); };
  function serve() {
    serving = since = 0; if (stopped) return; const now = clock(), need = new Map(); if (aired.size > 20000) aired.clear();
    for (const { have, no } of owed.values()) for (const e of book.missing(have)) { const key = `${e.a}/${e.n}`; if (!no.includes(e.a) && now - (aired.get(key) ?? 0) > beat / 2) need.set(key, e); }
    owed.clear(); const list = [...need.values()].sort((x, y) => x.t - y.t); if (list.length) pages(list.slice(0, 240), list.length > 240);
  }
  let spare = [];                                                              // entries that came before the one they follow
  async function add(d) {
    if (typeof d.from === 'string' && d.from !== who.id) seen.set(d.from, clock());
    let got = 0; const list = d.add.slice(0, 40).filter(sound); for (const e of list) { aired.set(`${e.a}/${e.n}`, clock()); if (await book.accept(e)) got++; else if (e.n > (book.by.get(e.a)?.length ?? 0) + 1 && spare.length < 500) spare.push(e); }
    for (let again = got > 0 && spare.length > 0; again;) { again = false; const left = spare; spare = []; for (const e of left) if (await book.accept(e)) { got++; again = true; } else if (e.n > (book.by.get(e.a)?.length ?? 0)) spare.push(e); }
    if (owed.size) arm();
    if (got) { moved = clock(); changed(true); if (!caught && guided && !behind(goal)) settle(); if (d.more) hi(true); }
    roll();
  }
  const hear = bytes => { if (!once(bytes)) return; work = work.then(async () => {   // the other relay's copy
    let d; try { d = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, safe.key, bytes.slice(12)))); } catch { return; }
    if (stopped || closing || !d) return;
    if (!book.met && d.hi !== who.id && d.bye !== who.id) { book.met = true; if (keep) { const m = `${shelf(code)}:mark`; if (item(m) === '!') attempt(() => localStorage.setItem(m, '?')); attempt(() => localStorage.setItem(`${shelf(code)}:met`, 1)); } }   // somebody else has read this club, even if they never write. A tab of our own that only says it is here has not
    if (typeof d.bye === 'string') { seen.delete(d.bye); owed.delete(d.bye); roll(); return; }
    if (typeof d.hi === 'string' && d.hi !== who.id) {
      if (seen.size < 200 || seen.has(d.hi)) seen.set(d.hi, clock()); roll();
      const have = Object.fromEntries(Object.entries(d.have ?? {}).filter(([, n]) => Number.isInteger(n) && n >= 0).slice(0, 100)), no = Array.isArray(d.no) ? d.no : [], less = behind(have); if (no.includes(who.id)) on.outside?.(); if (!d.late) guided = true;
      if (book.missing(have).some(e => !no.includes(e.a))) { owed.set(d.hi, { have, no }); arm(); } else owed.delete(d.hi);
      for (const [a, n] of Object.entries(have)) if (n > (goal[a] ?? 0)) { goal[a] = n; raised = clock(); }
      if (!caught) { if (!Object.keys(have).length) lonely ||= clock(); else { lonely = 0; if (guided && !less && !behind(goal)) settle(); } }
      if ((less && clock() - moved > beat * .1 || d.ask) && clock() - lastHi > 700) hi(less);
    }
    if (Array.isArray(d.add)) await add(d);
  }).catch(() => {}); };
  const onStore = e => { if (e.key === shelf(code) && keep) { const next = savedClub(code), was = book.last; if (next.sure) book.take(next.entries); if (book.last > was) on.change(book.all); } };   // the same club in another tab
  const onHide = () => { if (saver) save(); };
  if (typeof addEventListener === 'function') { addEventListener('storage', onStore); addEventListener('pagehide', onHide); }
  const opened = clock(), timer = setInterval(() => {
    if (!ups && clock() - opened > BLOCKED) on.state('off'); if (who && safe && !(typeof document !== 'undefined' && document.hidden)) hi(false); roll();
    // Others are here but have nothing either, or what they announced is not coming: there is no more to wait for.
    if (!caught && ((lonely && clock() - lonely > beat * 2) || (Object.keys(goal).length && book.by.size && clock() - Math.max(moved, raised) > beat * 3))) settle();
  }, beat);
  on.change(book.all); on.state('joining'); if (fresh) save();                     // so that a refresh does not wait for members who do not exist
  Promise.all([me, secrets(code)]).then(async ([m, s]) => {
    if (stopped) return;
    let { back } = saved;
    if (!saved.sure && saved.entries.length) {                                // not as it was written, or saved by an older page: check every signature
      const next = new Notebook(code), had = book.all.length; for (const e of saved.entries.sort((x, y) => x.t - y.t || x.n - y.n)) await next.accept(e); if (stopped) return;
      back ||= next.all.length < had; book = next; changed();
    }
    who = m; safe = s; if (back) on.back?.();
    // After damage our own last entries may be missing here while others have them. Writing before we know would use their numbers twice.
    if (fresh || saved.begun || (book.by.size && !back && !saved.short)) settle();
    nets = relays.map(url => relay(url, `${s.topic}/club`, { hear, up() { if (stopped) return; const first = !ups; if (first) { ups = clock(); on.state(caught ? 'live' : 'waiting'); } if (first || clock() - lastHi > beat * .15) hi(true); } }));
  }).catch(() => on.state('off'));
  const alone = f => (locks ? locks.request(shelf(code), f) : f());            // two tabs must not write the same number
  return Object.assign(api, {
    /** False when it was not sent. why says what to tell the person. */
    async send(b) {                                                             // b: what to write, or a function that says so from everything read so far. Nothing is written if it gives null
      const no = why => { api.why = why; return false; }, now = clock(); while (sent[0] < now - 6e4) sent.shift();
      if (typeof b !== 'function' && JSON.stringify(b).length > LIMITS.entry) return no('Not sent: that is too long.');
      if (sent.length >= LIMITS.perMinute) return no('Not sent: that was a lot in one minute. Wait a little and try again.');
      sent.push(now); if (!caught) await Promise.race([ready, new Promise(r => setTimeout(r, beat * 4))]); if (stopped) return no('Not sent: the club was closed.');
      if (!caught) return no(UNREAD);
      let made, why = 'Not sent: something went wrong in this browser. Try again.'; work = work.then(() => alone(async () => {
        if (closing) { why = 'Not sent: the club was closed.'; return; }                 // or it would be saved again after somebody left and removed it
        const m = await me; if (keep) { const other = savedClub(code); if (other.sure) book.take(other.entries); }         // another tab may have written
        if ((book.by.get(m.id)?.length ?? 0) >= LIMITS.author) { why = `Not sent: you have written ${LIMITS.author} times in this club, and that is all it can hold from one person. Start a new club to go on.`; return; }
        const what = typeof b === 'function' ? b(book.all) : b; if (!what) { made = true; return; }
        made = await book.make(m, what); changed(); if (safe && who) pages([made]);
      })).catch(() => {});
      await work; return made ? true : no(why);
    },
    close() { if (stopped || closing) return; if (saver) save(); closing = true; clearTimeout(serving); if (who) post({ bye: who.id }); out = out.then(() => { stopped = true; nets.forEach(n => n.close()); }); level(); clearInterval(timer); if (typeof removeEventListener === 'function') { removeEventListener('storage', onStore); removeEventListener('pagehide', onHide); } },
  });
}
