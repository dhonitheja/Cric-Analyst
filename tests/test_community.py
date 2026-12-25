"""The Dugout: clubs, leagues, auctions and captain's calls, run in Node."""
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"


def js(body: str):
    mods = {"S": "community/store.js", "K": "community/club.js", "N": "engine/clubLink.js", "G": "community/league.js", "A": "community/auction.js", "Q": "community/calls.js", "P": "community/predict.js", "C": "engine/sim.js"}
    code = f"""import fs from 'node:fs'; {' '.join(f'import * as {k} from {json.dumps((SRC / v).as_uri())};' for k, v in mods.items())}
    const data = JSON.parse(fs.readFileSync({json.dumps(str(ROOT / 'public' / 'data.json'))})), pause = ms => new Promise(r => setTimeout(r, ms));
    let t = 0; const nth = {{}}, e = (a, b) => ({{ a, b, n: nth[a] = (nth[a] ?? 0) + 1, t: ++t, at: t }}), hi = (a, name = a) => e(a, {{ k: 'me', name, team: 'mi' }});
    const side = (id, runs, more) => ({{ id, name: id, team: 'mi', runs, wickets: 1, balls: 12, sixes: 0, fours: 0, ducks: 0, golden: 0, took: 0, ...more }});
    const match = (id, a, b, w, more) => ({{ id, mode: 'quick', overs: 2, wickets: 3, winner: w, text: 'by 1 run', at: 1, sides: [side(...a), side(...b)], ...more }});
    const person = async () => {{ const p = await crypto.subtle.generateKey({{ name: 'ECDSA', namedCurve: 'P-256' }}, true, ['sign', 'verify']), pub = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('raw', p.publicKey))));
      const id = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pub))).slice(0, 10), x => x.toString(16).padStart(2, '0')).join(''); return {{ id, pub, key: p.privateKey }}; }};
    console.log(JSON.stringify(await (async () => {{ {body} }})()));"""
    r = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


# ---------- rooms and messages ----------

def test_made_up_rooms_do_not_open():
    r = js("return ['m-mi-csk', 'm-mi-mi', 'm-mi', 'm-csk-mi-rr', 'm-toString-mi', 'p-Nobody', 'p-toString', 'g-none', 'toString', ''].map(id => S.roomFor(data, id));")
    assert r == [None] * 10
    assert js("return ['pavilion', 'm-csk-mi', 'p-JJ Bumrah'].map(id => S.roomFor(data, id)?.id);") == ["pavilion", "m-csk-mi", "p-JJ Bumrah"]


def test_messages_are_checked():
    r = js("""const say = m => S.tidy({ id: 'x', by: 'a', at: 1, ...m }), stick = card => say({ card: { kind: 'sticker', ...card } })?.card ?? null;
        return [say({ text: '  ' }), say({ text: 'a'.repeat(900) }).text.length, say({ poll: { question: 'Q', options: ['a', ' a', ''] } }), say({ card: { kind: 'evil' } }), stick({ name: 'six', text: 'x' }), stick({ name: 'constructor' }), stick({ name: 'words', text: ' ' }), stick({ name: 'words', text: 'a'.repeat(50) }).text.length,
          S.drawable(data, { kind: 'player', player: 'toString' }), S.drawable(data, { kind: 'xi', team: 'mi', toss: 'BAT_FIRST' })];""")
    assert r == [None, 500, None, None, {"kind": "sticker", "name": "six"}, None, None, 16, False, True]
    art = (SRC / "community" / "Stickers.jsx").read_text(encoding="utf-8")
    assert all(f"\n  {n}: <>" in art for n in js("return S.STICKERS;"))


# ---------- the club's notebook ----------

def test_entries_must_be_signed_and_in_order():
    r = js("""const [ann, bob] = [await person(), await person()], one = new N.Notebook('ABCDEF'), a = await one.make(ann, { k: 'me', name: 'Ann' }), b = await one.make(ann, { k: 'say' }), two = new N.Notebook('ABCDEF');
        const tries = [await two.accept(b), await two.accept({ ...a, b: { k: 'me', name: 'Eve' } }), await two.accept({ ...a, a: bob.id }), await two.accept({ ...a, p: bob.pub }), await two.accept(a), await two.accept(a), await two.accept(b), await new N.Notebook('ZZZZZZ').accept(a), await two.accept({ ...b, n: 3 }), await two.accept(null)];
        return [tries, two.missing({}).length, two.missing({ [ann.id]: 1 }).length, two.missing({ [ann.id]: 2 }).length];""")
    assert r == [[False, False, False, False, True, False, True, False, False, False], 2, 1, 0]


