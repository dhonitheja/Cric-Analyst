/* Joins two browsers directly, with no server of ours. The free PeerJS service introduces them; after that, moves go straight
   from one browser to the other (or through PeerJS's relay when a network blocks that).
   The player who started the match keeps the list of messages and sends it out, so both screens see the same order. */
const PREFIX = 'cric-analyst-', LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ', PING = 2000, QUIET = 7000, MAX = 4000;   // no I, L or O: easy to misread
const random = n => Array.from(crypto.getRandomValues(new Uint32Array(n)), x => LETTERS[x % LETTERS.length]).join('');
export const newMatch = () => ({ room: random(6), token: random(16), seat: 0, seed: crypto.getRandomValues(new Uint32Array(1))[0] >>> 1, guest: '', log: [] });
export const joinMatch = room => ({ room, token: random(16), seat: 1 });

/** The starter's side. say: shows a message on this screen. save: keeps the match for a refresh. */
export class Host {
  constructor(match, { say, who, save }) { Object.assign(this, { match, say, who, save, conn: null }); }
  add(m, by) {
    if (!m || typeof m !== 'object' || Array.isArray(m) || this.match.log.length >= MAX || JSON.stringify(m).length > 16000) return;
    const full = { ...m, by }; this.match.log.push(full); this.save(); this.conn?.send({ m: full }); this.say(full);
  }
  /** Something arrived from a browser. Only the first one to join gets the second seat. */
  hear(conn, d) {
    if (typeof d?.hello === 'string' && d.hello) {
      this.match.guest ||= d.hello;
      if (d.hello !== this.match.guest) { conn.send({ full: true }); return; }
      if (this.conn && this.conn !== conn) this.conn.close();
      this.conn = conn; this.save();
      conn.send({ start: this.match.seed, old: this.match.log.length }); this.match.log.forEach(m => conn.send({ m }));
      this.who(true);
    } else if (conn === this.conn && d?.m) this.add(d.m, 1);
  }
  lost(conn) { if (conn === this.conn) { this.conn = null; this.who(false); } }
}

/** The joiner's side. After a dropped connection it shows only what is new and repeats what never arrived. */
export class Guest {
  constructor({ start, say }) { Object.assign(this, { start, say, seen: 0, at: 0, unsent: [], conn: null, begun: false, synced: false, fresh: false }); }
  send(m) { this.unsent.push(m); if (this.synced) this.conn?.send({ m }); }
  hear(d) {
    if ('start' in d) { this.synced = false; this.at = 0; this.old = d.old; if (!this.begun) { this.begun = true; this.start(d.start, d.old); } if (!d.old) this.repeat(); }
    if (d.m) {
      if (++this.at > this.seen) { this.seen = this.at; if (d.m.by === 1 && this.fresh) this.unsent.shift(); this.say(d.m); }
      if (this.at === this.old) this.repeat();
    }
  }
  repeat() { this.fresh = this.synced = true; this.unsent.forEach(m => this.conn?.send({ m })); }
}

/** on: {start(seed, old), say(message), who([seats taken, starter here, joiner here]), ready(), fail(reason)}. Returns {send}. */
export function connect(match, on, save) {
  const hosting = match.seat === 0, since = Date.now(); let peer, opened = false, stopped = false, met = false, heard = 0, trying = null, up = false;
  const fail = text => { if (!stopped) { stopped = true; clearInterval(beat); peer?.destroy(); on.fail(text); } };
  const side = hosting ? new Host(match, { say: on.say, save, who: here => on.who([2, true, here]) }) : new Guest({ start: on.start, say: on.say });
  const wire = conn => ({ conn, send: x => { if (conn.open) conn.send(x); }, close: () => conn.close() });

  function open() {
    up = false;
    peer = hosting ? new window.Peer(PREFIX + match.room) : new window.Peer();
    peer.on('open', () => { up = opened = true; on.ready?.(); if (!hosting) dial(); });
    if (hosting) peer.on('connection', c => {
      const w = wire(c); let last = Date.now();
      const watch = setInterval(() => { if (Date.now() - last > QUIET) { clearInterval(watch); side.lost(w); c.close(); } else w.send({ ping: 1 }); }, PING);
      c.on('data', d => { last = Date.now(); if (!d?.ping) side.hear(w, d); });
      c.on('close', () => { clearInterval(watch); side.lost(w); });
    });
    peer.on('disconnected', () => { if (!stopped && !peer.destroyed) setTimeout(() => !stopped && !peer.destroyed && peer.reconnect(), 1500); });
    peer.on('error', e => {
      if (stopped) return;
      if (e.type === 'peer-unavailable') { if (match.joined) drop(); else fail('No match has that code. The player who started it must keep the page open.'); return; }
      if (e.type === 'browser-incompatible') return fail('This browser cannot connect to another player. Try Chrome, Edge, Firefox or Safari.');
      if (!opened && e.type !== 'unavailable-id' && Date.now() - since > 12000) return fail('Could not reach the free service that introduces the players. Check the internet connection and try again.');
      if (!up) { peer.destroy(); setTimeout(() => !stopped && open(), 2000); }    // a refreshed starter waits for the old page to be forgotten
    });
  }
  function dial() {
    if (stopped || !peer.open || trying) return;
    const c = trying = peer.connect(PREFIX + match.room, { serialization: 'json', reliable: true }), w = wire(c), at = Date.now();
    trying.at = at;
    c.on('open', () => { met = true; heard = Date.now(); side.synced = false; side.conn = w; w.send({ hello: match.token }); });
    c.on('data', d => {
      if (c !== trying) return;
      heard = Date.now();
      if (d?.full) return fail('That match already has two players.');
      if ('start' in d) { match.joined = true; save(); }
      if (!d?.ping) side.hear(d);
      if ('start' in d) on.who([2, true, true]);
    });
    c.on('close', () => { if (c === trying) drop(); });
  }
  function drop() { trying?.close(); trying = null; side.conn = null; if (match.joined) on.who([2, false, true]); }
  const beat = setInterval(() => {
    if (hosting) return;
    if (side.conn) { if (Date.now() - heard > QUIET) drop(); else side.conn.send({ ping: 1 }); }
    else if (trying && Date.now() - trying.at > 12000) drop();
    if (!trying && peer.open && !peer.destroyed) dial();
    if (!met && Date.now() - since > (match.joined ? 60000 : 30000)) fail('Could not connect to your friend. One of the two networks may block it. Try another Wi-Fi or mobile data.');
  }, PING);

  if (hosting) { on.start(match.seed, match.log.length); match.log.forEach(on.say); on.who([match.guest ? 2 : 1, true, false]); }
  open();
  return { send: m => (hosting ? side.add(m, 0) : side.send(m)) };
}
