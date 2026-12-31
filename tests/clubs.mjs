/* Clubs and Auction Adda with the real Supabase client against dev/server.mjs: a real PostgreSQL, the project's own migrations and its server function. For
   test_clubs.py. Prints JSON. node tests/clubs.mjs <node_modules with embedded-postgres> <folder for the database> */
import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { start } from '../dev/server.mjs';
import { openRoom, single } from '../src/rooms/room.js';
import { poster } from '../src/rooms/live.js';
import { createClub, createParty, joinClub } from '../src/rooms/club.js';
import * as hall from '../src/adda/engine.js';
import { left, table } from '../src/adda/score.js';
import * as club from '../src/community/club.js';
import { callOf, matchId, withMine } from '../src/community/predict.js';
import { purseOf } from '../src/community/auction.js';
import { LOTS } from '../supabase/functions/act/lots.js';

const nap = ms => new Promise(r => setTimeout(r, ms)), id = () => crypto.randomUUID(), out = {}, loud = []; process.on('unhandledRejection', e => loud.push(String(e?.stack ?? e)));
const till = async (ok, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end; await nap(25)) if (ok()) return true; return false; };
const S = await start({ modules: process.argv[2], dir: process.argv[3] });
const HALL = { start: hall.START, step: (s, e) => hall.step(s, { seq: e.seq, by: e.who ?? e.body.was, at: Date.parse(e.at), b: e.body, host: e.body.boss === true }) };
const CLUB = { start: club.fold([]), step: (c, e) => club.step(c, { a: e.who ?? e.body.was, n: e.seq, at: Date.parse(e.at), b: e.body, host: e.body.boss === true }, null) };

let count = 0;
/** One friend with a browser of their own: own sign-in, own address, own line. */
async function friend(name) {
  const n = ++count, origin = `http://friend${n}.test`, headers = { origin, 'x-pretend-address': `10.0.${n >> 8}.${n & 255}` }, store = {};
  // Browsers say "close" after a connection that never came about. Node 22 says only "error", and the client would wait for ever.
  class Line extends WebSocket { constructor(url) { super(url, { headers: { origin } }); let closed = false; this.addEventListener('close', () => { closed = true; }); this.addEventListener('error', () => setTimeout(() => { if (!closed) this.onclose?.({ code: 1006, wasClean: false }); }, 5)); } }
  const make = () => createClient(S.url, S.key, { auth: { storage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } }, detectSessionInUrl: false }, global: { headers }, realtime: { transport: Line } });
  const f = { name, origin, address: headers['x-pretend-address'], db: make(), human: async () => undefined, faults: S.faults[origin] ??= {}, windows: [] };
  f.create = kind => (kind === 'club' ? createClub : createParty)(f.db, f.human, { name }, false);
  f.join = invite => joinClub(f.db, f.human, { link: `http://x.test/#invite=${invite}`, name }, false);
  f.me = async () => (await f.db.auth.getSession()).data.session.user.id;
  f.call = async (fn, args) => { const { data, error } = await f.db.rpc(fn, args); if (error) throw error; return data; };
  /** Opens a window on a room, as the page does. */
  f.open = async (room, kind, { fresh = false } = {}) => {
    const db = fresh ? make() : f.db, me = await f.me(), w = { me, s: kind.start, seq: 0, twice: 0, info: null, states: [], tab: id() };
    w.room = openRoom(db, room, { entry(e) { if (e.seq !== w.seq + 1) w.twice++; w.seq = e.seq; w.s = kind.step(w.s, e); }, state: x => w.states.push(x), info: i => { w.info = i; } }, { me, post: poster(db, room), tab: w.tab, retry: 300, patience: 9000 });
    w.send = b => w.room.send(b); f.windows.push(w); w.took = Date.now(); await till(() => w.states.at(-1) === 'live' && w.seq >= w.info?.last, 45000); w.took = Date.now() - w.took; return w;
  };
  /** Straight at the server function, past everything the page would check. */
  f.raw = async (room, tab, body, request = id()) => { const { data } = await f.db.functions.invoke('act', { body: { room, tab, request, body } }); return data ?? { how: 'error' }; };
  await f.db.auth.signInAnonymously(); return f;
}
const friends = names => Promise.all(names.split(' ').map(friend));
const seated = w => w.info.people.map(p => p.who), viewed = w => hall.attend(w.s, { host: w.info.host, seated: seated(w) });