def test_three_browsers_share_a_club_even_when_one_was_away():
    """The relays copy and lose things. Everyone ends with the same notebook, and nothing readable passes through."""
    r = js("""const nets = [], seen = []; const relay = (url, topic, on) => { const n = { url, topic, on, dead: false }; nets.push(n); setTimeout(on.up, 5);
          return { send: (to, bytes) => { if (n.dead) return; seen.push(new TextDecoder().decode(bytes)); nets.forEach(m => { if (m !== n && m.url === url && m.topic === to && !m.dead && Math.random() > .15) setTimeout(() => m.on.hear(bytes), 3); }); }, close() { n.dead = true; } }; };
        const people = await Promise.all([person(), person(), person()]), books = [[], [], []], here = [[], [], []];
        const join = i => N.openClub('ABCDEF', { change: l => { books[i] = l; }, online: l => { here[i] = l; }, state() {}, full() {} }, { relays: ['a', 'b'], relay, me: Promise.resolve(people[i]), keep: false, beat: 150 });
        const until = async ok => { for (let i = 0; i < 1500 && !ok(); i++) await pause(10); };
        const say = async (x, b) => { while (!await x.send(b)); }, a = join(0), b = join(1); await say(a, { k: 'me', name: 'secret' }); await say(b, { k: 'me', name: 'Bob' }); await say(a, { k: 'say', text: 'one' });
        const c = join(2); await say(c, { k: 'me', name: 'Cat' }); await until(() => books.every(l => l.length === 4) && here.every(l => l.length === 2)); const same = books.map(l => l.map(x => x.a + x.n).join()), online = here.map(l => l.length);
        b.close(); await until(() => here[0].length === 1); const left = here[0].length; a.close(); c.close(); await pause(50);
        return [new Set(same).size, books[0].length, online, left, seen.some(s => /secret|ABCDEF/.test(s))];""")
    assert r == [1, 4, [2, 2, 2], 1, False]


def test_nobody_speaks_before_joining_or_for_others():
    r = js("""const L = [hi('ann'), e('ann', { k: 'club', name: 'Us' }), e('eve', { k: 'say', room: 'pavilion', text: 'x' }), hi('bob'), e('bob', { k: 'club', name: 'Mine' }), e('ann', { k: 'say', room: 'pavilion', text: 'hello' }), e('bob', { k: 'say', room: '__proto__', text: 'x' })], id = 'ann-3', c = K.fold(L);
        const vote = K.fold([...L, e('ann', { k: 'say', room: 'pavilion', poll: { question: 'Q', options: ['a', 'b'] } }), e('bob', { k: 'vote', room: 'pavilion', id: 'ann-4', option: 1 }), e('bob', { k: 'vote', room: 'pavilion', id: 'ann-4', option: 0 }), e('bob', { k: 'vote', room: 'pavilion', id: 'ann-4', option: 7 })]);
        return [c.name, c.founder, c.rooms.pavilion.map(m => m.text), K.fold([...L, e('bob', { k: 'del', room: 'pavilion', id })]).rooms.pavilion.length, K.fold([...L, e('ann', { k: 'del', room: 'pavilion', id })]).rooms.pavilion.length, vote.rooms.pavilion[1].poll.votes, Object.keys(c.rooms)];""")
    assert r == ["Us", "ann", ["hello"], 1, 0, {"bob": 0}, ["pavilion"]]


def test_a_club_holds_ten():
    assert js("return K.fold('abcdefghijklm'.split('').map(x => hi(x))).order.length;") == 10


