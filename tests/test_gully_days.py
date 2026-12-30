"""Gully Days: the lane decides the score, every match can be worked out again from its log, and nothing kept is lost. All of it runs in Node."""
import json
import re
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
LANE = SRC / "gully"


def js(body: str):
    names = {"C": "engine/sim.js", "L": "gully/lane.js", "M": "gully/match.js", "G": "gully/game.js", "F": "gully/fixture.js"}
    code = f"""{' '.join(f'import * as {k} from {json.dumps((SRC / v).as_uri())};' for k, v in names.items())}
    /** The last over again, with the ball on its way. */
    const last = (rules = {{}}) => {{ const m = F.lastOver(); Object.assign(m.setup.rules, rules); let s = M.fold(m); s = M.add(m, s, {{ k: 'runup', by: 1 }}); const d = M.bowl(m, s, M.pickDelivery(m, s, C.dice(M.luck(m, s) ^ 0xba11))); return {{ m, s: M.add(m, s, {{ k: 'ball', by: 1, d }}), d }}; }};
    const shoot = (x, type, angle, err) => {{ const out = M.bat(x.m, x.s, x.s.ball, {{ type, angle, err }}); x.s = M.add(x.m, x.s, {{ k: 'hit', by: x.s.bat, shot: {{ type, angle, err }}, out }}); x.out = out; return x; }};
    const done = (x, calls = []) => {{ const e = M.result(x.m, x.s, calls); x.s = M.add(x.m, x.s, e); return {{ why: e.r.why, runs: e.r.runs, wicket: e.r.wicket, phase: x.s.phase, winner: x.s.result?.winner, text: x.s.result?.text, need: x.s.score[1].runs + 1 - x.s.score[0].runs, balls: 12 - x.s.score[0].balls }}; }};
    /** A whole match by the real director, at so many frames a second. The player swings and lets go a little off, the same way every time. */
    const play = (seed, fps = 60, setup = {{}}, from = 0, box) => {{ const m = M.start(setup, seed); m.id = 'x'.repeat(16); m.at = 1.8e12; let ended; const seen = [], g = G.createGame(m, {{ ball: e => seen.push(e) }}, {{ save: false }}); let t = from, n = 0;
      while (g.s.phase !== 'over' || g.act) {{ if (++n > 9e5) throw new Error('endless in ' + g.s.phase); t += 1 / fps; g.tick(t); const {{ s, act }} = g;
        if (!act) {{ if (s.phase === 'toss') g.choose(true); else if (s.phase === 'bowler') g.bowler([0, 1, 2, 3].find(k => k !== s.score[s.bat].bowlers.at(-1))); else if (s.phase === 'ready') {{ if (g.trialDue) g.skipTrial(); g.begin(t); }} }}
        else if (!act.d && !g.bats) {{ const late = act.t0 + C.CUE + .03; if (t >= late) g.release({{ ball: Object.keys(C.BALLS[M.bowlerAt(m, s).bowl])[0], aim: {{ x: -.2, z: -4.8 }} }}, late); }}
        else if (act.d && !act.out && g.bats) {{ const at = act.hit - C.SWING + .02; if (t >= at) g.swing(s.score[s.bat].log.length % 3 ? 'ground' : 'loft', -5, at); }} }} return {{ m, g, seen }}; }};
    const shop = (start = {{}}, room = Infinity) => {{ const o = {{ ...start }}; return {{ o, box: () => ({{ getItem: k => o[k] ?? null, setItem: (k, v) => {{ if (String(v).length > room) throw new Error('QuotaExceeded'); o[k] = String(v); }}, removeItem: k => {{ delete o[k]; }}, key: i => Object.keys(o)[i], get length() {{ return Object.keys(o).length; }} }}) }}; }};
    console.log(JSON.stringify((() => {{ {body} }})()));"""
    r = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr[-2500:]
    return json.loads(r.stdout)


