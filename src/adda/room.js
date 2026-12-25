/* A live party with no server of ours. The host's browser is the authority: it checks every action, puts it on the list and sends the list
   to everyone, encrypted, through the same free relays as a friends' match (see engine/link.js). Every action is signed by the browser
   that sent it, and predictions are sealed so that only the host's browser can open them. */
import { BLOCKED, RELAYS, mqtt, secrets } from '../engine/link.js';
import { identity } from '../engine/clubLink.js';
import { PIC, album, genuine, hash } from './pics.js';
import { CHEERS, START, authority, fold, newSecret, step } from './engine.js';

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

/* ---------- parties kept in this browser ---------- */
const shelf = code => `adda:${code}`;
export const kept = code => { try { const p = JSON.parse(localStorage.getItem(shelf(code))); return Array.isArray(p?.log) ? p : null; } catch { return null; } };
export const keep = (code, p) => { try { localStorage.setItem(shelf(code), JSON.stringify(p)); return true; } catch { return false; } };
export const forget = code => { try { localStorage.removeItem(shelf(code)); } catch { /* nothing kept */ } };
export const parties = () => { try { return Object.keys(localStorage).filter(k => /^adda:[A-Z]{6}$/.test(k)).map(k => ({ code: k.slice(5), ...kept(k.slice(5)) })).filter(p => p.log?.length).sort((a, b) => (b.log.at(-1)?.at || 0) - (a.log.at(-1)?.at || 0)); } catch { return []; } };

const BEAT = 4000, AWAY = 11000, PAGE = 60, PART = 12000;
/** on: {state(party), online(ids), status('joining' | 'live' | 'away' | 'off'), cheer(emoji, by), note(text), clock(ms ahead of here)}.
    start: only for the host, {k: 'room', ...} the first time. Returns {send(action), cheer(emoji), close()}; send gives '' or why not. */
