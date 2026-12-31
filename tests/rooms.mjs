/* Runs the rooms database on a real PostgreSQL and prints what happened as JSON, for test_rooms.py. Usage: node rooms.mjs <node_modules with embedded-postgres> <migration.sql> <new folder> <this repository> */
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const [modules, file, dir, root_] = process.argv.slice(2), script = `${root_}/scripts/seat_race.mjs`, need = createRequire(`${modules}/x.js`), pg = need('pg');
const { default: Embedded } = await import(pathToFileURL(`${modules}/embedded-postgres/dist/index.js`).href);
const port = await new Promise(ok => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => ok(p)); }); });
const server = new Embedded({ databaseDir: dir, user: 'postgres', password: 'local', port, persistent: false, initdbFlags: ['--encoding=UTF8', '--locale=C', '--no-sync'], postgresFlags: ['-c', 'max_connections=250', '-c', 'fsync=off'], onLog() {}, onError() {} });
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, uuid = () => crypto.randomUUID(), out = {};

const STUBS = `${fs.readFileSync(`${root_}/dev/stubs.sql`, 'utf8')}
  insert into auth.users (id) select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid from generate_series(1, 200) n;`;       // the parts of a Supabase project that the migration stands on, and 200 guests

const connect = async database => { const c = new pg.Client({ host: '127.0.0.1', port, user: 'postgres', password: 'local', database }); c.on('error', () => {}); await c.connect(); return c; };
/** A database of its own for each scenario, and people in it. as(n) is guest n's own connection, as the site's API would open it. */
async function scenario(name, run) {
  if (process.env.ONLY && !process.env.ONLY.split(',').includes(name)) return;                                                 // while working on one of them
  await (making = making.then(() => root.query(`create database ${name} template rooms_ready`)));
  const all = [], open = async () => { const c = await connect(name); all.push(c); return c; }, db = await open(), seen = new Map();
  const q = async (sql, args = []) => (await db.query(sql, args)).rows, one = async (sql, args) => Object.values((await q(sql, args))[0] ?? {})[0];
  const as = async (n, role = 'authenticated') => { const k = `${role}${n}`; if (!seen.has(k)) { const c = await open(); await c.query(`select set_config('request.jwt.claims', $1, false)`, [n ? JSON.stringify({ sub: id(n), role }) : '']); await c.query(`select set_config('request.headers', $1, false)`, [JSON.stringify({ 'cf-connecting-ip': `10.0.0.${n}` })]); await c.query(`set role ${role}`); let busy = Promise.resolve(); seen.set(k, (sql, args = []) => (busy = busy.then(() => c.query(sql, args)).then(x => Object.values(x.rows[0] ?? {})[0], e => `no: ${e.message}`))); } return seen.get(k); };
  const call = async (n, sql, args, role) => (await as(n, role))(sql, args);
  const join = (n, invite, name = `P${n}`) => call(n, 'select join_room($1, $2)', [invite, name]), make = (n, kind, name = `P${n}`) => call(n, 'select create_room($1, $2)', [kind, name]);
  const tab = n => id(n + 1000), inside = new Set(), enter = async (n, room, t = tab(n), take = true) => call(n, 'select enter_room($1, $2, $3)', [room, t, take ? (await call(n, 'select enter_room($1, $2)', [room, t])).turn ?? null : null]);
  const add = async (n, room, seq, body = { k: 'x' }, request = uuid(), hidden = null, t = tab(n)) => { if (t === tab(n) && !inside.has(room + n)) { inside.add(room + n); await enter(n, room); } return call(0, 'select add_event($1, $2, $3, $4, $5, $6, $7)', [room, id(n), t, request, seq, body, hidden], 'service_role'); };
  /** Every call is sent while the room is locked, and let go only when all of them wait: nobody has a head start. */
  const together = async (room, calls, wait = calls.length) => {
    const gate = await open(); await gate.query('begin'); await gate.query('select 1 from rooms where id = $1 for update', [room]);
    const answers = Promise.all(calls.map(f => f()));
    for (let i = 0, n = 0; n < wait; i++) { n = +await one(`select count(*) from pg_stat_activity where datname = $1 and wait_event_type = 'Lock'`, [name]); if (i > 600) throw new Error(`only ${n} of ${wait} were waiting`); await new Promise(r => setTimeout(r, 10)); }
    await gate.query('commit'); return answers;
  };
  const seats = async room => (await q('select seat from members where room = $1 and seat is not null order by seat', [room])).map(x => x.seat);
  try { out[name] = await run({ q, one, as, call, join, make, add, together, seats, enter, tab }); } catch (e) { throw new Error(`${name}: ${e.stack}`); } finally { await Promise.all(all.map(c => c.end().catch(() => {}))); }
}
const range = (from, n) => Array.from({ length: n }, (_, i) => from + i), count = (list, f) => list.filter(f).length;

/** Everything in a database that a migration could have made. */
const things = async c => (await c.query(`select 'relation ' || oid::regclass::text || ' ' || coalesce(relacl::text, '') x from pg_class where relnamespace::regnamespace::text in ('public', 'private', 'auth', 'realtime', 'storage') union all select 'function ' || oid::regprocedure::text from pg_proc where pronamespace::regnamespace::text in ('public', 'private', 'auth', 'realtime', 'storage')
  union all select 'policy ' || polname from pg_policy union all select 'schema ' || nspname from pg_namespace where nspname !~ '^pg_' union all select 'trigger ' || tgname || tgrelid::regclass from pg_trigger where not tgisinternal order by 1`)).rows.map(x => x.x);
