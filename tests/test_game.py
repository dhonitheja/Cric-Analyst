"""The two-player match: physics and rules in web/sim.js (run in Node), and the connection in web/link.js."""
import json
import re
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
ENGINE = ROOT / "src" / "engine"
PUBLIC = ROOT / "public"
STYLES = ROOT / "src" / "styles"
GAME_SRC = ROOT / "src" / "game"
DIST = ROOT / "dist"


def js(body: str):
    code = f"import * as C from {json.dumps((ENGINE / 'sim.js').as_uri())};\nconst out = (() => {{ {body} }})();\nconsole.log(JSON.stringify(out));"
    r = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


SETUP = """
const bowler = { kind: 'pace', style: 'Right-arm fast', bowl: [0, 0, 0] }, right = { hand: 'R', bat: [0, 0, 0] }, left = { hand: 'L', bat: [0, 0, 0] };
const far = Array.from({ length: 11 }, () => [0, 60, '']);
const good = (x = 0, z = -4) => ({ ...C.delivery(bowler, 'straight', { x, z }, 0, 1), x, z });
const start = (s = C.fresh(1)) => [{ k: 'team', by: 0, team: 'mi' }, { k: 'team', by: 1, team: 'csk' }, { k: 'choose', by: s.tossWon, bat: s.tossWon === 0 }, { k: 'bowler', by: 1, id: 'a' }].reduce(C.next, s);
const ball = (s, r) => [{ k: 'runup', by: 1 - s.bat }, { k: 'ball', by: 1 - s.bat, d: {} }, { k: 'hit', by: s.bat, out: {} }, { k: 'done', by: s.bat, r: { runs: 0, extra: '', wicket: '', ...r } }].reduce(C.next, s);
const nextOver = (s, id) => C.next(s, { k: 'bowler', by: 1 - s.bat, id });
"""


def test_ball_lands_where_aimed_and_reaches_the_batter():
    for x, z in ((0, -8), (-.5, -4), (.3, 0)):
        p, bat, stumps = js(SETUP + f"const d = good({x}, {z}), f = C.flight(d); return [f.at(f.bounce), f.at(f.bat), f.at(f.stumps)];")
        assert p == pytest.approx([x, .036, z], abs=.01)
        assert bat[2] == pytest.approx(-8.6) and stumps[2] == pytest.approx(-10.06) and 0 < bat[1] < 2


def test_swing_and_spin_move_the_right_way():
    r = js("""const at = (kind, ball) => { const f = C.flight({ ...C.delivery({ kind, style: 'Right-arm', bowl: [0, 0, 0] }, ball, { x: 0, z: -4 }, 0, 1), x: 0 }); return f.at(f.stumps)[0] - f.at(f.bounce)[0]; };
        return [at('off', 'stock') - at('off', 'arm'), at('leg', 'stock') - at('leg', 'arm'), at('pace', 'in') - at('pace', 'straight'), at('pace', 'away') - at('pace', 'straight')];""")
    assert r[0] > 0 > r[1] and r[2] > 0 > r[3]


def test_late_release_is_a_no_ball_and_good_timing_is_accurate():
    r = js("""const b = { kind: 'pace', style: '', bowl: [0, 0, 0] }, miss = tap => { let s = 0; for (let i = 0; i < 400; i++) s += Math.abs(C.delivery(b, 'straight', { x: 0, z: -4 }, tap, i).x); return s / 400; };
        return [C.delivery(b, 'straight', { x: 0, z: -4 }, .2, 1).noBall, C.delivery(b, 'straight', { x: 0, z: -4 }, null, 1).noBall, C.delivery(b, 'straight', { x: 0, z: -4 }, .05, 1).noBall, miss(0), miss(.15)];""")
    assert r[:3] == [True, True, False] and r[3] < r[4] / 3


def test_missing_a_straight_ball_is_bowled_and_a_wide_is_a_wide():
    r = js(SETUP + "return [[0, null], [0, { type: 'ground', angle: 0, err: .5 }], [-.5, null], [-1.3, null]].map(([x, shot]) => C.play(good(x, -6), right, shot, far).how);")
    assert set(r[:2]) <= {"bowled", "lbw"} and r[2:] == ["left", "wide"]