# ---------- the last over: five to win, two balls, last batter ----------
def test_five_off_two_four_leaves_one_from_one_and_the_same_ball_always_does_the_same():
    r = js("return [0, 0].map(() => { const x = last(); return [x.s.score[0].runs, M.batterAt(x.m, x.s).name, x.s.score[0].partner, done(shoot(x, 'ground', 0, 0))]; })")
    assert r[0] == r[1]
    runs, name, partner, end = r[0]
    assert (runs, name, partner) == (17, "Sai", -1)
    assert end["why"] == "gate-bounce" and end["runs"] == 4 and end["phase"] == "ready" and (end["need"], end["balls"]) == (1, 1)


def test_five_off_two_a_clean_six_wins_and_the_window_loses_by_four():
    six, window = js("return [done(shoot(last(), 'loft', 0, 0)), done(shoot(last(), 'loft', -10, .15))]")
    assert six["why"] == "gate-over" and six["runs"] == 6 and six["phase"] == "over" and six["winner"] == 0
    assert "0 wicket" not in six["text"]
    assert window["why"] == "window" and window["wicket"] and window["phase"] == "over" and window["winner"] == 1
    assert "4 runs" in window["text"]


def test_four_and_then_a_dot_is_a_tie_and_four_and_a_single_wins():
    dot, single = js("""const next = calls => { const x = last(); done(shoot(x, 'ground', 0, 0)); let s = x.s; if (s.phase === 'bowler') s = M.add(x.m, s, { k: 'bowler', by: 1, id: 2 }); s = M.add(x.m, s, { k: 'runup', by: 1 }); const d = M.bowl(x.m, s, { ball: Object.keys(C.BALLS[M.bowlerAt(x.m, s).bowl])[0], aim: { x: -.2, z: -4.8 }, tap: 0 }); x.s = M.add(x.m, s, { k: 'ball', by: 1, d }); if (!calls) return done(shoot(x, 'ground', 0, 9)); 
      for (let a = -60; a <= 60; a += 3) { const o = M.bat(x.m, x.s, d, { type: 'ground', angle: a, err: .2 }); if (!o.boundary && !o.wicket && o.path.length && o.end > L.RUN + .15) return done(shoot(x, 'ground', a, .2), [.1]); } return null; }; return [next(null), next(true)];""")
    assert dot["phase"] == "over" and dot["winner"] is None
    assert single and single["winner"] == 0 and single["runs"] == 1


# ---------- what the ball touches decides ----------
def test_over_the_house_follows_the_rule_that_was_agreed():
    r = js("""const hits = house => { const x = last({ house }); for (let a = -60; a <= 60; a += 2) for (const err of [-.05, 0, .05]) { const o = M.bat(x.m, x.s, x.d, { type: 'loft', angle: a, err }); if (/^house/.test(o.why)) return done(shoot(last({ house }), 'loft', a, err)); } return null; }; return ['six', 'out', 'dead'].map(hits);""")
    assert all(r), "no shot reaches a roof"
    assert r[0]["runs"] == 6 and not r[0]["wicket"]
    assert r[1]["wicket"] and r[1]["runs"] == 0
    assert r[2]["runs"] == 0 and not r[2]["wicket"]


def test_the_window_is_a_dead_end_on_a_free_hit_and_under_the_softer_rule():
    r = js("""const x = shoot(last(), 'loft', -10, .15), free = L.verdict(x.s.ball, x.out, [], true), nb = L.verdict({ ...x.s.ball, noBall: true, nb: true }, x.out, [], false), soft = shoot(last({ window: 'dead' }), 'loft', -10, .15);
      return [free, L.verdict(soft.s.ball, soft.out, [], false), Object.keys(x.s.ball)];""")
    for v in r[:2]:
        assert not v["wicket"] and v["runs"] == 0 and not v["boundary"], v


