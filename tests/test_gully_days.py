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
      if (v.wicket && (v.boundary || v.runs)) bad.push([type, a, e, o.why]); if (o.wicket && o.marks.some(m => m[1] === 'gate' && o.how === 'caught' && m[0] > o.at)) bad.push(['late', type, a, e]); if (!Number.isFinite(o.end) || o.end < o.at - 1e-9) bad.push(['time', type, a, e]); } return [bad, seen];""")
    assert r[0] == []
    assert {"gate-bounce", "gate-over", "window", "caught"} <= set(r[1]), r[1]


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


# ---------- kept apart from everything else ----------
def test_the_lane_never_connects_and_the_last_over_stays_out_of_the_site():
    text = {p.name: p.read_text(encoding="utf-8") for p in LANE.iterdir()}
    for name, t in text.items():
        assert not re.search(r"WebSocket|\bfetch\(|supabase|engine/(link|cloud|clubLink)|rooms/|https?://", t), name
    assert re.search(r"if \(import\.meta\.env\.DEV && .*fixture\.js", text["GullyApp.jsx"])
    main = (SRC / "game" / "main.jsx").read_text(encoding="utf-8")
    assert "lazy(() => import('../gully/GullyApp.jsx')" in main and not re.search(r"^import .*gully", main, re.M)
    dist = ROOT / "dist" / "assets"
    if dist.exists() and any("Gully Days" in p.read_text(encoding="utf-8") for p in dist.glob("GullyApp*.js")):
        assert not any("last-over" in p.read_text(encoding="utf-8") for p in dist.glob("*.js"))
