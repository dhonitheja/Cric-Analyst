/* Joins two browsers with no server of ours. Every move travels, encrypted, through three free public message relays (MQTT). Any one
   is enough. Office, school and hotel networks often block unusual ports, so one of the three uses 443, the port of every website.
   The player who started the match keeps the list of messages and sends it out, so both screens see the same order. */
import { PAUSED } from '../shared/paused.js';

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ', PING = 2000, QUIET = 7000, MAX = 4000;   // no I, L or O: easy to misread
const random = n => Array.from(crypto.getRandomValues(new Uint32Array(n)), x => LETTERS[x % LETTERS.length]).join('');
export const newCode = () => random(6);
export const newMatch = () => ({ room: random(6), token: random(16), seat: 0, seed: crypto.getRandomValues(new Uint32Array(1))[0] >>> 1, guest: '', log: [] });
export const joinMatch = room => ({ room, token: random(16), seat: 1 });
export const watchMatch = room => ({ room, token: random(16), seat: 2 });       // sees everything, changes nothing
export const CHEERS = ['👏', '🔥', '😮', '😂', '😭', '🏏'];
const FANS = 8;

/** The starter's side. say: shows a message on this screen. save: keeps the match for a refresh.
    judge(m): the message to play, scored here, or null if it breaks the rules or came twice. So the joiner cannot send a score. */
export class Host {
  constructor(match, { say, who, save, judge, cheer }) { Object.assign(this, { match, say, who, save, judge, onCheer: cheer, conn: null, fans: new Map() }); }
  add(m, by) {
    if (!m || typeof m !== 'object' || Array.isArray(m) || this.match.log.length >= MAX || JSON.stringify(m).length > 16000) return;
    if (m.k === 'cheer') { this.cheer(m.e, by); return; }
    let full = { ...m, by };
    if (this.judge && !(full = this.judge(full))) { if (by) this.conn?.send({ no: 1 }); return; }
    this.match.log.push(full); this.save(); this.conn?.send({ m: full }); this.fans.forEach((_, c) => c.send({ m: full })); this.say(full);
  }
  /** A reaction floats past and is not kept. */
  cheer(e, by) {
    if (!CHEERS.includes(e)) return;
    this.conn?.send({ cheer: e, by }); this.fans.forEach((_, c) => c.send({ cheer: e, by })); this.onCheer?.(e, by);
  }
  /** Something arrived from a browser. Only the first one to join gets the second seat. */
  hear(conn, d) {
    if (typeof d?.hello === 'string' && d.hello && d.watch) {
      if (this.fans.size >= FANS) { conn.send({ full: true }); return; }
      this.fans.set(conn, 0); conn.send({ start: this.match.seed, old: this.match.log.length }); this.match.log.forEach(m => conn.send({ m }));
    } else if (this.fans.has(conn)) {                                          // someone watching may only cheer, once a second
      if (d?.m?.k === 'cheer' && Date.now() - this.fans.get(conn) > 1000) { this.fans.set(conn, Date.now()); this.cheer(d.m.e, 2); }
    } else if (typeof d?.hello === 'string' && d.hello) {
      this.match.guest ||= d.hello;
      if (d.hello !== this.match.guest) { conn.send({ full: true }); return; }
      if (this.conn && this.conn !== conn) this.conn.close();
      this.conn = conn; this.save();
      conn.send({ start: this.match.seed, old: this.match.log.length }); this.match.log.forEach(m => conn.send({ m }));
      this.who(true);
    } else if (conn === this.conn && d?.m) this.add(d.m, 1);
  }
  lost(conn) { this.fans.delete(conn); if (conn === this.conn) { this.conn = null; this.who(false); } }
}

/** The joiner's side. After a dropped connection it shows only what is new and repeats what never arrived. */
export class Guest {
  constructor({ start, say, cheer }) { Object.assign(this, { start, say, cheer, seen: 0, at: 0, unsent: [], conn: null, begun: false, synced: false, fresh: false }); }
  send(m) { if (m.k === 'cheer') { this.conn?.send({ m }); return; } this.unsent.push(m); if (this.synced) this.conn?.send({ m }); }
  hear(d) {
    if ('start' in d) { this.synced = false; this.at = 0; this.old = d.old; if (!this.begun) { this.begun = true; this.start(d.start, d.old); } if (!d.old) this.repeat(); }
    if (d.cheer) this.cheer?.(d.cheer, d.by);
    if (d.no && this.fresh) this.unsent.shift();                                // refused: do not send it again
    if (d.m) {
      if (++this.at > this.seen) { this.seen = this.at; if (d.m.by === 1 && this.fresh) this.unsent.shift(); this.say(d.m); }
      if (this.at === this.old) this.repeat();
    }
  }
  repeat() { this.fresh = this.synced = true; this.unsent.forEach(m => this.conn?.send({ m })); }
}

