"""Gully Days: rules that change what the ball is worth, sides of every size, and friends round one phone."""
import json

import pytest

from test_gully_days import js

# Plays a whole match the way friends would: whoever is asked for takes the phone, bowlers lock a ball first when a friend bats.
PARTY = """const party = (setup, seed = 5, fps = 30, saved) => { const m = saved ?? M.start(setup, seed), hands = [], drawn = [], seen = []; m.at = 1.8e12; const g = G.createGame(m, { ball: e => { if (!e.trial) seen.push({ ...e.who, side: e.before.bat, x: e.r.extra, w: e.r.wicket, innings: e.before.innings }); } }, { save: false }); let t = 0, n = 0, bad = [];
  while (g.s.phase !== 'over' || g.act) { if (++n > 5e5) throw new Error('endless in ' + g.s.phase); t += 1 / fps; g.tick(t); const { s, act } = g;
    if (g.pass) { hands.push(g.pass.name); g.take(); if (g.pass) bad.push('asked twice'); continue; }
    if (g.sealing) { if (g.bats) bad.push('batting while a ball is chosen'); const at = g.sealing.t0 + C.CUE + .02; if (t >= at) { g.release({ ball: Object.keys(C.BALLS[M.bowlerAt(m, s).bowl])[0], aim: { x: -.2, z: -4.8 } }, at); drawn.push(JSON.stringify(g.act)); } continue; }
    if (!act) { if (s.phase === 'toss') g.choose(true); else if (s.phase === 'bowler') g.bowler(M.canBowl(m, s)[0]); else if (s.phase === 'ready') { if (g.trialDue) g.skipTrial(); g.begin(t); } }
    else if (!act.d && g.bowls) { const at = act.t0 + C.CUE + .03; if (t >= at) g.release({ ball: Object.keys(C.BALLS[M.bowlerAt(m, s).bowl])[0], aim: { x: -.2, z: -4.8 } }, at); }
    else if (act.d && !act.out && g.bats) { const at = act.hit - C.SWING + .02; if (t >= at) g.swing(seen.length % 4 ? 'ground' : 'loft', -5, at); } }
  return { m, g, hands, seen, bad }; };
const whole = ({ m, g }) => { const f = M.figures(m), S = g.s.score, c = M.card(m, 1.8e12); return [0, 1].every(i => f[i].reduce((a, p) => a + p.runs, 0) + S[i].extras === S[i].runs && c.sides[i].runs === S[i].runs) && JSON.stringify(M.fold(m).score) === JSON.stringify(S); };
"""


def party(body: str):
    return js(PARTY + body)


# ---------- the board decides ----------
def test_each_place_scores_what_the_board_says_and_never_two_things_at_once():
    r = js("""const from = { gap: [[0, 1.2, 13], [0, 0, 20]], house: [[-3, 4, 0], [-15, 3, 0]], roof: [[3, 7, 5], [15, 3, 0]], scooter: [[1, .5, 0], [15, 0, 0]], drain: [[-3.9, .1, 6], [-.1, -1, 0]], window: [[-3, 2, 2.5], [-15, 0, 0]] };
      return Object.entries(L.MARKS).flatMap(([k, m]) => Object.keys(m.options).map(v => { const o = L.chase(...from[k], [], () => .5, { ...M.RULES, [k]: v }); return [k, v, o.runs, o.wicket, !!o.boundary, o.why]; }));""")
    got = {(k, v): (runs, out, dead) for k, v, runs, out, dead, _ in r}
    assert got[("gap", "six")] == (6, False, True) and got[("gap", "shut")] == (4, False, True)
    for place in ("house", "roof"):
        assert [got[(place, v)] for v in ("dead", "six", "out")] == [(0, False, True), (6, False, True), (0, True, True)], place
    assert got[("scooter", "two")] == (2, False, True) and got[("scooter", "play")][0] == 0
    assert got[("drain", "dead")] == (0, False, True) and got[("drain", "lost")] == (2, False, True)
    assert got[("window", "out")] == (0, True, True) and got[("window", "dead")] == (0, False, True)


