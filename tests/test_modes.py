"""Kinds of match, the judge that scores them, badges, tables and commentary. All of it is run in Node."""
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"


def js(body: str):
    uri = {k: json.dumps((SRC / v).as_uri()) for k, v in {"C": "engine/sim.js", "J": "engine/judge.js", "R": "shared/record.js", "L": "shared/lines.js", "B": "engine/bot.js", "K": "engine/link.js"}.items()}
    code = f"""import fs from 'node:fs'; {' '.join(f'import * as {k} from {u};' for k, u in uri.items())}
    const data = JSON.parse(fs.readFileSync({json.dumps(str(ROOT / 'public' / 'data.json'))})), roll = C.dice(7);
    /** Plays a whole match through the judge: both sides use the computer's choices. Returns the state and the log. */
    const run = (rules, seed = 5, games = 1, off = [1, 1]) => {{ const judge = J.createJudge(data), log = []; let s = C.fresh(seed), n = 0;
      const say = m => {{ const j = judge(s, m); if (!j) return false; log.push(j); s = C.next(s, j); return true; }};
      say({{ k: 'name', by: 0, name: 'Ann', id: 'a' }}); say({{ k: 'name', by: 1, name: 'Bob', id: 'b' }}); say({{ k: 'rules', by: 0, rules }}); say({{ k: 'team', by: 0, team: 'mi' }}); say({{ k: 'team', by: 1, team: 'csk' }});
      while (n++ < 5000) {{
        const by = s.bat, bowl = 1 - by, S = s.score[by];
        if (s.phase === 'teams') {{ if (!s.teams[0]) {{ say({{ k: 'team', by: 0, team: 'mi' }}); say({{ k: 'team', by: 1, team: 'csk' }}); }} say({{ k: 'ready', by: 0 }}); say({{ k: 'ready', by: 1 }}); }}
        else if (s.phase === 'toss') say({{ k: 'choose', by: s.tossWon, bat: true }});
        else if (s.phase === 'bowler') say({{ k: 'bowler', by: bowl, id: J.bowlersOf(data, s.teams[bowl]).find(p => p !== S.bowlers.at(-1)) }});
        else if (s.phase === 'ready') say({{ k: 'runup', by: bowl }});
        else if (s.phase === 'runup') {{ const b = B.pickBall(J.bowlerNow(data, s), J.batterAt(data, s, S.striker).hand === 'L', roll, off[bowl]); say({{ k: 'ball', by: bowl, pick: {{ ball: b.ball, ...b.aim, tap: b.tap, mode: 'standard' }} }}); }}
        else if (s.phase === 'ball') say({{ k: 'hit', by, shot: B.pickShot(s.ball, J.batterAt(data, s, S.striker), J.fieldAt(data, s, 'standard'), roll, off[by]) }});
        else if (s.phase === 'live') {{ B.pickRuns(s.out, roll).forEach(t => say({{ k: 'run', by, t }})); say({{ k: 'done', by }}); }}
        else if (s.games + 1 < games) {{ say({{ k: 'again', by: 0 }}); say({{ k: 'again', by: 1 }}); }} else break;
      }} return {{ s, log }}; }};
    const at = (s, ms) => ms.reduce(C.next, s), open = (rules, s = C.fresh(1)) => at(s, [{{ k: 'rules', by: 0, rules }}, {{ k: 'team', by: 0, team: 'mi' }}, {{ k: 'team', by: 1, team: 'csk' }}]);
    const ball = (s, r) => at(s, [{{ k: 'runup', by: 1 - s.bat }}, {{ k: 'ball', by: 1 - s.bat, d: {{}} }}, {{ k: 'hit', by: s.bat, out: {{}} }}, {{ k: 'done', by: s.bat, r: {{ runs: 0, extra: '', wicket: '', ...r }} }}]);
    const go = rules => {{ const s = open(rules), t = C.next(s, {{ k: 'choose', by: s.tossWon, bat: s.tossWon === 0 }}); return C.next(t, {{ k: 'bowler', by: 1 - t.bat, id: 'x' }}); }};
    console.log(JSON.stringify(await (async () => {{ {body} }})()));"""
    r = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_each_kind_of_match_ends_when_it_should():
    r = js("""return ['quick', 'super', 'series', 'gully'].map(mode => Array.from({ length: 12 }, (_, i) => { const { s } = run({ mode }, i); return s.phase === 'over' && s.score.every(x => x.balls <= s.rules.overs * 6 && x.wickets <= C.allOut(s.rules)) && s.score[0].balls > 0; }).every(Boolean));""")
    assert r == [True] * 4