/* ---------- the free relays: a minimal MQTT 3.1.1 client over a secure websocket ---------- */
export const BLOCKED = 20000;                                                  // no relay after this long: tell the person
// public:public is the sign-in shiftr.io publishes for everyone, not a secret. The messages are encrypted before they get there.
export const RELAYS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt', 'wss://public:public@public.cloud.shiftr.io/mqtt'];
const utf = new TextEncoder(), text = s => { const b = utf.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
export function frame(type, body) {
  const size = []; let n = body.length;
  do { size.push((n % 128) | (n > 127 ? 128 : 0)); n = Math.floor(n / 128); } while (n);
  const out = new Uint8Array(1 + size.length + body.length); out[0] = type; out.set(size, 1); out.set(body, 1 + size.length); return out;
}
/** Splits received bytes into whole packets; a websocket message can hold several, or part of one. */
export function frames(bytes) {
  const list = []; let at = 0;
  while (at + 1 < bytes.length) {
    let n = 0, i = at + 1, k = 0;
    for (;; i++, k++) { if (i >= bytes.length) return { list, rest: bytes.slice(at) }; n += (bytes[i] & 127) * 128 ** k; if (bytes[i] < 128 || k === 3) break; }
    if (i + 1 + n > bytes.length) break;
    list.push({ type: bytes[at] >> 4, body: bytes.slice(i + 1, i + 1 + n) }); at = i + 1 + n;
  }
  return { list, rest: bytes.slice(at) };
}
/** One relay. Reconnects by itself, also after a phone has slept. The only place that opens a connection to one, so while playing with
    friends is paused nothing on the site can reach a relay. paused: for tests of the connection itself. */
export function mqtt(url, topic, { up, hear }, paused = PAUSED) {
  if (paused) return { send() {}, close() {} };
  const { username, password, protocol, host, pathname } = new URL(url), address = `${protocol}//${host}${pathname}`;
  let ws, live = false, closed = false, last = 0, rest = new Uint8Array(0), retry;
  const put = (type, body) => { if (ws?.readyState === 1) ws.send(frame(type, body)); };
  function open() {
    if (closed) return;
    clearTimeout(retry);
    live = false; last = Date.now(); rest = new Uint8Array(0); const mine = ws = new WebSocket(address, 'mqtt'); ws.binaryType = 'arraybuffer';
    ws.onopen = () => put(0x10, [...text('MQTT'), 4, username ? 0xc2 : 2, 0, 60, ...text('ca' + random(18)), ...(username ? [...text(username), ...text(password)] : [])]);
    ws.onmessage = e => {
      if (mine !== ws) return;
      const got = new Uint8Array(e.data), all = new Uint8Array(rest.length + got.length); all.set(rest); all.set(got, rest.length);
      const f = frames(all); rest = f.rest;
      for (const { type, body } of f.list) {
        if (type === 2) { last = Date.now(); if (body[1] === 0) put(0x82, [0, 1, ...text(topic), 0]); else mine.close(); }
        else if (type === 9) { last = Date.now(); if (body[2] < 128) { live = true; up(); } else mine.close(); }
        else if (type === 3) { last = Date.now(); hear(body.slice(2 + body[0] * 256 + body[1])); }
        else if (type === 13) last = Date.now();
      }
    };
    ws.onclose = () => { if (mine === ws) { live = false; retry = setTimeout(() => mine === ws && open(), 1500); } };
  }
  const reconnect = () => { const old = ws; open(); try { old?.close(); } catch {} };
  const wake = () => {
    if (closed || (typeof document !== 'undefined' && document.hidden)) return;
    if ((!live && ws?.readyState !== 0) || Date.now() - last > 6000) reconnect();
  };
  const beat = setInterval(() => { if (Date.now() - last > 13000) reconnect(); else if (live) put(0xc0, []); }, 5000);
  if (typeof addEventListener === 'function') { addEventListener('online', wake); addEventListener('visibilitychange', wake); }
  open();
  return {
    send: (to, bytes) => { if (live) put(0x30, [...text(to), ...bytes]); },
    close: () => {
      closed = true; clearInterval(beat); clearTimeout(retry);
      if (typeof removeEventListener === 'function') { removeEventListener('online', wake); removeEventListener('visibilitychange', wake); }
      try { ws?.close(); } catch {}
    },
  };
}

/** The match code becomes a topic that does not reveal it, and a key, so the relays carry only scrambled data. */
export async function secrets(room) {
  const raw = await crypto.subtle.importKey('raw', utf.encode(room), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: utf.encode('cric-analyst'), iterations: 200000 }, raw, 384));
  return { topic: 'cric-analyst/' + Array.from(bits.slice(32), x => x.toString(16).padStart(2, '0')).join(''), key: await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']) };
}

