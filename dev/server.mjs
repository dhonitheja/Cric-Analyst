/* A stand-in for the Supabase project on this computer: a real PostgreSQL with the project's own migrations, the server function "act" as it would be
   deployed, and just enough of sign-in, table requests and live channels for the real Supabase client. For tests and dev/friends.mjs. Never built or deployed:
   it lets in anybody who asks, as long as they are on this computer.

   start({ modules, dir, port }) => { url, key, sql, clock, faults, heard, forget, cut, stop }
     modules  a node_modules folder with embedded-postgres
     dir      where the database is kept. If it is there already, it is opened again
     clock    by a room's number: milliseconds that the server's clock is ahead
     faults   by a page's origin: { delay: milliseconds each way, cut: true for no line at all, lose: share of answers and live messages that get lost } */
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { act, forget } from '../supabase/functions/act/act.js';

const REPO = fileURLToPath(new URL('..', import.meta.url)), KEY = 'local-publishable', b64 = x => Buffer.from(x).toString('base64url'), nap = ms => new Promise(r => setTimeout(r, ms));
export const migrations = () => fs.readdirSync(`${REPO}supabase/migrations`).sort().map(f => `${REPO}supabase/migrations/${f}`);

export async function start({ modules, dir, port = 0, pgPort }) {
  const need = createRequire(`${modules}/x.js`), pg = need('pg'), { default: Embedded } = await import(pathToFileURL(`${modules}/embedded-postgres/dist/index.js`).href);
  pgPort ??= await new Promise(ok => { const s = http.createServer().listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => ok(p)); }); });
  const old = fs.existsSync(`${dir}/PG_VERSION`), data = new Embedded({ databaseDir: dir, user: 'postgres', password: 'local', port: pgPort, persistent: true, initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-c', 'max_connections=120'], onLog() {}, onError() {} });
  if (!old) await data.initialise(); await data.start();
  const base = { host: '127.0.0.1', port: pgPort, user: 'postgres', password: 'local', database: 'postgres' }, pool = new pg.Pool({ ...base, max: 60 }); pool.on('error', () => {});
  const sql = async (text, args = []) => (await pool.query(text, args)).rows;
  if (!old) {
    await sql('create role anon; create role authenticated; create role service_role bypassrls'); await sql(fs.readFileSync(`${REPO}dev/stubs.sql`, 'utf8'));
    for (const f of migrations()) await sql(fs.readFileSync(f, 'utf8'));
    await sql(`create table auth.local (secret text); insert into auth.local values ('${crypto.randomBytes(32).toString('hex')}');
      create function realtime.said() returns trigger language plpgsql as $$ begin perform pg_notify('said', new.id::text); return null; end $$; create trigger said after insert on realtime.messages for each row execute function realtime.said()`);
  }
  const [{ secret }] = await sql('select secret from auth.local'), sign = x => crypto.createHmac('sha256', secret).update(x).digest('base64url');
  const token = (id, hours) => { const x = `${b64('{"alg":"HS256","typ":"JWT"}')}.${b64(JSON.stringify({ sub: id, role: 'authenticated', is_anonymous: true, exp: Math.floor(Date.now() / 1000) + hours * 3600 }))}`; return `${x}.${sign(x)}`; };
  const who = t => { try { const [h, p, s] = t.split('.'), claims = JSON.parse(Buffer.from(p, 'base64url')); return s === sign(`${h}.${p}`) && claims.exp * 1000 > Date.now() ? claims.sub : null; } catch { return null; } };
  const session = id => ({ access_token: token(id, 1), refresh_token: token(id, 24 * 60), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id, aud: 'authenticated', role: 'authenticated', is_anonymous: true, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } });

  /** One request to the database with the rights of the person who asks, as the site's API does it. */
  async function as(role, id, address, text, args = []) {
    const c = await pool.connect();
    try {
      await c.query('begin'); await c.query(`select set_config('request.jwt.claims', $1, true), set_config('request.headers', $2, true)`, [id ? JSON.stringify({ sub: id, role }) : '', JSON.stringify({ 'cf-connecting-ip': address })]); await c.query(`set local role ${role}`);
      const { rows } = await c.query(text, args); await c.query('commit'); return rows;
    } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
  }
  const name = x => { if (!/^\w+$/.test(x)) throw new Error('bad name'); return `"${x}"`; }, call = (f, args) => `select to_json(public.${name(f)}(${Object.keys(args).map((k, i) => `${name(k)} => $${i + 1}`).join(', ')})) x`;
  const plainArgs = args => Object.values(args).map(v => (v && typeof v === 'object' ? JSON.stringify(v) : v));
  const clock = {};      // milliseconds by room: how far ahead the server says it is, so that a test need not wait for a match to start
  const admin = { rpc: async (f, args) => { try { const data = (await as('service_role', null, '', call(f, args), plainArgs(args)))[0].x; if (f === 'act_view' && data) data.now += clock[args.in_room] ?? 0; return { data, error: null }; } catch (e) { return { data: null, error: { message: e.message, code: e.code } }; } } };
  /** The few kinds of table request that src/rooms makes. */
  function table(path, params) {
    const args = [], field = f => { const m = /^(\w+)->>(\w+)$/.exec(f); return m ? `${name(m[1])} ->> '${m[2]}'` : name(f); }, put = v => `$${args.push(v)}`;
    const where = [...params].filter(([k]) => !['select', 'order', 'limit'].includes(k)).map(([k, v]) => { const [, op, x] = /^(eq|gt|in)\.(.*)$/s.exec(v); return op === 'in' ? `${field(k)}::text = any(${put(x.slice(1, -1).split(',').map(s => s.replace(/^"|"$/g, '')))})` : `${field(k)} ${op === 'gt' ? '>' : '='} ${put(x)}`; });
    const cols = (params.get('select') ?? '*').split(',').map(c => c.trim()).map(c => (c === '*' ? '*' : name(c))).join(', '), order = params.get('order')?.split(',').map(o => { const [f, way] = o.split('.'); return `${name(f)} ${way === 'desc' ? 'desc' : 'asc'}`; }).join(', ');
    return [`select coalesce(json_agg(t), '[]') x from (select ${cols} from public.${name(path)}${where.length ? ` where ${where.join(' and ')}` : ''}${order ? ` order by ${order}` : ''} limit ${Math.min(1000, +(params.get('limit') ?? 1000))}) t`, args];
  }

  const faults = {}, asked = {}, heard = {}, fault = origin => faults[origin] ?? {}, cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-max-age': '600' };
  async function answer(req, body) {
    const u = new URL(req.url, 'http://x'), id = who((req.headers.authorization ?? '').replace('Bearer ', '')), address = req.headers['x-pretend-address'] ?? '127.0.0.1', p = u.pathname;
    if (p === '/auth/v1/signup') { const [{ id: fresh }] = await sql('insert into auth.users (id) values (gen_random_uuid()) returning id'); return [200, session(fresh)]; }
    if (p === '/auth/v1/token') { const was = who(body.refresh_token ?? ''), known = was && (await sql('select 1 from auth.users where id = $1', [was])).length; return known ? [200, session(was)] : [400, { code: 'refresh_token_not_found', message: 'Invalid Refresh Token' }]; }
    if (p === '/auth/v1/user') return id ? [200, session(id).user] : [401, {}];
    if (p === '/auth/v1/logout') return [204];
    if (!id) return [401, { message: 'JWT expired' }];
    if (p === '/functions/v1/act') return [200, await act(admin, { ...body, person: id, address })];
    if (p.startsWith('/rest/v1/rpc/')) { const x = (await as('authenticated', id, address, call(p.slice(13), body), plainArgs(body)))[0].x; if (x?.now) x.now += clock[body.in_room] ?? 0; return [200, x]; }
    if (p.startsWith('/rest/v1/') && req.method === 'GET') { const got = (await as('authenticated', id, address, ...table(p.slice(9), u.searchParams)))[0].x; const o = heard[req.headers.origin] ??= { rows: 0, bytes: 0 }; if (p === '/rest/v1/events') { o.rows += got.length; o.bytes += JSON.stringify(got).length; } return [200, got]; }
    return [404, {}];
  }
  const server = http.createServer(async (req, res) => {
    const f = fault(req.headers.origin); if (f.cut) { req.socket.destroy(); return; }
    if (req.method === 'OPTIONS') { res.writeHead(204, cors).end(); return; }
    if (f.delay) await nap(f.delay); let text = ''; try { for await (const c of req) text += c; } catch { return; }
    let code, body; try { [code, body] = await answer(req, text ? JSON.parse(text) : {}); } catch (e) { code = req.url.startsWith('/functions/') ? 500 : 400; body = { message: e.message, code: e.code }; }
    asked[req.headers.origin] = (asked[req.headers.origin] ?? 0) + 1;
    if (f.delay) await nap(f.delay); if (fault(req.headers.origin).cut || Math.random() < (f.lose ?? 0)) { req.socket.destroy(); return; }
    res.writeHead(code, { ...cors, 'content-type': 'application/json' }).end(body === undefined ? '' : JSON.stringify(body));
  });

  /* ---------- live channels: the Phoenix messages of Supabase Realtime over a WebSocket ---------- */
  const lines = new Set(), frame = text => { const b = Buffer.from(text), n = b.length, h = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : (() => { const x = Buffer.alloc(10); x[0] = 0x81; x[1] = 127; x.writeBigUInt64BE(BigInt(n), 2); return x; })(); return Buffer.concat([h, b]); };
  server.on('upgrade', (req, socket) => {
    const origin = req.headers.origin; if (fault(origin).cut) { socket.destroy(); return; }
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${crypto.createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')}\r\n\r\n`);
    const line = { origin, socket, rooms: new Map(), async say(...m) { const f = fault(origin); if (f.delay) await nap(f.delay); if (!f.cut && !socket.destroyed && !(m[3] === 'broadcast' && Math.random() < (f.lose ?? 0))) socket.write(frame(JSON.stringify(m))); } }; lines.add(line);
    let rest = Buffer.alloc(0); const gone = () => { lines.delete(line); socket.destroy(); }; socket.on('close', gone); socket.on('error', gone);
    socket.on('data', chunk => {
      rest = Buffer.concat([rest, chunk]);
      for (;;) {
        if (rest.length < 6) return; let n = rest[1] & 127, at = 2; if (n === 126) { n = rest.readUInt16BE(2); at = 4; } else if (n === 127) { n = Number(rest.readBigUInt64BE(2)); at = 10; }
        if (rest.length < at + 4 + n) return; const mask = rest.subarray(at, at + 4), text = Buffer.from(rest.subarray(at + 4, at + 4 + n)).map((x, i) => x ^ mask[i % 4]), kind = rest[0] & 15; rest = rest.subarray(at + 4 + n);
        if (kind === 8) return gone(); if (kind !== 1) continue;
        const [join, ref, topic, event, body] = JSON.parse(Buffer.from(text).toString()), reply = (status, response = {}) => line.say(join, ref, topic, 'phx_reply', { status, response });
        if (event === 'phx_join') {
          const id = who(body.access_token ?? ''), room = topic.replace('realtime:', '');
          as('authenticated', id, '', 'select private.hears($1) x', [room]).then(([{ x }]) => { if (!x) return reply('error', { reason: 'Unauthorized: You do not have permissions to read from this Channel topic' }); line.rooms.set(room, join); reply('ok', { postgres_changes: [] }); }, () => reply('error', { reason: 'failed' }));
        } else if (event === 'phx_leave') { line.rooms.delete(topic.replace('realtime:', '')); reply('ok'); } else if (event === 'heartbeat') reply('ok');
      }
    });
  });
  const ear = new pg.Client(base); ear.on('error', () => {}); await ear.connect(); await ear.query('listen said');
  let order = Promise.resolve();
  ear.on('notification', ({ payload }) => { order = order.then(async () => {
    const [m] = await sql('select topic, event, payload from realtime.messages where id = $1', [payload]);
    for (const l of lines) if (l.rooms.has(m.topic)) l.say(null, null, `realtime:${m.topic}`, 'broadcast', { type: 'broadcast', event: m.event, payload: m.payload });
  }).catch(() => {}); });
  await new Promise(ok => server.listen(port, '127.0.0.1', ok));
  return {
    url: `http://127.0.0.1:${server.address().port}`, key: KEY, sql, admin, clock, faults, asked, heard, forget,
    /** The line of a page breaks now: what is open is closed, and nothing opens until cut is false again. */
    cut(origin, cut) { (faults[origin] ??= {}).cut = cut; if (cut) for (const l of lines) if (l.origin === origin) l.socket.destroy(); },
    async stop() { for (const l of lines) l.socket.destroy(); server.closeAllConnections(); server.close(); await ear.end().catch(() => {}); await pool.end().catch(() => {}); await data.stop().catch(() => {}); },
  };
}