let root, making = Promise.resolve();
try {
  await server.initialise(); await server.start(); root = await connect('postgres');
  await root.query('create role anon; create role authenticated; create role service_role bypassrls'); await root.query('create database rooms_ready');
  const ready = await connect('rooms_ready'); await ready.query(STUBS); const bare = await things(ready); await ready.query(fs.readFileSync(file, 'utf8')); await ready.end();

  // 50 guests, all at once, for the free seats of one room
  await scenario('race', async ({ q, join, make, together, seats, as }) => {
    const guests = range(1, 50), r = {}; await Promise.all(guests.map(n => as(n)));
    for (const [kind, size, free] of [['match', 2, 1], ['club', 10, 1], ['party', 20, 19]]) {
      const { room, invite } = await make(100, kind); await q('update invites set uses_left = 200 where room = $1', [room]);        // so that only the seats decide
      for (const n of range(101, size - free - 1)) await join(n, invite);
      const got = await together(room, guests.map(n => () => join(n, invite)));
      r[kind] = { in: count(got, x => x.seat >= 0), full: count(got, x => x.why === 'full'), seats: await seats(room), left: (await q('select uses_left from invites where room = $1', [room]))[0].uses_left };
    }
    return r;
  });

  await Promise.all([
    scenario('same_person', async ({ q, make, join, together, seats }) => {                                       // one guest in ten tabs, then again later
      const { room, invite } = await make(1, 'club'), tabs = range(0, 10).map(() => connect('same_person'));
      const calls = (await Promise.all(tabs)).map(c => async () => { await c.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub: id(2) })]); await c.query('set role authenticated'); try { return (await c.query('select join_room($1, $2) x', [invite, 'Ten tabs'])).rows[0].x; } finally { await c.end(); } });
      const got = await together(room, calls); return { seats: [...new Set(got.map(x => x.seat))], again: (await join(2, invite)).seat, all: await seats(room), uses: (await q('select uses_left from invites'))[0].uses_left };
    }),
    scenario('leave_and_join', async ({ q, make, join, call, together, seats, one }) => {
      const { room, invite } = await make(1, 'match'); await join(2, invite); await q('update invites set uses_left = 50');
      const got = await together(room, [() => call(2, 'select leave_room($1)', [room]), ...range(3, 20).map(n => () => join(n, invite))]);
      const first = count(got.slice(1), x => x.seat === 1), now = await seats(room); if (now.length === 1) await join(30, invite);
      const host = await one('select host from rooms'); await call(1, 'select leave_room($1)', [room]); return { atMostOne: first <= 1, now: await seats(room).then(s => s.length), sizes: now.length <= 2, hostWas: host === id(1), hostNow: await one('select host = (select who from members where seat is not null) from rooms') };
    }),
    scenario('invitations', async ({ q, one, make, join, call }) => {
      const r = {}, { room, invite } = await make(1, 'club'); r.bits = invite.length * 4; r.stored = +await one(`select count(*) from invites where encode(hash, 'hex') = $1 or encode(hash, 'escape') = $1`, [invite]); r.life = await one(`select extract(epoch from expires_at - now())::int / 3600 from invites`);
      r.wrong = [(await join(2, 'f'.repeat(32))).why, (await join(2, 'ABCDEF')).why, (await join(2, null)).why]; r.in = (await join(2, invite)).seat;
      const next = (await call(1, 'select change_invite($1)', [room])).invite; r.replaced = (await join(3, invite)).why; r.next = (await join(3, next)).seat; r.guest = (await call(3, 'select change_invite($1)', [room])).why;
      await call(1, 'select change_invite($1, true)', [room]); r.cancelled = (await join(4, next)).why;
      const third = (await call(1, 'select change_invite($1)', [room])).invite; await q(`update invites set expires_at = now() - interval '1 second' where cancelled_at is null`); r.expired = (await join(4, third)).why;
      const fourth = (await call(1, 'select change_invite($1)', [room])).invite; r.notHost = (await call(2, 'select remove_member($1, $2)', [room, id(3)])).why; r.self = (await call(1, 'select remove_member($1, $2)', [room, id(1)])).why;
      r.removed = (await call(1, 'select remove_member($1, $2)', [room, id(3)])).ok; r.back = (await join(3, fourth)).why; r.newGuest = (await join(5, fourth)).why; const fifth = (await call(1, 'select change_invite($1)', [room])).invite; r.stillOut = (await join(3, fifth)).why;
      const m = await make(6, 'match'); await join(7, m.invite); await call(7, 'select leave_room($1)', [m.room]); r.usedUp = (await join(8, m.invite)).why; r.backAgain = (await join(7, m.invite)).seat;
      const cl = await make(12, 'club'); for (let i = 0; i < 9; i++) { await join(13, cl.invite); await call(13, 'select leave_room($1)', [cl.room]); } r.inAndOut = (await join(14, cl.invite)).seat;
      let why; for (let i = 0; i < 35; i++) why = (await join(9, uuid().replaceAll('-', ''))).why; r.guessing = why; for (let i = 0; i < 12; i++) why = (await make(10, 'match')).why; r.flood = why; r.odd = (await make(11, 'army')).why; return r;
    }),
    scenario('outsiders', async ({ q, one, make, join, call, add, as }) => {
      const r = {}, { room, invite, topic } = await make(1, 'club'); await join(2, invite); await add(1, room, 1, { k: 'hello' }, uuid(), { seed: 7 });
      const tables = ['rooms', 'members', 'invites', 'events', 'secrets', 'tries'], rows = n => t => call(n, `select count(*)::int from ${t}`);
      r.member = await Promise.all(tables.map(rows(2))); r.outsider = await Promise.all(tables.map(rows(9))); r.anon = await Promise.all(tables.map(t => call(0, `select count(*)::int from ${t}`, [], 'anon')));
      const tries = [`insert into events (room, seq, who, request, body) values ('${room}', 2, '${id(2)}', '${uuid()}', '{}')`, `update events set body = '{}'`, 'delete from events', `update members set seat = 5`, `insert into members (room, who, size, seat) values ('${room}', '${id(9)}', 10, 3)`, 'delete from members', `update rooms set host = '${id(2)}'`, 'delete from rooms',
        `insert into realtime.messages (topic, extension, event, payload) values ('room:${topic}', 'broadcast', 'entry', '{}')`, `insert into storage.objects (bucket_id, name) values ('rooms', '${room}/x.jpg')`, `select add_event('${room}', '${id(2)}', '${id(1002)}', '${uuid()}', 2, '{}')`, 'select rooms_to_delete()', `select private.invite('${room}')`, 'select * from private.kinds', `select private.tell(r, 'entry', '{}') from rooms r`, 'select tab from members', 'select * from private.settings', 'select * from private.days', `select private.net()`, 'select forget_guests()'];
      r.writes = (await Promise.all(tries.map(t => call(2, t)))).map(x => /^no: (permission denied for (table|function|schema)|new row violates row-level security)/.test(x)); r.untouched = +await one('select count(*) from events') === 1;
      const listen = async (n, t) => { const c = await as(n); await c(`select set_config('realtime.topic', $1, false)`, [`room:${t}`]); return c('select count(*)::int from realtime.messages'); };
      await q(`insert into storage.objects (bucket_id, name) values ('rooms', $1), ('other', 'secret.txt')`, [`${room}/a.jpg`]); r.pictures = [await call(2, 'select count(*)::int from storage.objects'), await call(9, 'select count(*)::int from storage.objects')];
      r.hear = [await listen(2, topic) > 0, await listen(9, topic), await listen(2, uuid())];
      await call(1, 'select remove_member($1, $2)', [room, id(2)]); const now = await one('select topic from rooms'); r.after = [await listen(2, topic), await listen(2, now), await call(2, 'select count(*)::int from events'), now !== topic, (await add(1, room, 2), await listen(1, now) > 0), await listen(2, topic)]; r.told = await one(`select payload::text from realtime.messages where event = 'moved'`); r.private = await one('select bool_and(private) from realtime.messages');
      // the whole database, not only what is listed above
      r.noRls = await q(`select n.nspname || '.' || relname t from pg_class c join pg_namespace n on n.oid = relnamespace where relkind in ('r', 'p') and nspname in ('public', 'private') and not relrowsecurity`);
      r.writable = await q(`select table_name, grantee, privilege_type from information_schema.role_table_grants where table_schema in ('public', 'private') and grantee in ('anon', 'authenticated', 'PUBLIC') and privilege_type <> 'SELECT'`);
      const may = role => q(`select proname from pg_proc p join pg_namespace n on n.oid = pronamespace where nspname in ('public', 'private') and has_function_privilege('${role}', p.oid, 'execute') order by 1`).then(x => x.map(y => y.proname)); r.calls = { anon: await may('anon'), guest: await may('authenticated') };
      r.loose = await q(`select proname from pg_proc p join pg_namespace n on n.oid = pronamespace where nspname in ('public', 'private') and prosecdef and not coalesce(proconfig::text like '%search_path=%', false)`); return r;
    }),
    scenario('entries', async ({ q, one, make, join, add, call }) => {
      const r = {}, { room, invite } = await make(1, 'party'), action = uuid(); for (const n of range(2, 9)) await join(n, invite);
      r.first = await add(1, room, 1, { k: 'a' }, action); r.again = await add(1, room, 2, { k: 'a' }, action); r.late = await add(2, room, 1); r.gap = await add(2, room, 5); r.outsider = await add(50, room, 2); r.big = String(await add(1, room, 2, { k: 'x'.repeat(9000) })).slice(0, 3);
      r.tabs = [(await add(2, room, 2, { k: 'x' }, uuid(), null, id(7777))).how, (await add(2, room, 2, { k: 'x' }, uuid(), null, null)).how, (await add(1, room, 2, { k: 'a' }, action, null, id(7777))).how];     // another window, no window, and an action that was already in
      const send = async n => { for (let at = 2, i = 0; i < 100; i++) { const x = await add(n, room, at); if (x.how === 'ok') return x.seq; at = x.seq + 1; } };                // ten people act at the same moment
      const many = await Promise.all(range(1, 10).map(send)); r.numbers = many.sort((a, b) => a - b); r.whole = await one('select max(seq) = count(*) and max(seq) = (select last_seq from rooms) from events');
      r.live = await one(`select array_agg((payload ->> 'seq')::int order by id) = array(select seq from events order by seq) from realtime.messages where event = 'entry'`);
      let how, n = 12; for (let i = 0; i < 25; i++) { how = (await add(3, room, n)).how; if (how === 'ok') n++; } r.fast = how;
      // a newcomer reads every entry once, in pages, from the server alone
      await q(`insert into events (room, seq, who, request, body) select $1, g, $2, gen_random_uuid(), '{}' from generate_series($3::int, 700) g`, [room, id(1), n]); await join(60, (await call(1, 'select change_invite($1)', [room])).invite);
      let after = 0, read = 0, pages = 0; for (;;) { const seqs = await call(60, 'select coalesce(array_agg(seq order by seq), \'{}\') from (select seq from events where room = $1 and seq > $2 order by seq limit 200) x', [room, after]); if (!seqs.length) break; pages++; read += seqs.length; after = seqs.at(-1); } r.newcomer = [read, after, pages]; return r;
    }),
    scenario('time', async ({ q, one, make, join, add, call }) => {
      const r = {}, made = {}; for (const [n, kind] of [[1, 'match'], [2, 'club'], [3, 'party']]) { made[kind] = await make(n, kind); await add(n, made[kind].room, 1, { k: 'a' }, uuid(), { s: 1 }); }
      r.keep = await q(`select kind, (dies_at::date - now()::date)::int days from rooms order by kind`);
      await q(`update rooms set dies_at = now() + interval '1 day'`); await add(1, made.match.room, 2); r.renewed = await one(`select (dies_at::date - now()::date)::int from rooms where kind = 'match'`);
      await q(`update rooms set dies_at = now() - interval '1 second' where kind <> 'club'`); r.closed = [(await add(3, made.party.room, 2)).how, (await join(9, made.party.invite)).why, await call(3, 'select count(*)::int from events'), (await call(3, 'select change_invite($1)', [made.party.room])).why];
      const due = []; for (;;) { const x = await call(0, 'select array_agg(x) from rooms_to_delete() x', [], 'service_role'); if (!x) break; due.push(...x); for (const y of x) await call(0, 'delete from rooms where id = $1', [y], 'service_role'); }
      r.due = due.sort().join() === [made.match.room, made.party.room].sort().join(); r.left = await one(`select array[(select count(*) from rooms), (select count(*) from members), (select count(*) from events), (select count(*) from invites), (select count(*) from secrets)]::int[]`);
      const c = made.club; await join(12, c.invite); await q('delete from auth.users where id = $1', [id(2)]); r.deletedHost = await one('select host from rooms') === id(12); r.anonymised = await one('select count(*)::int from events where who is null'); return r;
    }),
    scenario('limits', async ({ q, one, make, join, call, add }) => {                                                                // many accounts behind one address, and names
      const r = {}, at = (n, ip, extra) => call(n, `select set_config('request.headers', $1, false)`, [JSON.stringify({ ...(ip && { 'cf-connecting-ip': ip }), ...extra })]);
      const { room, invite } = await make(1, 'club', '  A\u202Esha\n\u200B '), guess = async (n, ip, extra) => { await at(n, ip, extra); return (await join(n, 'f'.repeat(32))).why; };
      r.name = await one('select name from members'); r.names = (await q(`select private.name(x) n from unnest(array['', null, '   ', $1, 'నేను రవి', $2, $3, $4, $5]) with ordinality u(x, i) order by i`, ['x'.repeat(60), '\u200d\u200c', '\u3164\u061c', '\u{e0041}\u{e0042}', 'क्\u200dष'])).map(x => x.n);
      await q(`insert into tries (who, net, what) select gen_random_uuid(), (select sha256(salt || convert_to('203.0.113.7', 'UTF8')) from private.settings), 'join' from generate_series(1, 199)`);
      r.college = [await guess(20, '203.0.113.7'), await guess(21, '203.0.113.7'), await guess(22, '203.0.113.7', { 'x-forwarded-for': '198.51.100.1' }), await guess(23, '203.0.113.8')];   // the last place, over, over with a made-up address, somebody else
      await guess(24, '2001:db8:1:2::1'); await guess(25, '2001:db8:1:2:ffff::9'); await guess(26, '2001:db8:1:3::1'); await guess(27, null); await guess(28, 'nonsense'); await guess(29, null, { 'x-forwarded-for': '198.51.100.1' });
      const nets = Object.fromEntries((await q('select who, encode(net, \'hex\') net from tries where who = any($1)', [range(24, 6).map(id)])).map(x => [x.who, x.net]));
      r.ipv6 = [nets[id(24)] === nets[id(25)], nets[id(24)] !== nets[id(26)]]; r.unknown = nets[id(27)] === nets[id(28)] && nets[id(28)] === nets[id(29)] && nets[id(27)] !== nets[id(24)];
      r.address = +await one(`select count(*) from tries t where t::text like '%203.0.113%' or t::text like '%2001:db8%'`);
      await Promise.all(range(2, 5).map(n => join(n, invite))); let seq = 1, how; for (const n of [1, 2, 3, 4, 5]) for (let i = 0; i < 13; i++) { how = (await add(n, room, seq)).how; if (how === 'ok') seq++; } r.pace = [seq - 1, how];
      await q(`update events set at = at - interval '1 hour'`); r.tally = (await q('select entries, bytes from private.days where who = $1', [id(1)]))[0]; await q('update private.days set entries = 3000 where who = $1', [id(1)]); await q('update private.days set bytes = 1999999 where who = $1', [id(2)]);
      r.day = [(await add(1, room, 49)).how, (await add(2, room, 49)).how, (await add(3, room, 49)).how]; const heavy = String(await add(4, room, 50, { k: 'x' }, uuid(), { s: 'x'.repeat(9000) })).slice(0, 4); await q('update rooms set bytes = 9999999'); r.space = [(await add(4, room, 50)).how, heavy];
      await q('update private.settings set most_bytes = 1'); r.brake = [(await make(40, 'match')).why, (await call(1, 'select change_invite($1)', [room])).invite?.length]; await q('update private.settings set most_bytes = 350000000');
      await q(`update tries set at = at - interval '2 days'`); await call(0, 'select rooms_to_delete()', [], 'service_role'); r.forgotten = +await one('select count(*) from tries');
      await q(`update auth.users set created_at = now() - interval '31 days' where id = any($1)`, [[id(1), id(2), id(50), id(51), id(53), id(54)]]); await q(`insert into auth.sessions values ($1, now() - interval '20 days', now() at time zone 'utc'), ($2, now() - interval '20 days', null)`, [id(53), id(54)]); await q('update auth.users set is_anonymous = false where id = $1', [id(51)]); r.guests = [await call(0, 'select forget_guests()', [], 'service_role'), +await one('select count(*) from auth.users where id = any($1)', [[id(1), id(2), id(51), id(52), id(53)]])];
      await q(`insert into events (room, seq, who, request, body, at) select $1, g, $2, gen_random_uuid(), '{}', now() - interval '1 hour' from generate_series(100, 60099) g`, [room, id(3)]); await q('analyze events'); const plan = async n => { const from = performance.now(), c = await call(n, 'select count(*)::int from events'); return [c, performance.now() - from]; };
      const tries = []; for (let i = 0; i < 5; i++) tries.push(await plan(60)); const none = Math.max(...tries.map(x => x[0])), ms = Math.min(...tries.map(x => x[1])), [all] = await plan(1); r.everything = [none, all > 60000, ms < 100]; return r;
    }),
    // src/rooms/room.js, the browser's side, on this database. The network between them can be slow, cut, or lose, double and turn round live messages
    scenario('windows', async kit => {
      const { q, one, make, join, call } = kit, { openRoom } = await import(pathToFileURL(`${root_}/src/rooms/room.js`).href), r = {}, all = [];
      const nap = ms => new Promise(ok => setTimeout(ok, ms)), until = async (f, what) => { for (let i = 0; i < 400; i++) { if (await f()) return; await nap(20); } throw new Error(`waited in vain: ${what}`); };
      const open = (n, room, net = {}) => {
        Object.assign(net, { cut: false, delay: 0, read: 0, asked: 0, ...net }); const w = { list: [], states: [], net }, chans = new Set(), slow = async () => { if (net.delay) await nap(net.delay); if (net.cut) throw new Error('cut'); };
        const rpc = async (name, a) => { await slow(); net.asked++; const x = await call(n, `select ${name}(${Object.keys(a).map((k, i) => `${k} => $${i + 1}`).join()})`, Object.values(a)); await slow(); return typeof x === 'string' ? { error: new Error(net.why = x) } : { data: x }; };
        const from = () => { let rm, after; const f = { select: () => f, eq: (_, v) => (rm = v, f), gt: (_, v) => (after = v, f), order: () => f, limit: async most => { await slow(); const data = await call(n, `select coalesce(json_agg(x order by seq), '[]') from (select seq, who, at, body from events where room = $1 and seq > $2 order by seq limit $3) x`, [rm, after, most]); net.read += data.length; await slow(); return { data }; } }; return f; };
        const db = { rpc, from,
          channel: name => { const c = { name, on: (_, { event }, f) => { c[event] = f; return c; }, subscribe: f => { c.state = f; (async () => { await nap(net.delay); if (net.cut) return; const may = await call(n, 'select private.hears($1)', [name]); if (!may) return f('CHANNEL_ERROR'); chans.add(c); f('SUBSCRIBED'); })(); return c; } }; return c; },
          removeChannel: ({ name }) => { for (const c of chans) if (c.name === name) chans.delete(c); } };                   // by name, as the real client does
        const post = async (request, body, t) => { await slow(); for (let at = 1; ;) { const x = await kit.call(0, 'select add_event($1, $2, $3, $4, $5, $6)', [room, id(n), t, request, at, body], 'service_role'); if (x.how === 'late') { at = x.seq + 1; continue; } if (net.loseAnswers > 0) { net.loseAnswers--; throw new Error('no answer'); } return x; } };
        w.room = openRoom(db, room, { entry: e => w.list.push(e), state: s => w.states.push(s) }, { me: id(n), post, retry: 40, most: 300, look: 100, lookLive: 1500 });
        w.hear = m => { if (net.cut || net.deaf) return; for (const c of chans) if (c.name === m.topic) { const times = net.jumble ? [0, 2][Math.random() * 2 | 0] : 1; for (let i = 0; i < times; i++) setTimeout(() => c[m.event]?.({ payload: m.payload }), net.delay + (net.jumble ? Math.random() * 60 : 0)); } };
        let dropped = []; w.lose = () => { net.cut = true; dropped = [...chans]; chans.clear(); for (const c of dropped) c.state('CHANNEL_ERROR'); };
        w.back = (closed = false) => { net.cut = false; for (const c of dropped) if (closed) c.state('CLOSED'); else c.subscribe(c.state); };           // the client joins again by itself, but not after "closed"
        w.state = () => w.states.at(-1); all.push(w); return w;
      };
      let heard = 0, air = true; const live = (async () => { while (air) { for (const m of await q('select id, topic, event, payload from realtime.messages where id > $1 order by id', [heard])) { heard = m.id; all.forEach(w => w.hear(m)); } await nap(5); } })().catch(() => {});
      const right = async (w, room) => { const want = (await q('select seq from events where room = $1 order by seq', [room])).map(x => x.seq); return JSON.stringify(w.list.map(e => e.seq)) === JSON.stringify(want) && want.length; }, is = (w, s) => until(() => w.state() === s, s).catch(e => { throw new Error(`${e.message}; it was ${w.states} ${w.net.why ?? ''}`); });
      const many = (room, n, k) => q(`with x as (insert into events (room, seq, who, request, body, at) select $1, last_seq + g, $2, gen_random_uuid(), '{}', now() - interval '1 hour' from rooms, generate_series(1, $3::int) g where id = $1 returning seq) update rooms set last_seq = last_seq + $3 where id = $1`, [room, id(n), k]);

      // A cut line: actions wait, nothing is lost or doubled, 450 missed entries come in pages
      const m = await make(1, 'match'); await join(2, m.invite); const a = open(1, m.room), b = open(2, m.room); await is(a, 'live'); await is(b, 'live');
      await a.room.send({ k: 1 }); await until(() => b.list.length === 1, 'first entry'); b.lose(); r.cut = b.state(); const waiting = b.room.send({ k: 'from the train' }); await many(m.room, 1, 450); await nap(300); r.held = b.list.length; b.back();
      r.sentLater = (await waiting).how; await until(() => right(b, m.room), 'b caught up'); await until(() => right(a, m.room), 'a caught up'); r.caughtUp = [await right(a, m.room), await right(b, m.room)]; await is(b, 'live');
      a.net.loseAnswers = 2; r.noAnswer = (await a.room.send({ k: 'once' })).how; r.once = +await one(`select count(*) from events where body ->> 'k' = 'once'`);
      b.net.jumble = true; for (let i = 0; i < 5; i++) await a.room.send({ k: i }); await until(() => right(b, m.room), 'jumbled'); b.net.jumble = false; b.net.deaf = true; await a.room.send({ k: 'unheard' }); await until(() => right(b, m.room), 'unheard'); b.net.deaf = false; r.jumbled = await right(b, m.room);
      // The same person in a second window: the newest plays, the older one shows and cannot act, and can take over again
      const a2 = open(1, m.room); await is(a2, 'live'); await is(a, 'elsewhere'); r.older = (await a.room.send({ k: 'ghost' })).how; r.newer = (await a2.room.send({ k: 'real' })).how; await until(() => right(a, m.room), 'older still shows');
      a2.lose(); await a.room.here(); await is(a, 'live'); a2.back(true); await is(a2, 'elsewhere'); r.asleep = [a.state(), (await a.room.send({ k: 'back' })).how, (await a2.room.send({ k: 'ghost' })).how]; r.ghosts = +await one(`select count(*) from events where body ->> 'k' = 'ghost'`);
      const look = (t, after = null) => call(1, 'select enter_room($1, $2, $3)', [m.room, id(t), after]), { turn } = await look(8001); await look(8001, turn); const won = await look(8002, (await look(8002)).turn); r.lateRetry = [won.mine, (await look(8001, turn)).mine, (await look(8002)).mine];      // 8001's answer was lost, 8002 took over, 8001 asks again
      const tabs = range(0, 6).map(() => open(1, m.room)); await until(() => tabs.every(t => ['live', 'elsewhere'].includes(t.state())) && [a, a2, ...tabs].filter(t => t.state() === 'live').length === 1, 'one window of eight'); r.oneOfMany = [a, a2, ...tabs].filter(t => t.state() === 'live').length; r.seats = await kit.seats(m.room);
      // Somebody is removed: they hear and read nothing more. Those who stay move to the new channel
      const c = await make(11, 'club'); for (const n of [12, 13]) await join(n, c.invite); const [x, y, z] = [11, 12, 13].map(n => open(n, c.room)); for (const w of [x, y, z]) await is(w, 'live'); await x.room.send({ k: 1 }); await until(() => z.list.length === 1, 'z hears');
      await call(11, 'select remove_member($1, $2)', [c.room, id(13)]); await is(z, 'closed'); y.net.asked = 0; await until(async () => { await nap(50); return y.state() === 'live' && x.state() === 'live'; }, 'moved'); await x.room.send({ k: 2 }); await until(() => y.list.length === 2, 'y hears the new channel'); r.removed = [z.list.length, (await z.room.send({ k: 3 })).how];
      // Joining over a slow line, half a second each way: the history comes once for each newcomer
      const p = await make(21, 'party'); await many(p.room, 21, 450); for (const n of range(22, 5)) await join(n, p.invite); const slow = range(22, 5).map(n => open(n, p.room, { delay: 500 })); await many(p.room, 21, 5); await until(async () => (await Promise.all(slow.map(w => right(w, p.room)))).every(Boolean), 'slow newcomers'); await nap(1500);
      r.copies = Math.max(...slow.map(w => w.net.read / 455)); all.forEach(w => w.room.close()); air = false; await live; r.closed = all.every(w => w.state() === 'closed'); return r;
    }),
    // People watching, reactions and banter can be added later without touching what is there: tests/rooms_later.sql
    scenario('later', async ({ q, one, make, join, call, add, seats, enter }) => {
      const r = {}, { room, invite } = await make(1, 'match'); await join(2, invite); await add(1, room, 1); const before = await enter(1, room);
      await q(fs.readFileSync(`${root_}/tests/rooms_later.sql`, 'utf8')); await q(`insert into watchers select $1, ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'Fan' from generate_series(50, 80) n`, [room]);
      const still = x => JSON.stringify({ ...x, now: 0 }); r.same = still(await enter(1, room)) === still(before);      // the server's clock goes on
      r.next = (await add(2, room, 2)).how; r.fanReads = await call(50, 'select count(*)::int from events'); r.fanActs = [(await add(50, room, 3)).how, (await enter(50, room)).why, (await join(50, invite)).why];
      r.cheer = [(await call(50, `select react($1, 'fire')`, [room])).ok, (await call(1, `select say($1, 'Is that all?')`, [room])).ok, (await call(90, `select react($1, 'fire')`, [room])).why, (await call(90, `select say($1, 'hi')`, [room])).why]; r.banter = [await call(51, 'select count(*)::int from banter'), await call(2, 'select count(*)::int from banter'), await call(90, 'select count(*)::int from banter')];
      r.untouched = [await one('select last_seq from rooms'), await seats(room), (await add(1, room, 3)).how]; const [t, st] = Object.values((await q('select topic, stand from rooms'))[0]), hear = async (n, c) => { await call(n, `select set_config('realtime.topic', $1, false)`, [c]); return call(n, 'select count(*)::int from realtime.messages') };
      r.hear = [await hear(50, `stand:${st}`) > 0, await hear(50, `room:${t}`), await hear(90, `stand:${st}`), await hear(1, `room:${t}`) > 0]; r.said = (await q(`select distinct event from realtime.messages where topic like 'stand:%' order by 1`)).map(x => x.event); await q('delete from rooms'); r.gone = +await one('select (select count(*) from watchers) + (select count(*) from banter)'); return r;
    }),
    // supabase/undo.sql leaves nothing behind, and the migration can be installed again
    scenario('undo', async ({ q, one, make, join }) => {
      const { invite } = await make(1, 'match'), undo = fs.readFileSync(`${root_}/supabase/undo.sql`, 'utf8'), db = await connect('undo'); await join(2, invite); await q(`insert into storage.objects (bucket_id, name) values ('rooms', 'x/1.jpg')`);
      const kept = await db.query(undo).then(() => 'gone', e => e.message); await db.query('rollback'); const still = +await one('select count(*) from rooms'); await q(`update storage.objects set bucket_id = 'other'`); await db.query(undo); const left = await things(db);
      await db.query(fs.readFileSync(file, 'utf8')); await db.end(); return { kept: /still pictures/.test(kept), still, extra: left.filter(x => !bare.includes(x)), missing: bare.filter(x => !left.includes(x)), again: (await join(2, (await make(1, 'match')).invite)).seat };
    }),
    // supabase/unseal.sql takes back the third step alone: every definition, right and row is as the first two left it
    scenario('unseal', async () => {
      const steps = fs.readdirSync(`${root_}/supabase/migrations`).sort().map(f => fs.readFileSync(`${root_}/supabase/migrations/${f}`, 'utf8')), back = fs.readFileSync(`${root_}/supabase/unseal.sql`, 'utf8'); await root.query('create database two_steps'); const db = await connect('two_steps'); await db.query(STUBS);
      const all = async () => (await db.query(`select 'function ' || p.oid::regprocedure::text || md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '') x from pg_proc p where pronamespace::regnamespace::text in ('public', 'private') union all select 'column ' || attrelid::regclass::text || attname || atttypid::regtype || attnotnull || coalesce(attacl::text, '') from pg_attribute join pg_class c on c.oid = attrelid where relnamespace::regnamespace::text in ('public', 'private') and attnum > 0 and not attisdropped
        union all select 'rule ' || conrelid::regclass::text || conname || pg_get_constraintdef(oid) from pg_constraint where connamespace::regnamespace::text in ('public', 'private') order by 1`)).rows.map(x => x.x), look = async () => [...await things(db), ...await all()], rows = async () => (await db.query(`select (select json_agg(r)::text from public.rooms r) || (select json_agg(m)::text from public.members m) || (select json_agg(i)::text from public.invites i) || (select json_agg(k)::text from private.kinds k) x`)).rows[0].x;
      await db.query(steps[0]); await db.query(steps[1]); await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub: id(1) })]); const { room } = (await db.query(`select public.create_room('club', 'Asha') x`)).rows[0].x, was = await look(), had = await rows(), early = await db.query(back).catch(e => e.message); await db.query('rollback');
      await db.query(steps[2]); await db.query(`insert into public.calls values ($1, 'x', $2, '{}')`, [room, id(1)]); const changed = (await look()).filter(x => !was.includes(x)).length; await db.query(back); const now = await look(), same = await rows() === had; await db.query(steps[2]); await db.end();
      return { early, changed: changed > 5, extra: now.filter(x => !was.includes(x)), missing: was.filter(x => !now.includes(x)), same };
    }),
    // the owner's script for the real test project, against the few addresses of a project that it uses
    scenario('script', async ({ q, call }) => {
      const made = new Map(); let verified = 0, refused = 0;
      const answer = async (method, path, key, token, body) => {
        const admin = key === 'secret', n = +token || 0; if (!admin && key !== 'open') return [401, {}];
        if (path === '/auth/v1/admin/users' && admin) { const n = 100 + made.size; made.set(body.email, n); return [200, { id: id(n) }]; }
        if (path === '/auth/v1/admin/generate_link' && admin) return [200, { hashed_token: `t${made.get(body.email)}` }];
        if (path === '/auth/v1/verify') { if (verified === 30 && !refused++) return [429, {}]; verified++; return [200, { access_token: body.token_hash.slice(1) }]; }
        if (path.startsWith('/auth/v1/admin/users/') && method === 'DELETE' && admin) { await q('delete from auth.users where id = $1', [path.split('/').at(-1)]); return [200, {}]; }
        if (path === '/rest/v1/rpc/create_room' && n) return [200, await call(n, 'select create_room($1, $2)', [body.what_kind, body.my_name])];
        if (path === '/rest/v1/rpc/join_room') return [200, await call(n, 'select join_room($1, $2)', [body.invitation, body.my_name])];
        const room = new URL(path, 'http://x').searchParams.get('room')?.slice(3) ?? new URL(path, 'http://x').searchParams.get('id')?.slice(3);
        if (path.startsWith('/rest/v1/members') && path.includes('seat=')) return [200, await call(n, "select json_agg(json_build_object('seat', seat)) from members where room = $1 and seat is not null", [room])];
        if (path.startsWith('/rest/v1/rooms') && method === 'DELETE' && admin) { await call(0, 'delete from rooms where id = $1', [room], 'service_role'); return [204]; }
        if (path === '/auth/v1/signup') return [400, { error_code: 'captcha_failed' }]; if (path === '/functions/v1/tidy') return [401, {}];
        const more = /seq=gt\.(\d+)/.exec(path); if (path.startsWith('/rest/v1/events') && more) return [200, await call(n, `select coalesce(json_agg(t order by seq), '[]') from (select seq, who, at, body from events where room = $1 and seq > $2) t`, [room, more[1]])];
        const [, name, column] = /^\/rest\/v1\/(?:rpc\/)?(\w+)(?:\?select=(\w+))?/.exec(path), args = path.includes('/rpc/') ? Object.keys(body ?? {}) : [];
        const sql = path.includes('/rpc/') ? `select to_json(${name}(${args.map((a, i) => `${a} => $${i + 1}`)}))` : method === 'POST' ? `insert into ${name} (room, seq, who, request, body) values ('${body.room}', 1, '${body.who}', '${body.request}', '{}')` : `select coalesce(json_agg(${column ? `t.${column}` : 't'}), '[]') from ${name} t${room ? ` where ${name === 'rooms' ? 'id' : 'room'} = '${room}'` : ''}`;
        const got = await call(n, sql, args.map(a => body[a]), n ? undefined : admin ? 'service_role' : 'anon'); return typeof got !== 'string' ? [200, got] : [got.startsWith('no: permission denied') ? 403 : 500, { got }];
      };
      const fake = http.createServer(async (req, res) => { let text = ''; for await (const c of req) text += c; const [code, body] = await answer(req.method, req.url, req.headers.apikey, req.headers.authorization?.slice(7), text ? JSON.parse(text) : null); res.writeHead(code, { 'retry-after': '1' }).end(body === undefined ? '' : JSON.stringify(body)); });
      await new Promise(ok => fake.listen(0, '127.0.0.1', ok)); const go = (key, ...words) => new Promise(ok => { const c = spawn(process.execPath, [script, ...words], { env: { ...process.env, SUPABASE_URL: `http://127.0.0.1:${fake.address().port}`, SUPABASE_PUBLISHABLE_KEY: 'open', SUPABASE_SECRET_KEY: key, SEATS_ONLY: '1' } }); let said = ''; c.stdout.on('data', d => { said += d; }); c.stderr.on('data', d => { said += d; }); c.on('close', code => ok([code, said])); });
      const wrong = await go('secret', 'production'), mixed = await go('sb_publishable_x', '127'), typo = await go('secret', '127', 'rooms\\'), [code, said] = await go('secret', '127'), brief = await go('secret', '127', 'rooms'); fake.close();
      return { brief, wrong: [wrong[0], /Name the test project/.test(wrong[1]), mixed[0], /holds the publishable key/.test(mixed[1]), typo[0], /only word allowed/.test(typo[1])], code, said, waited: refused, left: (await q('select (select count(*) from rooms)::int + (select count(*) from auth.users where id between $1 and $2)::int as n', [id(100), id(162)]))[0].n };
    }),
  ]);
  console.log(JSON.stringify(out));
} catch (e) { console.error(e.stack ?? e); process.exitCode = 1; } finally { await root?.end().catch(() => {}); await server.stop().catch(() => {}); setTimeout(() => process.exit(), 100); }