def test_lbw_follows_the_law():
    """In line and hitting is out, unless it pitched outside leg, or hit outside off with a shot offered."""
    r = js(SETUP + """const at = (x, z, hit) => { let d = good(x, z), lo = -40, hi = 40;      // bend the ball until it reaches the batter at x = hit
          for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2, f = C.flight({ ...d, turn: mid }); if (f.at(f.bat)[0] < hit) lo = mid; else hi = mid; } return { ...d, turn: lo }; };
        const inline = at(0, -6, .02);
        return [C.lbw(inline, false, true), C.lbw(at(.4, -6, .1), false, true), C.lbw(at(.4, -6, .1), true, true), C.lbw(at(-.6, -6, -.2), false, true), C.lbw(at(-.6, -6, -.2), false, false), C.lbw(at(0, 1, 0), false, true)].map(o => o.how);""")
    assert r == ["lbw", "pads", "lbw", "pads", "lbw", "pads"]      # the last one is short and goes over


def test_pace_follows_the_bowlers_style_and_air_slows_the_ball():
    speeds = js("""return ['Right-arm fast', 'Right-arm fast-medium', 'Left-arm medium-fast', 'Right arm medium'].map(style => { let s = 0;
          for (let i = 0; i < 200; i++) s += C.kph(C.delivery({ kind: 'pace', style, bowl: [0, 0, 0] }, 'straight', { x: 0, z: -4 }, 0, i)); return s / 200; });""")
    assert speeds == sorted(speeds, reverse=True) and 140 < speeds[0] < 148 and 120 < speeds[3] < 128
    arrive, plain = js(SETUP + "const d = good(), f = C.flight(d); return [f.bounce, 13.1 / d.speed];")
    assert 1.03 < arrive / plain < 1.08


def test_pro_level_is_faster_tighter_and_only_the_starter_picks_it():
    r = js(SETUP + """const s = C.fresh(1), pro = C.next(s, { k: 'level', by: 0, pro: true }); let easy = 0, hard = 0;
        for (let i = 0; i < 300; i++) { const shot = { type: 'ground', angle: 0, err: .23 }, d = { ...good(-.3), seed: i }; easy += C.play(d, right, shot, far).path.length > 0; hard += C.play({ ...d, pro: true }, right, shot, far).path.length > 0; }
        return [s.pro, pro.pro, C.next(s, { k: 'level', by: 1, pro: true }).pro, C.slow({ pro: true }) > C.slow({}), easy > hard, ball(start(pro), {}).pro];""")
    assert r == [False, True, False, True, True, True]


def test_a_well_hit_straight_drive_usually_beats_the_bowler():
    stopped = js(SETUP + """const f = [[-.75, 6.6, 'bowler'], [0, -60, '']]; let n = 0;
        for (let i = 0; i < 300; i++) { const o = C.play({ ...good(-.1, -4), seed: i }, right, { type: 'ground', angle: 0, err: 0 }, f); n += o.who === 0 && o.at < 1; } return n / 300;""")
    assert .05 < stopped < .5


