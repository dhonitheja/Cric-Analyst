"""The optional match server: the referee's rules in Node, and the database rules in a real Postgres (PGlite)."""
import json
import os
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
SQL = next((ROOT / "supabase" / "migrations").glob("*_matches.sql"))
# npm install --no-save @electric-sql/pglite, or point PGLITE at a node_modules folder that has it.
PG = Path(os.environ.get("PGLITE", ROOT / "node_modules")) / "@electric-sql" / "pglite" / "dist" / "index.js"


def node(code: str):
    r = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=90)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout.strip().splitlines()[-1])


def test_the_referee_scores_a_whole_match_and_refuses_the_rest():
    """Every action goes to the referee with nothing remembered in between, as in the real function."""
    r = node(f"""import fs from 'node:fs'; import {{ rule }} from {json.dumps((ROOT / 'src/engine/referee.js').as_uri())}; import * as C from {json.dumps((ROOT / 'src/engine/sim.js').as_uri())}; import {{ bowlersOf }} from {json.dumps((ROOT / 'src/engine/judge.js').as_uri())};
      const data = JSON.parse(fs.readFileSync({json.dumps(str(ROOT / 'public/data.json'))})), room = {{ room: 'ABCDEF', seed: 7 }}, log = []; let s = C.fresh(7), card = null, refused = [];
      const go = (seat, a) => {{ const x = rule(data, room, log, seat, a, 5); if (!x.event) return false; log.push(x.event); s = C.next(s, x.event); card = x.card ?? card; return true; }};
      go(0, {{ k: 'rules', rules: {{ mode: 'super', lobby: true }} }}); go(0, {{ k: 'name', name: 'A', id: 'a' }}); go(1, {{ k: 'name', name: 'B', id: 'b' }}); go(0, {{ k: 'team', team: 'mi' }}); go(1, {{ k: 'team', team: 'csk' }}); go(0, {{ k: 'ready', on: true }}); go(1, {{ k: 'ready', on: true }});
      refused.push(go(1 - s.tossWon, {{ k: 'choose', bat: true }}), go(2, {{ k: 'again' }})); go(s.tossWon, {{ k: 'choose', bat: true }});
      for (let i = 0; i < 400 && s.phase !== 'over'; i++) {{ const bat = s.bat, bowl = 1 - s.bat;
        if (s.phase === 'bowler') go(bowl, {{ k: 'bowler', id: bowlersOf(data, s.teams[bowl]).find(b => b !== s.score[bat].bowlers.at(-1)) }});
        else if (s.phase === 'ready') {{ refused.push(go(bat, {{ k: 'runup' }})); go(bowl, {{ k: 'runup' }}); }}
        else if (s.phase === 'runup') go(bowl, {{ k: 'ball', pick: {{ ball: 'stock', x: 0, z: -4, tap: 0 }} }}) || go(bowl, {{ k: 'ball', pick: {{ ball: Object.keys(C.BALLS[data.teams[s.teams[bowl]].players[s.score[bat].bowlers.at(-1)].kind])[0], x: 0, z: -4, tap: 0 }} }});
        else if (s.phase === 'ball') {{ go(bat, {{ k: 'hit', shot: {{ type: 'ground', angle: 40, err: .01 }}, out: {{ runs: 6 }}, runs: 6 }}); }}
        else if (s.phase === 'live') {{ go(bat, {{ k: 'run', t: .2 }}); go(bat, {{ k: 'done', r: {{ runs: 6 }} }}); }} }}
      console.log(JSON.stringify({{ phase: s.phase, refused, runs: s.score.map(x => x.runs), card: card && card.sides.map(x => [x.name, x.runs]), id: card?.id }}));""")
    assert r["phase"] == "over" and not any(r["refused"])
    assert r["id"].startswith("ABCDEF") and [x[0] for x in r["card"]] == ["A", "B"] and [x[1] for x in r["card"]] == r["runs"]


def test_no_secret_key_can_reach_the_page():
    page = "".join(p.read_text(encoding="utf-8") for p in (ROOT / "src").rglob("*.js*"))
    assert "SERVICE_ROLE" not in page and "SPORTMONKS_TOKEN" not in page
    assert all(not line.split("=", 1)[1] for line in (ROOT / ".env.example").read_text().splitlines() if "=" in line and not line.startswith("#"))