const SCENES = {
  /* ---------- clubs ---------- */
  async club() {
    const [asha, dev, mina, zoya] = await friends('Asha Dev Mina Zoya'), made = await asha.create('club'), o = {};
    const a = await asha.open(made.room, CLUB); o.named = [(await a.send({ k: 'me', name: 'Asha', team: 'csk', number: 7, look: 1, spoon: 0, shown: [] })).how, (await a.send({ k: 'club', name: ' Block C ', flag: 3, colour: 5 })).how];
    o.joined = [(await dev.join(made.invite)).seat, (await mina.join(made.invite)).seat, (await dev.join(made.invite)).seat];
    const d = await dev.open(made.room, CLUB), m = await mina.open(made.room, CLUB); await d.send({ k: 'me', name: 'Dev\u202e', team: 'mi' }); await m.send({ k: 'me', name: 'Mina', team: 'rcb' });
    o.said = (await d.send({ k: 'say', room: 'pavilion', text: 'Hello' })).how; await till(() => a.s.rooms.pavilion?.length && m.s.rooms.pavilion?.length); const msg = a.s.rooms.pavilion[0];
    o.seen = [a.s.name, d.s.flag, m.s.colour, m.s.members[d.me].name, a.info.host === a.me, a.info.size];
    o.refused = [await d.send({ k: 'club', name: 'Mine now', flag: 0, colour: 0 }), await m.send({ k: 'del', room: 'pavilion', id: msg.id }), await d.send({ k: 'club', boss: true, name: 'Forged' }), await d.send({ k: 'dare', code: 'ABCDEF' }), await d.send({ k: 'leave' }), await asha.raw(made.room, id(), { k: 'club', name: 'x' })].map(x => x.how); o.kept = m.s.name;
    o.captainDeletes = [(await a.send({ k: 'del', room: 'pavilion', id: msg.id })).how, await till(() => !m.s.rooms.pavilion.length)];
    // duplicate actions: the same press sent five times at once, and again later
    const press = id(), five = await Promise.all(Array.from({ length: 5 }, () => dev.raw(made.room, d.tab, { k: 'say', room: 'pavilion', text: 'once' }, press))); await till(() => a.s.rooms.pavilion.length > 0); await nap(300);
    o.once = [five.map(x => x.how).sort(), a.s.rooms.pavilion.length, new Set(five.map(x => x.seq)).size];
    // leaving, and coming back with the same link
    await dev.call('leave_room', { from_room: made.room }); o.left = [await till(() => seated(a).length === 2), await till(() => d.states.at(-1) === 'closed'), (await dev.raw(made.room, d.tab, { k: 'say', room: 'pavilion', text: 'ghost' })).how];
    o.back = [(await dev.join(made.invite)).seat, (await dev.open(made.room, CLUB)).s.rooms.pavilion.length];
    // removal: only by the captain, the seat is free, the link is dead, and the way back is shut
    o.notCaptain = (await mina.call('remove_member', { from_room: made.room, person: a.me })).why; await asha.call('remove_member', { from_room: made.room, person: d.me });
    o.removed = [await till(() => dev.windows.at(-1).states.at(-1) === 'closed'), (await dev.join(made.invite)).say.slice(0, 16), (await zoya.join(made.invite)).say.slice(0, 19)];
    const second = await asha.call('change_invite', { to_room: made.room }); o.newLink = [(await zoya.join(second.invite)).seat, 'say' in await dev.join(second.invite)];
    // a new captain, and the old one is an ordinary member
    o.pass = [(await mina.call('pass_host', { in_room: made.room, person: m.me })).why, (await asha.call('pass_host', { in_room: made.room, person: m.me })).ok, await till(() => a.info.host === m.me && m.info.host === m.me), (await a.send({ k: 'club', name: 'Old', flag: 0, colour: 0 })).how, (await m.send({ k: 'club', name: 'Mina XI', flag: 1, colour: 1 })).how, (await mina.join(second.invite)).seat, (await friend('Late').then(l => l.join(second.invite))).say.slice(0, 19)];
    // the captain walks out: somebody who is here takes over at once
    await mina.call('leave_room', { from_room: made.room }); o.heir = await till(() => a.info.host === a.me); return o;
  },
  async fullClub() {
    const owner = await friend('Owner'), made = await owner.create('club'), crowd = await friends(Array.from({ length: 25 }, (_, i) => `P${i}`).join(' ')), got = await Promise.all(crowd.map(f => f.join(made.invite)));
    const seats = got.filter(x => 'seat' in x).map(x => x.seat).sort((a, b) => a - b); return { seats, told: [...new Set(got.filter(x => x.say).map(x => x.say.slice(0, 20)))], people: (await S.sql('select count(*)::int n from public.members where room = $1 and seat is not null', [made.room]))[0].n };
  },
  /* ---------- the auction party ---------- */
  async party() {
    const crowd = await friends(Array.from({ length: 24 }, (_, i) => `Fan${i}`).join(' ')), host = crowd[0], o = {}, made = await host.create('party'), got = await Promise.all(crowd.slice(1).map(f => f.join(made.invite)));
    o.seats = got.filter(x => 'seat' in x).length + 1; o.full = got.filter(x => x.say).length; const inside = crowd.filter((f, i) => !i || 'seat' in got[i - 1]);
    const h = await host.open(made.room, HALL), [g, k] = await Promise.all([inside[1].open(made.room, HALL), inside[2].open(made.room, HALL)]); o.room = (await h.send({ k: 'room', name: 'The Hall', purse: 1000, lock: 0, source: 'manual' })).how;
    for (const [w, name] of [[h, 'Asha'], [g, 'Dev'], [k, 'Mina']]) await w.send({ k: 'me', name, team: 'mi', number: 1, look: 0, face: 0 });
    // Sealed: the friend's call is nowhere to be read before the lock, not in the entries, not by the host
    const P1 = { name: 'R One', role: 'bat' }, P2 = { name: 'B Two', role: 'bowl' }; await h.send({ k: 'lot', player: P1, base: 100 }); await till(() => g.s.lot && k.s.lot);
    o.tip = [(await g.send({ k: 'tip', n: 1, tip: { sold: true, team: 'csk', price: 777 } })).how, (await k.send({ k: 'tip', n: 1, tip: { sold: false } })).how]; await till(() => h.s.lot.in.length === 2);
    const read = await host.db.from('events').select('body').eq('room', made.room), hidden = await host.db.from('secrets').select('*');
    o.sealed = [/777/.test(JSON.stringify(read.data)), hidden.data?.length ?? 'refused', h.s.lot.in.length];
    o.guests = (await Promise.all([g.send({ k: 'bid', amount: 200, team: 'mi' }), k.send({ k: 'sold', team: 'mi', amount: 200 }), g.send({ k: 'lock' })])).map(x => x.how);
    await h.send({ k: 'lock' }); await till(() => k.s.tips[1]); o.opened = Object.values(k.s.tips[1]).map(t => t.price).sort(); o.tooLate = (await g.send({ k: 'tip', n: 1, tip: { sold: false } })).how;
    // Sales: two presses at once, more than the purse, the same player again, a bid that arrives after the hammer
    await h.send({ k: 'bid', amount: 400, team: 'csk' }); o.poor = (await h.send({ k: 'bid', amount: 1001, team: 'csk' })).how;
    const both = await Promise.all([host.raw(made.room, h.tab, { k: 'sold', team: 'csk', amount: 777 }), host.raw(made.room, h.tab, { k: 'sold', team: 'mi', amount: 800 })]); o.twice = both.map(x => x.how).sort(); await till(() => g.s.lots.length === 1); await nap(300);
    o.sales = [g.s.lots.length, k.s.lots.length]; const buyer = g.s.lots[0].team, paid = g.s.lots[0].price; o.purse = [g, h, k].every(w => left(w.s, buyer) === 1000 - paid) && left(g.s, buyer === 'csk' ? 'mi' : 'csk') === 1000;
    o.after = [(await h.send({ k: 'bid', amount: 900, team: 'mi' })).how, (await h.send({ k: 'lot', player: P1, base: 100 })).how, (await h.send({ k: 'sold', team: 'mi', amount: 100 })).how];
    await h.send({ k: 'lot', player: P2, base: 100 }); o.over = [(await h.send({ k: 'sold', team: buyer, amount: 1000 - paid + 5 })).how, (await h.send({ k: 'sold', team: buyer, amount: 1000 - paid })).how, (await h.send({ k: 'purse', team: buyer, amount: 500 })).how, (await h.send({ k: 'fix', n: 1, team: buyer, amount: 1001 })).how];
    await h.send({ k: 'lot', player: { name: 'C Three', role: 'keep' }, base: 100 }); o.unsold = (await h.send({ k: 'unsold' })).how; await till(() => [g, h, k].every(w => w.s.lots.length === 3)); o.same = new Set([g, h, k].map(w => JSON.stringify(viewed(w)))).size; o.balance = left(g.s, buyer); o.table = table(g.s).length;
    // The host is gone: chat goes on, nobody takes over at once, and after five minutes somebody can
    h.room.close(); o.chat = (await g.send({ k: 'say', text: 'Where is the host?' })).how; o.early = (await inside[1].call('pass_host', { in_room: made.room, person: g.me })).why;
    await S.sql(`update public.members set seen = now() - interval '6 minutes' where room = $1 and who = $2`, [made.room, h.me]); o.takes = [(await inside[1].call('pass_host', { in_room: made.room, person: g.me })).ok, await till(() => k.info.host === g.me), (await g.send({ k: 'lot', player: { name: 'D Four', role: 'all' }, base: 50 })).how, (await host.raw(made.room, h.tab, { k: 'unsold' })).how];
    o.cheer = (await inside[2].call('cheer', { in_room: made.room, what: '🔥' })).ok && (await inside[2].call('cheer', { in_room: made.room, what: 'words' })).why === 'no'; return o;
  },
  async lockWithoutHost() {
    const [a, b] = await friends('Asha Dev'), made = await a.create('party'); await b.join(made.invite); const h = await a.open(made.room, HALL), g = await b.open(made.room, HALL);
    await h.send({ k: 'room', name: 'Hall', lock: 30, source: 'manual' }); await h.send({ k: 'me', name: 'Asha', team: 'mi' }); await g.send({ k: 'me', name: 'Dev', team: 'mi' }); await h.send({ k: 'lot', player: { name: 'R One', role: 'bat' }, base: 100 }); await g.send({ k: 'tip', n: 1, tip: { sold: true, price: 300 } }); h.room.close();
    const early = (await g.send({ k: 'lock' })).how; await S.sql(`update public.events set body = jsonb_set(body, '{locks}', to_jsonb((extract(epoch from now()) * 1000)::bigint - 5)) where room = $1 and body ->> 'k' = 'lot'`, [made.room]); await S.sql(`update public.events set at = at - interval '40 seconds' where room = $1`, [made.room]); S.forget();
    return { early, late: (await g.send({ k: 'lock' })).how, open: Object.keys((await b.open(made.room, HALL, { fresh: true })).s.tips[1] ?? {}).length };
  },
  /* ---------- the mock auction ---------- */
  async mock() {
    const [asha, dev, mina] = await friends('Asha Dev Mina'), made = await asha.create('club'), o = {}; await dev.join(made.invite); await mina.join(made.invite); const [a, d, m] = await Promise.all([asha, dev, mina].map(f => f.open(made.room, CLUB)));
    for (const [w, name] of [[a, 'Asha'], [d, 'Dev'], [m, 'Mina']]) await w.send({ k: 'me', name, team: 'mi' });
    await a.send({ k: 'auction', cfg: { purse: 6000, size: 11, secs: 8 } }); await till(() => [a, d, m].every(w => Object.keys(w.s.auctions).length)); const auction = Object.keys(a.s.auctions)[0], A = w => w.s.auctions[auction], ids = Object.keys(LOTS);
    for (const [w, colour] of [[a, 0], [d, 1], [m, 2]]) o[`enter${colour}`] = (await w.send({ auction, k: 'enter', name: `Side ${colour}`, colour: '#c53524', jersey: 'plain' })).how;
    await a.send({ auction, k: 'open-sale', sides: [a.me, d.me, m.me] }); o.notBoss = (await d.send({ auction, k: 'lot', player: ids[0] })).how; o.unknown = (await a.send({ auction, k: 'lot', player: 'Nobody' })).how; await a.send({ auction, k: 'lot', player: ids[0] }); await till(() => A(d).lot && A(m).lot);
    const base = LOTS[ids[0]][0], L = A(a).lot.n; // the same price from two friends at the same moment: one bid stands
    const same = await Promise.all([d.send({ auction, k: 'bid', lot: L, amount: base }), m.send({ auction, k: 'bid', lot: L, amount: base })]); o.same = same.map(x => x.how).sort(); await till(() => A(a).lot.bid); const top = A(a).lot.bid;
    o.hammer = [(await a.send({ auction, k: 'gone', lot: L, to: top.by, amount: top.amount, bids: 1 })).why, (await a.send({ auction, k: 'gone', lot: L, to: '', amount: 0, bids: 0 })).why, (await d.send({ auction, k: 'gone', lot: L, to: d.me, amount: top.amount, bids: 1 })).how, (await d.send({ auction, k: 'bid', lot: L, amount: 999999 })).how];
    // The hammer twice and a last bid, all at one moment. If the bid is first, the hammer has to wait for it: then once more.
    for (let i = 0; i < 2; i++) { await nap(8100); const t = A(a).lot.bid, gone = { auction, k: 'gone', lot: L, to: t.by, amount: t.amount, bids: 1 }, knocks = await Promise.all([asha.raw(made.room, a.tab, gone), asha.raw(made.room, a.tab, gone), d.send({ auction, k: 'bid', lot: L, amount: base * 4 })]); o.knocks = knocks.slice(0, 2).map(x => x.how).sort(); if (o.knocks.includes('ok')) break; await till(() => A(a).lot.bid.amount !== t.amount); }
     await till(() => [a, d, m].every(w => A(w).lot.gone));
    o.sold = [A(d).sold.length, A(d).sold[0].price === A(d).lot.bid.amount, purseOf(A(d), A(d).sold[0].to) === A(d).cfg.purse - A(d).sold[0].price, new Set([a, d, m].map(w => JSON.stringify(A(w).sold))).size, (await a.send({ auction, k: 'lot', player: ids[0] })).how, (await d.send({ auction, k: 'bid', lot: L, amount: base * 8 })).how];
    // The auctioneer goes home: a friend takes the hammer, and only once the auctioneer is really away
    o.chairEarly = (await d.send({ k: 'chair', auction })).how; a.room.close(); await S.sql(`update public.members set seen = now() - interval '2 minutes' where room = $1 and who = $2`, [made.room, a.me]); o.chair = [(await d.send({ k: 'chair', auction })).how, (await d.send({ auction, k: 'lot', player: ids[1] })).how, (await asha.raw(made.room, a.tab, { auction, k: 'lot', player: ids[2] })).how]; return o;
  },
  /* ---------- bad lines ---------- */
  async lost() {
    const [asha, dev] = await friends('Asha Dev'), made = await asha.create('club'); await dev.join(made.invite); const a = await asha.open(made.room, CLUB), d = await dev.open(made.room, CLUB), o = {}; await a.send({ k: 'me', name: 'Asha', team: 'mi' }); await d.send({ k: 'me', name: 'Dev', team: 'mi' });
    // Dev's line breaks. Both go on writing. Afterwards both have everything, once, in the same order.
    S.cut(dev.origin, true); await till(() => d.states.at(-1) === 'connecting'); const said = [d.send({ k: 'say', room: 'pavilion', text: 'from the dark' })]; for (let i = 0; i < 4; i++) await a.send({ k: 'say', room: 'pavilion', text: `news ${i}` });
    await nap(1500); S.cut(dev.origin, false); const at = Date.now(); o.sent = (await Promise.all(said)).map(x => x.how); o.live = await till(() => d.states.at(-1) === 'live' && d.seq === a.seq && a.s.rooms.pavilion.length === 5); o.took = Date.now() - at; o.states = d.states.slice(-6); o.same = JSON.stringify(a.s) === JSON.stringify(d.s);
    // Half the answers and live messages get lost.
    Object.assign(dev.faults, { lose: 0.4 }); const flaky = await Promise.all(Array.from({ length: 6 }, (_, i) => d.send({ k: 'say', room: 'pavilion', text: `flaky ${i}` }))); dev.faults.lose = 0; await till(() => a.s.rooms.pavilion.length >= 11 && d.seq === a.seq);
    o.flaky = [flaky.every(x => ['ok', 'again'].includes(x.how)), a.s.rooms.pavilion.length, a.s.rooms.pavilion.filter(m => m.text.startsWith('flaky')).map(m => m.text).join() === Array.from({ length: 6 }, (_, i) => `flaky ${i}`).join(), a.twice + d.twice];
    // A refresh: the old window is gone without a word, the new one has everything and may write. An old window that is still open only shows.
    const again = await dev.open(made.room, CLUB, { fresh: true }); o.refresh = [again.seq === a.seq, again.states.at(-1), (await again.send({ k: 'say', room: 'pavilion', text: 'back' })).how, await till(() => d.states.at(-1) === 'elsewhere'), (await d.send({ k: 'say', room: 'pavilion', text: 'x' })).how]; return o;
  },
  /* ---------- joining over a slow line ---------- */
  async slow() {
    const rows = [];
    await Promise.all([['club', [2, 5, 10], CLUB], ['party', [5, 10, 20], HALL]].flatMap(([kind, sizes, K]) => sizes.map(async size => {
      const crowd = await friends(Array.from({ length: size }, (_, i) => `S${i}`).join(' ')), made = await crowd[0].create(kind); await crowd[0].me();
      // 480 entries were there before the others came
      await S.sql(`insert into public.events (room, seq, who, request, at, body) select $1, n, $2, gen_random_uuid(), now() - interval '1 day' + n * interval '1 second', jsonb_build_object('k', 'say', 'room', 'pavilion', 'text', repeat('x', 90)) from generate_series(1, 480) n`, [made.room, await crowd[0].me()]); await S.sql('update public.rooms set last_seq = 480 where id = $1', [made.room]);
      const delay = [0, 100, 500, 2000]; await Promise.all(crowd.slice(1).map(async (f, i) => { await f.join(made.invite); f.faults.delay = delay[i % 4]; const w = await f.open(made.room, K); rows.push([kind, size, delay[i % 4], (S.heard[f.origin]?.rows ?? 0) / 480, w.seq, w.states.at(-1), w.twice, w.took]); w.room.close(); }));
    })));
    return { ms_by_delay: Object.fromEntries([0, 100, 500, 2000].map(d => [d, Math.max(...rows.filter(r => r[2] === d).map(r => r[7]))])), worst: Math.max(...rows.map(r => r[3])), all: rows.length, whole: rows.every(r => r[4] === 480 && r[5] === 'live' && r[6] === 0) };
  },
  /* ---------- limits and what is left of a deleted account ---------- */
  async edges() {
    const [asha, dev] = await friends('Asha Dev'), made = await asha.create('club'), o = {}; await dev.join(made.invite); const a = await asha.open(made.room, CLUB), d = await dev.open(made.room, CLUB); await a.send({ k: 'me', name: 'Asha', team: 'mi' }); await d.send({ k: 'me', name: 'Devendra', team: 'mi' });
    o.long = (await d.send({ k: 'say', room: 'pavilion', text: 'y'.repeat(9000) })).how; o.odd = (await Promise.all([null, 7, 'x', [], {}, { k: 7 }, { k: '__proto__' }, { k: 'say' }, { k: 'say', room: 'constructor', text: 'x' }, { k: 'bid', auction: '__proto__' }, { k: 'vote', id: {}, room: [] }].map(b => dev.raw(made.room, d.tab, b)))).map(x => x.how).every(h => h === 'no' || h === 'error');
    const burst = await Promise.all(Array.from({ length: 30 }, (_, i) => dev.raw(made.room, d.tab, { k: 'say', room: 'pavilion', text: `b${i}` }))); o.burst = burst.filter(x => x.how === 'ok').length <= 12 && burst.some(x => x.how === 'slow');
    const stranger = await friend('Stranger'); o.stranger = [(await stranger.raw(made.room, id(), { k: 'say', room: 'pavilion', text: 'hi' })).how, (await stranger.db.from('events').select('seq').eq('room', made.room)).data.length, (await stranger.db.rpc('add_events', { in_room: made.room, person: stranger.me, from_tab: id(), action: id(), at_seq: 1, what: [], hidden: null, as_host: false, address: '' })).error !== null, (await stranger.db.rpc('act_view', { in_room: made.room, person: await dev.me(), action: id(), after: 0 })).error !== null];
    await S.sql('delete from auth.users where id = $1', [d.me]); const late = await asha.open(made.room, CLUB, { fresh: true }), body = JSON.stringify(await S.sql('select body from public.events where room = $1', [made.room]));
    o.deleted = [/Devendra/.test(body), late.s.members[d.me]?.name, late.s.rooms.pavilion.length > 0, late.info.people.length]; o.notes = (await S.sql('select count(*)::int n from public.tries where net is null'))[0].n; return o;
  },
  /* ---------- calls on real matches: sealed until they close, and no match is played twice ---------- */
  async sealed() {
    const [asha, dev, mina] = await friends('Asha Dev Mina'), made = await asha.create('club'), o = {}, HOUR = 36e5; await dev.join(made.invite); await mina.join(made.invite); const [a, d, m] = await Promise.all([asha, dev, mina].map(f => f.open(made.room, CLUB)));
    for (const [w, name] of [[a, 'Asha'], [d, 'Dev'], [m, 'Mina']]) await w.send({ k: 'me', name, team: 'mi' });
    const starts = Date.now() + HOUR, id1 = matchId(['csk', 'mi'], starts), names = Array.from({ length: 11 }, (_, i) => `Secret Player ${i}`), mark = /Secret Player|"score"/;
    o.first = (await d.send({ k: 'tip', match: id1, win: 'mi' })).why; await a.send({ k: 'match', teams: ['csk', 'mi'], starts }); await till(() => d.s.matches[id1] && m.s.matches[id1]);
    o.called = [(await d.send({ k: 'tip', match: id1, toss: 'mi', win: 'csk', score: 173, xi: { team: 'csk', names } })).how, (await m.send({ k: 'tip', match: id1, win: 'mi' })).how, (await d.send({ k: 'tip', match: id1, toss: 'csk' })).how, (await d.send({ k: 'tip', match: id1, win: 'rcb' })).how, (await d.send({ k: 'tip', match: id1, score: 'x' })).how]; await till(() => Object.keys(a.s.called[id1] ?? {}).length === 2);
    // Every way to look: the club's list, the table of calls, the function that reads it, what went over the live line, what a page has. For a friend and for the captain
    const peek = async f => { const all = await Promise.all([f.db.from('events').select('*').eq('room', made.room), f.db.from('calls').select('*').eq('room', made.room), f.db.from('secrets').select('*')]), rpc = await f.db.rpc('calls_of', { in_room: made.room, in_match: id1 }); return [mark.test(JSON.stringify(all.map(x => x.data))), all[1].data.length, rpc.error !== null]; };
    o.peek = [await peek(mina), await peek(asha), await peek(dev)]; o.live = mark.test(JSON.stringify(await S.sql('select payload from realtime.messages'))); o.pages = mark.test(JSON.stringify([a.s, m.s]));
    o.write = [(await mina.db.from('calls').insert({ room: made.room, match: id1, who: m.me, body: {} })).error !== null, (await m.send({ k: 'calls', match: id1, parts: ['win'], tips: {} })).how, (await m.send({ k: 'called', match: id1 })).how];
    o.early = (await a.send({ k: 'reveal', match: id1 })).how;
    // Somebody has called it: it stays, whoever asks
    o.stays = [(await d.send({ k: 'match-off', match: id1 })).why, (await a.send({ k: 'match', teams: ['mi', 'csk'], starts: starts + 24 * HOUR })).why];
    // 30 minutes before the first ball: toss and eleven are closed and published, winner and total are not
    S.clock[made.room] = 0.5 * HOUR; o.half = [(await d.send({ k: 'tip', match: id1, toss: 'mi' })).why, (await d.send({ k: 'tip', match: id1, score: 180, toss: 'mi' })).how, ...(await Promise.all([a, m].map(w => w.send({ k: 'reveal', match: id1 })))).map(x => x.how).sort(), (await d.send({ k: 'reveal', match: id1 })).how];
    await till(() => a.s.opened[id1]); const mine = (w, who) => Object.fromEntries(Object.entries(w.s.tips[id1]?.[who] ?? {}).map(([k, l]) => [k, l.at(-1).v])); o.tossOpen = [mine(a, d.me).toss, mine(a, d.me).xi?.names.length, Object.keys(mine(a, d.me)).length, Object.keys(mine(a, m.me)).length, a.s.opened[id1], /"score"/.test(JSON.stringify((await mina.db.from('events').select('body').eq('room', made.room)).data)), (await dev.db.from('calls').select('*').eq('room', made.room)).data.length];
    // The first ball: the rest, once, and nothing is left behind. A match that has started is neither taken off nor added again
    S.clock[made.room] = HOUR + 1000; o.open = [(await d.send({ k: 'tip', match: id1, win: 'mi' })).why, (await m.send({ k: 'reveal', match: id1 })).how, (await m.send({ k: 'reveal', match: id1 })).how]; await till(() => a.s.opened[id1]?.length === 4); o.all = [mine(a, d.me).win, mine(a, d.me).score, mine(a, m.me).win, callOf(a.s, a.s.matches[id1], d.me, 'score'), (await S.sql('select count(*)::int n from public.calls where room = $1', [made.room]))[0].n];
    o.played = [(await a.send({ k: 'match-off', match: id1 })).how, (await a.send({ k: 'match', teams: ['mi', 'csk'], starts })).how];
    // A match nobody has called may go and come back with the right time, but not once it has started
    const later = Date.now() + 5 * HOUR, id2 = matchId(['gt', 'rr'], later), list = b => d.send({ k: 'match', teams: ['gt', 'rr'], ...b }); o.free = [(await list({ starts: later })).how, (await d.send({ k: 'match-off', match: id2 })).how, (await list({ starts: later })).how]; S.clock[made.room] = 5 * HOUR + 1000; o.gone = [(await d.send({ k: 'match-off', match: id2 })).why, (await a.send({ k: 'match-off', match: id2 })).how]; S.clock[made.room] = 0; o.past = (await d.send({ k: 'match', teams: ['gt', 'rr'], starts: Date.now() - 60000 })).why;
    // Wrong time, and somebody has called it: the captain takes it off, the calls go with it, and it comes back earlier but never later, nor under the next day's name
    const slip = Date.now() + 9 * HOUR, id4 = matchId(['dc', 'pbks'], slip), again4 = (s, w = a) => w.send({ k: 'match', teams: ['dc', 'pbks'], starts: s }); await d.send({ k: 'match', teams: ['dc', 'pbks'], starts: slip }); await m.send({ k: 'tip', match: id4, win: 'dc' });
    o.slip = [(await d.send({ k: 'match-off', match: id4 })).why, (await a.send({ k: 'match-off', match: id4 })).how, (await S.sql('select count(*)::int n from public.calls where match = $1', [id4]))[0].n, (await again4(slip + HOUR)).why, (await again4(slip + 20 * HOUR)).how, (await again4(slip - HOUR)).how, (await a.send({ k: 'match-off', match: matchId(['dc', 'pbks'], slip - HOUR) })).how, (await again4(slip + HOUR, d)).how]; const id5 = matchId(['dc', 'pbks'], slip + HOUR); await m.send({ k: 'tip', match: id5, win: 'dc' }); S.clock[made.room] = 9.5 * HOUR; o.slip.push((await a.send({ k: 'match-off', match: id5 })).why); S.clock[made.room] = 0;
    const played = Date.now() + 2 * HOUR, id6 = matchId(['gt', 'pbks'], played); await d.send({ k: 'match', teams: ['gt', 'pbks'], starts: played }); await m.send({ k: 'tip', match: id6, win: 'gt' }); await a.send({ k: 'match-off', match: id6 }); S.clock[made.room] = 5 * HOUR; o.slip.push((await d.send({ k: 'match', teams: ['pbks', 'gt'], starts: played + 4 * HOUR })).why); S.clock[made.room] = 0; o.odd = (await d.send({ k: 'match', teams: [{ toString: 1 }, 'gt'], starts: played })).why;
    // One member fills their share of the list: the others go on
    await S.sql(`insert into public.events (room, seq, who, request, body, at) select $1, r.last_seq + n, $2, gen_random_uuid(), jsonb_build_object('k', 'match', 'teams', '["lsg", "rcb"]'::jsonb, 'starts', $3::bigint + n::bigint * 172800000), now() - interval '1 hour' from public.rooms r, generate_series(1, 100) n where r.id = $1`, [made.room, m.me, Date.now()]); await S.sql('update public.rooms set last_seq = last_seq + 100 where id = $1', [made.room]); await Promise.all([a, d, m].map(w => w.room.sync())); await nap(300);
    o.share = [(await m.send({ k: 'match', teams: ['rr', 'csk'], starts: Date.now() + HOUR })).why, (await d.send({ k: 'match', teams: ['rr', 'csk'], starts: Date.now() + HOUR })).how];
    // Ten full elevens in long letters open together, and somebody who left and may come back. A refresh still shows me my own call
    const big = Date.now() + 2 * HOUR, id3 = matchId(['kkr', 'srh'], big), crowd = await friends('F1 F2 F3 F4 F5 F6 F7'), extra = await friend('Goes'); await a.send({ k: 'match', teams: ['kkr', 'srh'], starts: big }); await extra.join(made.invite); const x = await extra.open(made.room, CLUB); await x.send({ k: 'me', name: 'Goes', team: 'mi' }); await x.send({ k: 'tip', match: id3, win: 'kkr' }); await extra.call('leave_room', { from_room: made.room });
    const xi = i => ({ team: 'kkr', names: Array.from({ length: 11 }, (_, k) => `${'\u0c28'.repeat(13)}${i}${String.fromCharCode(97 + k)}`) }), ws = [a, d, m, ...await Promise.all(crowd.map(async (f, i) => { await f.join(made.invite); const w = await f.open(made.room, CLUB); await w.send({ k: 'me', name: `F${i}`, team: 'mi' }); return w; }))];
    o.big = (await Promise.all(ws.map((w, i) => w.send({ k: 'tip', match: id3, xi: xi(i), win: 'srh', toss: 'srh', score: 187 })))).every(r => r.how === 'ok'); const again = (await dev.db.from('calls').select('match, body').eq('room', made.room)).data; o.own = again.length === 1 && withMine(d.s, d.me, { [id3]: again[0].body }).tips[id3][d.me].win[0].v; o.tooBig = (await d.send({ k: 'tip', match: id3, xi: { team: 'kkr', names: Array.from({ length: 11 }, (_, k) => `${'\u0c28'.repeat(30)}${k}`) } })).how;
    S.clock[made.room] = 2 * HOUR + 1000; o.bigOpen = [(await a.send({ k: 'reveal', match: id3 })).how, await till(() => Object.keys(d.s.tips[id3] ?? {}).length === 11), Object.values(d.s.tips[id3]).filter(t => t.xi?.[0].v.names.length === 11).length, d.s.opened[id3]?.length]; return o;
  },
  /* ---------- a very long party ends as it should ---------- */
  async long() {
    const [asha, dev, mina] = await friends('Asha Dev Mina'), made = await asha.create('party'), o = {}; await dev.join(made.invite); const h = await asha.open(made.room, HALL), g = await dev.open(made.room, HALL); await h.send({ k: 'room', name: 'Long hall', purse: 40000, lock: 0, source: 'manual' }); await h.send({ k: 'me', name: 'Asha', team: 'mi' }); await g.send({ k: 'me', name: 'Dev', team: 'csk' });
    /** The list as it is after that many entries: real ones, written by both, a day ago. */
    const fill = async to => { await S.sql(`insert into public.events (room, seq, who, request, at, body) select $1, n, case n % 2 when 0 then $2 else $3 end::uuid, gen_random_uuid(), now() - interval '1 day', jsonb_build_object('k', 'say', 'text', 'filler ' || n) from generate_series((select last_seq + 1 from public.rooms where id = $1), $4::int) n`, [made.room, h.me, g.me, to]); await S.sql('update public.rooms set last_seq = $2, bytes = (select sum(octet_length(body::text)) from public.events where room = $1) where id = $1', [made.room, to]); await Promise.all([h, g].map(w => w.room.sync())); await till(() => h.seq === to && g.seq === to, 40000); };
    let n = 0; const lot = () => h.send({ k: 'lot', player: { name: `Player ${++n}`, role: 'bat' }, base: 100 }), sale = async () => [(await lot()).how, (await g.send({ k: 'tip', tip: { sold: true, team: 'csk', price: 200 } })).how, (await h.send({ k: 'bid', team: 'csk', amount: 150 })).how, (await h.send({ k: 'sold', team: 'csk', amount: 200 })).how];
    await fill(6100); o.past6000 = [await sale(), (await g.send({ k: 'say', text: 'still talking' })).how];
    await fill(hall.LIMIT.events - hall.LIMIT.desk - 1); const t = Date.now(), late = await dev.open(made.room, HALL, { fresh: true }); o.opens = [late.seq === hall.LIMIT.events - hall.LIMIT.desk - 1, Date.now() - t < 30000]; late.room.close(); g.room.here(); await till(() => g.states.at(-1) === 'live' && g.info.mine);
    o.lastWord = [(await g.send({ k: 'say', text: 'last' })).how, (await g.send({ k: 'say', text: 'too much' })).why?.slice(0, 18), (await h.send({ k: 'say', text: 'me too' })).how]; await mina.join(made.invite); const m = await mina.open(made.room, HALL); o.newcomer = (await m.send({ k: 'me', name: 'Mina', team: 'mi' })).how; const four = await sale(); o.deskGoesOn = [four[0], four[1], four[2], four[3], (await h.send({ k: 'fix', n: 2, team: 'csk', amount: 210 })).how];
    // At the very last place: the player on the stage is sold, taken back or left, the day ends, and nothing new starts
    await fill(hall.LIMIT.events - 1); o.edge = [(await lot()).how, (await h.send({ k: 'bid', team: 'mi', amount: 300 })).how, (await h.send({ k: 'sold', team: 'mi', amount: 300 })).how, (await lot()).how, (await h.send({ k: 'end', on: true })).how, (await h.send({ k: 'end', on: false })).how]; await till(() => g.s.ended); o.ended = [h.s.ended, g.s.ended, g.s.lots.length, JSON.stringify(viewed(h)) === JSON.stringify(viewed(g)), left(g.s, 'mi')];
    // Full of words before it is full of entries, and a host who has done a day's work: the desk has space and a day of its own
    const two = await asha.create('party'); await dev.join(two.invite); const h2 = await asha.open(two.room, HALL), g2 = await dev.open(two.room, HALL); await h2.send({ k: 'room', name: 'Loud hall', purse: 0, lock: 0, source: 'manual' }); await h2.send({ k: 'me', name: 'Asha', team: 'mi' }); await g2.send({ k: 'me', name: 'Dev', team: 'csk' });
    const heavy = b => S.sql('update public.rooms set bytes = $2 where id = $1', [two.room, b]), stage = () => h2.send({ k: 'lot', player: { name: `Loud ${++n}`, role: 'bat' }, base: 100 }); await heavy(5000000); o.words = [(await g2.send({ k: 'say', text: 'more' })).how, (await stage()).how, (await h2.send({ k: 'sold', team: 'mi', amount: 100 })).how, (await stage()).how]; await heavy(6000000); o.brim = [(await h2.send({ k: 'bid', team: 'mi', amount: 200 })).how, (await h2.send({ k: 'sold', team: 'mi', amount: 200 })).how, (await stage()).how, (await h2.send({ k: 'end', on: true })).how, (await h2.send({ k: 'end', on: false })).how];
    await heavy(1000); await S.sql(`update private.days set entries = 3000 where who = any($1::uuid[])`, [[h2.me, g2.me]]); await h2.send({ k: 'end', on: false }); o.day = [(await g2.send({ k: 'say', text: 'x' })).how, (await h2.send({ k: 'say', text: 'x' })).how, (await stage()).how, (await h2.send({ k: 'cancel' })).how]; [h, g, m, h2, g2].forEach(w => w.room.close()); return o;
  },
  /* ---------- links, a captain who is gone, one network, many at once ---------- */
  async seats() {
    const o = {}, owner = await friend('Owner'), made = await owner.create('club'), uses = async () => (await S.sql('select uses_left n from public.invites where room = $1 and cancelled_at is null', [made.room]))[0].n; await owner.me();
    for (const f of await friends('G1 G2 G3 G4 G5 G6 G7 G8 G9 G10 G11 G12')) { const got = await f.join(made.invite); (o.guests ??= []).push(got.seat ?? got.say); await f.call('leave_room', { from_room: made.room }); } o.kept = await uses();
    const ten = await friends('H1 H2 H3 H4 H5 H6 H7 H8 H9 H10'); o.ten = (await Promise.all(ten.map(f => f.join(made.invite)))).map(x => ('seat' in x ? 'in' : 'full')).sort(); o.none = await uses(); for (let i = 0; i < 3; i++) { const f = ten.find((_, k) => k === i); await f.call('leave_room', { from_room: made.room }).catch(() => {}); await f.join(made.invite); } o.loop = await uses() <= 0; o.people = (await S.sql('select count(*)::int n from public.members where room = $1 and seat is not null', [made.room]))[0].n;
    const party = await owner.create('party'), pal = ten[0], oid = await owner.me(); await pal.join(party.invite);
    // The captain is gone: after six days nobody takes over, after more than seven anybody can
    const club = await owner.create('club'); await pal.join(club.invite); const away = async d => { await S.sql(`update public.members set seen = now() - $3 * interval '1 day' where room = $1 and who = $2`, [club.room, oid, d]); return (await pal.call('pass_host', { in_room: club.room, person: await pal.me() })).ok === true; }; o.captain = [await away(6), await away(7.1)];
    // One network has written its share for the day: words stop there, not elsewhere, and a host finishes
    const w = await owner.open(party.room, HALL), v = await pal.open(party.room, HALL); await w.send({ k: 'room', name: 'Net', purse: 0, lock: 0, source: 'manual' }); await w.send({ k: 'me', name: 'Owner', team: 'mi' }); await v.send({ k: 'me', name: 'Pal', team: 'mi' }); const spend = async (f, bytes) => S.sql(`update private.pace set n = $2 where what = 'bytes' and whose = private.net_of($1)`, [f.address, bytes]); o.counted = (await S.sql(`select n from private.pace where what = 'bytes' and whose = private.net_of($1)`, [owner.address]))[0].n > 100;
    await spend(owner, 29999990); o.network = [(await w.send({ k: 'say', text: 'one more' })).how, (await v.send({ k: 'say', text: 'fine here' })).how, (await w.send({ k: 'lot', player: { name: 'Net One', role: 'bat' }, base: 100 })).how, (await w.send({ k: 'unsold' })).how, (await w.send({ k: 'end', on: true })).how]; return o;
  },
  async rush() {
    const crowd = await friends(Array.from({ length: 20 }, (_, i) => `R${i}`).join(' ')), made = await crowd[0].create('party'); await Promise.all(crowd.slice(1).map(f => f.join(made.invite))); const ws = await Promise.all(crowd.map(f => f.open(made.room, HALL))); await ws[0].send({ k: 'room', name: 'Rush', purse: 0, lock: 0, source: 'manual' }); await Promise.all(ws.map((w, i) => w.send({ k: 'me', name: `R${i}`, team: 'mi' }))); await nap(1000);
    const took = await Promise.all(ws.map(async (w, i) => { const t = Date.now(), got = await w.send({ k: 'say', text: `all at once ${i}` }); return [got.how, Date.now() - t]; })); await till(() => ws.every(w => w.s.chat.length === 20)); return { ok: took.every(([h]) => h === 'ok'), slowest: Math.max(...took.map(x => x[1])), once: ws.every(w => w.s.chat.length === 20 && w.twice === 0) };
  },
  /* ---------- what the independent review found ---------- */
  async review() {
    const [asha, dev, mina, zoya] = await friends('Asha Dev Mina Zoya'), o = {}, party = await asha.create('party'), h = await asha.open(party.room, HALL), P = { name: 'R One', role: 'bat' }, how = async b => (await h.send(b)).how;
    // One player, one sale, also through a correction: an old "unsold" record while they are on the stage again, and after they were sold
    await how({ k: 'room', name: 'Hall', purse: 1000, lock: 0, source: 'manual' }); await how({ k: 'me', name: 'Asha', team: 'mi' }); await how({ k: 'lot', player: P, base: 100 }); await how({ k: 'unsold' }); await how({ k: 'lot', player: P, base: 100 });
    o.resale = [await how({ k: 'fix', n: 1, team: 'mi', amount: 400 }), await how({ k: 'sold', team: 'csk', amount: 300 }), await how({ k: 'fix', n: 1, team: 'mi', amount: 400 }), await how({ k: 'fix', n: 2, team: 'csk', amount: 350 }), h.s.lots.filter(l => l.team).length, await till(() => left(h.s, 'csk') === 650), left(h.s, 'mi')];
    // A double click is one action. A wish changed and changed back on a slow line is three, and the last one counts
    const wish = single(b => h.send(b)), tip = team => wish({ k: 'tip', tip: { sold: true, team, price: 500 } }); await how({ k: 'lot', player: { name: 'B Two', role: 'bowl' }, base: 100 }); const from = h.seq; asha.faults.delay = 200;
    const twice = [tip('csk'), tip('csk')], all = await Promise.all([...twice, tip('mi'), tip('csk')]); asha.faults.delay = 0; await how({ k: 'lock' }); await till(() => h.s.tips[3]); o.wishes = [twice[0] === twice[1], new Set(all.map(x => x.seq)).size, h.s.tips[3]?.[h.me]?.team]; await how({ k: 'cancel' });
    // Handing over again and again: nobody hears about what is so already, and there is a limit
    await dev.join(party.invite); const heard = async () => (await S.sql(`select count(*)::int n from realtime.messages where topic = 'room:' || (select topic from public.rooms where id = $1)`, [party.room]))[0].n, before = await heard(), pass = who => asha.call('pass_host', { in_room: party.room, person: who }), many = await Promise.all(Array.from({ length: 30 }, () => pass(h.me)));
    o.pass = [many.filter(x => x.ok).length, many.filter(x => x.why === 'slow').length, await heard() - before];
    // Cheers: a limit, and no row for each
    const loud = await Promise.all(Array.from({ length: 30 }, () => dev.call('cheer', { in_room: party.room, what: '🔥' }))), ok = loud.filter(x => x.ok).length; o.cheers = [ok >= 10 && ok <= 20, loud.length - ok === loud.filter(x => x.why === 'slow').length, (await S.sql(`select count(*)::int n from public.tries where what = 'cheer'`))[0].n];
    // Somebody with a seat who has not said who they are is on the list of seats, so the host can remove them. Afterwards everybody knows who was removed
    const d = await dev.me(); await till(() => seated(h).includes(d)); o.unseen = [seated(h).includes(d), !!h.s.people[d], !!(await asha.call('remove_member', { from_room: party.room, person: d })).ok, await till(() => h.info.banned.includes(d))];
    // The captain leaves: the one who has been here longest follows, not the one on the lowest seat, and the old link is dead
    const club = await asha.create('club'); await dev.join(club.invite); await mina.join(club.invite); await dev.call('leave_room', { from_room: club.room }); await nap(20); const seat = (await zoya.join(club.invite)).seat, m = await mina.open(club.room, CLUB), late = await friend('Late');
    await asha.call('leave_room', { from_room: club.room }); o.heir = [seat, await till(() => m.info.host === m.me), (await late.join(club.invite)).say?.slice(0, 19)];
    // Entries that are strange inside
    const text = async t => (await m.send({ k: 'say', room: 'pavilion', text: t })).how; await m.send({ k: 'me', name: 'Mina', nick: 'Mina of Block C', team: 'mi' });
    o.strange = [(await m.send({ k: 'me', name: 'Mina', team: 'mi', junk: 'x'.repeat(3000) })).how, await text('nothing\u0000here'), await text('half \ud83d'), await text('a \\u0000 stays, and \\ too 🔥')]; await till(() => m.s.rooms.pavilion?.length === 3); o.texts = m.s.rooms.pavilion?.map(x => x.text);
    o.long = (await S.sql(`select public.add_events($1, $2, gen_random_uuid(), gen_random_uuid(), (select last_seq + 1 from public.rooms where id = $1), jsonb_build_array(jsonb_build_object('k', 'say', 'text', repeat('x', 3960))), null, true, '') ->> 'how' how`, [club.room, m.me]))[0].how;
    await S.sql('delete from auth.users where id = $1', [m.me]); o.nick = /Block C/.test(JSON.stringify(await S.sql('select body from public.events where room = $1', [club.room]))); return o;
  },
};
const only = process.argv[4]?.split(','); let failed;
// All scenes at the same time, and after them the one that is timed: twenty people and the server share this one process with everything else in it
const scene = async ([k, f]) => { const t = Date.now(); try { out[k] = await f(); } catch (e) { out[k] = { error: String(e?.stack ?? e) }; } out[k].ms = Date.now() - t; }, mine = Object.entries(SCENES).filter(([k]) => !only || only.includes(k));
try { await Promise.all(mine.filter(([k]) => k !== 'rush').map(scene)); await Promise.all(mine.filter(([k]) => k === 'rush').map(scene)); } catch (e) { failed = e; }
await Promise.race([S.stop(), nap(5000)]); fs.rmSync(process.argv[3], { recursive: true, force: true, maxRetries: 5 }); console.log(JSON.stringify({ ...out, loud, failed: failed && String(failed) }, null, process.argv[4] ? 1 : 0)); process.exit();