def test_outcomes_match_the_ipl():
    """Computer against computer with real squads, compared with overs 19 and 20 of IPL 2024 to 2026 (first innings, 2,453 balls)."""
    r = node(f"""import fs from 'node:fs'; import * as C from {json.dumps((ENGINE / 'sim.js').as_uri())}; import * as B from {json.dumps((ENGINE / 'bot.js').as_uri())}; import {{ spotsFor }} from {json.dumps((ENGINE / 'fields.js').as_uri())};
    const D = JSON.parse(fs.readFileSync({json.dumps(str(PUBLIC / 'data.json'))})), keys = Object.keys(D.teams), roll = C.dice(77), pick = l => l[Math.floor(roll() * l.length)], n = {{ runs: 0, legal: 0, W: 0 }};
    for (let i = 0; i < 12000; i++) {{
      const a = D.teams[pick(keys)], b = D.teams[pick(keys)], w = b.players[pick(b.sheets[''].BAT_FIRST.sequence)], q = a.players[a.sheets[''].BAT_FIRST.order[Math.floor(roll() * 5)]], left = q.hand === 'L';
      const field = [...spotsFor(D.fields, q, w, pick(['MID', 'DEATH']), pick(['attack', 'standard', 'defend'])).map(p => [p.x, p.z, '']), [(/left/i.test(w.style) ? 1 : -1) * .75, 6.6, 'bowler'], [left ? .5 : -.5, w.kind === 'pace' ? -17.5 : -11.8, 'keeper']];
      const k = B.pickBall(w, left, roll), d = C.delivery(w, k.ball, k.aim, k.tap, Math.floor(roll() * 2 ** 31)), o = C.play(d, q, B.pickShot(d, q, field, roll), field), v = C.verdict(d, q, o, B.pickRuns(o, roll), false);
      if (v.extra) continue;
      n.legal++; n.runs += v.runs; const key = v.wicket ? 'W' : v.runs; n[key] = (n[key] ?? 0) + 1;
    }} console.log(JSON.stringify(n));""")
    share = {k: 100 * r[k] / r["legal"] for k in ("0", "1", "2", "4", "6", "W")}
    ipl = {"0": 19.3, "1": 31.0, "2": 9.7, "4": 15.6, "6": 12.6, "W": 11.4}
    assert all(abs(share[k] - ipl[k]) < 4 for k in ipl), share
    assert 9.5 < 6 * r["runs"] / r["legal"] < 12.5


def test_wides_depend_on_the_batters_hand():
    assert js(SETUP + "return [C.isWide(good(.7, -8), false), C.isWide(good(.7, -8), true), C.isWide(good(-.7, -8), false), C.isWide(good(-.7, -8), true)];") == [True, False, False, True]


def test_well_timed_shots_go_where_aimed():
    r = js(SETUP + """return [right, left].flatMap(b => [-60, 0, 60].map(angle => { const p = C.play(good(angle < 0 ? (b === left ? .4 : -.4) : 0), b, { type: 'ground', angle, err: 0 }, far).path; const q = p[Math.min(20, p.length - 1)]; return [q[0], q[2] + 8.4]; }));""")
    (off, off_z), (mid, mid_z), (leg, leg_z) = r[:3]
    assert off < -5 and leg > 5 and abs(mid) < 4 and mid_z > 10          # off side is -x for a right-hander
    assert r[3][0] > 5 and r[5][0] < -5                                  # and +x for a left-hander


def test_lofted_shot_carries_for_six_and_ground_shot_for_four():
    r = js(SETUP + "const g = [[0, -60, '']]; return ['loft', 'ground'].map(type => { let best = 0; for (let i = 0; i < 40; i++) best = Math.max(best, C.play({ ...good(), seed: i }, right, { type, angle: 0, err: 0 }, g).runs); return best; });")
    assert r == [6, 4]


def test_outcomes_are_sane_for_any_shot():
    """Random balls and shots: the ball stays above ground and inside the ground, and every ball ends."""
    bad = js(SETUP + """const roll = C.dice(3), bad = [];
        const field = [[-20, 3, ''], [19, 4, ''], [-9, 20, ''], [9, 20, ''], [-60, -9, ''], [55, 23, ''], [21, 57, ''], [-21, 57, ''], [11, -24, ''], [-.75, 6.6, 'bowler'], [-.5, -17.5, 'keeper']];
        for (let i = 0; i < 3000; i++) {
          const d = C.delivery(bowler, ['straight', 'in', 'away', 'slower'][i % 4], { x: roll() * 3 - 1.5, z: roll() * 10 - 9 }, roll() * .5 - .25, i);
          const o = C.play(d, i % 2 ? right : left, { type: ['ground', 'loft', 'block'][i % 3], angle: roll() * 360 - 180, err: roll() * .5 - .25 }, field), r = C.verdict(d, right, o, [0, 1, 2, 3], i % 5 === 0);
          const ok = o.path.every(p => p.every(Number.isFinite) && p[1] >= .03 && Math.hypot(p[0], p[2]) < 67.5) && o.end > 0 && o.end < 25 && [0, 1, 2, 3, 4, 5, 6].includes(r.runs) && JSON.stringify(o).length < 40000;
          if (!ok) bad.push([i, o.how, o.end, r]);
        } return bad.slice(0, 3);""")
    assert bad == []