def test_a_result_needs_both_players_to_agree():
    r = js("""const L = [hi('ann'), hi('bob'), hi('cat')], m = match('X-1-0', ['ann', 20], ['bob', 10], 0), lie = match('X-1-0', ['ann', 5], ['bob', 10], 1), ok = l => K.fold([...L, ...l]).results['X-1-0']?.agreed ?? null;
        return [ok([e('ann', { k: 'result', m })]), ok([e('ann', { k: 'result', m }), e('bob', { k: 'result', m })]), ok([e('ann', { k: 'result', m }), e('bob', { k: 'result', m: lie })]), ok([e('cat', { k: 'result', m })]), ok([e('ann', { k: 'result', m: { ...m, computer: true } })]), ok([e('ann', { k: 'result', m: { ...m, sides: [{}, {}] } })])];""")
    assert r == [False, True, False, None, None, None]


# ---------- leagues ----------

def test_everyone_meets_once_and_nobody_plays_twice_in_a_round():
    for n in range(2, 11):
        rounds = js(f"return G.rounds(Array.from({{ length: {n} }}, (_, i) => 'p' + i));")
        pairs = [tuple(sorted(p)) for r in rounds for p in r]
        assert len(pairs) == len(set(pairs)) == n * (n - 1) // 2
        assert all(len({x for p in r for x in p}) == 2 * len(r) for r in rounds)


def test_table_and_net_run_rate():
    """Ann makes 20 in 12 balls and bowls Bob out for 10 in 6: Bob counts as facing all 12."""
    r = js("""return G.standings(['ann', 'bob'], [match('1', ['ann', 20], ['bob', 10, { wickets: 3, balls: 6 }], 0)]).map(r => [r.id, r.points, r.rate]);""")
    assert r == [["ann", 2, 5], ["bob", 0, -5]]


def test_a_league_runs_to_a_champion():
    r = js("""const out = [2, 3, 4, 7, 10].map(n => { const L = { id: 'L', members: Array.from({ length: n }, (_, i) => 'player' + i) }, done = {}; let s = G.season(L, done);
          for (let i = 0; i < 99 && !s.champion; i++) { const f = s.fixtures.find(f => !f.card); done[f.id] = match(f.id, [f.a, 9], [f.b, 9], null, { winner: f.a < f.b ? 0 : 1, sides: [side(f.a, f.a < f.b ? 20 : 5), side(f.b, f.a < f.b ? 5 : 20)] }); s = G.season(L, done); }
          return [s.champion, s.fixtures.length - n * (n - 1) / 2]; }); return out;""")
    assert r == [["player0", 1], ["player0", 1], ["player0", 4], ["player0", 4], ["player0", 4]]


# ---------- the auction ----------

AUCTION = """const P = A.pool(data), ids = [...P.keys()], dear = ids.filter(i => !P.get(i).p.overseas), foreign = ids.filter(i => P.get(i).p.overseas); let a = A.open('x', 'ann', { size: 8, purse: 5000 });
        const go = (by, b) => { const n = A.reduce(a, by, b, P), moved = n !== a; a = n; return moved; };
        go('ann', { k: 'enter', name: 'Ann XI' }); go('bob', { k: 'enter', name: 'Bob XI' }); """


def test_only_legal_bids_count():
    r = js(AUCTION + """const early = go('bob', { k: 'open-sale' }); go('ann', { k: 'open-sale' }); go('ann', { k: 'lot', player: dear[0] }); const base = P.get(dear[0]).base, n = a.lot.n;
        return [early, base, go('eve', { k: 'bid', lot: n, amount: base }), go('bob', { k: 'bid', lot: n, amount: base - 10 }), go('bob', { k: 'bid', lot: n, amount: base }), go('bob', { k: 'bid', lot: n, amount: 900 }), go('ann', { k: 'bid', lot: n, amount: base + 10 }), go('ann', { k: 'bid', lot: n + 1, amount: 900 }), go('ann', { k: 'bid', lot: n, amount: 4990 }), go('ann', { k: 'bid', lot: n, amount: 4860 }),
          go('bob', { k: 'gone', lot: n }), go('ann', { k: 'gone', lot: n }), A.purseOf(a, 'ann'), go('bob', { k: 'bid', lot: n, amount: 5000 }), go('ann', { k: 'lot', player: dear[0] }), go('bob', { k: 'bid', as: 'cpu1', lot: 1, amount: 1 })];""")
    assert r == [False, 200, False, False, True, False, False, False, False, True, False, True, 140, False, False, False]