/** on: {start(seed, old), say(message), who([seats taken, starter here, joiner here]), ready(), fail(reason)}. Returns {send, close}.
    Everything goes through every relay; numbering each message lets the other side drop copies and notice gaps. */
export function connect(match, on, save, { relays = RELAYS, relay = mqtt, wait = 30000, judge } = {}) {
  const hosting = match.seat === 0, since = Date.now(), calls = new Map();
  const safeSave = () => { try { save?.(); } catch {} };
  let nets = [], safe = null, ready = false, stopped = false, mine = null, lastDial = 0, out = Promise.resolve(), into = Promise.resolve();
  const close = () => { stopped = true; clearInterval(beat); nets.forEach(n => n.close()); };
  const fail = reason => { if (!stopped) { close(); on.fail(reason); } };
  const side = hosting ? new Host(match, { say: on.say, save: safeSave, judge, cheer: on.cheer, who: here => on.who([2, true, here]) }) : new Guest({ start: on.start, say: on.say, cheer: on.cheer });
  function post(packet) {
    out = out.then(async () => {
      if (stopped || !safe) return;
      const iv = crypto.getRandomValues(new Uint8Array(12)), sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, safe.key, utf.encode(JSON.stringify(packet))));
      const bytes = new Uint8Array(12 + sealed.length); bytes.set(iv); bytes.set(sealed, 12); nets.forEach(n => n.send(`${safe.topic}/${hosting ? 'joiner' : 'starter'}`, bytes));
    }).catch(() => {});
  }
  const call = id => { const c = { id, sent: 0, got: 0, heard: Date.now(), send: d => post({ id, n: ++c.sent, d }), close() {} }; return c; };
  const hear = bytes => { into = into.then(async () => {
    let p; try { p = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, safe.key, bytes.slice(12)))); } catch { return; }   // not from this match
    if (stopped) return;
    if (hosting && !calls.has(p.id) && p.n === 1) calls.set(p.id, call(p.id));
    const c = hosting ? calls.get(p.id) : mine?.id === p.id ? mine : null;
    if (!c || p.n !== c.got + 1) return;                                       // a copy from the other relay, or something before it is missing
    c.got++; c.heard = Date.now();
    if (p.d?.ping) return;
    if (hosting) { side.hear(c, p.d); return; }
    if (p.d?.full) return fail(match.seat === 2 ? 'That match is full. Try again when someone stops watching.' : 'That match already has two players.');
    if ('start' in p.d) { match.joined = true; safeSave(); side.conn = c; on.who([2, true, true]); }
    side.hear(p.d);
  }).catch(() => {}); };
  // asked is kept with the match, so refreshing the page does not start the wait again.
  function dial() { lastDial = Date.now(); if (!match.joined && !match.asked) { match.asked = lastDial; safeSave(); } mine = call(random(12)); side.synced = false; side.conn = null; mine.send({ hello: match.token, ...(match.seat === 2 && { watch: true }) }); }
  const beat = setInterval(() => {
    if (!ready) { if (Date.now() - since > 25000) fail('Could not reach other players. This network may be blocking the connection. Try mobile data or another Wi-Fi, then start again.'); return; }
    if (hosting) { for (const [id, c] of calls) if (Date.now() - c.heard > QUIET) { calls.delete(id); side.lost(c); } else c.send({ ping: 1 }); return; }
    if (Date.now() - mine.heard <= (side.conn ? QUIET : 6000)) { if (side.conn) mine.send({ ping: 1 }); return; }
    if (side.conn) on.who([2, false, true]);
    if (!match.joined && Date.now() - match.asked > wait) return fail(`No match found for ${match.room}. Check the code, ask your friend to keep the match page open on their screen, then press Join again.`);
    dial();
  }, PING);

  if (hosting) { on.start(match.seed, match.log.length); match.log.forEach(on.say); on.who([match.guest ? 2 : 1, true, false]); }
  secrets(match.room).then(s => {
    if (stopped) return;
    safe = s;
    const up = () => {
      if (stopped) return;
      if (!ready) { ready = true; on.ready?.(); if (!hosting) dial(); }
      else if (!hosting && !side.conn && Date.now() - lastDial > 300) dial();
    };
    nets = relays.map(url => relay(url, `${s.topic}/${hosting ? 'starter' : 'joiner'}`, { up, hear }));
  }).catch(() => fail('This browser cannot open a secure connection. Try Chrome, Edge, Firefox or Safari.'));
  return { send: m => (hosting ? side.add(m, 0) : side.send(m)), close };
}