def test_a_catch_counts_before_the_wall_behind_it_and_never_with_a_boundary():
    r = js("""const x = last(), bad = [], seen = {}; for (const type of ['ground', 'loft']) for (let a = -60; a <= 60; a += 2) for (let e = -.2; e <= .2; e += .02) { const o = M.bat(x.m, x.s, x.d, { type, angle: a, err: e }), v = L.verdict(x.d, o, [], false); seen[o.why] = (seen[o.why] ?? 0) + 1;
      if (v.wicket && (v.boundary || v.runs)) bad.push([type, a, e, o.why]); if (!Number.isFinite(o.end) || o.end < o.at - 1e-9) bad.push(['time', type, a, e]); } return [bad, seen];""")
    assert r[0] == []
    assert {"gate-bounce", "gate-over", "window", "caught"} <= set(r[1]), r[1]
    held, open_ = js("return [[[0, 12.6]], []].map(field => { const o = L.chase([0, 1.5, 0], [0, 4, 14], field, () => 0, M.RULES); return [o.why, o.runs, o.wicket, !!o.boundary, o.marks.some(m => m[1] === 'gate')]; })")
    assert held == ["caught", 0, True, False, False] and open_ == ["gate-bounce", 4, False, True, True], "the same ball meets the gate only when nobody is there to take it"


def test_a_catch_on_a_free_hit_is_neither_out_nor_worth_anything():
    r = js("const o = L.chase([0, 1.5, 0], [0, 4, 14], [[0, 12.6]], () => 0, M.RULES); return L.verdict({}, o, [], true);")
    assert r["wicket"] == "" and r["runs"] == 0 and r["spared"] and not r["boundary"]


def test_nobody_stands_watching_a_ball_that_has_stopped():
    assert js("let n = 7; const roll = () => (n = (n * 16807) % 2147483647) / 2147483647; let long = 0; const x = last(); for (let i = 0; i < 4000; i++) { const a = (roll() - .5) * 2, o = L.chase([0, .5, -6], [Math.sin(a) * 14 * roll(), roll() * 3, 3 + Math.cos(a) * 12 * roll()], L.SPOTS(1).slice(0, 4), roll, M.RULES); long = Math.max(long, o.at); } return long;") < 6.5


def test_one_tip_one_hand_is_out_only_after_exactly_one_bounce_and_only_if_agreed():
    r = js("""const a = last(), b = last({ tip: false }), odd = []; let tips = 0, after = 0; for (let g = -60; g <= 60; g += 1) for (let e = -.2; e <= .2; e += .02) for (const type of ['ground', 'loft']) { const shot = { type, angle: g, err: e }, o = M.bat(a.m, a.s, a.d, shot); if (o.how !== 'tip' && o.why !== 'tip') continue; tips++; const bounces = o.marks.filter(m => m[1] === 'ground' && m[0] <= o.at).length; if (bounces !== 1) odd.push([shot, bounces]); const p = M.bat(b.m, b.s, b.d, shot); if (p.why === 'tip' || p.how === 'tip') after++; } return [tips, odd.slice(0, 4), after];""")
    assert r[0] > 0 and r[1] == [] and r[2] == 0, r


# ---------- the same match every time ----------
def test_frames_never_change_a_match_and_the_log_gives_every_ball_again():
    r = js("""const all = [3, 11].map(seed => { const [a, b, c] = [play(seed, 17, {}, .013), play(seed, 60), play(seed, 144, {}, .4)].map(x => ({ score: x.g.s.score.map(q => [q.runs, q.wickets, q.balls, q.log]), said: x.seen.map(e => [e.said, e.r]), m: x.m }));
        const m = b.m, again = m.log.map((e, i) => [e, i]).filter(([e]) => e.k === 'hit').map(([e, i]) => { const o = M.replay(m, i); return o.how === e.out.how && o.why === e.out.why; });
        return { same: JSON.stringify([a.score, a.said]) === JSON.stringify([b.score, b.said]) && JSON.stringify(b.said) === JSON.stringify(c.said), again: again.every(Boolean), n: again.length, size: JSON.stringify(m).length }; }); return all;""")
    for x in r:
        assert x["same"] and x["again"] and x["n"] > 3
        assert x["size"] < 60_000


