/* A private club: up to ten friends, one six-letter code, no server of ours. Every browser keeps the whole notebook of signed entries
   and swaps what the others are missing, encrypted, through the same free relays as a match. So the club works whenever any two
   members are online, and nobody can write as somebody else: an entry carries its author's signature. */
import { BLOCKED, RELAYS, mqtt, secrets } from './link.js';
import { time } from '../shared/safe.js';

const utf = new TextEncoder(), SIGN = { name: 'ECDSA', namedCurve: 'P-256' }, HASH = { name: 'ECDSA', hash: 'SHA-256' };
export const LIMITS = { entry: 6000, author: 1500, members: 10, authors: 40, perMinute: 60 };
const DAY = 864e5, SETTLED = 6e4;
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))), raw = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const idOf = async pub => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', utf.encode(pub))).slice(0, 10), x => x.toString(16).padStart(2, '0')).join('');

let self;
/** This browser's guest identity: a key pair made on the first visit. The private half never leaves the browser. */
export const identity = () => (self ??= (async () => {
  let kept = null; try { kept = JSON.parse(localStorage.getItem('identity')); } catch { /* made again below */ }
  if (!kept?.key) {
    const pair = await crypto.subtle.generateKey(SIGN, true, ['sign', 'verify']);
    kept = { key: await crypto.subtle.exportKey('jwk', pair.privateKey), pub: b64(await crypto.subtle.exportKey('raw', pair.publicKey)) };
    try { localStorage.setItem('identity', JSON.stringify(kept)); } catch { /* lasts for this visit */ }
  }
  return { id: await idOf(kept.pub), pub: kept.pub, key: await crypto.subtle.importKey('jwk', kept.key, SIGN, false, ['sign']) };
})());

const words = (code, e) => utf.encode(JSON.stringify([code, e.a, e.n, e.t, e.at, e.b]));
/** An entry that can be read, whether it was sent here or kept here. What it says is checked again when the club is worked out (club.js). */
export const sound = e => !!e && typeof e.a === 'string' && Number.isInteger(e.n) && e.n > 0 && Number.isSafeInteger(e.t) && e.t > 0 && time(e.at) > 0 && typeof e.b?.k === 'string';
/** The notebook. An entry: a author, n its number among that author's, t its place in the order, at the time, b what it says, p public key, s signature. */
export class Notebook {
  constructor(code, entries = []) { this.code = code; this.by = new Map(); this.since = new Map(); this.keys = new Map(); this.refused = new Map(); entries.filter(sound).forEach(e => this.put(e)); }
  put(e) { const l = this.by.get(e.a); if (l) l.push(e); else this.by.set(e.a, [e]); }
  /** Everyone with a seat: whoever last said who they are, and has not left since. */
  get seated() { return [...this.by].filter(([, l]) => l.findLast(e => e.b.k === 'me' || e.b.k === 'leave')?.b.k === 'me').map(([a]) => a); }
  /** Whether a first entry claims an older place than most of a full club whose members have been here a while. Nobody who read the club
      before joining writes one. Members who all arrive together are left to club.js, so that every browser decides alike. */
  pushes(e) { const s = this.seated; return s.length >= LIMITS.members && s.filter(a => e.t <= this.by.get(a)[0].t && Date.now() - (this.since.get(a) ?? 0) > SETTLED).length > LIMITS.members / 2; }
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
    if (!prev && (this.refused.has(e.a) || this.pushes(e))) { if (this.refused.size < 100) this.refused.set(e.a, 1); return false; }
    let key = this.keys.get(e.p);
    try {
      if (e.a !== (key?.id ?? await idOf(e.p))) return false;
      key ??= { id: e.a, use: await crypto.subtle.importKey('raw', raw(e.p), SIGN, false, ['verify']) };
      if (!await crypto.subtle.verify(HASH, key.use, raw(e.s), words(this.code, e))) return false;
    } catch { return false; }
    if ((this.by.get(e.a)?.length ?? 0) !== e.n - 1) return false;                                                   // the other relay's copy got in first
    if (!prev) this.since.set(e.a, Date.now()); this.keys.set(e.p, key);
    this.put({ a: e.a, n: e.n, t: e.t, at: e.at, b: e.b, p: e.p, s: e.s });      // exactly as signed, or nobody else could check it
    return true;
  }
}

const shelf = code => `club:${code}`;
const load = code => { try { const l = JSON.parse(localStorage.getItem(shelf(code))); return Array.isArray(l) ? l : []; } catch { return []; } };
const store = (code, list) => { try { localStorage.setItem(shelf(code), JSON.stringify(list)); return true; } catch { return false; } };
export const myClubs = () => { try { const l = JSON.parse(localStorage.getItem('clubs')); return Array.isArray(l) ? l.filter(c => /^[A-Z]{6}$/.test(c)) : []; } catch { return []; } };
export const keepClubs = list => { try { localStorage.setItem('clubs', JSON.stringify([...new Set(list)])); } catch { /* lasts for this visit */ } };
export const forgetClub = code => { keepClubs(myClubs().filter(c => c !== code)); try { localStorage.removeItem(shelf(code)); } catch { /* nothing kept */ } };