def test_running_and_run_outs():
    out = "{ path: [[0, 0, 0]], end: 7, runs: 0 }"
    r = js(f"return [[], [.5], [.5, 1], [.5, 1, 2], [5], [8]].map(c => C.running({out}, c));")
    assert [(x["runs"], x["runOut"]) for x in r] == [(0, False), (1, False), (2, False), (2, True), (0, True), (0, False)]
    assert js("return C.running({ path: [[0, 0, 0]], end: 3, runs: 4, boundary: true }, [1]);") == {"runs": 4, "runOut": False}


def test_no_ball_and_free_hit_save_the_batter():
    r = js("const o = { how: 'bowled', path: [], end: .5, runs: 0, wicket: true }; return [[false, false], [true, false], [false, true]].map(([noBall, free]) => C.verdict({ noBall }, {}, o, [], free).wicket);")
    assert r == ["bowled", "", ""]


def test_innings_flow():
    r = js(SETUP + """let s = start(); const seen = [[s.phase, s.bat]];
        s = ball(s, { runs: 1 }); seen.push([s.score[0].striker, s.score[0].partner]);
        s = ball(s, { extra: 'wide' }); seen.push([s.score[0].runs, s.score[0].balls]);
        s = ball(s, { extra: 'no-ball', runs: 4 }); seen.push([s.score[0].runs, s.freeHit]);
        s = ball(s, { wicket: 'caught' }); seen.push([s.score[0].wickets, s.score[0].striker, s.freeHit]);
        for (let i = 0; i < 4; i++) s = ball(s, {}); seen.push([s.phase, s.score[0].balls]);
        seen.push(nextOver(s, 'a') === s); s = nextOver(s, 'b');
        for (let i = 0; i < 6; i++) s = ball(s, { runs: 2 }); seen.push([s.phase, s.innings, s.bat, s.score[0].runs]);
        s = nextOver(s, 'c'); for (let i = 0; i < 3; i++) s = ball(s, { runs: 6 }); seen.push([s.phase, s.score[1].runs]);
        s = ball(s, { runs: 6 }); seen.push([s.phase, s.result]); return seen;""")
    assert r == [["ready", 0], [1, 0], [2, 1], [7, True], [1, 2, False], ["bowler", 6], True, ["bowler", 1, 1, 19], ["ready", 18],
                 ["over", {"winner": 1, "text": "by 3 wickets"}]]


def test_all_out_and_tie():
    r = js(SETUP + """let s = start(); for (let i = 0; i < 3; i++) s = ball(s, { wicket: 'bowled' }); const out = [s.innings, s.score[0].wickets];
        s = nextOver(s, 'c'); for (let i = 0; i < 6; i++) s = ball(s, {}); s = nextOver(s, 'd'); for (let i = 0; i < 6; i++) s = ball(s, {}); return [out, s.result];""")
    assert r == [[1, 3], {"winner": None, "text": "Match tied"}]


def test_messages_out_of_turn_change_nothing():
    r = js(SETUP + """const s = start(), up = C.next(s, { k: 'runup', by: 1 }), done = { k: 'done', by: 0, r: { runs: 6, extra: '', wicket: '' } };
        const live = ball(s, {}) && [{ k: 'ball', by: 1, d: {} }, { k: 'hit', by: 0, out: {} }].reduce(C.next, up);
        return [C.next(s, { k: 'runup', by: 0 }) === s, C.next(s, done) === s, C.next(live, { ...done, by: 1 }) === live, C.next(live, { ...done, r: { ...done.r, runs: 60 } }) === live, C.next(s, { k: 'team', by: 0, team: 'x' }) === s];""")
    assert r == [True] * 5


def test_every_team_can_play():
    data = json.loads((PUBLIC / "data.json").read_text(encoding="utf-8"))
    kinds = js("return Object.keys(C.BALLS);")
    for t in data["teams"].values():
        sheet = t["sheets"][""]["BAT_FIRST"]
        assert len(sheet["order"]) == 11 and all(t["players"][p]["hand"] in ("L", "R") for p in sheet["order"])
        assert len(set(sheet["sequence"])) >= 2 and all(t["players"][p]["kind"] in kinds for p in sheet["sequence"])


