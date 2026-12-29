/* Runs the rooms database on a real PostgreSQL and prints what happened as JSON, for test_rooms.py. Usage: node rooms.mjs <node_modules with embedded-postgres> <migration.sql> <new folder> <seat_race.mjs> */
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const [modules, file, dir, script] = process.argv.slice(2), need = createRequire(`${modules}/x.js`), pg = need('pg');
const { default: Embedded } = await import(pathToFileURL(`${modules}/embedded-postgres/dist/index.js`).href);
const port = await new Promise(ok => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => ok(p)); }); });
const server = new Embedded({ databaseDir: dir, user: 'postgres', password: 'local', port, persistent: false, initdbFlags: ['--encoding=UTF8', '--locale=C', '--no-sync'], postgresFlags: ['-c', 'max_connections=250', '-c', 'fsync=off'], onLog() {}, onError() {} });
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, uuid = () => crypto.randomUUID(), out = {};

/* The parts of a Supabase project that the migration stands on, with its default rights: everything new in "public" is open until it is closed. */
const STUBS = `
  create schema auth; create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
  create schema realtime; create table realtime.messages (id bigserial, topic text, extension text, event text, payload jsonb, private boolean); alter table realtime.messages enable row level security;
  create function realtime.topic() returns text language sql stable as $$ select nullif(current_setting('realtime.topic', true), '') $$;
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql as $$ insert into realtime.messages (topic, extension, event, payload, private) values (topic, 'broadcast', event, payload, private) $$;
  create schema storage; create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]); create table storage.objects (id bigserial, bucket_id text, name text); alter table storage.objects enable row level security;
  grant usage on schema public, auth, realtime, storage to anon, authenticated, service_role; grant execute on all functions in schema auth, realtime to public;
  grant select, insert on realtime.messages to authenticated; grant select, insert, update, delete on storage.objects to authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role; alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  insert into auth.users select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid from generate_series(1, 200) n;`;

const connect = async database => { const c = new pg.Client({ host: '127.0.0.1', port, user: 'postgres', password: 'local', database }); c.on('error', () => {}); await c.connect(); return c; };
/** A database of its own for each scenario, and people in it. as(n) is guest n's own connection, as the site's API would open it. */
async function scenario(name, run) {
  await (making = making.then(() => root.query(`create database ${name} template rooms_ready`)));
  const all = [], open = async () => { const c = await connect(name); all.push(c); return c; }, db = await open(), seen = new Map();
  const q = async (sql, args = []) => (await db.query(sql, args)).rows, one = async (sql, args) => Object.values((await q(sql, args))[0] ?? {})[0];
  const as = async (n, role = 'authenticated') => { const k = `${role}${n}`; if (!seen.has(k)) { const c = await open(); await c.query(`select set_config('request.jwt.claims', $1, false)`, [n ? JSON.stringify({ sub: id(n), role }) : '']); await c.query(`set role ${role}`); let busy = Promise.resolve(); seen.set(k, (sql, args = []) => (busy = busy.then(() => c.query(sql, args)).then(x => Object.values(x.rows[0] ?? {})[0], e => `no: ${e.message}`))); } return seen.get(k); };
  const call = async (n, sql, args, role) => (await as(n, role))(sql, args);
  const join = (n, invite) => call(n, 'select join_room($1)', [invite]), make = (n, kind) => call(n, 'select create_room($1)', [kind]);
  const add = (n, room, seq, body = { k: 'x' }, request = uuid(), hidden = null) => call(0, 'select add_event($1, $2, $3, $4, $5, $6)', [room, id(n), request, seq, body, hidden], 'service_role');
  /** Every call is sent while the room is locked, and let go only when all of them wait: nobody has a head start. */
  const together = async (room, calls, wait = calls.length) => {
    const gate = await open(); await gate.query('begin'); await gate.query('select 1 from rooms where id = $1 for update', [room]);
    const answers = Promise.all(calls.map(f => f()));
    for (let i = 0, n = 0; n < wait; i++) { n = +await one(`select count(*) from pg_stat_activity where datname = $1 and wait_event_type = 'Lock'`, [name]); if (i > 600) throw new Error(`only ${n} of ${wait} were waiting`); await new Promise(r => setTimeout(r, 10)); }
    await gate.query('commit'); return answers;
  };
  const seats = async room => (await q('select seat from members where room = $1 and seat is not null order by seat', [room])).map(x => x.seat);
  try { out[name] = await run({ q, one, as, call, join, make, add, together, seats }); } finally { await Promise.all(all.map(c => c.end().catch(() => {}))); }
}
const range = (from, n) => Array.from({ length: n }, (_, i) => from + i), count = (list, f) => list.filter(f).length;