def test_rules_from_another_browser_are_made_safe():
    r = js("""return [C.tidyRules(null).mode, C.tidyRules({ mode: 'constructor' }).mode, C.tidyRules({ mode: 'gully', overs: 99, wickets: -4, house: { tip: 'yes', last: true, evil: 1 } }), C.tidyRules({ mode: 'quick', overs: 5, house: { tip: true } })];""")
    assert r[:2] == ["quick", "quick"] and (r[2]["overs"], r[2]["wickets"]) == (5, 1)
    assert r[2]["house"] == {"tip": False, "building": False, "window": False, "last": True, "noLbw": False}
    assert r[3]["overs"] == 2 and not any(r[3]["house"].values())


def test_last_man_standing_bats_alone():
    r = js("""let s = go({ mode: 'gully', overs: 3, wickets: 1, house: { last: true } }); s = ball(s, { wicket: 'bowled' }); const S = s.score[s.bat], a = [s.innings, S.striker, S.partner];
        s = ball(s, { runs: 1 }); const kept = s.score[s.bat].striker; return [a, kept, ball(s, { wicket: 'bowled' }).innings];""")
    assert r == [[0, 1, -1], 1, 1]


def test_street_rules_cost_a_wicket_or_runs():
    r = js("""const p = at => [Math.sin(at) * 66, 2, Math.cos(at) * 66], out = at => ({ boundary: true, runs: 6, path: [p(at)], how: 'loft', end: 1 }), v = (at, house, free) => C.verdict({}, {}, out(at), [], free, house);
        const h = { building: true, window: true }, [b] = C.STREET.building, [w] = C.STREET.window, lbw = { how: 'lbw', wicket: true, path: [], runs: 0 };
        let s = ball(go({ mode: 'gully' }), { runs: 6 }); s = ball(s, { fine: 4 });
        return [v(b, h).wicket, v(b, h, true).wicket, v(b).runs, v(w, h).fine, v(0, h).runs, C.verdict({}, {}, lbw, [], false, { noLbw: true }).wicket, C.verdict({}, {}, lbw, [], false).wicket, s.score[s.bat].runs];""")
    assert r == ["hit the building", "", 6, 4, 6, "", "lbw", 2]


def test_friends_must_both_be_ready_and_both_want_a_rematch():
    r = js("""const s = open({ mode: 'quick', lobby: true }), one = C.next(s, { k: 'ready', by: 1 }), two = C.next(one, { k: 'ready', by: 0 }), moved = C.next(one, { k: 'rules', by: 0, rules: { mode: 'super', lobby: true } });
        const over = run({ mode: 'super', lobby: true }).s, a = C.next(over, { k: 'again', by: 1 });
        return [s.phase, one.phase, two.phase, moved.ready, C.next(s, { k: 'rules', by: 1, rules: { mode: 'super' } }) === s, a.phase, C.next(a, { k: 'again', by: 1 }).phase, C.next(a, { k: 'again', by: 0 }).phase];""")
    assert r == ["teams", "teams", "toss", [False, False], True, "over", "over", "teams"]


def test_a_series_keeps_its_teams_and_stops_at_two_wins():
    r = js("""const { s, log } = run({ mode: 'series' }, 3, 6), marks = []; let t = C.fresh(3); for (const m of log) { const was = t; t = C.next(t, m); if (m.k === 'done' && t.phase === 'over') marks.push([t.wins, C.champion(t)]); if (m.k === 'again') marks.push([t.phase, t.wins]); } return marks;""")
    ended = [i for i, m in enumerate(r) if m[0] in ("toss", "teams")]
    for i in ended:
        wins, champion = r[i - 1]
        assert r[i] == (["toss", wins] if champion is None else ["teams", [0, 0]])
        assert (champion is not None) == (max(wins) == 2)