def test_page_and_script_agree():
    html = (ROOT / "game.html").read_text(encoding="utf-8")
    assert not re.findall(r'(?:src|href)="https?://', html)
    if (DIST / "game.html").exists():
        built = (DIST / "game.html").read_text(encoding="utf-8")
        assert not re.findall(r'(?:src|href)="https?://', built)


# ---------- the connection between the two browsers (src/engine/link.js) ----------

LINK = f"import {{ Host, Guest, newMatch, joinMatch, connect, frame, frames }} from {json.dumps((ENGINE / 'link.js').as_uri())};"
PAIR = """
const wire = () => { const w = { got: [], open: true, send: x => { if (w.open) w.got.push(structuredClone(x)); }, close: () => { w.open = false; } }; return w; };
const match = newMatch(), told = [], here = [];
const host = new Host(match, { say: m => told.push(m), who: h => here.push(h), save() {} });
const guest = (log = []) => ({ log, old: null, side: new Guest({ start: (seed, old) => { log.old = old; }, say: m => log.push(m) }) });
// Joins guest g through fresh wires; pump() carries everything both ways until it is quiet.
const join = (g, token) => { const down = wire(), up = wire(); g.side.synced = false; g.side.conn = up; host.hear(down, { hello: token });
  const pump = () => { while (down.got.length || up.got.length) { down.got.splice(0).forEach(d => g.side.hear(d)); up.got.splice(0).forEach(d => host.hear(down, d)); } }; pump(); return { down, up, pump }; };
"""


def link(body: str):
    code = f"{LINK}\nconst out = (() => {{ {PAIR} {body} }})();\nconsole.log(JSON.stringify(out));"
    r = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_both_players_see_the_same_messages_in_the_same_order():
    a, b = link("""host.add({ i: 0 }, 0); const g = guest(), w = join(g, 'G');
        g.side.send({ i: 1, by: 0 }); host.add({ i: 2 }, 0); w.pump(); g.side.send({ i: 3 }); w.pump(); return [told, g.log];""")
    assert a == b and sorted(m["i"] for m in a) == [0, 1, 2, 3]
    assert {m["i"]: m["by"] for m in a} == {0: 0, 1: 1, 2: 0, 3: 1}            # nobody can speak as the other player


def test_a_dropped_connection_loses_and_repeats_nothing():
    a, b, left = link("""const g = guest(); let w = join(g, 'G'); g.side.send({ i: 0 }); w.pump();
        g.side.send({ i: 1 }); w.up.got.splice(0).forEach(d => host.hear(w.down, d)); w.down.got.length = 0;   // arrived, but the answer was lost
        g.side.send({ i: 2 }); w.up.got.length = 0;                                                            // lost on the way to the starter
        g.side.conn = null; host.lost(w.down); g.side.send({ i: 3 }); host.add({ i: 4 }, 0);                    // both carry on while apart
        w = join(g, 'G'); return [told.map(m => m.i), g.log.map(m => m.i), g.side.unsent.length];""")
    assert a == b and left == 0 and sorted(a) == [0, 1, 2, 3, 4]


def test_a_refreshed_player_catches_up():
    a, b, old = link("""const g = guest(); let w = join(g, 'G'); g.side.send({ i: 0 }); host.add({ i: 1 }, 0); w.pump();
        const again = guest(); again.side.start = (seed, old) => { again.log.old = old; again.side.send({ i: 2 }); };
        w = join(again, 'G'); return [told, again.log, again.log.old];""")
    assert a == b and old == 2 and sorted(m["i"] for m in a) == [0, 1, 2] and a[-1]["i"] == 2


def test_a_third_browser_is_refused_and_cannot_speak():
    full, count, here = link("""const g = guest(); join(g, 'G'); const w = wire(); host.hear(w, { hello: 'X' }); host.hear(w, { m: { i: 9 } });
        host.hear(w, null); host.hear(w, { hello: '' }); return [w.got, told.length, here];""")
    assert full == [{"full": True}] and count == 0 and here == [True]


def test_bad_or_huge_messages_are_ignored():
    assert link("const g = guest(), w = join(g, 'G'); for (const m of [1, 'x', [1], null, { x: 'y'.repeat(20000) }]) host.hear(w.down, { m }); return told.length;") == 0


