/* Milestone tests on a real Supabase TEST project: 50 people want one seat at the same moment, limits, private channels, coming back after a lost
   connection and a second window. Run by the project's owner, on their own computer:
     node --env-file=.env.race scripts/seat_race.mjs <project ref>
   .env.race (Git ignores it) holds SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY. The secret key stays on that computer and is never printed.
   Nothing is switched off for this: guest sign-in, Turnstile and all limits stay as they are. The secret key makes 51 test accounts and a one-time sign-in for
   each. Signing in is limited to 30 at once and then 6 a minute, so getting ready takes about four minutes. Every sign-in is tried out, and then the race waits
   for Enter. The sign-ins last an hour, are kept in memory only and never written to a file. The accounts and rooms are deleted at the end.
   With the word "rooms" at the end it runs the shorter test instead: 12 accounts, no waiting for the sign-in limit, and clubs, invitations, an Auction Adda
   room, a match, a lost connection, a slow line and the clean-up. The clean-up itself runs only if SUPABASE_TIDY_KEY, the secret key named "tidy", is set too.
   Between two runs wait ten minutes: one network may try 200 times to join in that time, and a run needs about half of that. */
import { createClient } from '@supabase/supabase-js';
import { openRoom } from '../src/rooms/room.js';

const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: open, SUPABASE_SECRET_KEY: secret, SUPABASE_TIDY_KEY: broom, SEATS_ONLY } = process.env, SHORT = process.argv[3] === 'rooms', N = SHORT ? 11 : 50, run = Date.now().toString(36);
if (!url || !open || !secret) throw new Error('Set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY.');
if (secret?.startsWith('sb_publishable_')) throw new Error('SUPABASE_SECRET_KEY holds the publishable key. It needs the secret key, which starts with sb_secret_.');
if (process.argv[3] && !SHORT) throw new Error('The only word allowed after the ref is: rooms');
if (process.argv[2] !== new URL(url).hostname.split('.')[0]) throw new Error('Name the test project: its ref must be the first part of SUPABASE_URL.');
const nap = ms => new Promise(r => setTimeout(r, ms));
let stopping = false, stop; const underway = new Set(); process.on('SIGINT', () => { stopping = true; stop?.(new Error('stopped by hand')); console.log('Stopping and cleaning up. This can take a minute.'); });
async function ask(method, path, body, key = secret, token, extra) {
  for (let i = 0; ; i++) {
    if (stopping && method !== 'DELETE') throw new Error('stopped');
    const call = fetch(url + path, { method, headers: { apikey: key, 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }), ...extra }, body: body && JSON.stringify(body) }); underway.add(call); const r = await call.finally(() => underway.delete(call)), text = await r.text();
    if (r.ok) return text ? JSON.parse(text) : null;
    if (r.status !== 429 || i > 40) throw new Error(`${method} ${path.split('?')[0]}: ${r.status} ${text.slice(0, 200)}`);
    await nap((Number(r.headers.get('retry-after')) || 10) * 1000);          // the limit is respected, not raised
  }
}
const rpc = (token, name, body, extra) => ask('POST', `/rest/v1/rpc/${name}`, body, open, token, extra), people = [], rooms = [], used = [], pictures = [];
let failed = false; const say = (what, right, more = '') => { failed ||= !right; console.log(`${right ? 'PASS' : 'FAIL'}  ${what}${more && `: ${more}`}`); };
const tidyUp = async () => {
  while (underway.size) { await Promise.allSettled([...underway]); await nap(200); }      // an account being made at this moment is deleted too
  for (const db of used) await db.removeAllChannels().catch(() => {});
  const left = [], gone = async (path, what) => { for (let i = 0; ; i++) try { return await ask('DELETE', path); } catch { if (i > 2) return left.push(what); await nap(1000); } };
  for (const f of pictures) await gone(`/storage/v1/object/rooms/${f}`, `picture ${f}`); for (const r of rooms) await gone(`/rest/v1/rooms?id=eq.${r}`, `room ${r}`); for (const p of people) await gone(`/auth/v1/admin/users/${p.id}`, `account ${p.id}`);
  console.log(left.length ? `Delete these by hand: ${left.join(', ')}` : `Cleaned up: ${people.length} test accounts and their rooms.`);
};
console.log(`Test accounts of this run are called race-${run}-…@example.com. Stopping with Ctrl+C deletes them too.`);
const until = async (f, tries = 150) => { for (let i = 0; i < tries && !stopping; i++) { if (f()) return true; await nap(200); } return false; };
const refused = call => call.then(() => false, e => /: 40[13] /.test(e.message));
/* ---------- used by both tests ---------- */
async function locks() {
  say('a guest sign-in without the Turnstile check is refused', await ask('POST', '/auth/v1/signup', {}, open).then(x => { if (x.user) people.push({ id: x.user.id }); return false; }, e => /captcha/i.test(e.message)));
  // As long as no secret key named "tidy" exists, the function lets nobody in and answers NO_KEYS_CONFIGURED
  say('the clean-up refuses every key but its own', (await Promise.all([open, secret].map(k => ask('POST', '/functions/v1/tidy', {}, k).then(() => false, e => /: 40[13] |NO_KEYS_CONFIGURED/.test(e.message))))).every(Boolean));
}
const start = (person, wire) => { const db = createClient(url, open, { auth: { persistSession: false, autoRefreshToken: false }, accessToken: async () => person.token, ...(wire && { global: { fetch: wire } }) }); used.push(db); return db; };
/** Stands in for the server function that will judge each action: it adds the entry with the secret key, for whatever number comes next. */
const post = (room, person) => { let n = 1; return async (request, body, tab) => { for (;;) { const x = await ask('POST', '/rest/v1/rpc/add_event', { in_room: room, person: person.id, from_tab: tab, action: request, at_seq: n, what: body }); if (x.how !== 'late') return x; n = x.seq + 1; } }; };
/** A browser window of this person in this room. line: how each request travels. */
const window_ = (room, person, line) => { const w = { list: [] }, send = post(room, person); w.db = start(person, line && ((...a) => line(() => fetch(...a)))); w.room = openRoom(w.db, room, { entry: e => w.list.push(e.seq), state: s => { w.state = s; } }, { me: person.id, post: line ? (...a) => line(() => send(...a)) : send }); return w; };