def test_a_ball_cannot_be_counted_twice_and_every_entry_names_its_ball_and_people():
    r = js("""const x = shoot(last(), 'ground', 0, 0), e = M.result(x.m, x.s, []), s1 = M.add(x.m, x.s, e), n = x.m.log.length, s2 = M.add(x.m, s1, e), s3 = M.add(x.m, s1, { ...e, n: 999 }); const m = play(5).m, d = m.log.filter(q => q.k === 'done'); return [s1 === s2, s1 === s3, n === x.m.log.length, new Set(d.map(q => q.ball)).size === d.length, d.every(q => q.rules === L.RULES && q.who.bat >= 0 && q.who.bowl >= 0 && q.r.why)];""")
    assert r == [True] * 5


def test_a_trial_ball_is_seen_but_never_scored_or_logged():
    r = js("""const m = M.start({}, 3), seen = [], g = G.createGame(m, { ball: e => seen.push(e) }, { save: false }); g.choose(true); g.bowler?.(0); let t = 0; const due = g.trialDue, before = [m.log.length, g.s.score[g.s.bat].log.length]; g.begin(t, true); while (g.act) { t += 1 / 60; g.tick(t); } return [due, seen.length, seen[0]?.trial, seen[0]?.said.why.includes('does not count'), before.join() === [m.log.length, g.s.score[g.s.bat].log.length].join(), g.trialDue, g.s.phase];""")
    assert r == [True, 1, True, True, True, False, "ready"]


def test_whole_matches_end_for_every_length_and_side_and_agree_with_their_card():
    r = js("""return [1, 2, 3, 5].flatMap(overs => [1, 2].map(seed => { const { g, m } = play(seed * 97 + overs, 40, { rules: { ...M.RULES, overs, last: seed === 1 } }), c = M.card(m, 1.8e12), S = g.s.score, f = M.figures(m); return { ok: g.s.phase === 'over' && S.every(x => x.balls <= overs * 6 && x.wickets <= 4), sums: [0, 1].every(i => f[i].reduce((a, p) => a + p.runs, 0) + S[i].extras === S[i].runs), card: c.sides.every((x, i) => x.runs === S[i].runs && x.wickets === S[i].wickets) && c.id === 'gully-' + m.id && c.ground === 'hyderabad', text: g.s.result.text }; }));""")
    for x in r:
        assert x["ok"] and x["sums"] and x["card"], x
        assert "0 wickets" not in x["text"].replace("10 wickets", "")


# ---------- what the browser keeps ----------
def test_a_refresh_counts_a_struck_ball_once_and_bowls_an_unanswered_one_again():
    r = js("""const x = shoot(last(), 'ground', 0, 0), kept = JSON.parse(JSON.stringify(x.m)), runs = M.settle(kept).score[0].runs, twice = M.settle(JSON.parse(JSON.stringify(kept))).score[0].runs; const y = last(), k2 = JSON.parse(JSON.stringify(y.m)), n = k2.log.length, s2 = M.settle(k2), gone = n - k2.log.length; let s3 = M.add(k2, s2, { k: 'runup', by: 1 }); const d = M.bowl(k2, s3, M.pickDelivery(k2, s3, C.dice(M.luck(k2, s3) ^ 0xba11))); return [runs, twice, s2.phase, gone, JSON.stringify(d) === JSON.stringify(y.d)];""")
    assert r == [21, 21, "ready", 2, True]


def test_a_saved_match_comes_back_as_it_was_and_a_damaged_one_is_put_by():
    r = js("""const { m } = play(9), a = shop(); const ok = M.save(m, a.box), back = M.load(a.box).match; const raw = a.o['gully-days'], out = [ok, JSON.stringify(back) === JSON.stringify(m)];
      for (const bad of ['{', JSON.stringify({ ...m, log: m.log.slice(0, 5).concat(m.log.slice(9)) }), JSON.stringify({ ...m, setup: { ...m.setup, rules: { ...m.setup.rules, overs: 99 } } }), JSON.stringify({ ...m, rulesVersion: 99 }), 'null', '[]']) { const b = shop({ 'gully-days': bad, match: 'stadium', player: 'me' }), l = M.load(b.box); out.push(l.match === null && l.damaged === true && l.kept === true && Object.values(b.o).includes(bad) && b.o.match === 'stadium' && b.o.player === 'me' && !b.o['gully-days']); } return out;""")
    assert all(r), r