def test_relay_packets_survive_being_joined_and_cut():
    sizes, kinds, left = link("""const all = [0, 5, 127, 128, 20000].map(n => frame(0x30, new Uint8Array(n).fill(7))), bytes = new Uint8Array(all.flatMap(f => [...f]));
        let rest = new Uint8Array(0); const got = [];
        for (let i = 0; i < bytes.length; i += 997) { const r = frames(new Uint8Array([...rest, ...bytes.slice(i, i + 997)])); got.push(...r.list); rest = r.rest; }
        return [got.map(f => f.body.length), got.map(f => f.type), rest.length];""")
    assert sizes == [0, 5, 127, 128, 20000] and set(kinds) == {3} and left == 0


def test_a_relay_gets_its_sign_in_but_never_in_the_address():
    code = f"import {{ RELAYS, mqtt, frames }} from {json.dumps((ENGINE / 'link.js').as_uri())};" + """
    const got = []; globalThis.WebSocket = class { constructor(url) { this.url = url; this.readyState = 1; setTimeout(() => this.onopen()); }
      send(b) { const { body } = frames(b).list[0], at = 10, parts = []; for (let i = at; i < body.length;) { const n = body[i] * 256 + body[i + 1]; parts.push(new TextDecoder().decode(body.slice(i + 2, i + 2 + n))); i += 2 + n; } got.push([this.url, body[7], parts.slice(1)]); } close() {} };
    RELAYS.forEach(u => mqtt(u, 't', { up() {}, hear() {} }, false)); setTimeout(() => { console.log(JSON.stringify(got)); process.exit(); }, 50);"""
    r = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr
    plain, plain2, web = json.loads(r.stdout)
    assert plain[1:] == plain2[1:] == [2, []] and "@" not in web[0] and web[1:] == [0xC2, ["public", "public"]]
    assert re.fullmatch(r"wss://[^/:]+/mqtt", web[0])                          # port 443: other ports are blocked on many networks


def test_two_browsers_play_through_relays_that_copy_drop_and_scramble():
    """Both relays carry everything; one then dies. Nothing is lost, doubled or readable on the way."""
    code = LINK + """
    const nets = [], seen = []; const relay = (url, topic, on) => { const n = { url, topic, on, dead: false }; nets.push(n); setTimeout(on.up, url === 'a' ? 5 : 40);
      return { send: (to, bytes) => { if (n.dead) return; seen.push(new TextDecoder().decode(bytes)); nets.forEach(m => { if (m.url === url && m.topic === to && !m.dead) setTimeout(() => m.on.hear(bytes), url === 'a' ? 3 : 9); }); }, close() { n.dead = true; } }; };
    const opt = { relays: ['a', 'b'], relay }, logs = [[], []], pause = ms => new Promise(r => setTimeout(r, ms)), fails = [];
    const until = async ok => { for (let i = 0; i < 2000 && !ok(); i++) await pause(10); }, heard = n => () => logs.every(l => l.length >= n);   // a busy computer is slow to make keys
    const on = i => ({ start() {}, say: m => logs[i].push(m), who() {}, fail: x => fails.push(x) });
    const m = newMatch(), host = connect(m, on(0), () => {}, opt), guest = connect(joinMatch(m.room), on(1), () => {}, opt);
    host.send({ k: 'secret', i: 0 }); guest.send({ i: 1 }); await until(heard(2)); nets.filter(n => n.url === 'a').forEach(n => { n.dead = true; });
    guest.send({ i: 2 }); host.send({ i: 3 }); await until(heard(4));
    const third = connect(joinMatch(m.room), on(1), () => {}, opt); await until(() => fails.length); await pause(100); [host, guest, third].forEach(x => x.close());
    console.log(JSON.stringify([logs, fails, seen.some(s => s.includes('secret') || s.includes(m.room)), nets.some(n => n.topic.includes(m.room))]));"""
    r = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr
    (a, b), fails, readable, named = json.loads(r.stdout)
    assert a == b and sorted(m["i"] for m in a) == [0, 1, 2, 3]
    assert fails == ["That match already has two players."] and not readable and not named