def test_the_same_shot_on_to_the_terrace_wins_one_match_and_loses_another():
    r = js("""for (let a = 10; a <= 60; a += 1) for (const err of [-.06, -.03, 0, .03, .06]) { const x = last({ roof: 'six' }), o = M.bat(x.m, x.s, x.d, { type: 'loft', angle: a, err }); if (/^roof/.test(o.why)) return ['six', 'out', 'dead'].map(v => done(shoot(last({ roof: v }), 'loft', a, err))); } return null;""")
    assert r, "no shot gets up there"
    six, out, dead = r
    assert six["runs"] == 6 and six["winner"] == 0
    assert out["wicket"] and out["winner"] == 1
    assert dead["phase"] == "ready" and dead["need"] == 5 and dead["balls"] == 1


def test_a_house_wicket_is_not_given_on_a_free_hit():
    r = js("""const o = { how: 'on the roof', why: 'roof-out', wicket: true, boundary: true, runs: 0, path: [[0, 0, 0]], end: 1, at: 1 }; return [L.verdict({}, o, [], true), L.verdict({ noBall: true }, o, [], false), L.verdict({}, o, [], false)];""")
    assert [x["wicket"] for x in r] == ["", "", "on the roof"] and r[0]["spared"] and r[1]["extra"] == "no-ball" and all(x["runs"] == 0 for x in r)


def test_a_rubber_ball_bounces_higher_than_a_tennis_ball():
    tennis, rubber = js("return ['tennis', 'rubber'].map(ball => { const o = L.chase([0, 1.5, 0], [0, 0, 6], [], () => .5, { ...M.RULES, ball }); let low = false; return Math.max(...o.path.filter(p => (low ||= p[1] < .06)).map(p => p[1])); });")
    assert rubber > tennis + .1


def test_a_named_street_is_kept_and_editing_it_leaves_the_running_match_alone():
    r = js("""const a = shop({ match: 'stadium' }), mine = M.tidyRules({ ...M.RULES, street: 'Water Tank Road', roof: 'six', drain: 'lost' }); M.keepPrefs({ streets: [mine] }, a.box);
      const m = M.start({ rules: M.prefs(a.box).streets[0] }, 8), before = JSON.stringify(m.setup); M.save(m, a.box); M.keepPrefs({ streets: [{ ...mine, roof: 'out' }] }, a.box);
      const again = M.load(a.box).match, next = M.start({ rules: M.prefs(a.box).streets[0] }, 9); return [JSON.stringify(again.setup) === before, again.setup.rules.roof, next.setup.rules.roof, M.agreed(again.setup.rules), a.o.match, m.rulesVersion === L.RULES];""")
    assert r[0] and r[1] == "six" and r[2] == "out" and r[4] == "stadium" and r[5]
    assert "Terrace: 6" in r[3] and "Drain: lost ball, 2 runs" in r[3] and r[3][0].startswith("Water Tank Road")


def test_every_street_on_offer_is_a_tidy_set_of_rules_with_its_own_name():
    r = js("return M.STREETS.map(s => [s.street, M.sameRules(M.tidyRules(s), s)]);")
    assert all(ok for _, ok in r) and len({n for n, _ in r}) == len(r)


# ---------- sides ----------
def test_every_headcount_gets_the_sides_the_table_promises():
    r = js("return Array.from({ length: 9 }, (_, i) => { const x = M.tidySetup(M.suggest(M.tidySetup(null), i + 2, 'versus')); return [i + 2, x.size, x.common, x.size * 2 + (x.common ? 1 : 0)]; });")
    assert r == [[2, 1, False, 2], [3, 1, True, 3], [4, 2, False, 4], [5, 2, True, 5], [6, 3, False, 6], [7, 3, True, 7], [8, 4, False, 8], [9, 4, True, 9], [10, 5, False, 10]]


@pytest.mark.parametrize("friends", [2, 3, 4, 5, 9, 10])
def test_friends_on_one_phone_play_a_whole_match_and_everyone_is_asked_by_name(friends):
    r = party(f"const p = party(M.suggest(M.tidySetup(null), {friends}, 'versus')), s = p.m.setup, names = new Set([0, 1].flatMap(i => M.squad(p.m, i).map(q => q.name))); return [whole(p), p.bad, p.hands.every(h => names.has(h)), p.hands.length, p.seen.length, p.seen.filter(b => s.common && b.bowl === s.size).length, p.g.s.result.text];")
    assert r[0] and r[1] == [] and r[2] and r[5] == 0, r
    assert r[3] >= r[4], "with a friend on each side the phone changes hands for every ball"