def test_no_room_is_said_and_never_loses_the_damaged_original():
    r = js("""const bad = '{' + 'x'.repeat(200), b = shop({ 'gully-days': bad }, 50), l = M.load(b.box), m = M.start({}, 1); return [l.match, l.damaged, !!l.kept, b.o['gully-days'] === bad, M.save(m, b.box)];""")
    assert r == [None, True, False, True, False]


def test_the_agreed_rules_are_a_copy_that_later_changes_cannot_reach():
    r = js("""const setup = M.tidySetup({ rules: { ...M.RULES, window: 'out' } }), m = M.start(setup, 4); setup.rules.window = 'dead'; setup.mine[0].name = 'Changed'; const n = M.start(m.setup, 4); return [m.setup.rules.window, m.setup.mine[0].name, n.id !== m.id, M.agreed(m.setup.rules).some(x => /Window: out/.test(x)), M.tidyRules({ street: '<b>x\u202e', overs: 9, tip: 'yes', window: '<b>', roof: 'x', evil: 1 }), M.RULES];""")
    assert r[:4] == ["out", "You", True, True]
    assert r[4] == {**r[5], "street": "<b>x"}, "unknown words fall back to the preset; the name is shown as plain text"


@pytest.mark.parametrize("given, shown", [("  Sai  ", "Sai"), ("", "You"), ("\u202eevil", "evil"), ("a\nb", "ab"), ("\u0c38\u0c3e\u0c2f\u0c3f", "\u0c38\u0c3e\u0c2f\u0c3f"), ("X" * 40, "X" * 12), ("\u200b", "You")])
def test_names_are_fit_to_show(given, shown):
    assert js(f"return M.nick({json.dumps(given)}, 'You')") == shown


# ---------- two tabs, a refresh in the middle, a browser with no room ----------
BOX = "const a = shop(); Object.defineProperty(globalThis, 'localStorage', { get: () => a.box(), configurable: true }); const go = (m, on = {}) => G.createGame(m, on); const stored = () => JSON.parse(a.o['gully-days']); const walk = (g, t0, stop) => { let t = t0, n = 0; while (!stop(g) && ++n < 2e5) { t += 1 / 60; g.tick(t); if (!g.act) { if (g.s.phase === 'toss') g.choose(true); else if (g.s.phase === 'bowler') g.bowler(M.canBowl(g.match, g.s)[0]); else if (g.s.phase === 'ready') { if (g.trialDue) g.skipTrial(); g.begin(t); } } else if (g.bowls && !g.act.d && t >= g.act.t0 + C.CUE) g.release({ ball: Object.keys(C.BALLS[M.bowlerAt(g.match, g.s).bowl])[0], aim: { x: -.2, z: -4.8 } }, t); } return t; }; const balls = m => m.log.filter(e => e.k === 'done').length;"


def test_the_tab_that_opened_the_match_last_keeps_it_and_the_other_is_told():
    r = js(BOX + """const told = [], m = M.start({}, 5), first = go(m, { taken: () => told.push('first') }); let t = walk(first, 0, g => balls(g.match) === 2);
      const second = go(M.load().match, { taken: () => told.push('second') }); const u = walk(second, 0, g => balls(g.match) === 6); walk(first, t, g => balls(g.match) === 4); return [balls(stored()), told, balls(m)];""")
    assert r[0] == 6 and r[1] == ["first"] and r[2] == 4


def test_a_match_in_another_tab_is_seen_before_anything_is_started_over_it():
    r = js(BOX + """const m = M.start({}, 5); go(m); const other = M.start({}, 6); return [M.waiting(other.id)?.id === m.id, M.waiting(m.id), M.waiting(undefined)?.id === m.id];""")
    assert r == [True, None, True]


def test_no_room_is_told_once_from_the_very_start():
    r = js("const a = shop({}, 5); Object.defineProperty(globalThis, 'localStorage', { get: () => a.box() }); let n = 0; const g = G.createGame(M.start({}, 5), { unsaved: () => n++ }); g.choose(true); return [n, Object.keys(a.o)];")
    assert r == [1, []]