def test_handshake_survives_storage_error_and_second_relay_coming_up_late():
    """If sessionStorage throws, both players still join and never see the invite screen as the guest."""
    code = LINK + """
    const nets = []; const relay = (url, topic, on) => { const n = { url, topic, on }; nets.push(n);
      const up = () => setTimeout(on.up, url === 'a' ? 5 : 400); up();
      return { send: (to, bytes) => { nets.forEach(m => { if (m.url === 'b' && m.topic === to && url === 'b') setTimeout(() => m.on.hear(bytes), 5); }); }, close() {} }; };
    const opt = { relays: ['a', 'b'], relay }, pause = ms => new Promise(r => setTimeout(r, ms));
    const until = async ok => { for (let i = 0; i < 1000 && !ok(); i++) await pause(10); };
    const who = [[], []], guestStates = []; let guestS = false;
    const on = i => ({ start() { if (i) { guestS = true; guestStates.push(who[1].at(-1)?.[0] ?? 0); } }, say() {}, who: w => who[i].push(w), fail() {} });
    const boom = () => { throw new Error('storage full'); };
    const m = newMatch(), host = connect(m, on(0), boom, opt), guest = connect(joinMatch(m.room), on(1), boom, opt);
    await until(() => (who[0].at(-1)?.[0] === 2) && guestS);
    [host, guest].forEach(x => x.close());
    console.log(JSON.stringify([who[0].at(-1), who[1].at(-1), guestStates]));"""
    r = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr
    host_who, guest_who, guest_states = json.loads(r.stdout)
    assert host_who == [2, True, True] and guest_who == [2, True, True] and guest_states == [2]


def node(code: str):
    r = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_a_wrong_code_gives_up_even_after_a_refresh():
    fails, asked = node(LINK + """
    const relay = (url, topic, on) => { setTimeout(on.up, 5); return { send() {}, close() {} }; };
    const fails = [], on = { start() {}, say() {}, who() {}, fail: x => fails.push(x) }, pause = ms => new Promise(r => setTimeout(r, ms));
    const m = joinMatch('ABCDEF'), first = connect(m, on, () => {}, { relays: ['a'], relay, wait: 3000 }); await pause(2500); first.close();
    const asked = m.asked; connect(m, on, () => {}, { relays: ['a'], relay, wait: 3000 });
    for (let i = 0; i < 1500 && !fails.length; i++) await pause(10);
    console.log(JSON.stringify([fails, m.asked === asked]));""")
    assert len(fails) == 1 and fails[0].startswith("No match found for ABCDEF") and asked


def test_the_computer_plays_a_whole_legal_match():
    """A scripted human against the computer: the match ends, both sides bat, and a refresh in the middle carries on."""
    phase, result, overs, bowlers, by = node(f"""import * as C from {json.dumps((ENGINE / 'sim.js').as_uri())};
    import {{ playComputer, soloMatch }} from {json.dumps((ENGINE / 'bot.js').as_uri())};
    const man = {{ hand: 'R', bat: [0, 0, 0] }}, arm = {{ kind: 'pace', style: 'Right-arm fast', bowl: [0, 0, 0] }}, match = {{ ...soloMatch(), seed: 5 }};
    const field = [[-20, 3, ''], [19, 4, ''], [-9, 20, ''], [9, 20, ''], [-60, -9, ''], [55, 23, ''], [21, 57, ''], [-21, 57, ''], [11, -24, ''], [-.75, 6.6, 'bowler'], [-.5, -17.5, 'keeper']];
    const view = () => ({{ teams: ['mi', 'csk'], batter: man, bowler: arm, field, bowlers: ['x', 'y'] }}), pause = ms => new Promise(r => setTimeout(r, ms));
    let S, link, by = new Set(), seen = '';
    const on = {{ start(seed) {{ S = C.fresh(seed); }}, say(m) {{ by.add(m.by); S = C.next(S, m); }}, who() {{}}, ready() {{}} }};
    const open = () => {{ link = playComputer(match, on, () => {{}}, view, {{ roll: C.dice(9), wait: .004 }}); }};
    open(); let refreshed = false;
    for (let i = 0; i < 8000 && S.phase !== 'over'; i++) {{
      await pause(2); const me = S.bat === 0, stamp = JSON.stringify([S.phase, S.score]); if (stamp === seen) continue; seen = stamp;
      if (!refreshed && S.innings === 1 && S.phase === 'ready') {{ refreshed = true; link.close(); open(); }}
      if (S.phase === 'teams') link.send({{ k: 'team', team: 'mi' }});
      else if (S.phase === 'toss' && S.tossWon === 0) link.send({{ k: 'choose', bat: true }});
      else if (S.phase === 'bowler' && !me) link.send({{ k: 'bowler', id: S.score[1].bowlers.at(-1) === 'a' ? 'b' : 'a' }});
      else if (S.phase === 'ready' && !me) {{ link.send({{ k: 'runup' }}); link.send({{ k: 'ball', d: C.delivery(arm, 'straight', {{ x: -.2, z: -4 }}, 0, i) }}); }}
      else if (S.phase === 'ball' && me) {{ const out = C.play(S.ball, man, {{ type: 'ground', angle: 0, err: .05 }}, field); link.send({{ k: 'hit', out }}); link.send({{ k: 'done', r: C.verdict(S.ball, man, out, [], S.freeHit) }}); }}
    }}
    link.close(); console.log(JSON.stringify([S.phase, S.result ?? null, S.score.map(s => s.balls), S.score.map(s => s.bowlers.length), [...by].sort()]));""")
    assert phase == "over" and result and all(0 < n <= 12 for n in overs) and all(n >= 1 for n in bowlers) and by == [0, 1]