export function openParty(code, on, { hosting = false, relays = RELAYS, relay = mqtt, me = identity(), store = { kept, keep }, pics = album, beat = BEAT, now = Date.now } = {}) {
  const old = store.kept(code); let log = old?.log ?? [], state = fold(log), secret = hosting ? old?.secret ?? newSecret() : null, pair = null, box = null, who, safe, nets = [], stopped = false, told = '', heard = 0, ups = 0, link = 'joining', busy = Promise.resolve(), out = Promise.resolve(), n = 0, saver;
  const opened = now(), wait = new Map(), done = new Map(), seen = new Map(), strikes = [], run = Math.random().toString(36).slice(2, 10);           // run: this opening of the page
  const say = s => { if (s !== link) { link = s; on.status(s); } }, save = () => { clearTimeout(saver); saver = null; if (store.keep(code, { log, hosting, at: now(), ...(hosting && { secret }) }) === false) on.note('This browser is not saving the party. Keep this page open.'); };
  const change = () => { saver ??= setTimeout(save, 300); on.state(state); };
  const post = d => { out = out.then(async () => { if (stopped || !safe) return; const bytes = await seal(safe.key, d); nets.forEach(x => x.send(`${safe.topic}/adda`, bytes)); }).catch(() => {}); };
  const add = list => { for (const e of list) { log.push(e); state = step(state, e); } change(); };
  const roll = () => { const t = now(), ids = [...seen].filter(([id, at]) => t - at < AWAY && state.people[id] && !state.people[id].left).map(([id]) => id); if (hosting) ids.push(who.id); const key = ids.sort().join(); if (key !== told) { told = key; on.online(ids); } return ids; };

  /* ----- the host's side ----- */
  const signed = async d => post({ ...d, h: who.id, p: who.pub, s: await sign(who, [code, d]) });
  /** Every event, from this number on, in pages small enough for the relays. */
  const page = async from => { for (let i = from; i < log.length || i === from; i += PAGE) { await signed({ from: i, ev: log.slice(i, i + PAGE) }); if (i + PAGE >= log.length) break; } };
  log.forEach(e => { if (e.x) done.set(e.x, ''); });                                    // an action sent again after this page was refreshed still counts once
  async function decide(by, b, slot) {
    const r = authority(state, secret, { by, at: now(), b });
    if (r.no) return r.no;
    const first = log.length; add(r.events.map((e, i) => ({ seq: first + i + 1, ...e, ...(slot && { x: slot }) }))); await page(first);
    for (const e of r.events) if (e.b.media?.kind === 'pic') pic(e.b.media.id);                // keep a copy, so it can be handed out after its maker leaves
    return '';
  }
  let beaten = 0;
  const hb = () => { beaten = now(); return signed({ hb: log.length, at: now(), box: box.pub, on: roll() }); };
  async function asHost(d) {
    if (d.x && typeof d.i === 'string') {                                              // an action from a guest
      if (!await checks(d.p, d.i, [code, d.x, d.n, d.b], d.s)) return;
      seen.set(d.i, now());
      let b = d.b; const slot = `${d.i}/${d.x}/${d.n}`;
      if (!done.has(slot)) {
        try { if (b?.sealed) b = await unseal(await shared(pair.privateKey, d.e), raw(b.sealed)); } catch { return; }
        done.set(slot, await decide(d.i, b, slot)); if (done.size > 2000) done.delete(done.keys().next().value);
        roll();
      }
      await signed({ ack: slot, no: done.get(slot) }); return;
    }
    if (typeof d.hi === 'string') {
      if (!await checks(d.p, d.hi, [code, 'hi', d.t], d.s) || Math.abs(d.t) > 1e15) return;
      const fresh = !seen.has(d.hi); seen.set(d.hi, now()); if (d.bye) seen.delete(d.hi);
      if (Number.isInteger(d.have) && d.have >= 0 && d.have < log.length) await page(d.have); if (fresh || d.ask || now() - beaten > beat * .9) await hb();   // a browser slows the timers of a tab in the background, but still hears guests
      roll(); return;
    }
    if (d.cheer && CHEERS.includes(d.cheer) && state.people[d.i] && !state.people[d.i].left && await checks(d.p, d.i, [code, 'cheer', d.cheer, d.t], d.s)) cheerOn(d.cheer, d.i);
  }
  const lively = new Map();
  function cheerOn(e, by) { const l = (lively.get(by) ?? []).filter(t => now() - t < 3000); if (l.length >= 6) return; lively.set(by, [...l, now()]); signed({ yay: e, by }); on.cheer(e, by); }

  /* ----- a guest's side ----- */
  const hi = async (ask, bye) => { const t = now(); post({ hi: who.id, p: who.pub, t, have: log.length, ask, ...(bye && { bye }), s: await sign(who, [code, 'hi', t]) }); };
  async function fire(w) { if (!hostBox && w.b.k === 'tip') { hi(true); return; } const b = w.b.k === 'tip' ? { sealed: b64(await seal(await shared(pair.privateKey, hostBox), w.b)) } : w.b; post({ x: run, i: who.id, p: who.pub, n: w.n, b, e: box.pub, s: await sign(who, [code, run, w.n, b]) }); }
  let hostBox = '', asked = 0;
  async function asGuest(d) {
    if (typeof d.h !== 'string') return;
    const { h, p, s, ...body } = d;
    if ((state.host && h !== state.host) || !await checks(p, h, [code, body], s)) return;   // only the host this party began with
    heard = now(); say('live');
    if (Array.isArray(d.ev) && Number.isInteger(d.from)) {
      if (!state.host && d.from === 0 && d.ev[0]?.by !== h) return;                        // the first event names the host
      if (d.from > log.length) { if (now() - asked > 400) { asked = now(); hi(true); } } else { const more = d.ev.slice(log.length - d.from); if (more.length) add(more); }
    }
    if (Number.isInteger(d.hb)) { if (state.host) hostBox = d.box; on.clock(d.at - now()); if (d.hb > log.length && now() - asked > 400) { asked = now(); hi(false); } if (Array.isArray(d.on)) { const key = d.on.join(); if (key !== told) { told = key; on.online(d.on); } } for (const w of wait.values()) if (!w.sent) { w.sent = now(); fire(w); } }
    if (typeof d.ack === 'string') { const w = wait.get(d.ack); if (w) { wait.delete(d.ack); w.end(d.no); } }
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
  async function take({ pic: id, i, of, d }) {
    given.set(id, now()); const w = wanted.get(id); if (!w || !Number.isInteger(of) || of < 1 || of > Math.ceil(PIC.bytes / PART) || !Number.isInteger(i) || i < 0 || i >= of || typeof d !== 'string' || d.length > PART * 1.4) return;
    let p = parts.get(id); if (p?.length !== of) parts.set(id, p = Array(of).fill(null)); p[i] = raw(d); if (p.some(x => !x)) return;
    parts.delete(id); const b = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); p.reduce((at, x) => { b.set(x, at); return at + x.length; }, 0);
    if (await genuine(id, b)) { await pics.put(id, b); wanted.delete(id); w.end(b); }
  }
  const felt = new Set(), once = key => { if (felt.has(key)) return false; felt.add(key); if (felt.size > 1000) felt.delete(felt.values().next().value); return true; };
  const hear = bytes => { if (!once(String(bytes.slice(0, 12)))) return;   // the other relay's copy
    busy = busy.then(async () => { if (stopped) return; let d; try { d = await unseal(safe.key, bytes); } catch { return; } if (!d || stopped) return; if (typeof d.want === 'string') { give(d.want); return; } if (typeof d.pic === 'string') { await take(d); return; } await (hosting ? asHost(d) : asGuest(d)); }).catch(() => {}); };
  const timer = setInterval(() => {
    if (!box || stopped) return;
    if (!ups && now() - opened > BLOCKED) say('off');                                  // it keeps trying, and up() below takes this back
    for (const w of wanted.values()) if (now() - w.at > beat * 1.5) want(w);
    if (hosting) { hb(); return; }
    hi(false); if (heard && now() - heard > AWAY) say('away'); else if (!heard && ups && now() - ups > 20000) say('none');
    for (const w of wait.values()) { if (now() - w.at > 45000) { wait.delete(w.slot); w.end('The host did not answer. Check that their page is open.'); } else if (now() - (w.sent ?? 0) > beat * .8) { w.sent = now(); fire(w); } }
  }, beat);
  on.state(state); on.status(link);
  const begun = Promise.all([me, secrets(code), crypto.subtle.generateKey(ECDH, false, ['deriveKey'])]).then(async ([m, s, keys]) => {
    who = m; safe = s; pair = keys; box = { pub: b64(await crypto.subtle.exportKey('raw', keys.publicKey)) }; if (stopped) return;
    if (hosting) roll();
    nets = relays.map(url => relay(url, `${s.topic}/adda`, { hear, up() { if (stopped) return; ups ||= now(); if (hosting) { say('live'); hb(); page(Math.max(0, log.length - 1)); } else { if (link === 'off') say('joining'); hi(true); } } }));
  }).catch(() => say('off'));
  if (typeof addEventListener === 'function') addEventListener('pagehide', save);
  return {
    /** '' when it is on the list, or the reason it is not. */
    async send(b) {
      await begun; if (stopped || !who) return 'This browser cannot open a secure connection.';
      if (hosting) { let why = ''; busy = busy.then(async () => { why = await decide(who.id, b); }); await busy; return why; }
      return new Promise(end => { const w = { b, n: ++n, at: now(), slot: `${who.id}/${run}/${n}`, end, sent: 0 }; wait.set(w.slot, w); if (heard) { w.sent = now(); fire(w); } });
    },
    pic, async put(bytes) { const id = await hash(bytes); await pics.put(id, bytes); return id; },
    async cheer(e) { const t = now(); if (strikes.filter(x => t - x < 3000).length >= 6 || !who) return; strikes.push(t); if (hosting) cheerOn(e, who.id); else post({ cheer: e, i: who.id, p: who.pub, t, s: await sign(who, [code, 'cheer', e, t]) }); },
    close() { save(); if (!hosting && who) hi(false, true); out = out.then(() => { stopped = true; nets.forEach(x => x.close()); }); clearInterval(timer); if (typeof removeEventListener === 'function') removeEventListener('pagehide', save); },
  };
}
export { START };