/** The browser's own code on the real server: live entries, a lost connection, a second window, an outsider. */
async function live(room, host, friend, outsider) {
  const one = window_(room, host), two = window_(room, friend); say('both players are connected to the private channel', await until(() => one.state === 'live' && two.state === 'live'), `${one.state}, ${two.state}`);
  const sent = performance.now(); await one.room.send({ k: 'test' }); const quick = await until(() => two.list.length === 1); say('an entry arrives live', quick && performance.now() - sent < 4000, `${Math.round(performance.now() - sent)} ms`);
  two.db.realtime.disconnect(); for (let i = 0; i < 5; i++) await one.room.send({ k: 'while away' }); two.db.realtime.connect();
  say('after a lost connection nothing is missing or double', await until(() => two.list.join() === '1,2,3,4,5,6'), two.list.join(' '));
  const again = window_(room, host); say('a second window takes over and the first one stops', await until(() => again.state === 'live' && one.state === 'elsewhere') && (await one.room.send({ k: 'no' })).how === 'elsewhere', `${one.state}, ${again.state}`);
  const stranger = start(outsider), topic = (await rpc(host.token, 'enter_room', { in_room: room, this_tab: crypto.randomUUID() })).topic, heard = [];
  const hears = type => new Promise(ok => { stranger.channel(`room:${topic}`, { config: { private: type } }).on('broadcast', { event: '*' }, m => heard.push(m)).subscribe(s => ok(s)); setTimeout(() => ok('no answer'), 10000); });
  const priv = await hears(true); await stranger.removeAllChannels(); const pub = await hears(false); await again.room.send({ k: 'secret' }); await nap(2000);
  say('an outsider can neither join the channel nor hear it', priv === 'CHANNEL_ERROR' && pub !== 'no answer' && !heard.length, `private ${priv}, public ${pub}`); if (pub === 'SUBSCRIBED') say('"Allow public access to channels" is off', false);
  [one, two, again].forEach(w => w.room.close());
}