def test_the_judge_works_the_score_out_itself():
    """A made-up score, a repeat, the wrong player and nonsense all change nothing."""
    r = js("""const judge = J.createJudge(data), { log } = run({ mode: 'quick' }), i = log.findIndex(m => m.k === 'done'); let s = C.fresh(5); log.slice(0, i).forEach(m => { s = C.next(s, m); });
        const cheat = judge(s, { k: 'done', by: s.bat, r: { runs: 6, extra: '', wicket: '' } }), other = J.createJudge(data);
        let b = C.fresh(5); log.slice(0, log.findIndex(m => m.k === 'ball')).forEach(m => { b = C.next(b, m); }); const pick = { ball: Object.keys(C.BALLS[J.bowlerNow(data, b).kind])[0], x: 0, z: -4, tap: 0 }, bowl = 1 - b.bat;
        const good = other(b, { k: 'ball', by: bowl, pick, d: { speed: 1 } });
        return [cheat.r.runs === 6 && s.out.runs !== 6, judge(C.next(s, cheat), { k: 'done', by: s.bat }), judge(s, { k: 'done', by: 1 - s.bat }), judge(s, { k: 'team', by: 0, team: 'toString' }), judge(s, { k: 'nonsense', by: 0 }),
          good.d.speed > 15, JSON.stringify(good) === JSON.stringify(other(b, { k: 'ball', by: bowl, pick })), other(b, { k: 'ball', by: b.bat, pick }), other(b, { k: 'ball', by: bowl, pick: { ...pick, x: 'NaN' } }), other(b, { k: 'ball', by: bowl, pick: { ...pick, ball: 'toString' } }), other(b, { k: 'ball', by: bowl })];""")
    assert r == [False, None, None, None, None, True, True, None, None, None, None]


def test_a_refused_message_is_not_sent_again_and_watchers_only_cheer():
    r = js("""const wire = () => { const w = { got: [], send: x => w.got.push(structuredClone(x)), close() {} }; return w; }, told = [], cheers = [];
        const host = new K.Host(K.newMatch(), { say: m => told.push(m.i), who() {}, save() {}, cheer: (e, by) => cheers.push([e, by]), judge: m => (m.bad ? null : m) }), down = wire(), g = new K.Guest({ start() {}, say() {}, cheer() {} });
        g.conn = { send: d => host.hear(down, d) }; host.hear(down, { hello: 'G' }); down.got.splice(0).forEach(d => g.hear(d)); const pump = () => down.got.splice(0).forEach(d => g.hear(d));
        g.send({ i: 1 }); g.send({ i: 2, bad: true }); g.send({ i: 3 }); pump(); const fan = wire(); host.hear(fan, { hello: 'W', watch: true }); const seen = fan.got.filter(d => d.m).length;
        host.hear(fan, { m: { i: 9 } }); host.hear(fan, { m: { k: 'cheer', e: '🔥' } }); host.hear(fan, { m: { k: 'cheer', e: '🔥' } }); host.add({ i: 4 }, 0);
        return [told, g.unsent.length, seen, fan.got.filter(d => d.m).length, cheers];""")
    assert r == [[1, 3, 4], 0, 2, 3, [["🔥", 2]]]


def test_harder_computers_bat_better():
    r = js("""const f = [[-20, 3, ''], [19, 4, ''], [-9, 20, ''], [9, 20, ''], [-60, -9, ''], [55, 23, ''], [21, 57, ''], [-21, 57, ''], [11, -24, ''], [-.75, 6.6, 'bowler'], [-.5, -17.5, 'keeper']], man = { hand: 'R', bat: [0, 0, 0] }, arm = { kind: 'pace', style: 'Right-arm fast', bowl: [0, 0, 0] };
        return Object.values(B.LEVELS).map(({ off }) => { const roll = C.dice(3); let good = 0; for (let i = 0; i < 3000; i++) { const b = B.pickBall(arm, false, roll), d = C.delivery(arm, b.ball, b.aim, b.tap, i), o = C.play(d, man, B.pickShot(d, man, f, roll, off), f); good += C.verdict(d, man, o, B.pickRuns(o, roll), false).runs - (o.wicket ? 6 : 0); } return good / 3000; });""")
    assert r == sorted(r) and r[-1] > r[0] + .3