def test_five_together_against_the_computer_pass_the_phone_only_among_themselves():
    r = party("const p = party(M.suggest(M.tidySetup(null), 5, 'together')), mine = M.squad(p.m, 0).map(q => q.name); return [whole(p), p.bad, p.hands.every(h => mine.includes(h)), new Set(p.hands).size > 1, M.squad(p.m, 1).every(q => q.bot), M.squad(p.m, 0).some(q => q.bot)];")
    assert r == [True, [], True, True, True, False]


def test_the_common_player_bats_last_for_both_never_bowls_and_never_stands_in_two_places():
    r = party("""const p = party({ ...M.suggest(M.tidySetup(null), 5, 'versus'), rules: { ...M.RULES, overs: 5, house: 'out', roof: 'out' } }, 3), n = p.m.setup.size; let twice = 0, s = M.begin(p.m); for (const e of p.m.log) { s = C.next(s, e); if (s.phase === 'ready') { const f = M.fielders(p.m, s).map(x => x.k), two = M.pair(p.m, s); if (two.includes(n) && f.includes(n)) twice++; if (new Set(f).size !== f.length) twice++; } }
      const a = M.rotate(p.m.setup), b = M.rotate(a), c = M.figures(p.m); return [twice, p.seen.some(x => x.bowl === n), c.every(l => l.length === 3 && l[2].name === p.m.setup.extra.name), a.extra.name !== p.m.setup.extra.name && b.extra.name !== a.extra.name, a.common, new Set([...a.mine.slice(0, 2), ...a.foes.slice(0, 2), a.extra].map(x => x.name)).size];""")
    assert r == [0, False, True, True, True, 5]


def test_two_captains_can_each_play_for_a_whole_named_gang():
    r = party("const p = party({ ...M.tidySetup(null), play: 'versus', size: 4, one: [true, true], foes: M.FOES }); return [whole(p), p.bad, [...new Set(p.hands)].sort()];")
    assert r[0] and r[1] == [] and r[2] == ["Teja", "You"]


def test_a_computer_player_is_marked_and_never_asked_to_take_the_phone():
    r = party("const x = M.suggest(M.tidySetup(null), 4, 'versus'); x.foes = x.foes.map((p, i) => ({ ...p, bot: i === 1 })); const p = party(x); return [whole(p), p.bad, p.hands.includes('Bunny'), M.squad(p.m, 1)[1].bot, M.start(p.m.setup).setup.foes[1].bot];")
    assert r == [True, [], False, True, True]


def test_two_friends_with_one_name_can_be_told_apart():
    assert js("const x = M.suggest(M.tidySetup(null), 4, 'versus'); x.mine[0].name = 'Sai'; x.foes[1].name = 'sai'; const m = M.start(x); return [m.setup.mine[0].name, m.setup.foes[1].name];") == ["Sai", "sai 2"]


# ---------- the secret ball ----------
def test_the_locked_ball_is_the_one_that_is_bowled_and_nothing_shows_it_before():
    r = party("""const m = M.start({ ...M.suggest(M.tidySetup(null), 2, 'versus'), rules: { ...M.RULES, trial: false } }, 4), g = G.createGame(m, {}, { save: false }); let t = 0; g.take(); g.choose(true); if (g.pass) g.take(); const first = [g.bowls, g.bats, g.secret]; g.begin(t); const n = m.log.length; t = C.CUE + .01; g.tick(t); g.release({ ball: Object.keys(C.BALLS[M.bowlerAt(m, g.s).bowl])[1], aim: { x: .1, z: -6 } }, t);
      const told = [m.log.length === n, g.act === null, !!g.pass, JSON.stringify(Object.keys(g)).includes('sealed')]; g.take(); const second = [g.bowls, g.bats]; g.begin(t); const t0 = t; while (!g.act.d) { t += 1 / 60; g.tick(t); } return [first, told, second, g.act.d.aim ?? null, g.act.d.x, g.act.d.z, g.release({ ball: 'x', aim: {} }, t)];""")
    assert r[0] == [True, False, True] and r[1] == [True, True, True, False] and r[2] == [False, True]
    assert abs(r[4] - .1) < .5 and abs(r[5] + 6) < 1.2, "the ball lands about where it was locked"
    assert r[6] is False, "it cannot be changed after the hand-over"