/* ---------- the shorter test ---------- */
async function short(host, guests) {
  const make = async (who, kind) => { const x = await rpc(who.token, 'create_room', { what_kind: kind, my_name: 'Host' }); if (x.room) rooms.push(x.room); return x; };
  const join = (who, invitation) => rpc(who.token, 'join_room', { invitation, my_name: 'Guest' }), look = (who, room) => rpc(who.token, 'enter_room', { in_room: room, this_tab: crypto.randomUUID() });
  const seats = async (who, room) => ((await ask('GET', `/rest/v1/members?room=eq.${room}&seat=not.is.null&select=seat`, null, open, who.token)) ?? []).map(x => x.seat).sort((a, b) => a - b).join();
  const nine = guests.slice(0, 9), [late, outsider] = guests.slice(9), all = '0,1,2,3,4,5,6,7,8,9';

  const club = await make(host, 'club'), got = await Promise.all(nine.map(g => join(g, club.invite)));
  say('club: a host and nine friends get ten different seats', got.every(x => x.seat > 0) && await seats(host, club.room) === all && await seats(nine[8], club.room) === all, await seats(host, club.room));
  say('club: the eleventh person is told it is full', (await join(late, club.invite)).why === 'full');
  say('club: joining again gives the same seat', (await join(nine[3], club.invite)).seat === got[3].seat && await seats(host, club.room) === all);
  say('club: an outsider sees nobody in it', await seats(outsider, club.room) === '' && (await look(outsider, club.room)).why === 'no');
  say('club: only the host can remove somebody or change the invitation', (await rpc(nine[1].token, 'remove_member', { from_room: club.room, person: nine[2].id })).why === 'no' && (await rpc(nine[1].token, 'change_invite', { to_room: club.room })).why === 'no');
  const out = await rpc(host.token, 'remove_member', { from_room: club.room, person: nine[0].id });
  say('club: a removed person is out, cannot come back, and the old invitation has ended', out.ok === true && (await look(nine[0], club.room)).why === 'no' && await seats(nine[0], club.room) === '' && (await join(nine[0], club.invite)).why === 'removed' && (await join(late, club.invite)).why === 'gone');
  const next = await rpc(host.token, 'change_invite', { to_room: club.room }); say('club: a new invitation works for somebody else, not for the removed person', (await join(nine[0], next.invite)).why === 'removed' && (await join(late, next.invite)).seat === got[0].seat);
  await rpc(host.token, 'leave_room', { from_room: club.room }); const heir = (await look(nine[1], club.room)).host; say('club: when the host leaves, a member becomes host', !!heir && heir !== host.id && [...nine.slice(1), late].some(p => p.id === heir));

  const match = await make(host, 'match'), second = await rpc(host.token, 'change_invite', { to_room: match.room }), first = await join(nine[0], match.invite);
  await rpc(host.token, 'change_invite', { to_room: match.room, cancel_only: true }); const cancelled = await join(nine[0], second.invite), wrong = await join(nine[0], '0'.repeat(32));
  say('invitations: replaced, cancelled and made-up links are all refused', [first, cancelled, wrong].every(x => x.why === 'gone'), [first, cancelled, wrong].map(x => x.why ?? 'let in').join(', '));
  const third = await rpc(host.token, 'change_invite', { to_room: match.room }); say('match: a friend joins with the new link', (await join(nine[0], third.invite)).seat === 1 && await seats(host, match.room) === '0,1');

  const party = await make(host, 'party'), four = [host, ...nine.slice(0, 3)]; await Promise.all(four.slice(1).map(g => join(g, party.invite)));
  for (const p of four) { p.tab = crypto.randomUUID(); const { turn } = await rpc(p.token, 'enter_room', { in_room: party.room, this_tab: p.tab }); await rpc(p.token, 'enter_room', { in_room: party.room, this_tab: p.tab, after: turn }); }
  const act = (p, body) => post(party.room, p)(crypto.randomUUID(), body, p.tab), bids = (await Promise.all(four.flatMap(p => [1, 2, 3].map(n => act(p, { k: 'bid', n }))))).map(x => x.seq).sort((a, b) => a - b);
  say('auction room: twelve bids at the same moment get twelve numbers, none lost and none double', await seats(host, party.room) === '0,1,2,3' && bids.join() === Array.from({ length: 12 }, (_, i) => i + 1).join(), bids.join(' '));
  const same = crypto.randomUUID(), one = await post(party.room, host)(same, { k: 'bid' }, host.tab), twice = await post(party.room, host)(same, { k: 'bid' }, host.tab); say('auction room: the same bid sent twice counts once', one.how === 'ok' && twice.how === 'again' && twice.seq === one.seq);
  const add = (p, at_seq, hidden = null) => ask('POST', '/rest/v1/rpc/add_event', { in_room: party.room, person: p.id, from_tab: p.tab ?? crypto.randomUUID(), action: crypto.randomUUID(), at_seq, what: { k: 'bid' }, hidden });
  say('auction room: a late bid and a bid from outside are refused', (await add(four[1], one.seq)).how === 'late' && (await add(outsider, one.seq + 1)).how === 'no');
  say('auction room: what is sealed cannot be read by the people in it', (await add(four[2], one.seq + 1, { price: 'sealed' })).how === 'ok' && await refused(ask('GET', '/rest/v1/secrets?select=body', null, open, host.token)));
  await locks();

  // The delay and the lost answers are made on this computer; the server and the browser's code are the real ones.
  let n = 0; const bad = async f => { await nap(200 + Math.random() * 800); const x = await f(); await nap(200 + Math.random() * 800); if (++n % 4 === 0) throw new TypeError('the answer was lost'); return x; };
  const a = window_(match.room, host, bad), b = window_(match.room, nine[0], bad), want = Array.from({ length: 12 }, (_, i) => i + 1).join();
  const sent = Promise.all([a, b].flatMap(w => [1, 2, 3, 4, 5, 6].map(k => w.room.send({ k }))));
  say('match: on a slow line that loses every fourth answer, both windows show the same twelve entries', await until(() => a.list.join() === want && b.list.join() === want, 450) && (await sent).every(x => ['ok', 'again'].includes(x.how)), `${a.list.join(' ')} | ${b.list.join(' ')}`); [a, b].forEach(w => w.room.close());

  if (!broom) console.log('SKIP  the clean-up: set SUPABASE_TIDY_KEY to try it');
  else {
    const old = await make(host, 'party'), file = `${old.room}/test.jpg`; pictures.push(file);
    const up = await fetch(`${url}/storage/v1/object/rooms/${file}`, { method: 'POST', headers: { apikey: secret, 'Content-Type': 'image/jpeg' }, body: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]) });
    await ask('PATCH', `/rest/v1/rooms?id=eq.${old.room}`, { dies_at: new Date(Date.now() - 6e4).toISOString() }); const did = await ask('POST', '/functions/v1/tidy', {}, broom);
    const rest = await Promise.all([old.room, party.room].map(r => ask('GET', `/rest/v1/rooms?id=eq.${r}&select=id`))); say('the clean-up deletes the expired room with its picture and leaves the others', up.ok && did.rooms >= 1 && did.pictures >= 1 && !rest[0].length && rest[1].length === 1, JSON.stringify(did));
  }
  if (!SEATS_ONLY) { const fresh = await make(host, 'match'); await join(nine[0], fresh.invite); await live(fresh.room, host, nine[0], outsider); }
}