def test_leaving_while_they_run_keeps_the_runs_and_a_bowled_ball_cannot_be_taken_back():
    r = js(BOX + """const out = []; for (let seed = 1; seed < 40 && out.length < 6; seed++) { const g = go(M.start({}, seed)); while (g.s.phase !== 'over') { let t = walk(g, 0, g => g.act?.d && g.bowls); if (!g.act) break; const thrown = M.settle(JSON.parse(JSON.stringify(stored()))); t = walk(g, t, g => g.act?.out); const half = M.settle(JSON.parse(JSON.stringify(stored()))); const inn = g.s.innings, k = g.s.bat, ran = g.act.due.length; walk(g, t, g => !g.act || g.act.done); const say = s => [s.score[k].runs, s.score[k].wickets, s.score[k].log.length].join(); if (ran) out.push([say(thrown), say(half), say(g.s)]); break; } } return out;""")
    assert r, "no ball was run on"
    for thrown, half, seen in r:
        assert thrown == seen and half == seen


def test_a_match_that_ended_as_the_page_closed_still_makes_its_card():
    r = js("""const x = shoot(last(), 'loft', 0, 0), g = G.createGame(JSON.parse(JSON.stringify(x.m)), {}, { save: false }), c = M.card(g.match, 5); return [g.s.phase, c.winner, c.star.name, M.star(g.match).name];""")
    assert r[:2] == ["over", 0] and r[2] == r[3]
    assert re.search(r"if \(g\.s\.phase === 'over'\) record\(\)", (LANE / "GullyApp.jsx").read_text(encoding="utf-8"))


# ---------- a tap too many ----------
def test_a_double_tap_neither_runs_nor_releases_nor_starts_the_next_ball():
    r = js("""const g = G.createGame(M.start({ rules: { ...M.RULES, trial: false } }, 3), {}, { save: false }); let t = 0; const to = f => { let n = 0; while (!f() && ++n < 1e5) { t += 1 / 60; g.tick(t); } };
      g.choose(true); if (g.s.phase === 'bowler') g.bowler(M.canBowl(g.match, g.s)[0]); const out = []; if (!g.bats) { g.begin(t); t += .25; g.tick(t); out.push(g.release({ ball: Object.keys(C.BALLS[M.bowlerAt(g.match, g.s).bowl])[0], aim: { x: 0, z: -5 } }, t)); return ['bowl', ...out]; }
      g.begin(t); to(() => g.act.d && t >= g.act.hit - .7); out.push(g.swing('ground', 0, t)); to(() => t >= g.act.hit - .16); out.push(g.swing('ground', 40, t)); const sw = t; t = sw + .25; g.tick(t); out.push(g.run(t)); to(() => g.act.done); out.push((g.next(), !!g.act)); t += .4; g.tick(t); g.next(); out.push(!!g.act, g.begin(t)); return ['bat', ...out];""")
    assert r in (["bowl", False], ["bat", False, True, False, True, False, False])


# ---------- kept apart from everything else ----------
def test_the_lane_never_connects_and_the_last_over_stays_out_of_the_site():
    text = {p.name: p.read_text(encoding="utf-8") for p in LANE.iterdir()}
    for name, t in text.items():
        assert not re.search(r"WebSocket|\bfetch\(|supabase|engine/(link|cloud|clubLink)|rooms/|https?://", t), name
    assert re.search(r"if \(import\.meta\.env\.DEV && .*fixture\.js", text["GullyApp.jsx"])
    main = (SRC / "game" / "main.jsx").read_text(encoding="utf-8")
    assert "lazy(() => import('../gully/GullyApp.jsx')" in main and not re.search(r"^import .*gully", main, re.M)
    dist = ROOT / "dist" / "assets"
    if not dist.exists():
        pytest.skip("the built files were not looked at: there is no dist")
    if any("Gully Days" in p.read_text(encoding="utf-8") for p in dist.glob("GullyApp*.js")):
        assert not any("last-over" in p.read_text(encoding="utf-8") for p in dist.glob("*.js"))