def test_cards_badges_and_tables_count_what_happened():
    r = js("""const { s, log } = run({ mode: 'super' }, 11, 3), list = R.cards({ room: 'ABCDEF', seed: 11 }, log, 1e12, (t, k) => t + k).map(m => ({ ...m, seat: 0 })), last = list.at(-1), S = s.score[0];
        const T = R.table(list, { now: 1e12 }), riv = R.rivalries(list)[0], t = R.totals(list);
        return [list.length, last.sides[0].runs === S.runs && last.sides[0].wickets === S.wickets && last.sides[0].balls_.length === S.log.length, new Set(list.map(m => m.id)).size, last.winner === s.result.winner,
          T.reduce((n, r) => n + r.won, 0) === list.filter(m => m.winner !== null).length, T.every(r => r.played === 3), riv.won + riv.lost + riv.tied, t.sixes === list.reduce((n, m) => n + m.sides[0].sixes, 0), R.badges(list).length, R.badges([]).some(b => b.done),
          R.table([...list, ...list], { now: 1e12 })[0].played, R.table(list, { now: 1e12 + 9 * 864e5, span: 'week' }).length, R.table(list.map(m => ({ ...m, computer: true })), { now: 1e12 }).length];""")
    assert r == [3, True, 3, True, True, True, 3, True, 18, False, 3, 0, 0]


def test_a_shared_result_survives_the_trip_and_rubbish_does_not():
    r = js("""const { log } = run({ mode: 'super' }, 2), [m] = R.cards({ room: 'ABCDEF', seed: 2 }, log, 1e12), teams = Object.keys(data.teams), link = R.pack(m), back = R.unpack(link, teams);
        const spoil = fn => { const x = JSON.parse(atob(link.replace(/-/g, '+').replace(/_/g, '/'))); fn(x); return R.unpack(btoa(JSON.stringify(x)), teams); };
        return [/^[\\w-]+$/.test(link), back.sides[1].runs === m.sides[1].runs, back.text === m.text, R.unpack('x', teams), spoil(x => { x[5][0][1] = 'evil'; }), spoil(x => { x[5][0][2] = '<b>'; }), spoil(x => { x[0] = 'toString'; })];""")
    assert r == [True, True, True, None, None, None, None]


def test_commentary_is_plentiful_and_never_repeats_straight_away():
    n, unique, repeats, holes, brace = js("""const events = [...new Set(L.ALL.map(x => x.event))]; let repeats = 0, brace = 0; const holes = [];
        for (const tone of Object.keys(L.TONES)) for (const lang of Object.keys(L.LANGS)) for (const roast of [false, true]) for (const e of events) { const used = []; for (let i = 0; i < 12; i++) { const l = L.line(e, { tone, lang, roast }, { winner: 'A', loser: 'B', me: 'A', them: 'B' }, used.slice(-6), roll); if (!l) { if (tone !== 'professional') { if (!i) holes.push([e, tone, lang]); } continue; } if (l.raw === used.at(-1)) repeats++; if (/[{}]/.test(l.text)) brace++; used.push(l.raw); } }
        return [L.ALL.length, new Set(L.ALL.map(x => x.text)).size, repeats, holes, brace];""")
    assert n == unique >= 100 and repeats == 0 and brace == 0 and holes == []


def test_the_opening_line_is_true_whatever_the_number_of_overs():
    # nets are three overs, a super over is one, and a gully match can be one to five
    lines = js("return L.ALL.filter(x => x.event === 'start').map(x => x.text);")
    assert len(lines) >= 6 and not [x for x in lines if re.search(r"\b(\d+|one|two|three|innings|do over|rendu)\b", x, re.I)]


def test_the_closing_line_follows_the_real_margin():
    r = js("""const end = (overs, first, second) => { const s = go({ mode: 'gully', overs, wickets: 3, house: { last: false } }), play = (s, balls) => balls.reduce((x, r) => { while (x.phase === 'bowler') x = C.next(x, { k: 'bowler', by: 1 - x.bat, id: 'b' + (x.score[x.bat].bowlers.length % 2) + x.bat }); return x.phase === 'over' ? x : ball(x, r); }, s);
          const e = play(play(s, first), second); return [e.phase, e.result.text, e.phase === 'over' && L.endOf({ ...e.result, tight: e.tight }, overs)]; }, r = l => l.map(runs => ({ runs })), W = { wicket: 'bowled' };
        return [end(1, r([6, 6, 6, 6, 6, 0]), r([1, 1, 0, 0, 0, 0])), end(1, r([6, 1, 0, 0, 0, 0]), r([1, 0, 0, 0, 0, 0])), end(1, r([6, 1, 0, 0, 0, 0]), r([0, 0, 0, 0, 0, 0])), end(1, r([1, 0, 0, 0, 0, 0]), [W, W, { runs: 2, wicket: 'run out' }]), end(1, r([6, 0, 0, 0, 0, 0]), r([1, 0, 0, 0, 0, 0])), end(1, r([6, 0, 0, 0, 0, 0]), r([4, 0, 0, 0, 0, 0])),
          end(1, r([2, 0, 0, 0, 0, 0]), r([1, 0, 0, 0, 0, 0])), end(1, r([2, 0, 0, 0, 0, 0]), r([0, 0, 0, 0, 0, 3])), end(1, r([6, 0, 0, 0, 0, 0]), [W, W, ...r([6, 1])]), end(1, r([2, 0, 0, 0, 0, 0]), r([2, 0, 0, 0, 0, 0])),
          end(1, r([6, 6, 0, 0, 0, 0]), [W, W, W]), end(2, r([6, 1, ...Array(10).fill(0)]), r(Array(12).fill(0))), end(2, r([6, 6, ...Array(10).fill(0)]), r(Array(12).fill(0)))];""")
    assert r == [["over", "by 28 runs", "big"], ["over", "by 6 runs", "win"], ["over", "by 7 runs", "big"], ["over", "by 1 wicket", "chase"], ["over", "by 5 runs", "win"], ["over", "by 2 runs", "win"], ["over", "by 1 run", "close"], ["over", "by 3 wickets", "chase"], ["over", "by 1 wicket", "chase"],
                 ["over", "Match tied", "tie"], ["over", "by 12 runs", "big"], ["over", "by 7 runs", "win"], ["over", "by 12 runs", "big"]]