/** on: {change(entries), online(ids), state('joining' | 'live' | 'off'), full()}. Returns {send, close}. */
export function openClub(code, on, { relays = RELAYS, relay = mqtt, me = identity(), keep = true, beat = 8000 } = {}) {
  let book = new Notebook(code, keep ? load(code) : []), safe, nets = [], stopped = false, ups = 0, lastHi = 0, who, work = Promise.resolve(), out = Promise.resolve(), told = '';
  const seen = new Map(), sent = [];
  const changed = () => { if (keep) on.kept?.(store(code, book.all)); on.change(book.all); };
  const roll = () => { const now = Date.now(), ids = [...seen].filter(([, at]) => now - at < beat * 2.6).map(([id]) => id).sort(); if (ids.join() !== told) { told = ids.join(); on.online(ids); } };
  const post = d => { out = out.then(async () => {
    if (stopped || !safe) return;
    const iv = crypto.getRandomValues(new Uint8Array(12)), sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, safe.key, utf.encode(JSON.stringify(d))));
    const bytes = new Uint8Array(12 + sealed.length); bytes.set(iv); bytes.set(sealed, 12); nets.forEach(n => n.send(`${safe.topic}/club`, bytes));
  }).catch(() => {}); };
  const hi = ask => { lastHi = Date.now(); post({ hi: who.id, have: book.have, ask }); };
  const pages = list => { for (let i = 0; i < list.length; i += 12) post({ from: who.id, add: list.slice(i, i + 12) }); };
  const hear = bytes => { work = work.then(async () => {
    let d; try { d = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, safe.key, bytes.slice(12)))); } catch { return; }
    if (stopped || !d) return;
    if (typeof d.bye === 'string') { seen.delete(d.bye); roll(); return; }
    if (typeof d.hi === 'string' && d.hi !== who.id) {
      seen.set(d.hi, Date.now()); roll();
      const gap = book.missing(d.have);
      if (gap.length) pages(gap.slice(0, 240));
      const behind = Object.entries(d.have ?? {}).some(([a, n]) => n > (book.by.get(a)?.length ?? 0));
      if ((behind || d.ask) && Date.now() - lastHi > 700) hi(behind);
    }
    if (Array.isArray(d.add)) {
      if (typeof d.from === 'string' && d.from !== who.id) seen.set(d.from, Date.now());
      let got = 0; for (const e of d.add.slice(0, 40)) got += await book.accept(e);
      if (got) changed();
      roll();
    }
  }).catch(() => {}); };
  const onStore = e => { if (e.key === shelf(code) && keep) { const next = new Notebook(code, load(code)); if (next.last > book.last) { book = next; on.change(book.all); } } };   // the same club in another tab
  if (typeof addEventListener === 'function') addEventListener('storage', onStore);
  const opened = Date.now(), timer = setInterval(() => { if (!ups && Date.now() - opened > BLOCKED) on.state('off'); if (who && safe && !(typeof document !== 'undefined' && document.hidden)) hi(false); roll(); }, beat);
  on.change(book.all); on.state('joining');
  Promise.all([me, secrets(code)]).then(([m, s]) => {
    if (stopped) return;
    who = m; safe = s;
    nets = relays.map(url => relay(url, `${s.topic}/club`, { hear, up() { if (stopped) return; if (!ups++) on.state('live'); hi(true); } }));
  }).catch(() => on.state('off'));
  return {
    /** False when it was not sent: too many too quickly, or this browser's notebook is full. */
    async send(b) {
      const now = Date.now(); while (sent[0] < now - 6e4) sent.shift();
      if (sent.length >= LIMITS.perMinute || JSON.stringify(b).length > LIMITS.entry) return false;
      sent.push(now);
      let made; work = work.then(async () => {
        const m = await me; if (keep) { const other = new Notebook(code, load(code)); if (other.last > book.last) book = other; }         // another tab may have written
        if ((book.by.get(m.id)?.length ?? 0) >= LIMITS.author) return;
        made = await book.make(m, b); changed(); if (safe && who) pages([made]);
      });
      await work; return !!made;
    },
    close() { if (who) post({ bye: who.id }); out = out.then(() => { stopped = true; nets.forEach(n => n.close()); }); clearInterval(timer); if (typeof removeEventListener === 'function') removeEventListener('storage', onStore); },
  };
}