def test_a_refresh_between_the_lock_and_the_ball_asks_the_bowler_again():
    r = party("""const m = M.start({ ...M.suggest(M.tidySetup(null), 2, 'versus'), rules: { ...M.RULES, trial: false } }, 4), g = G.createGame(m, {}, { save: false }); g.take(); g.choose(true); if (g.pass) g.take(); const who = M.bowlerAt(m, g.s).name; g.begin(0); g.tick(1.9); g.release({ ball: Object.keys(C.BALLS[M.bowlerAt(m, g.s).bowl])[0], aim: { x: 0, z: -5 } }, 1.9); const h = G.createGame(JSON.parse(JSON.stringify(m)), {}, { save: false }); return [h.pass?.name === who, h.s.phase, h.secret];""")
    assert r == [True, "ready", True]


# ---------- everybody plays ----------
@pytest.mark.parametrize("size, overs, turn", [(4, 2, 3), (5, 2, 2), (3, 1, 2), (2, 2, 3)])
def test_everybody_gets_a_turn_and_runs_are_run_for_them(size, overs, turn):
    r = party(f"""const p = party({{ size: {size}, rules: {{ ...M.RULES, turns: true, overs: {overs}, window: 'dead', tip: false }} }}, 11), S = p.g.s.score, first = p.seen.filter(b => b.innings === 0); let run = 0, long = 0, prev = null; for (const b of first) {{ if (b.bat !== prev) run = 0; prev = b.bat; if (!b.x) run++; long = Math.max(long, run); }}
      return [whole(p), long, new Set(first.map(b => b.bat)).size, first.filter(b => !b.x).length, M.turnLength(p.m.setup.rules, {size}), first.some(b => b.w), p.m.log.some(e => e.k === 'done' && e.r.runs > 0 && !e.r.boundary)];""")
    assert r[0] and r[4] == turn
    if r[3] == overs * 6 and not r[5]:
        assert r[1] == turn and r[2] == size, "in a full innings all of them bat"


def test_a_batter_who_was_not_out_comes_back_after_the_others():
    r = js("""const m = M.start({ size: 3, rules: { ...M.RULES, turns: true } }, 2), s = M.fold(m), order = []; const S = log => ({ ...s, score: s.score.map((x, i) => (i === s.bat ? { ...x, log } : x)) }), dot = { r: 0 }, wide = { r: 0, x: 'wide' }, out = { r: 0, w: 'bowled' }; const at = (...l) => M.pair(m, S(l))[0];
      return [at(), at(dot, dot), at(dot, dot, dot), at(dot, wide, dot), at(dot, dot, dot, out), at(dot, dot, dot, out, dot, dot, dot), at(dot, dot, dot, out, dot, dot, dot, dot, dot, dot)];""")
    assert r == [0, 0, 1, 0, 2, 0, 2]


# ---------- a tie ----------
def test_a_super_over_only_follows_a_tie_that_asked_for_it():
    r = party("""const m = M.start({ rules: { ...M.RULES, super: true } }, 6), s = M.fold(m), n = M.superOver(m, 12), f = M.fold(n); return [n.of === m.id, n.id !== m.id, n.setup.rules.overs, f.phase, M.begin(n).rules.wickets, whole(party(null, 0, 30, n)), M.agreed(m.setup.rules).some(x => /super over/.test(x)), M.agreed(M.RULES).some(x => /super over/.test(x)), JSON.stringify(M.tidySetup(n.setup)) === JSON.stringify(n.setup)];""")
    assert r == [True, True, 1, "bowler", 2, True, True, False, True]


def test_old_or_odd_setups_are_made_playable():
    r = party("""return [{ size: 99, play: 'x' }, { play: 'versus', size: 5, common: true }, { play: 'together', size: 1 }, null].map(x => { const p = party(x, 7); return [p.m.setup.play, p.m.setup.size, p.m.setup.common, whole(p)]; });""")
    assert r == [["solo", 4, False, True], ["versus", 5, False, True], ["together", 1, False, True], ["solo", 4, False, True]]