def test_a_joke_about_one_run_is_only_for_a_win_by_one_run():
    # every line that any language and tone can say about a result, with and without the roast
    r = js("""const out = {}; for (const e of ['close', 'win', 'big', 'chase', 'tie', 'last', 'dots']) for (const lang of Object.keys(L.LANGS)) for (const tone of Object.keys(L.TONES)) for (const roast of [false, true]) for (let i = 0; i < 40; i++) { const l = L.line(e, { lang, tone, roast }, { winner: 'WW', loser: 'LL', me: 'ME', them: 'TT' }, [], () => i / 40); (out[`${e} ${lang} ${tone}`] ??= new Set()).add(l?.raw ?? null); }
        const own = (lang, raw) => L.ALL.find(x => x.text === raw)?.k.split(' ')[0]; return Object.entries(out).map(([k, s]) => [k, [...s], [...s].map(x => own('', x))]);""")
    one_run = re.compile(r"\b(one run|lost by one|by one|ek run|okka parugu)\b|calculator is crying", re.I)
    chase = re.compile(r"\b(chase|chased|target|lakshya\w*)\b", re.I)
    assert len(r) == 63
    for key, lines, langs in r:
        event, lang, _ = key.split()
        assert None not in lines, key
        assert event == "dots" or set(langs) <= {lang, "roast"}, (key, langs)  # a result is always told in the language the player picked
        for x in lines:
            assert bool(one_run.search(x)) == (event == "close"), (key, x)
            if event not in ("chase", "big"):
                assert not chase.search(x), (key, x)
        if event == "tie":
            assert not [x for x in lines if "{winner}" in x or "{loser}" in x], key


def test_the_last_ball_and_three_runs_are_told_as_they_are():
    r = js("""const at = (runs, balls, innings = 1) => C.tight({ innings, bat: 1, rules: { overs: 1 }, score: [{ runs: 20, balls: 6 }, { runs, balls }] });
        return [at(14, 5), at(13, 5), at(20, 5), at(14, 4), at(0, 5, 0), ...[1, 2, 3].map(runs => L.eventOf({ runs, extra: '', wicket: '' }, [], 5)), L.line('three', { tone: 'savage' })];""")
    assert r == [True, False, True, False, False, "one", "two", "three", None]


def test_headlines_and_pictures_say_one_run_and_the_last_ball_only_when_true():
    r = js("""const side = (name, runs) => ({ name, runs, sixes: 1, golden: 0, balls_: [], ducks: 0 }), card = (a, b, text, winner, tight = true) => ({ winner, text, lastBall: true, tight, first: 0, sides: [side('Ann', a), side('Bob', b)] });
        const front = [card(29, 1, 'by 28 runs', 0, false), card(20, 19, 'by 1 run', 0, false), card(19, 20, 'by 2 wickets', 1, false), card(20, 17, 'by 3 runs', 0)], rival = m => L.headline({ me: 'Ann', name: 'Bob', won: 1, lost: 0, played: 1, streak: { won: true, n: 1 }, games: [m] });
        return [front.map(m => L.frontPage(m).deck), front.map(m => R.highlights(m).includes('It went to the last ball')), front.map(rival), [1, 2, 5, undefined].map(L.slogan)];""")
    deck, last, rival, slogan = r
    assert ["last ball" in d for d in deck] == last == [False, False, False, True] and ["scorebook" in d for d in deck] == [False, True, False, False]
    assert ["One run" in x for x in rival] == [False, True, False, False]
    assert slogan == ["Big Talk. One Over.", "Big Talk. Two Overs.", "Big Talk. Five Overs.", "Big Talk."]


