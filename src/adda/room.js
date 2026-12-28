/* A live party with no server of ours. The host's browser is the authority: it checks every action, puts it on the list and sends the list
   to everyone, encrypted, through the same free relays as a friends' match (see engine/link.js). Every action is signed by the browser
   that sent it, and predictions are sealed so that only the host's browser can open them. */
import { BLOCKED, RELAYS, mqtt, secrets } from '../engine/link.js';
import { identity, keepIdentity } from '../engine/clubLink.js';
import { PIC, album, genuine, hash } from './pics.js';
import { CHEERS, SLOW, START, authority, fold, readable, step, tipsFit } from './engine.js';
import { attempt, disown, item, print, shelve, steady, time, wipe } from '../shared/safe.js';

const utf = new TextEncoder(), HASH = { name: 'ECDSA', hash: 'SHA-256' }, SIGN = { name: 'ECDSA', namedCurve: 'P-256' }, ECDH = { name: 'ECDH', namedCurve: 'P-256' };
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))), raw = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const idOf = async pub => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', utf.encode(pub))).slice(0, 10), x => x.toString(16).padStart(2, '0')).join('');
const sign = async (me, words) => b64(await crypto.subtle.sign(HASH, me.key, utf.encode(JSON.stringify(words))));
async function checks(pub, id, words, sig) {
  try { return typeof pub === 'string' && id === await idOf(pub) && await crypto.subtle.verify(HASH, await crypto.subtle.importKey('raw', raw(pub), SIGN, false, ['verify']), raw(sig), utf.encode(JSON.stringify(words))); } catch { return false; }
}
const seal = async (key, d) => { const iv = crypto.getRandomValues(new Uint8Array(12)), body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, utf.encode(JSON.stringify(d)))), out = new Uint8Array(12 + body.length); out.set(iv); out.set(body, 12); return out; };
const unseal = async (key, bytes) => JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12))));
const shared = async (mine, theirs) => crypto.subtle.deriveKey({ name: 'ECDH', public: await crypto.subtle.importKey('raw', raw(theirs), ECDH, false, []) }, mine, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

/* ---------- parties kept in this browser: adda:CODE is the newest, adda:CODE:good a spare copy, adda:CODE:host says which tab runs it ---------- */
const shelf = code => `adda:${code}`;
/** Each mark follows from the one before it, so two lists with the same last mark are the same list. */
const mark = (last, e) => print((last ?? '') + JSON.stringify(e)), follow = log => { const l = []; for (const e of log) l.push(mark(l.at(-1), e)); return l; };
/** A saved party up to its first entry that cannot be read. whole: all of it is there, as it was written. */
function open(raw) {
  const p = attempt(() => JSON.parse(raw), null); if (!Array.isArray(p?.log)) return null;
  let n = 0; while (n < p.log.length && readable(p.log[n]) && p.log[n].seq === n + 1) n++;
  const log = p.log.slice(0, n), marks = follow(log), whole = n === p.log.length && (!n || typeof p.mark !== 'string' || p.mark === marks.at(-1));
  return n || whole ? { ...p, log, marks, whole } : null;
}
/** The newest copy that can be trusted. back: it is not the newest one there was, which is damaged. Nothing is written or removed here. */
export function kept(code) {
  const main = open(item(shelf(code))), spare = open(item(`${shelf(code)}:good`)), use = spare?.whole && !(main?.whole && main.log.length >= spare.log.length) ? spare : main ?? spare;
  return use && { ...use, hosting: (main ?? use).hosting === true, back: use !== main || !main.whole };
}
/** Saves a party. A longer list is never replaced by a shorter one, and one that disagrees is kept beside it. */
export const keep = (code, p) => shelve(shelf(code), () => [JSON.stringify(p), p.log.length], raw => {
  const old = open(raw); if (!old?.whole) return 'damaged';
  const [was, is] = [old.log, p.log].map(l => JSON.stringify(l).slice(0, -1)); if (is.startsWith(was) || was.startsWith(is)) return is.startsWith(was) ? '' : 'skip';
  // An earlier copy of the same other list is all in this one, so one copy of it is enough.
  for (const k of attempt(() => Object.keys(localStorage), []).filter(k => k.startsWith(`${shelf(code)}:other`))) if (was.startsWith(JSON.stringify(open(item(k))?.log ?? 0).slice(0, -1))) attempt(() => localStorage.removeItem(k));
  return 'other';
});
/** What a guest typed and the host has not answered yet. Each open page has a list of its own, so that two tabs do not erase each other's. */
const queued = (code, page) => `${shelf(code)}:wait:${page}`;
export const hold = (code, page, list) => attempt(() => { if (list.length) localStorage.setItem(queued(code, page), JSON.stringify(list)); else localStorage.removeItem(queued(code, page)); return true; }, false);
/** Everything still waiting, from this page's earlier visits and from other tabs, now under this page's name. Sending one twice is harmless: the host counts it once. */
export function held(code, page) {
  const keys = attempt(() => Object.keys(localStorage), []).filter(k => k.startsWith(queued(code, ''))), list = keys.flatMap(k => attempt(() => JSON.parse(item(k)), []) ?? []).filter(w => /^\w{1,12}$/.test(w?.x) && Number.isInteger(w.n) && typeof w.b?.k === 'string' && Number.isFinite(w.at)).sort((a, b) => a.at - b.at);
  if (list.length && hold(code, page, list)) keys.filter(k => k !== queued(code, page)).forEach(k => attempt(() => localStorage.removeItem(k)));
  return list;
}
/** The tab that runs a party writes its number here first. An older tab sees that it is no longer the one, and stops. */
const claim = (code, epoch) => attempt(() => { localStorage.setItem(`${shelf(code)}:host`, epoch); return true; }, false), owner = code => item(`${shelf(code)}:host`);
export const forget = code => wipe(shelf(code));
export const parties = () => [...new Set(attempt(() => Object.keys(localStorage), []).map(k => /^adda:([A-Z]{6})(:good)?$/.exec(k)?.[1]).filter(Boolean))].map(code => ({ code, ...kept(code) })).filter(p => p.log?.length).sort((a, b) => b.log.at(-1).at - a.log.at(-1).at);

const BEAT = 4000, AWAY = 11000, PAGE = 60, PART = 12000, LATER = 6e5, STORE = { kept, keep, hold, held, claim, owner, disown: code => disown(shelf(code)) };
const MOVED = 'This party is open in another tab of this browser. Press Take over here to run it from this one.';
/** on: {state(party), online(ids), status('joining' | 'sync' | 'live' | 'away' | 'none' | 'off' | 'other'), cheer(emoji, by), note(text), clock(ms ahead of here),
    saving(whether this browser is keeping the party), back(when the copy in use was saved, if the newest was damaged)}.
    start: only for the host, {k: 'room', ...} the first time. Returns {send(action), cheer(emoji), takeOver(), close()}; send gives '' or why not.
    A party has one host. In the host's browser one tab at a time runs it, the others only show it (status 'other') until takeOver(). */
export function openParty(code, on, opts = {}) {
  const o = { me: identity(), store: STORE, ...opts }; if (!o.hosting) return run(code, on, o);
  const locks = 'locks' in opts ? opts.locks : globalThis.navigator?.locks;
  let cur = null, running = false, closed = false, free = null, queue = null, timer = 0, line = null, name = '', answer = null;
  const start = handed => { cur?.close(); running = true; cur = run(code, { __proto__: on, wrote: () => line?.postMessage('new') }, { ...o, handed, lost: down }); };
  const view = () => { running = false; cur?.close(); cur = watch(code, on, o); };
  function down() { if (closed || !running) return; view(); free?.(); free = null; timer = setTimeout(wait, 1500); }
  /** A lock belongs to one tab, and the browser frees it when that tab goes, however it goes. */
  const grab = (how, handed) => { let mine = false; return locks.request(name, how, lock => { if (closed || !lock) return lock ? '' : 'taken'; mine = true; start(handed); return new Promise(r => { free = r; }); }).catch(() => { if (mine) down(); }); };
  const wait = () => { if (closed || running || !locks) return; queue = new AbortController(); grab({ signal: queue.signal }); };
  const ready = o.me.then(async me => {
    if (closed) return; name = `adda:${code}:${me.id}`;
    if (typeof BroadcastChannel === 'function') {
      line = new BroadcastChannel(name);
      line.onmessage = ({ data }) => { if (data === 'new') { if (!running) cur?.show(); } else if (data === 'give') { if (running) { line.postMessage({ take: cur.record() }); down(); } } else if (data?.take) answer?.(data.take); };
    }
    if (!locks) { start(); return; }
    await new Promise(go => { const first = grab({ ifAvailable: true }); first.then(got => { if (got === 'taken' && !closed) { view(); wait(); } go(); }); const look = setInterval(() => { if (running || closed) { clearInterval(look); go(); } }, 5); first.finally(() => clearInterval(look)); });
  }, () => start());
  on.state(START); on.status('joining');
  return {
    async send(b) { await ready; return cur ? cur.send(b) : MOVED; }, async cheer(e) { await ready; return cur?.cheer(e); }, async pic(id) { await ready; return cur?.pic(id); }, async put(bytes) { await ready; return cur.put(bytes); },
    /** The tab that runs it hands over everything it has. If it does not answer, for example because the phone put it to sleep, its lock is taken. */
    async takeOver() {
      await ready; if (running || closed) return; queue?.abort(); clearTimeout(timer);          // or the lock could arrive before what the other tab has
      const handed = line ? await new Promise(r => { const t = setTimeout(r, 700); answer = p => { clearTimeout(t); r(p); }; line.postMessage('give'); }) : null; answer = null;
      if (running || closed) return;
      if (locks) grab({ steal: true }, handed); else start(handed);
    },
    close() { closed = true; clearTimeout(timer); queue?.abort(); cur?.close(); free?.(); line?.close(); },
  };
}
/** The party as this browser last saved it, for a tab that does not run it. It opens no connection and writes nothing. */
function watch(code, on, { store, pics = album }) {
  const show = () => on.state(fold(store.kept(code)?.log ?? [])); show(); on.online([]); on.status('other');
  return { show, send: async () => MOVED, cheer() {}, pic: async id => await pics.get(id) ?? null, put() { throw new Error(MOVED); }, close() {} };
}

function run(code, on, { hosting = false, relays = RELAYS, relay = mqtt, me, store, pics = album, beat = BEAT, now: wall = Date.now, handed = null, lost }) {
  const now = steady(wall), at = store.kept(code), old = handed?.log?.length >= (at?.log.length ?? 0) ? handed : at;
  let book = { log: old?.log ?? [], marks: old?.marks ?? follow(old?.log ?? []) }, state = fold(book.log), pair = null, box = null, who, safe, nets = [], stopped = false, closing = false, told = '', heard = 0, ups = 0, link = 'joining', busy = Promise.resolve(), out = Promise.resolve(), n = 0, saver, saved = true;
  // Which opening of the party this is: later ones win. The part behind the point keeps two tabs opened in the same moment apart.
  let epoch = hosting ? Math.max((at?.epoch ?? 0) + 1, wall() + Math.random()) : old?.epoch ?? 0;
  const claimed = hosting && !!store.claim?.(code, epoch), mine = () => { if (!claimed) return true; const no = store.owner(code); if (no === null && store.claim(code, epoch)) { keepIdentity(); saver ??= setTimeout(save); } return no === null || no === String(epoch); };   // null: somebody cleared this browser's storage. That is no other tab
  const secret = hosting ? { tips: old?.secret?.tips && Object.values(old.secret.tips).every(tipsFit) ? old.secret.tips : {}, rate: {} } : null;
  const opened = now(), wait = new Map(), done = new Map(), seen = new Map(), strikes = [], here = Math.random().toString(36).slice(2, 10);           // here: this opening of the page
  const say = s => { if (s !== link) { link = s; on.status(s); } };
  const record = () => ({ log: book.log, hosting, at: wall(), epoch, mark: book.marks.at(-1), ...(hosting && { secret }) });   // secret goes last: see shared/copy.js
  function save() { clearTimeout(saver); saver = null; if (closing) return; if (!mine()) { lost?.(); return; } const listed = store.keep(code, record()) !== false, ok = (hosting || store.hold?.(code, here, [...wait.values()].map(({ x, n, b, at }) => ({ x, n, b, at }))) !== false) && listed; if (ok !== saved) { saved = ok; on.saving?.(ok); } if (ok) on.wrote?.(); }
  const change = () => { if (hosting) save(); else saver ??= setTimeout(save, 300); on.state(state); };       // the host's list is saved before anybody hears of it
  // ponytail: the whole list is written again for each event. Enough for 6,000; store single events if parties ever get longer.
  const felt = new Set(), once = bytes => { const key = String(bytes.slice(0, 12)); if (felt.has(key)) return false; felt.add(key); if (felt.size > 1000) felt.delete(felt.values().next().value); return true; };
  const post = d => { out = out.then(async () => { if (stopped || !safe) return; const bytes = await seal(safe.key, d); once(bytes); nets.forEach(x => x.send(`${safe.topic}/adda`, bytes)); }).catch(() => {}); };
  const put = (to, list) => { for (const e of list) { to.log.push(e); to.marks.push(mark(to.marks.at(-1), e)); if (to === book) state = step(state, e); } };
  const roll = () => { const t = now(), ids = [...seen].filter(([id, at]) => t - at < AWAY && state.people[id] && !state.people[id].left).map(([id]) => id); if (hosting) ids.push(who.id); const key = ids.sort().join(); if (key !== told) { told = key; on.online(ids); } return ids; };

  /* ----- the host's side ----- */
  const signed = async d => { d = { ...d, ep: epoch }; post({ ...d, h: who.id, p: who.pub, s: await sign(who, [code, d]) }); };
  /** Every event, from this number on, in pages small enough for the relays. */
  const page = async from => { const { log } = book; for (let i = from; i < log.length || i === from; i += PAGE) { await signed({ from: i, ev: log.slice(i, i + PAGE), of: log.length }); if (i + PAGE >= log.length) break; } };
  book.log.forEach(e => { if (e.x) done.set(e.x, ''); });                                    // an action sent again after this page was refreshed still counts once
  async function decide(by, b, slot) {
    if (closing) return MOVED;                                                         // still in line when this page gave the party up. Another tab may have it by now
    if (!mine()) { lost?.(); return MOVED; }
    const r = authority(state, secret, { by, at: wall(), b });
    if (r.no) return r.no;
    const first = book.log.length; put(book, r.events.map((e, i) => ({ seq: first + i + 1, ...e, ...(slot && { x: slot }) }))); change(); await page(first);
    for (const e of r.events) if (e.b.media?.kind === 'pic') pic(e.b.media.id);                // keep a copy, so it can be handed out after its maker leaves
    return '';
  }
  /** Who is missing part of the list, and how much they have. Everybody who asks within a moment gets one answer, and nobody gets a second
      one while the first may still be on its way. */
  const owed = new Map(); let serving = 0, served = -Infinity;
  function owe(id, have) {
    if (have >= book.log.length) { owed.delete(id); return; }
    owed.set(id, have); serving ||= setTimeout(() => { serving = 0; if (stopped || !owed.size) return; const from = Math.min(...owed.values()); owed.clear(); served = now(); page(from); }, Math.max(beat * .04, served + beat * .3 - now()));
  }
  let beaten = 0, beats = 0;
  const hb = () => { beaten = now(); return signed({ q: ++beats, hb: book.log.length, mark: book.marks.at(-1), at: wall(), box: box.pub, on: roll() }); };
  async function asHost(d) {
    if (d.h === who.id && d.ep > epoch) { const { h, p, s, ...body } = d; if (await checks(p, h, [code, body], s)) lost?.(); return; }       // another tab has taken over
    if (d.x && typeof d.i === 'string') {                                              // an action from a guest
      if (!/^\w{1,12}$/.test(d.x) || !Number.isInteger(d.n) || !await checks(d.p, d.i, [code, d.x, d.n, d.b], d.s)) return;
      seen.set(d.i, now());
      let b = d.b; const slot = `${d.i}/${d.x}/${d.n}`;
      if (!done.has(slot) || (d.late && done.get(slot) === SLOW)) {
        try { if (b?.sealed) b = await unseal(await shared(pair.privateKey, d.e), raw(b.sealed)); } catch { return; }
        const no = await decide(d.i, b, slot); if (stopped) return;                    // whoever runs the party now will answer
        roll(); if (no === SLOW && d.late) { await signed({ ack: slot, no }); return; }    // it waited for us, so it is sent again until there is room for it
        done.set(slot, no); if (done.size > 2000) done.delete(done.keys().next().value);
      }
      await signed({ ack: slot, no: done.get(slot) }); return;
    }
    if (typeof d.hi === 'string') {
      if (!await checks(d.p, d.hi, [code, 'hi', d.t], d.s) || Math.abs(d.t) > 1e15) return;
      const fresh = !seen.has(d.hi); seen.set(d.hi, now()); if (d.bye) { seen.delete(d.hi); owed.delete(d.hi); }
      else if (Number.isInteger(d.have) && d.have >= 0) owe(d.hi, d.have && d.have <= book.log.length && d.mark !== undefined && d.mark !== book.marks[d.have - 1] ? 0 : d.have);
      if (fresh || d.ask || now() - beaten > beat * .9) await hb();                    // a browser slows the timers of a tab in the background, but still hears guests
      roll(); return;
    }
    if (d.cheer && CHEERS.includes(d.cheer) && state.people[d.i] && !state.people[d.i].left && await checks(d.p, d.i, [code, 'cheer', d.cheer, d.t], d.s)) cheerOn(d.cheer, d.i);
  }
  const lively = new Map();
  function cheerOn(e, by) { const l = (lively.get(by) ?? []).filter(t => now() - t < 3000); if (l.length >= 6) return; lively.set(by, [...l, now()]); signed({ yay: e, by }); on.cheer(e, by); }

  /* ----- a guest's side ----- */
  let pulse = 0, hostBox = '', asked = -Infinity, total = 0, short = 0, shortAt = 0, lag = 0, redo = null, early = [];       // redo: the host's list, being read again because ours is another one. early: pages that came before the one they follow
  const hi = async (ask, bye) => { const t = now(), { log, marks } = redo ?? book; post({ hi: who.id, p: who.pub, t, have: log.length, mark: marks.at(-1), ask, ...(bye && { bye }), s: await sign(who, [code, 'hi', t]) }); };
  const more = ask => { if (now() - asked > beat * .1) { asked = now(); hi(ask); } };
  async function fire(w) { if (!hostBox && w.b.k === 'tip') { hi(true); return; } const b = w.b.k === 'tip' ? { sealed: b64(await seal(await shared(pair.privateKey, hostBox), w.b)) } : w.b; post({ x: w.x, ...(w.late && { late: 1 }), i: who.id, p: who.pub, n: w.n, b, e: box.pub, s: await sign(who, [code, w.x, w.n, b]) }); }
  /** Our list is not the start of the host's. Theirs is read from the beginning, and ours stays in use and on this browser until then. */
  const split = () => { redo = { log: [], marks: [] }; early = []; short = 0; asked = -Infinity; say('sync'); more(true); };
  const soon = d => { if (early.length < 200) early.push(d); lag ||= setTimeout(() => { lag = 0; if (early.length && !stopped) more(false); }, beat * .12); };
  /** A page of the list. What we have already must be the same, what is new goes on the end, and what comes too soon waits. */
  function take(d) {
    const to = redo ?? book; let last = d.from ? to.marks[d.from - 1] : ''; const news = [];
    if (d.from > to.log.length) { soon(d); return; }
    for (let i = 0; i < d.ev.length; i++) { const at = d.from + i; last = mark(last, d.ev[i]); if (at >= to.log.length) news.push(d.ev[i]); else if (to.marks[at] !== last) { split(); return; } }
    if (!news.length) return;
    put(to, news); early = early.filter(x => x.h === state.host && x.from + x.ev.length > to.log.length);
    const next = early.findIndex(x => x.from <= to.log.length); if (next >= 0) take(early.splice(next, 1)[0]);
  }
  async function asGuest(d) {
    if (typeof d.h !== 'string') return;
    const { h, p, s, ...body } = d;
    if ((state.host && h !== state.host) || !await checks(p, h, [code, body], s)) return;   // only the host this party began with
    if (state.host && Number.isFinite(d.ep)) { if (d.ep < epoch) return; if (d.ep > epoch) { pulse = 0; for (const w of wait.values()) w.late = true; } epoch = d.ep; }          // a tab that no longer runs the party
    else if (state.host && epoch) return;                                              // the same, from an older version of this page
    if (Number.isInteger(d.q)) { if (d.q <= pulse) return; pulse = d.q; }              // an old heartbeat, sent again by somebody
    heard = now(); if (link !== 'sync') say('live');
    if (Array.isArray(d.ev) && Number.isInteger(d.from) && d.from >= 0 && d.ev.length <= 500 && d.ev.every((e, i) => readable(e) && e.seq === d.from + i + 1)) {
      if (!state.host && (d.from !== 0 || d.ev[0]?.by !== h)) { if (d.from) soon(d); return; }                       // the first event names the host. What came before it waits, and counts only if it is from that host
      if (Number.isInteger(d.of)) total = Math.max(total, d.of);
      const was = book.log.length; take(d);
      if (redo && redo.log.length >= total) { save(); store.disown?.(code); book = redo; redo = null; state = fold(book.log); on.note('The host went back to another copy of this party. This page now shows theirs, and what you had is still in this browser.'); change(); }
      else if (book.log.length > was) change();
      if (!redo && book.log.length >= total) { if (link === 'sync') say('live'); if (book.log.length - was > 1) hi(false); }       // level: no need to send it again
    }
    if (Number.isInteger(d.hb) && d.hb >= 0) {
      const { log, marks } = redo ?? book; total = d.hb;
      if (state.host && typeof d.box === 'string') hostBox = d.box; if (time(d.at)) on.clock(d.at - wall());
      if (d.hb && d.hb <= log.length && typeof d.mark === 'string' && marks[d.hb - 1] !== d.mark) split();
      else if (d.hb < log.length) { if (!short++) shortAt = now(); if (short > 2 && now() - shortAt > beat) split(); }      // a few at once are old messages that came late
      else { short = 0; if (d.hb > log.length) { if (d.hb - log.length > PAGE / 3) say('sync'); more(false); } else if (!redo) say('live'); }
      if (Array.isArray(d.on)) { const ids = d.on.filter(x => typeof x === 'string').slice(0, 40), key = ids.join(); if (key !== told) { told = key; on.online(ids); } } for (const w of wait.values()) if (!w.sent) { w.sent = now(); fire(w); }
    }
    if (typeof d.ack === 'string') { const w = wait.get(d.ack); if (w?.late && d.no === SLOW) { w.sent = w.live = now(); } else if (w) { wait.delete(d.ack); w.end(typeof d.no === 'string' ? d.no : ''); saver ??= setTimeout(save, 300); } }
    if (d.yay && CHEERS.includes(d.yay)) on.cheer(d.yay, d.by);
  }

  /* ----- pictures: too big for the list, so sent in parts to whoever asks. The host answers first, then the maker, then anybody who has it ----- */
  const wanted = new Map(), given = new Map(), parts = new Map();
  function pic(id) {
    if (!wanted.has(id)) {
      let end; const got = new Promise(r => { end = r; }), w = { id, got, end, at: 0, tries: 0 }; wanted.set(id, w);
      pics.get(id).then(b => { if (b) { wanted.delete(id); end(b); } else { w.open = true; want(w); } });
    }
    return wanted.get(id).got;
  }
  const want = w => { if (!w.open || w.tries >= 40 || stopped) return; w.at = now(); w.tries++; post({ want: w.id }); };
  async function give(id) {
    if (!/^[0-9a-f]{64}$/.test(id) || !state.memes.some(m => m.media.id === id)) return;
    const b = await pics.get(id); if (!b) return; const mine = state.memes.some(m => m.media.id === id && m.by === who.id), fresh = () => now() - (given.get(id) ?? 0) < 2500;
    if (!hosting) await new Promise(r => setTimeout(r, beat * (mine ? .15 : .5 + Math.random() * .6)));
    if (fresh() || stopped) return; given.set(id, now());
    const of = Math.ceil(b.length / PART); for (let i = 0; i < of; i++) post({ pic: id, i, of, d: b64(b.slice(i * PART, (i + 1) * PART)) });
  }
  async function take_({ pic: id, i, of, d }) {
    given.set(id, now()); const w = wanted.get(id); if (!w || !Number.isInteger(of) || of < 1 || of > Math.ceil(PIC.bytes / PART) || !Number.isInteger(i) || i < 0 || i >= of || typeof d !== 'string' || d.length > PART * 1.4) return;
    let p = parts.get(id); if (p?.length !== of) parts.set(id, p = Array(of).fill(null)); p[i] = raw(d); if (p.some(x => !x)) return;
    parts.delete(id); const b = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); p.reduce((at, x) => { b.set(x, at); return at + x.length; }, 0);
    if (await genuine(id, b)) { await pics.put(id, b); wanted.delete(id); w.end(b); }
  }
  const hear = bytes => { if (!once(bytes)) return;   // the other relay's copy
    busy = busy.then(async () => { if (stopped || closing) return; let d; try { d = await unseal(safe.key, bytes); } catch { return; } if (!d || stopped) return; if (typeof d.want === 'string') { give(d.want); return; } if (typeof d.pic === 'string') { await take_(d); return; } await (hosting ? asHost(d) : asGuest(d)); }).catch(() => {}); };
  const timer = setInterval(() => {
    if (!box || stopped) return;
    if (!ups && now() - opened > BLOCKED) say('off');                                  // it keeps trying, and up() below takes this back
    for (const w of wanted.values()) if (now() - w.at > beat * 1.5) want(w);
    if (hosting) { if (!mine()) lost?.(); else hb(); return; }
    const away = !heard || now() - heard > AWAY;
    hi(false); if (heard && away) { say('away'); told = who.id; on.online([who.id]); } else if (!heard && ups && now() - ups > 20000) say('none');
    // While the host is away nothing is given up for ten minutes. Once they are back they have 45 seconds to answer.
    for (const w of wait.values()) {
      w.live = away ? 0 : w.live || now(); if (away) w.late = true;
      if (wall() - w.at > LATER || (w.live && now() - w.live > 45000)) { wait.delete(w.slot); w.end(away ? 'The host did not come back in ten minutes, so we do not know whether this arrived.' : 'The host did not answer in time, so we do not know whether this arrived. Look for it before you send it again.'); saver ??= setTimeout(save, 300); }
      else if (now() - (w.sent ?? 0) > beat * .8) { w.sent = now(); fire(w); }
    }
  }, beat);
  on.state(state); on.status(link); if (old?.back) on.back?.(time(old.at));
  const begun = Promise.all([me, secrets(code), crypto.subtle.generateKey(ECDH, false, ['deriveKey'])]).then(async ([m, s, keys]) => {
    who = m; safe = s; pair = keys; box = { pub: b64(await crypto.subtle.exportKey('raw', keys.publicKey)) }; if (stopped) return;
    if (hosting) { roll(); if (book.log.length) save(); }
    else for (const w of store.held?.(code, here) ?? []) { const tell = why => { if (why) on.note(why); }; if (wall() - w.at < LATER) queue(w, tell); else tell('We do not know whether something you sent more than ten minutes ago reached the host. Look for it before you send it again.'); }   // typed before a refresh, not yet answered
    nets = relays.map(url => relay(url, `${s.topic}/adda`, { hear, up() { if (stopped) return; ups ||= now(); if (hosting) { say('live'); hb(); page(Math.max(0, book.log.length - 1)); } else { if (link === 'off') say('joining'); if (now() - asked > beat * .3) { asked = now(); hi(true); } } } }));
  }).catch(() => say('off'));
  function queue({ x, n, b, at }, end) { const w = { x, n, b, at, slot: `${who.id}/${x}/${n}`, end, sent: 0, live: 0, late: x !== here || link !== 'live' }; wait.set(w.slot, w); if (heard) { w.sent = now(); fire(w); } }
  if (typeof addEventListener === 'function') addEventListener('pagehide', save);
  return {
    record,
    /** '' when it is on the list, or the reason it is not. */
    async send(b) {
      await begun; if (stopped || !who) return 'This browser cannot open a secure connection.';
      if (hosting) { let why = ''; busy = busy.then(async () => { why = await decide(who.id, b); }); await busy; return why; }
      if (wait.size >= 20) return 'Twenty things are still waiting for the host. Wait until they are back.';
      return new Promise(end => { queue({ x: here, n: ++n, b, at: wall() }, end); saver ??= setTimeout(save, 300); });
    },
    pic, async put(bytes) { const id = await hash(bytes); await pics.put(id, bytes); return id; },
    async cheer(e) { const t = now(); if (strikes.filter(x => t - x < 3000).length >= 6 || !who) return; strikes.push(t); if (hosting) cheerOn(e, who.id); else post({ cheer: e, i: who.id, p: who.pub, t, s: await sign(who, [code, 'cheer', e, t]) }); },
    close() { if (stopped || closing) return; if (mine()) save(); closing = true; clearTimeout(saver); clearTimeout(serving); clearTimeout(lag); if (!hosting && who) hi(false, true); out = out.then(() => { stopped = true; nets.forEach(x => x.close()); }); clearInterval(timer); if (typeof removeEventListener === 'function') removeEventListener('pagehide', save); },
  };
}
export { START };
