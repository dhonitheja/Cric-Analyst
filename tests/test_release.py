"""The bowler's release: the time of a tap, what counts as a no-ball at each level, and what the bowler is told."""
import json
import subprocess
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent / "src"


def js(body: str):
    mods = {"C": "engine/sim.js", "R": "game/release.js", "B": "engine/bot.js", "J": "engine/judge.js"}
    head = "\n".join(f"import * as {k} from {json.dumps((SRC / v).as_uri())};" for k, v in mods.items())
    code = head + """
const arm = { kind: 'pace', style: 'Right-arm fast', bowl: [0, 0, 0] }, man = { name: 'Test', hand: 'R', bat: [0, 0, 0] };
const sheet = { order: Array(11).fill('m'), sequence: ['a', 'b'] }, side = { players: { a: arm, b: arm, m: man }, sheets: { '': { BAT_FIRST: sheet } } };
const data = { teams: { mi: side, csk: side }, fields: {} };
const ready = () => [{ k: 'team', by: 0, team: 'mi' }, { k: 'team', by: 1, team: 'csk' }, { k: 'bowler', by: 0, id: 'a' }, { k: 'runup', by: 0 }].reduce(C.next, C.fresh(1, { mode: 'nets', nets: 'bowl' }));
const send = (level, tap, s = ready()) => J.createJudge(data)(s, { k: 'ball', by: 0, pick: { ball: 'straight', x: 0, z: -4, tap, mode: 'standard' } }, B.LEVELS[level]);
""" + f"console.log(JSON.stringify((() => {{ {body} }})()));"
    r = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_a_tap_counts_from_when_the_finger_went_down():
    # pressed at 10.0 s, handled 0.3 s and 1.5 s later; a stamp from the future or from another clock is not believed
    assert js("return [R.pressedAt(10000, 10.3, 5), R.pressedAt(10000, 11.5, 5), R.pressedAt(10000, 9, 5), R.pressedAt(10000, 900, 5), R.pressedAt(10000, 10.3)];") == [10, 10, 9, 900, 10.3]


def test_easy_and_medium_allow_a_release_until_1_65_seconds_and_hard_and_expert_until_1_51():
    r = js("""return Object.fromEntries(Object.keys(B.LEVELS).map(l => [l, [-.4, 0, .15, .17, .299, .31, null].map(t => send(l, t).d.noBall)]));""")
    kind, strict = [False, False, False, False, False, True, True], [False, False, False, True, True, True, True]
    assert r == {"easy": kind, "medium": kind, "hard": strict, "expert": strict}


def test_a_match_with_a_friend_keeps_the_standard_rule():
    r = js("""const f = t => J.createJudge(data)(ready(), { k: 'ball', by: 0, pick: { ball: 'straight', x: 0, z: -4, tap: t, mode: 'standard' } }).d; return [f(.15).noBall, f(.17).noBall, JSON.stringify(f(.1)) === JSON.stringify(send('hard', .1).d)];""")
    assert r == [False, True, True]


def test_a_late_release_strays_more_and_a_perfect_one_is_the_same_at_every_level():
    r = js("""const miss = (l, tap) => { let s = 0; for (let i = 0; i < 400; i++) s += Math.abs(C.delivery(arm, 'straight', { x: 0, z: -4 }, tap, i, B.LEVELS[l]).x); return s / 400; };
        return [0, .1, .28].map(t => ['easy', 'medium', 'hard'].map(l => miss(l, t)));""")
    perfect, good, late = r
    assert perfect[0] == perfect[1] == perfect[2]
    assert good[0] < good[1] < good[2]
    assert perfect[0] < good[0] < late[0] and perfect[1] < good[1] < late[1]


def test_a_second_tap_cannot_bowl_a_second_ball():
    assert js("const s = ready(), one = send('medium', 0, s), after = C.next(s, one); return [after.phase, send('medium', .1, after), send('medium', null, after)];") == ["ball", None, None]


def test_the_no_ball_is_not_called_before_a_waiting_tap_can_arrive():
    # t is seconds into the run-up; frames counts those drawn after the last legal moment (1.65 or 1.51)
    r = js("return [R.overdue(1.96, 20, .3), R.overdue(2.01, 20, .3), R.overdue(3.4, 3, .3), R.overdue(3.4, 4, .3), R.overdue(1.85, 9), R.overdue(1.87, 9)];")
    assert r == [False, True, False, True, False, True]


def test_the_bowler_is_told_what_the_judge_decided():
    r = js("""const taps = [null, -.4, -.12, -.05, 0, .05, .06, .2, .31];
        const same = Object.keys(B.LEVELS).every(l => taps.concat(Array.from({ length: 200 }, (_, i) => i / 100 - 1)).every(t => (R.grade(t, B.LEVELS[l].late)[0] === 'No-ball') === send(l, t).d.noBall));
        return [taps.map(t => R.grade(t, .3)[0]), R.grade(.2)[0], R.grade(-.4)[1], same];""")
    assert r == [["No-ball", "Early", "Good", "Perfect", "Perfect", "Perfect", "Good", "Late", "No-ball"], "No-ball", "400 ms before the mark", True]


def test_the_bands_on_the_bar_sit_where_the_grades_change():
    r = js("""return [undefined, .3].map(l => R.bands(l).match(/--no\\) ([\\d.]+)%/)[1]).concat(R.bands().match(/--perfect\\) ([\\d.]+)% ([\\d.]+)%/).slice(1)).map(Number);""")
    at = lambda t: round((t - .3) / 1.45 * 100, 2)
    assert r == [at(1.51), at(1.65), at(1.30), at(1.40)]


def test_a_no_ball_still_gives_a_run_and_a_free_hit():
    r = js("""let s = C.next(ready(), send('easy', null)); s = C.next(s, { k: 'hit', by: 1, out: {} });
        const v = C.verdict(s.ball, man, { path: [], end: 0, runs: 0, wicket: true, how: 'bowled' }, [], false, {}); s = C.next(s, { k: 'done', by: 1, r: v });
        return [v.extra, v.wicket, s.freeHit, s.score[s.bat].runs, s.score[s.bat].balls];""")
    assert r == ["no-ball", "", True, 1, 0]


def test_the_whole_panel_releases_and_the_bowl_button_keeps_its_own_tap():
    page, css = (SRC / "game/GameApp.jsx").read_text(encoding="utf-8"), (SRC / "styles/game.css").read_text(encoding="utf-8")
    panel, button = page.split('id="bowling"')[1], page.split('id="bowl"')[1]
    assert "refs.current.S?.phase === 'runup'" in panel[:300] and "pressBowl(releasedAt(e))" in panel[:300]
    assert "e.stopPropagation(); pressBowl(releasedAt(e))" in button[:300]   # one tap must not start a run-up and end it
    assert "#bowling button:disabled { pointer-events: none; }" in css       # some browsers drop a touch on a disabled button