def test_match_codes_are_long_enough_not_to_be_guessed():
    a, b = link("return [newMatch(), joinMatch('ABCDEF')];")
    assert re.fullmatch("[A-HJKMNP-Z]{6}", a["room"]) and len(a["token"]) == 16 and a["token"] != b["token"] and (a["seat"], b["seat"]) == (0, 1)


def test_batters_hold_the_bat_the_right_way_round():
    """Right-handers have the left hand on top; the game mirrors the figure for left-handers."""
    code = f"""globalThis.matchMedia = () => ({{ matches: false }}); const G = await import({json.dumps((ENGINE / 'ground.js').as_uri())}), p = G.POSES.bat, h = G.grip(p);
    console.log(JSON.stringify([h.both, h.hands[0].distanceTo(p.toe), h.hands[1].distanceTo(p.toe), p.hands[0].x < p.hands[1].x]));"""
    r = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr
    both, right, left, right_is_minus_x = json.loads(r.stdout)
    assert both and left > right and right_is_minus_x


def test_every_player_in_a_game_line_up_has_a_known_hand_and_arm():
    for team in json.loads((PUBLIC / "data.json").read_text(encoding="utf-8"))["teams"].values():
        sheet, players = team["sheets"][""]["BAT_FIRST"], team["players"]
        assert all(players[p]["hand"] in ("L", "R") for p in sheet["order"])
        assert all(players[p]["style"] for p in sheet["sequence"])


def test_game_does_not_reuse_the_analyst_pages_ids():
    """Both pages share style.css, where a rule such as #teams on phones would hide the other page's element."""
    ids = set(re.findall(r'id="([\w-]+)"', (GAME_SRC / "GameApp.jsx").read_text(encoding="utf-8")))
    css = re.sub(r"\{[^}]*\}", "{}", (STYLES / "style.css").read_text(encoding="utf-8").replace("@media", ""))
    assert ids & set(re.findall(r"#([a-z][\w-]*)", css)) <= {"toss"}          # #toss is only styled inside .dock


def test_a_person_can_hit_the_ball():
    """Someone who is usually 0.1 s out still gets bat on most balls, and has time to see even the fastest one."""
    contact, wait = js(SETUP + """const roll = C.dice(5), n = 600; let hit = 0;
        for (let i = 0; i < n; i++) { const err = (roll() + roll() + roll() + roll() - 2) * .18; hit += C.play({ ...good(-.3, -4), seed: i }, right, { type: 'ground', angle: 0, err }, far).path.length > 0; }
        return [hit / n, C.flight(good()).bat / C.SLOW - C.SWING];""")
    assert contact > .9 and wait > .85