async function work() {
  for (let i = 0; i <= N; i++) {
    const email = `race-${run}-${i}@example.com`, { id } = await ask('POST', '/auth/v1/admin/users', { email, email_confirm: true }); people.push({ id });
    const link = await ask('POST', '/auth/v1/admin/generate_link', { type: 'magiclink', email });
    people[i].token = (await ask('POST', '/auth/v1/verify', { type: 'magiclink', token_hash: link.hashed_token ?? link.properties?.hashed_token }, open)).access_token;
  }
  const ready = await Promise.all(people.map(p => rpc(p.token, 'enter_room', { in_room: crypto.randomUUID(), this_tab: crypto.randomUUID() })));      // a sign-in that is not accepted ends in an error here, not in the race
  say(`${N} players and a host are signed in beforehand`, new Set(people.map(p => p.token)).size === N + 1 && ready.every(x => x.why === 'no'));
  if (process.stdin.isTTY) { console.log('Everybody is ready. Press Enter to start.'); await new Promise(ok => process.stdin.once('data', ok)); process.stdin.pause(); }
  const [host, ...guests] = people; if (SHORT) return short(host, guests);
  for (const [kind, free] of [['match', 1], ['party', 19]]) {
    const { room, invite } = await rpc(host.token, 'create_room', { what_kind: kind, my_name: 'Host' }); rooms.push(room);
    const from = performance.now(), got = await Promise.all(guests.map(g => rpc(g.token, 'join_room', { invitation: invite, my_name: 'Guest' }))), ms = Math.round(performance.now() - from), first = got.filter(x => x.seat > 0).length, full = got.filter(x => x.why === 'full').length;
    const seats = (await ask('GET', `/rest/v1/members?room=eq.${room}&seat=not.is.null&select=seat`, null, open, host.token)).map(x => x.seat).sort((a, b) => a - b);
    say(`${kind}, ${N} people, ${free} free`, first === free && full === N - free && seats.join() === Array.from({ length: free + 1 }, (_, i) => i).join(), `${first} got in, ${full} were told it is full, seats ${seats.join(' ')}, ${ms} ms`);
    if (kind === 'match') host.guest = guests[got.findIndex(x => x.seat > 0)];
  }
  // Somebody signed in who is in no room of ours, and somebody not signed in at all
  const none = guests.find(g => g !== host.guest), get = (path, token) => ask('GET', `/rest/v1/${path}`, null, open, token), act = { in_room: rooms[0], person: none.id, from_tab: crypto.randomUUID(), action: crypto.randomUUID(), at_seq: 1, what: {} };
  const seen = (await Promise.all(['rooms?select=id&id', 'members?select=who&room', 'events?select=seq&room'].map(t => get(`${t}=eq.${rooms[0]}`, none.token)))).flat().length;
  const no = await Promise.all([...['invites', 'secrets', 'tries', 'members?select=tab'].map(t => refused(get(t, host.token))), refused(ask('POST', '/rest/v1/events', { room: rooms[0], seq: 1, who: host.id, request: crypto.randomUUID(), body: {} }, open, host.token)),
    refused(rpc(none.token, 'add_event', act)), refused(rpc(none.token, 'rooms_to_delete', {})), refused(rpc(none.token, 'forget_guests', {})), refused(rpc(null, 'create_room', { what_kind: 'match', my_name: 'x' })), refused(get('rooms'))]);
  say('outsiders see no room, and no browser reads secrets, writes a table or calls server functions', seen === 0 && no.every(Boolean), `${seen} rows, ${no.filter(Boolean).length} of ${no.length} refused`);
  await locks();
  if (!SEATS_ONLY) {
    // Which address does the server count? Seen only through the secret key, and as a hash. A made-up address must not give a new one.
    const [a, b] = guests; const knock = x => rpc(a.token, 'join_room', { invitation: '0'.repeat(32), my_name: 'x' }, x); for (const x of [{}, { 'x-forwarded-for': '198.51.100.7' }, { 'x-real-ip': '198.51.100.8' }]) await knock(x); await knock({ 'cf-connecting-ip': '198.51.100.9' }).catch(() => {});      // Cloudflare may refuse the last one
    await rpc(b.token, 'join_room', { invitation: '0'.repeat(32), my_name: 'x' }); const nets = new Set((await ask('GET', `/rest/v1/tries?who=in.(${a.id},${b.id})&what=eq.join&select=net`)).map(x => x.net));
    say('one address is one network, whatever a caller claims', nets.size === 1 && !nets.has('\\x00'), `${nets.size} seen${nets.has('\\x00') ? ', but without an address' : ''}`);

    await live(rooms[0], host, host.guest, guests.find(g => g !== host.guest));
  }
}
try { await Promise.race([work(), new Promise((_, no) => { stop = no; })]); } catch (e) { failed = true; console.error(`FAIL  ${e.message}`); }
stopping = true; await tidyUp();
setTimeout(() => process.exit(failed ? 1 : 0), 200);