let root, making = Promise.resolve();
try {
  await server.initialise(); await server.start(); root = await connect('postgres');
  await root.query('create role anon; create role authenticated; create role service_role bypassrls'); await root.query('create database rooms_ready');
  const ready = await connect('rooms_ready'); await ready.query(STUBS); await ready.query(fs.readFileSync(file, 'utf8')); await ready.end();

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
      const calls = (await Promise.all(tabs)).map(c => async () => { await c.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub: id(2) })]); await c.query('set role authenticated'); try { return (await c.query('select join_room($1) x', [invite])).rows[0].x; } finally { await c.end(); } });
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
      const m = await make(6, 'match'); await join(7, m.invite); await call(7, 'select leave_room($1)', [m.room]); r.usedUp = (await join(8, m.invite)).why;
      let why; for (let i = 0; i < 35; i++) why = (await join(9, uuid().replaceAll('-', ''))).why; r.guessing = why; for (let i = 0; i < 12; i++) why = (await make(10, 'match')).why; r.flood = why; r.odd = (await make(11, 'army')).why; return r;
    }),
    scenario('outsiders', async ({ q, one, make, join, call, add, as }) => {
      const r = {}, { room, invite, topic } = await make(1, 'club'); await join(2, invite); await add(1, room, 1, { k: 'hello' }, uuid(), { seed: 7 });
      const tables = ['rooms', 'members', 'invites', 'events', 'secrets', 'tries'], rows = n => t => call(n, `select count(*)::int from ${t}`);
      r.member = await Promise.all(tables.map(rows(2))); r.outsider = await Promise.all(tables.map(rows(9))); r.anon = await Promise.all(tables.map(t => call(0, `select count(*)::int from ${t}`, [], 'anon')));
      const tries = [`insert into events (room, seq, who, request, body) values ('${room}', 2, '${id(2)}', '${uuid()}', '{}')`, `update events set body = '{}'`, 'delete from events', `update members set seat = 5`, `insert into members (room, who, size, seat) values ('${room}', '${id(9)}', 10, 3)`, 'delete from members', `update rooms set host = '${id(2)}'`, 'delete from rooms',
        `insert into realtime.messages (topic, extension, event, payload) values ('room:${topic}', 'broadcast', 'entry', '{}')`, `insert into storage.objects (bucket_id, name) values ('rooms', '${room}/x.jpg')`, `select add_event('${room}', '${id(2)}', '${uuid()}', 2, '{}')`, 'select rooms_to_delete()', `select private.invite('${room}')`, 'select * from private.kinds', `select private.tell('${topic}', 'entry', '{}')`];
      r.writes = (await Promise.all(tries.map(t => call(2, t)))).map(x => /^no: (permission denied|new row violates row-level security)/.test(x)); r.untouched = +await one('select count(*) from events') === 1;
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
    // the owner's script for the real test project, against the few addresses of a project that it uses
    scenario('script', async ({ q, call }) => {
      const made = new Map(); let verified = 0, refused = 0;
      const answer = async (method, path, key, token, body) => {
        const admin = key === 'secret', n = +token || 0; if (!admin && key !== 'open') return [401, {}];
        if (path === '/auth/v1/admin/users' && admin) { const n = 100 + made.size; made.set(body.email, n); return [200, { id: id(n) }]; }
        if (path === '/auth/v1/admin/generate_link' && admin) return [200, { hashed_token: `t${made.get(body.email)}` }];
        if (path === '/auth/v1/verify') { if (verified === 30 && !refused++) return [429, {}]; verified++; return [200, { access_token: body.token_hash.slice(1) }]; }
        if (path.startsWith('/auth/v1/admin/users/') && method === 'DELETE' && admin) { await q('delete from auth.users where id = $1', [path.split('/').at(-1)]); return [200, {}]; }
        if (path === '/rest/v1/rpc/create_room') return [200, await call(n, 'select create_room($1)', [body.what_kind])];
        if (path === '/rest/v1/rpc/join_room') return [200, await call(n, 'select join_room($1)', [body.invitation])];
        const room = new URL(path, 'http://x').searchParams.get('room')?.slice(3) ?? new URL(path, 'http://x').searchParams.get('id')?.slice(3);
        if (path.startsWith('/rest/v1/members')) return [200, await call(n, "select json_agg(json_build_object('seat', seat)) from members where room = $1 and seat is not null", [room])];
        if (path.startsWith('/rest/v1/rooms') && method === 'DELETE' && admin) { await call(0, 'delete from rooms where id = $1', [room], 'service_role'); return [204]; }
        return [404, {}];
      };
      const fake = http.createServer(async (req, res) => { let text = ''; for await (const c of req) text += c; const [code, body] = await answer(req.method, req.url, req.headers.apikey, req.headers.authorization?.slice(7), text ? JSON.parse(text) : null); res.writeHead(code, { 'retry-after': '1' }).end(body === undefined ? '' : JSON.stringify(body)); });
      await new Promise(ok => fake.listen(0, '127.0.0.1', ok)); const go = ref => new Promise(ok => { const c = spawn(process.execPath, [script, ref], { env: { ...process.env, SUPABASE_URL: `http://127.0.0.1:${fake.address().port}`, SUPABASE_PUBLISHABLE_KEY: 'open', SUPABASE_SECRET_KEY: 'secret' } }); let said = ''; c.stdout.on('data', d => { said += d; }); c.stderr.on('data', d => { said += d; }); c.on('close', code => ok([code, said])); });
      const wrong = await go('production'), [code, said] = await go('127'); fake.close();
      return { wrong: [wrong[0], /Name the test project/.test(wrong[1])], code, said, waited: refused, left: (await q('select (select count(*) from rooms)::int + (select count(*) from auth.users where id between $1 and $2)::int as n', [id(100), id(150)]))[0].n };
    }),
  ]);
  console.log(JSON.stringify(out));
} catch (e) { console.error(e.stack ?? e); process.exitCode = 1; } finally { await root?.end().catch(() => {}); await server.stop().catch(() => {}); }