@pytest.mark.skipif(not PG.exists(), reason="PGlite is not installed")
def test_players_cannot_write_scores_or_read_other_matches():
    r = node(f"""import fs from 'node:fs'; import {{ PGlite }} from {json.dumps(PG.as_uri())}; const db = new PGlite(), out = {{}};
      await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users (id uuid primary key); create schema realtime; create table realtime.messages (id int, topic text); alter table realtime.messages enable row level security;
        create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.me', true), '')::uuid $$; create function realtime.topic() returns text language sql stable as $$ select current_setting('test.topic', true) $$;
        grant usage on schema public, auth, realtime to anon, authenticated, service_role; grant execute on all functions in schema auth to public; create publication supabase_realtime;`);
      await db.exec(fs.readFileSync({json.dumps(str(SQL))}, 'utf8'));
      const id = n => `00000000-0000-4000-8000-${{String(n).padStart(12, '0')}}`; for (let i = 1; i < 15; i++) await db.query('insert into auth.users values ($1)', [id(i)]);
      const as = async (n, q, v = [], role = 'authenticated') => {{ await db.exec(`reset role; select set_config('test.me', '${{n ? id(n) : ''}}', false); set role ${{role}};`); try {{ return (await db.query(q, v)).rows; }} catch (e) {{ return 'no: ' + e.message.slice(0, 40); }} }};
      const one = async (...a) => {{ const r = await as(...a); return Array.isArray(r) ? Object.values(r[0] ?? {{}})[0] : r; }}, join = (n, c, w = false) => one(n, 'select join_room($1, $2)', [c, w]);
      out.made = (await one(1, "select make_room('ABCDEF')")).seat; out.taken = (await one(2, "select make_room('ABCDEF')")).why; out.odd = (await one(1, "select make_room('abc')")).why;
      out.join = (await join(2, 'ABCDEF')).seat; out.back = (await join(2, 'ABCDEF')).seat; out.third = (await join(3, 'ABCDEF')).why; out.watch = (await join(4, 'ABCDEF', true)).seat; out.none = (await join(5, 'ZZZZZZ')).why;
      const add = (seq, n, role = 'service_role') => one(1, `select add_event('ABCDEF', ${{seq}}, '${{id(n)}}', '{{"k":"x"}}')`, [], role);
      out.add = [await add(1, 1), await add(2, 1), await add(1, 2), await add(2, 2)];
      out.cheat = [await add(3, 9, 'authenticated'), await one(1, "insert into room_events values ('ABCDEF', 9, gen_random_uuid(), '{{}}')"), await one(1, "update rooms set seed = 1"), await one(1, "insert into results (id, card) values ('x', '{{}}')"), await one(1, "delete from room_events")].every(x => String(x).startsWith('no: permission denied'));
      out.see = []; for (const n of [1, 2, 4, 5]) out.see.push((await as(n, 'select * from room_events')).length + (await as(n, 'select * from rooms')).length);
      out.anon = [await one(0, 'select * from rooms', [], 'anon'), await one(0, "select make_room('QQQQQQ')", [], 'anon')].every(x => String(x).startsWith('no: permission denied'));
      await as(1, `insert into results (id, host, guest, card) values ('r1', '${{id(1)}}', '${{id(2)}}', '{{}}')`, [], 'service_role'); out.results = [(await as(1, 'select * from results')).length, (await as(4, 'select * from results')).length]; out.tries = await one(1, 'select * from tries');
      let why; for (let i = 0; i < 40; i++) why = (await join(6, 'ZZZZZZ')).why; out.guessing = why; for (let i = 0; i < 25; i++) why = (await one(7, `select make_room('AAAAA${{String.fromCharCode(65 + i)}}')`)).why; out.flood = why;
      let how = []; for (let i = 3; i < 50; i++) how.push(await add(i, 100 + i)); out.fast = how.find(x => x !== 'ok'); for (let i = 0; i < 9; i++) why = await join(8 + i % 6, 'AAAAAB', true); out.fans = why.seat;
      console.log(JSON.stringify(out));""")
    assert r == {"made": 0, "taken": "taken", "odd": "bad", "join": 1, "back": 1, "third": "full", "watch": 2, "none": "none", "add": ["ok", "again", "late", "ok"], "cheat": True, "see": [3, 3, 3, 0],
                 "anon": True, "results": [1, 0], "tries": "no: permission denied for table tries", "guessing": "slow", "flood": "slow", "fast": "slow", "fans": 2}


def test_the_browser_side_keeps_order_and_repeats_only_what_was_lost():
    """A fake server that drops the first reply: the action is sent again under the same number, and balls arrive in order."""
    r = node(f"""import {{ connectCloud, cloudOn }} from {json.dumps((ROOT / 'src/engine/cloud.js').as_uri())}; const rows = [], sent = [], heard = []; let live, status, tries = 0;
      const channel = {{ on(kind, f, fn) {{ if (kind === 'postgres_changes') live = fn; return channel; }}, subscribe(fn) {{ status = fn; setTimeout(() => fn('SUBSCRIBED')); return channel; }}, track: async () => {{}}, send() {{}}, presenceState: () => ({{}}) }};
      const query = {{ select: () => query, eq: () => query, gt: (k, n) => (query.n = n, query), order: () => query, limit: async () => ({{ data: rows.filter(x => x.seq > query.n) }}) }};
      const db = {{ rpc: async () => ({{ data: {{ seat: 1, seed: 9 }} }}), auth: {{ getUser: async () => ({{ data: {{ user: {{ id: 'u' }} }} }}) }}, from: () => query, channel: () => channel, removeChannel() {{}},
        functions: {{ invoke: async (n, {{ body }}) => {{ sent.push(body.nonce); if (!rows.some(x => x.nonce === body.nonce)) rows.push({{ seq: rows.length + 1, nonce: body.nonce, body: body.action }}); if (!tries++) return {{ error: {{}} }}; return {{ data: {{ ok: 1 }} }}; }} }} }};
      rows.push({{ seq: 1, body: {{ k: 'old' }} }}); let begun;
      const c = connectCloud({{ room: 'ABCDEF', seat: 1 }}, {{ start: (s, n) => {{ begun = [s, n]; }}, say: m => heard.push(m.k), who() {{}}, ready() {{}}, fail: t => heard.push(t) }}, () => {{}}, {{ start: async () => db }});
      c.send({{ k: 'one' }}); c.send({{ k: 'two' }}); await new Promise(r => setTimeout(r, 2200)); rows.push({{ seq: 4, body: {{ k: 'three' }} }}, {{ seq: 5, body: {{ k: 'four' }} }}); live({{ new: rows[4] }}); live({{ new: rows[4] }}); await new Promise(r => setTimeout(r, 100)); c.close();
      console.log(JSON.stringify([cloudOn, begun, heard, sent.length, new Set(sent).size]));""")
    assert r == [False, [9, 1], ["old", "one", "two", "three", "four"], 3, 2]