def test_a_gully_match_lost_through_a_window_on_the_last_ball_was_close_until_then():
    # 10 to win, 4 made, one ball left. It breaks the window: four runs off, and lost by ten
    r = js("""const s = go({ mode: 'gully', overs: 1, wickets: 3, house: { last: false, window: true } }), F = (runs, rest) => ({ runs, ...rest }), log = [];
        const play = (s, rs) => rs.reduce((x, r) => { while (x.phase === 'bowler') x = C.next(x, { k: 'bowler', by: 1 - x.bat, id: 'b' + x.bat }); return ball(x, r); }, s), fine = F(0, { fine: C.FINE });
        const end = (one, two) => { const e = play(play(s, one.map(n => F(n))), two); return [e.phase, e.result.text, e.tight, L.endOf({ ...e.result, tight: e.tight }, 1)]; };
        return [end([6, 4, 0, 0, 0, 0], [F(4), F(0), F(0), F(0), F(0), fine]), end([6, 6, 0, 0, 0, 0], [F(4), F(0), F(0), F(0), F(0), fine]), end([6, 4, 0, 0, 0, 0], [F(4), F(0), F(0), fine, F(0), F(0)]), end([6, 6, 0, 0, 0, 0], [F(0), F(0), F(0), F(0), F(0), F(6)]), end([6, 0, 0, 0, 0, 0], [F(6), F(0), F(0), F(0), F(0), F(0, { extra: 'wide' })])];""")
    assert r == [["over", "by 10 runs", True, "win"], ["over", "by 12 runs", False, "big"], ["over", "by 10 runs", False, "big"], ["over", "by 6 runs", False, "win"], ["over", "by 3 wickets", True, "chase"]]


def test_no_line_calls_the_winner_the_loser():
    # who the line is about has to be named: the page does not say whether the reader won
    lines = js("""return L.ALL.filter(x => ['close', 'win', 'big', 'chase', 'tie'].includes(x.event)).map(x => x.text);""")
    assert len(lines) > 30 and not [x for x in lines if re.search(r"\b(you lost|lost by|you refused|your (loss|defeat))\b", x, re.I)]


def test_a_shared_link_keeps_the_rules_and_the_last_ball():
    r = js("""const teams = Object.keys(data.teams), side = (name, runs, wickets, balls_) => ({ id: name, name, team: 'mi', runs, wickets, balls: 6, sixes: 0, fours: 0, ducks: 0, golden: 0, took: 0, best: null, balls_ });
        const m = { mode: 'gully', at: 1.8e12, winner: 0, text: 'by 3 runs', first: 0, overs: 1, wickets: 2, lastBall: true, tight: true, sides: [side('Ann', 8, 0, ['4', '4']), side('Bob', 5, 1, ['4', '1', 'W'])] };
        const back = x => R.unpack(R.pack(x), teams), old = x => { const l = JSON.parse(atob(R.pack(x).replace(/-/g, '+').replace(/_/g, '/'))).slice(0, 7); return R.unpack(btoa(JSON.stringify(l)), teams); }, spoil = (i, v) => { const l = JSON.parse(atob(R.pack(m).replace(/-/g, '+').replace(/_/g, '/'))); l[i] = v; return R.unpack(btoa(JSON.stringify(l)), teams); };
        const short = x => [x.overs ?? null, x.wickets ?? null, R.highlights(x)];
        return [short(back(m)), short(back({ ...m, tight: false })), short(old(m)), short(old({ ...m, mode: 'super' })), short(old({ ...m, mode: 'super', sides: [{ ...m.sides[0], runs: 14 }, m.sides[1]] })), spoil(7, 9), spoil(8, 'x'), L.frontPage(back(m)).deck === L.frontPage(m).deck];""")
    last = ["It went to the last ball"]
    assert r == [[1, 2, last], [1, 2, []], [None, None, []], [1, 2, last], [1, 2, []], None, None, True]