def test_overseas_and_squad_limits_hold():
    r = js(AUCTION + """go('ann', { k: 'open-sale' }); const buy = player => { go('ann', { k: 'lot', player }); const ok = go('bob', { k: 'bid', lot: a.lot.n, amount: P.get(player).base }); go('ann', { k: 'gone', lot: a.lot.n }); return ok; };
        const cheap = l => [...l].reverse(), o = cheap(foreign).slice(0, 5).map(buy), h = cheap(dear).slice(0, 5).map(buy); return [o, h, A.squadOf(a, 'bob').length, A.purseOf(a, 'bob') >= 0];""")
    assert r == [[True] * 4 + [False], [True] * 4 + [False], 8, True]


def test_strength_picks_a_legal_eleven_and_better_players_score_more():
    r = js("""const P = A.pool(data), ids = [...P.keys()], best = A.strength(data, P, ids.slice(0, 60)), poor = A.strength(data, P, ids.slice(-60)), xi = best.xi.map(i => P.get(i).p);
        return [best.faults, xi.length, xi.filter(p => p.overseas).length <= 4, xi.some(p => p.keeper), xi.filter(p => p.bowls).length >= 5, best.total > poor.total + 10, A.strength(data, P, ids.slice(0, 3)).faults.length > 0];""")
    assert r == [[], 11, True, True, True, True, True]


# ---------- captain's calls ----------

def test_calls_have_one_right_answer_from_the_model_and_never_change():
    r = js("""const kinds = {}, bad = []; for (let i = 0; i < 400; i++) { const c = Q.call(data, i); kinds[c.kind] = (kinds[c.kind] ?? 0) + 1; const full = c.options.filter(o => o.points === 100);
          if (full.length !== 1 || full[0].id !== c.right || !c.why.length || c.options.length < 3 || JSON.stringify(c) !== JSON.stringify(Q.call(data, i))) bad.push([i, c.kind]); } return [Object.keys(kinds).length, Math.min(...Object.values(kinds)) > 30, bad];""")
    assert r == [4, True, []]


def test_simulated_overs_are_repeatable():
    r = js("""const b = data.teams.mi.bowlers.slice(0, 2), run = () => Q.simulate(data, { team: 'mi', ph: 'DEATH' }, b, 60); const a = run(); return [JSON.stringify(a) === JSON.stringify(run()), a.every(x => x.runs > 3 && x.runs < 30)];""")
    assert r == [True, True]


# ---------- pages ----------

def test_pages_load_nothing_from_other_sites():
    for page in ("index", "game", "community", "leaderboard", "profile", "result"):
        html = (ROOT / f"{page}.html").read_text(encoding="utf-8")
        assert not re.findall(r'(?:src|href)="https?://', html), page


def test_analyst_menu_sections_are_all_on_the_page():
    """The page looks each of these up, so another page's address in the list would stop it loading."""
    app = (SRC / "analyst" / "AnalystApp.jsx").read_text(encoding="utf-8")
    nav = re.search(r"const NAV = \[(.*?)\n\];", app, re.S)[1]
    assert (links := re.findall(r"\['([^']+)'", nav)) and all(h.startswith("#") for h in links)


def test_a_league_match_keeps_its_fixture_through_the_game_page():
    """The game page only accepts fixture ids of a certain shape, so every id a league makes must fit it, unchanged."""
    ids = js("const p = await person(); return G.season({ id: p.id.slice(0, 8) + '-120', members: [p.id, (await person()).id, (await person()).id] }, {}).fixtures.map(f => f.id);")
    rule = re.search(r"\(/(\^.+?\$)/\.test\(query\.get\('fixture'\)", (SRC / "game" / "GameApp.jsx").read_text(encoding="utf-8")).group(1)
    assert len(ids) == 3 and all(re.fullmatch(rule, i) for i in ids)
    assert "encodeURIComponent(d.fixture)" in (SRC / "community" / "CommunityApp.jsx").read_text(encoding="utf-8")


# ---------- predictions on real matches ----------

