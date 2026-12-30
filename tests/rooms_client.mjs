/* src/rooms with the real Supabase client on a pretend network, for test_rooms.py: what goes wrong between a browser and a server. Prints JSON. */
import { RealtimeClient } from '@supabase/realtime-js';
import { createClient } from '@supabase/supabase-js';
import { guest } from '../src/rooms/guest.js';
import { openRoom } from '../src/rooms/room.js';

const nap = ms => new Promise(r => setTimeout(r, ms)), out = {}, loud = []; process.on('unhandledRejection', e => loud.push(String(e?.message ?? e)));
const wakes = new Set(); globalThis.addEventListener = (_, f) => wakes.add(f); globalThis.removeEventListener = (_, f) => wakes.delete(f);
const nothing = { select: () => nothing, eq: () => nothing, gt: () => nothing, order: () => nothing, limit: async () => ({ data: [] }) };

/** A server for one room, and the real realtime client on a socket that answers every join. shut: how long a joined channel lives. */
function place({ shut } = {}) {
  const s = { tab: null, turn: 0, cut: false, hang: 0, asked: 0, joins: 0, sockets: [], refs: {} };
  class Socket {
    constructor() { this.readyState = 0; s.sockets.push(this); setTimeout(() => { this.readyState = 1; this.onopen?.({}); }, 5); }
    say(...m) { if (this.readyState === 1) this.onmessage?.({ data: JSON.stringify(m) }); }
    send(text) { const [join, ref, topic, event] = JSON.parse(text); if (event === 'phx_join') { s.joins++; s.refs[topic] = join; if (shut) setTimeout(() => this.say(join, null, topic, 'phx_close', {}), shut); } setTimeout(() => this.say(join, ref, topic, 'phx_reply', { status: 'ok', response: {} }), 5); }
    close() { this.readyState = 3; setTimeout(() => this.onclose?.({ code: 1000, wasClean: true }), 1); }
  }
  const rt = s.rt = new RealtimeClient('ws://x/realtime/v1', { transport: Socket, params: { apikey: 'k' }, accessToken: async () => 'token', disconnectOnEmptyChannelsAfterMs: 300 });
  s.kick = () => s.sockets.at(-1).say(s.refs['realtime:room:t'], null, 'realtime:room:t', 'phx_close', {});
  s.hear = (event, payload) => s.sockets.at(-1).say(null, null, 'realtime:room:t', 'broadcast', { type: 'broadcast', event, payload });
  s.open = (options = {}) => { const w = { states: [], people: 0 }; w.room = openRoom({ realtime: rt, channel: (...a) => rt.channel(...a), removeChannel: c => rt.removeChannel(c), from: () => nothing, rpc: async (_, a) => { s.asked++; await nap(5); if (s.cut) return { error: new Error('no line') }; if (s.hang-- > 0) return new Promise(() => {}); if (a.after !== null && a.after === s.turn && s.tab !== a.this_tab) { s.tab = a.this_tab; s.turn++; } return { data: { topic: 't', last: 0, mine: s.tab === a.this_tab, free: s.tab === null, turn: s.turn } }; } },
    'r', { state: x => w.states.push(x), members: () => w.people++ }, { me: 'me', post: async () => ({ how: 'ok' }), retry: 200, look: 100, lookLive: 400, ...options }); return w; };
  return s;
}

await Promise.all([
  (async () => {                                                                   // the answer to an action is lost, and then another window takes over: it may have counted, the one behind it has not
    const s = place(), w = s.open({ tab: 'A', post: () => new Promise(() => {}) }); await nap(200); const sent = [w.room.send({}), w.room.send({})]; await nap(20); s.tab = 'B'; s.turn++; s.hear('tab', { who: 'me', tab: 'B' }); out.maybe = await Promise.all(sent); w.room.close();
  })(),
  (async () => {                                                                   // A opens without a line, B opens later and plays, and only then A's line is back
    const s = place(); s.cut = true; const a = s.open({ tab: 'A', fresh: 100 }); await nap(150); s.cut = false; s.tab = 'B'; s.turn = 1; await nap(900); out.opened = [a.states.at(-1), s.tab]; a.room.close();
  })(),
  (async () => { const s = place(); s.hang = 1; let hang = 1; const w = s.open({ patience: 150, post: () => (hang-- > 0 ? new Promise(() => {}) : Promise.resolve({ how: 'ok' })) }), sent = w.room.send({}); await nap(1800); out.hanging = [w.states.at(-1), (await Promise.race([sent, nap(500)]))?.how]; w.room.close(); })(),
  (async () => {                                                                   // opened without a line: the wish to play and the action both survive until it is back
    const s = place(); s.cut = true; const w = s.open(), sent = w.room.send({}); await nap(60); s.cut = false; wakes.forEach(f => f()); await nap(400);
    out.offline = [w.states.includes('elsewhere'), w.states.at(-1), (await Promise.race([sent, nap(500)]))?.how]; w.room.close();
  })(),
  (async () => {                                                                   // the server closes the channel once: a new one takes its place and stays
    const s = place(), w = s.open(); await nap(250); const people = w.people; s.kick(); await nap(2200); out.closedOnce = [w.states.at(-1), s.rt.getChannels().length, s.rt.isConnected(), w.people > people];
    s.hear('tab', { who: 'me', tab: 'an earlier window' }); await nap(100); out.oldNews = [w.states.includes('elsewhere'), (await w.room.send({})).how]; w.room.close();
  })(),
  (async () => { const s = place({ shut: 20 }), w = s.open({ retry: 1000, look: 5000, lookLive: 20000 }); await nap(2500); out.closing = [s.asked, s.joins]; w.room.close(); })(),      // it closes every time, with the pauses of the real site
  (async () => {                                                                   // the sign-in has run out and cannot be renewed because the line is down
    const b = o => Buffer.from(JSON.stringify(o)).toString('base64url'), now = Date.now() / 1000 | 0, user = (id, exp) => ({ access_token: `${b({ alg: 'HS256', typ: 'JWT' })}.${b({ sub: id, exp })}.c2ln`, refresh_token: 'r'.repeat(12), expires_at: exp, expires_in: 3600, token_type: 'bearer', user: { id } });
    const store = { s: JSON.stringify(user('old', now - 3600)) }, visit = answer => createClient('http://x.local', 'k', { auth: { storageKey: 's', autoRefreshToken: false, detectSessionInUrl: false, storage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } } }, global: { fetch: async u => (String(u).includes('/token') ? answer() : new Response(JSON.stringify(user('new', now + 3600)), { headers: { 'content-type': 'application/json' } })) } });
    const first = await guest(visit(() => { throw new TypeError('fetch failed'); }), async () => 'token').catch(() => 'try again'), kept = JSON.parse(store.s).user.id;
    const db = visit(() => new Response(JSON.stringify({ code: 'refresh_token_not_found', message: 'Invalid Refresh Token' }), { status: 400, headers: { 'content-type': 'application/json' } }));
    await guest(db, async () => 'token').catch(() => {}); out.account = [first, kept, await guest(db, async () => 'token').catch(e => e.message)];       // and when it has really ended, a new one is made in the end
  })(),
]);
console.log(JSON.stringify({ ...out, loud })); process.exit();