PREDICT = """const T = Date.UTC(2027, 2, 27, 14), min = 6e4, id = '2027-03-27-csk-mi', xi = [...'abcdefghijk'], on = (a, b, at) => ({ ...e(a, b), at });
    const L = [hi('ann'), hi('bob'), hi('cat'), on('ann', { k: 'match', teams: ['mi', 'csk'], starts: T }, T - 9e7)], tip = (a, b, at = T - 60 * min) => on(a, { k: 'tip', match: id, ...b }, at);
    const res = (a, b = {}, at = T + 300 * min) => on(a, { k: 'outcome', match: id, toss: 'mi', win: 'csk', score: 187, ...b }, at);
    const row = (c, live) => Object.fromEntries(P.table(c, P.matches(c, live)).map(r => [r.id, [r.points, r.right, r.calls, r.won]]));"""


def test_predictions_are_scored_from_a_result_two_members_wrote():
    r = js(PREDICT + """const all = [...L, tip('ann', { toss: 'mi', win: 'csk', score: 187, xi: { team: 'mi', names: xi } }), tip('bob', { toss: 'csk', win: 'csk', score: 190 }), res('ann', { xi: { mi: [...'abcdefghijz'] } })];
        const one = K.fold(all), two = K.fold([...all, res('bob', { xi: { mi: [...'zjihgfedcba'] } })]), apart = K.fold([...all, res('bob', { score: 188 })]), t = P.table(two, P.matches(two));
        return [row(one), row(apart).ann, row(two), t.map(x => x.place), t.map(x => x.title[0]), K.fold([...L, tip('ann', { win: 'mi' }), res('ann', { win: 'none', toss: null, score: null }), res('bob', { win: 'none', toss: null, score: null })]).outcomes[id].ann.win];""")
    assert r[0] == {k: [0, 0, 0, 0] for k in ("ann", "bob", "cat")} and r[1] == [0, 0, 0, 0]
    assert r[2] == {"ann": [12, 4, 4, 1], "bob": [6, 2, 3, 1], "cat": [0, 0, 0, 0]} and r[3] == [1, 2, 3] and r[4] == ["🧙", "🤡", "😴"] and r[5] == "none"


def test_late_and_odd_predictions_do_not_count():
    r = js(PREDICT + """const c = K.fold([...L, tip('ann', { toss: 'mi', win: 'csk' }), tip('ann', { toss: 'csk', win: 'mi' }, T - 10 * min), tip('ann', { win: 'csk' }, T + min), tip('bob', { toss: 'rr', win: 'toString', score: 900, xi: { team: 'mi', names: ['a'] } }), res('ann', {}, T - min), res('ann', { win: 'rr' })]);
        const m = P.matches(c)[0], settled = K.fold([...L, res('ann'), res('bob'), tip('cat', { win: 'csk' }), on('ann', { k: 'match-off', match: id }, T)]);
        return [P.callOf(c, m, 'ann', 'toss'), P.callOf(c, m, 'ann', 'win'), c.tips[id].bob, c.outcomes, row(settled).cat, Object.keys(settled.matches), P.isOpen(m, 'toss', T - 30 * min), P.isOpen(m, 'win', T - 30 * min),
          Object.keys(K.fold([...L, on('bob', { k: 'match-off', match: id }, T), on('ann', { k: 'match', teams: ['csk', 'mi'], starts: T + min }, T)]).matches), K.fold([...L, on('ann', { k: 'match-off', match: id }, T)]).matches];""")
    assert r == ["mi", "mi", {}, {}, [0, 0, 0, 0], ["2027-03-27-csk-mi"], False, True, ["2027-03-27-csk-mi"], {}]


def test_the_live_feed_meets_the_same_match_and_wins():
    r = js(PREDICT + """const c = K.fold([...L, tip('ann', { win: 'mi', score: 170 }), res('ann'), res('bob')]), live = [{ teams: ['csk', 'mi'], starts: T, result: { toss: 'mi', win: 'mi', score: 175, xi: {} } }];
        return [P.matches(c, live).length, row(c).ann, row(c, live).ann, row(c, [{ ...live[0], result: { toss: 'mi', win: 'none', score: 175, xi: {} } }]).ann];""")
    assert r == [1, [0, 0, 2, 0], [6, 2, 2, 1], [0, 0, 0, 0]]
