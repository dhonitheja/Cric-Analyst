"""While playing with friends is paused: nothing can connect, nothing saved is lost, and damage never blanks a page."""
import json
import re
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
CODE = "QWERTY"

# A browser with a store that remembers every write, a socket that counts, and no network.
BROWSER = """
const shop = start => { const o = { ...start }, writes = []; for (const [k, f] of Object.entries({ getItem: k => (Object.hasOwn(o, k) ? o[k] : null), setItem: (k, v) => { writes.push(k); o[k] = String(v); }, removeItem: k => { writes.push(k); delete o[k]; }, key: i => Object.keys(o)[i] ?? null }))
  Object.defineProperty(o, k, { value: f, configurable: true }); Object.defineProperty(o, 'length', { get: () => Object.keys(o).length }); Object.defineProperty(o, 'writes', { value: writes }); return o; };
const sockets = []; globalThis.WebSocket = class { constructor(u) { sockets.push(u); } send() {} close() {} }; const fetched = []; globalThis.fetch = u => { fetched.push(String(u)); return new Promise(() => {}); };
"""


def node(code: str):
    r = subprocess.run(["node", "--input-type=module", "-"], input=BROWSER + code, capture_output=True, text=True, encoding="utf-8", timeout=90, cwd=ROOT)
    assert r.returncode == 0, r.stderr[-3000:]
    return json.loads(r.stdout.strip().splitlines()[-1])


def uri(path: str) -> str:
    return json.dumps((SRC / path).as_uri())


def draw(path: str, name: str, at: str = "", local: dict | None = None):
    """The real page, drawn once as the browser first shows it: its HTML, the sockets it opened and what it wrote."""
    return node(f"""
    globalThis.localStorage = shop({json.dumps(local or {})}); globalThis.sessionStorage = shop({{}}); const u = new URL('https://x.test/{at}');
    globalThis.location = {{ href: u.href, hash: u.hash, search: u.search, pathname: u.pathname, origin: u.origin }}; globalThis.history = {{ replaceState() {{}}, pushState() {{}} }};
    globalThis.addEventListener = globalThis.removeEventListener = () => {{}}; globalThis.matchMedia = () => ({{ matches: false }}); const before = JSON.stringify(localStorage);
    const {{ build }} = await import('esbuild'), {{ createRequire }} = await import('node:module');
    const out = await build({{ stdin: {{ contents: `import R, {{ createElement }} from 'react'; import {{ renderToString }} from 'react-dom/server'; import {{ {name} as P }} from {uri(path).replace(SRC.as_uri(), './src')}; R.useSyncExternalStore = (_, get) => get(); export const html = renderToString(createElement(P));`, resolveDir: process.cwd() }},
      bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', logLevel: 'silent', loader: {{ '.css': 'empty' }} }});
    const m = {{ exports: {{}} }}; new Function('module', 'exports', 'require', out.outputFiles[0].text)(m, m.exports, createRequire(process.cwd() + '/x.js')); await new Promise(r => setTimeout(r, 200));
    console.log(JSON.stringify({{ html: m.exports.html.replaceAll('<!-- -->', ''), sockets, writes: localStorage.writes, same: before === JSON.stringify(localStorage), fetched }})); process.exit(0);""")


AT = 1765000000000
PARTY = {"hosting": True, "at": AT, "log": [{"seq": i + 1, "by": by, "at": AT + i * 1000, "b": b} for i, (by, b) in enumerate([
    ("h", {"k": "room", "name": "Block C Auction", "source": "manual", "purse": 0, "squads": False, "lock": 0}),
    ("h", {"k": "me", "name": "Asha", "team": "csk", "look": 0, "number": 7, "face": 0}),
    ("g", {"k": "me", "name": "Dev", "team": "rcb", "look": 0, "number": 9, "face": 0}),
    ("h", {"k": "lot", "player": {"name": "Test Batter", "role": "bat"}, "base": 100, "line": 0}),
    ("h", {"k": "open", "n": 1, "tips": {"g": {"sold": True, "team": "mi", "price": 200, "over": None, "buy": None, "max": 0}}}),
    ("h", {"k": "sold", "amount": 200, "team": "mi"}),
    ("g", {"k": "say", "text": "Paisa waste, obviously"}),
])]}


def entry(a, n, t, b, at=None):
    return {"a": a, "n": n, "t": t, "at": AT + t * 1000 if at is None else at, "b": b, "p": "", "s": ""}


CLUB = [entry("a" * 20, 1, 1, {"k": "me", "name": "Asha", "team": "csk"}), entry("a" * 20, 2, 2, {"k": "club", "name": "Colony Board"}),
        entry("b" * 20, 1, 3, {"k": "me", "name": "Dev", "team": "rcb"}), entry("b" * 20, 2, 4, {"k": "say", "room": "pavilion", "text": "Who has the ball"}),
        entry("a" * 20, 3, 5, {"k": "match", "teams": ["csk", "mi"], "starts": AT + 864e5})]
LOCAL = {f"adda:{CODE}": json.dumps(PARTY), f"club:{CODE}": json.dumps(CLUB), "clubs": json.dumps([CODE]), "club": CODE, "player": json.dumps({"name": "Asha", "team": "csk"})}


# ---------- nothing connects ----------
def test_no_match_party_or_club_can_open_a_connection():
    """Each kind of link is started with nothing replaced, as the pages start it. None may touch a relay."""
    got = node(f"""globalThis.localStorage = shop({{}}); const L = await import({uri('engine/link.js')}), R = await import({uri('adda/room.js')}), K = await import({uri('engine/clubLink.js')}), quiet = new Proxy({{}}, {{ get: () => () => {{}} }});
    const all = [L.connect(L.newMatch(), quiet), L.connect(L.joinMatch('{CODE}'), quiet), L.connect(L.watchMatch('{CODE}'), quiet), R.openParty('{CODE}', quiet, {{ hosting: true }}), R.openParty('{CODE}', quiet), K.openClub('{CODE}', quiet)];
    await new Promise(r => setTimeout(r, 1500)); const quietly = sockets.length; all.forEach(x => x.close());
    L.mqtt(L.RELAYS[0], 't', {{ up() {{}}, hear() {{}} }}, false).close(); console.log(JSON.stringify([quietly, sockets.length])); process.exit(0);""")
    assert got == [0, 1]                                                       # the last one shows the counter works


def test_there_is_only_one_way_out_and_it_is_shut():
    code = {p.relative_to(SRC).as_posix(): p.read_text(encoding="utf-8") for p in SRC.rglob("*.js*")}
    assert "PAUSED = true" in code["shared/paused.js"]
    assert [f for f, t in code.items() if re.search(r"new WebSocket|RTCPeerConnection|EventSource\(|sendBeacon", t)] == ["engine/link.js"]
    assert "PAUSED ? <Closed /> : <Adda />" in code["adda/main.jsx"] and "PAUSED ? <Closed /> : <CommunityApp />" in code["community/main.jsx"]
    assert re.search(r"enterMatch = useCallback\(match => \{\s*if \(PAUSED && !match\.solo\) return;", code["game/GameApp.jsx"])
    clouds = sorted(f for f, t in code.items() if "supabase-js" in t)
    assert clouds == ["adda/cloud.js", "engine/cloud.js", "rooms/live.js"]
    new = clouds.pop()                                                            # the server's rooms have a switch of their own, and it is off
    assert "export const ROOMS = null;" in code["shared/paused.js"] and code[new].count("createClient(") == 1 and "export const connect = () => (ROOMS ? opening ??=" in code[new] and "Promise.reject(new Error('paused'))" in code[new]
    assert all("const open = () => (PAUSED ? Promise.reject" in code[f] and code[f].count("createClient(") == 1 for f in clouds)


def test_the_build_itself_refuses_to_publish_an_open_door(tmp_path):
    """Vercel publishes what "npm run build" makes and runs no tests. So the build looks at the switches and at its own pages, and fails."""
    scripts = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["scripts"]
    assert scripts["postbuild"] == "node scripts/check_paused.mjs" and json.loads((ROOT / "vercel.json").read_text(encoding="utf-8"))["buildCommand"] == "npm run build"
    good, page = (SRC / "shared/paused.js").read_text(encoding="utf-8"), "console.log('hello')"
    (tmp_path / "src/shared").mkdir(parents=True), (tmp_path / "dist/assets").mkdir(parents=True)

    def fit(switches, code):
        (tmp_path / "src/shared/paused.js").write_text(switches, encoding="utf-8"), (tmp_path / "dist/assets/a.js").write_text(code, encoding="utf-8")
        return subprocess.run(["node", ROOT / "scripts/check_paused.mjs", tmp_path], capture_output=True, timeout=30).returncode == 0
    assert fit(good, page)
    assert not fit(good.replace("PAUSED = true", "PAUSED = false"), page) and not fit(good.replace("ROOMS = null", "ROOMS = { url: 'x' }"), page)
    assert not fit(good, "rpc('create_room')") and not fit(good, "'https://abcdefghijklmnopqrst.supabase.co'") and not fit(good, "'sb_secret_x'")


@pytest.mark.parametrize("page,name,at", [
    *[("adda/Closed.jsx", "Closed", f"auction-adda.html{x}") for x in ("", f"#{CODE}", "#qwerty", "?share=1&url=https%3A%2F%2Fexample.com%2Fa")],
    *[("community/Closed.jsx", "Closed", f"community.html{x}") for x in ("", f"#join-{CODE}", "#play", "#pavilion", "#m-csk-mi", "#p-V%20Kohli", "#predict", "#league", "#auction", "#%")]])
def test_old_links_get_the_timeout_and_nothing_else(page, name, at):
    got = draw(page, name, at, LOCAL)
    assert "Strategic timeout!" in got["html"] and "making the dressing room safer" in got["html"]
    assert got["sockets"] == [] and got["same"] and got["writes"] == []
    buttons = re.findall(r"<button[^>]*>(.*?)</button>", re.sub(r'<div class="chrome">.*?</nav></div>', "", got["html"], flags=re.S))
    assert buttons == ["Download a copy"] and not re.search(r"<(form|input|iframe)|wa\.me", got["html"])


@pytest.mark.parametrize("at,words", [("#create", "You can look at the form"), ("#join", "You can look at the form"), ("#invite=" + "ab" * 16, "Your invitation is fine, but the door is shut")])
def test_create_and_join_club_are_shown_and_shut(at, words):
    got = draw("community/Closed.jsx", "Closed", f"community.html{at}", LOCAL)
    assert "Strategic timeout!" in got["html"] and words in got["html"] and "Coming soon" in got["html"]
    form = re.search(r"<form.*?</form>", got["html"], re.S)[0]
    assert form.count("<fieldset disabled") == 1 and not re.search(r"<(input|button)", re.sub(r"<fieldset.*?</fieldset>", "", form, flags=re.S)) and len(re.findall(r"<input", form)) == 2
    assert got["sockets"] == [] and got["same"] and got["writes"] == [] and "wa.me" not in got["html"]


def test_the_board_shows_every_feature_and_only_links_to_what_works():
    html = draw("community/Closed.jsx", "Closed", "community.html", LOCAL)["html"]
    cards = {re.search(r"<h2>(.*?)</h2>", c)[1]: c for c in re.findall(r'<li class="poster.*?</li>', html, re.S)}
    assert sorted(cards) == sorted(["Create Club", "Join Club", "My Clubs", "Invite Friends", "Friends Premier League", "Meme Battles", "Match Predictions", "Mock Auction", "Auction Adda", "Beat the Analyst"])
    assert {k for k, c in cards.items() if "Open now" in c} == {"Beat the Analyst", "My Clubs"} and all(("Coming soon" in c) != ("Open now" in c) for c in cards.values())
    assert {re.search(r'href="(.*?)"', c)[1] for c in cards.values() if "href" in c} == {"#analyst", "#my-clubs", "auction-adda.html", "#create", "#join"} and "1 saved club in this browser" in cards["My Clubs"]


@pytest.mark.parametrize("at", ["game.html", f"game.html?room={CODE}", f"game.html?host={CODE}&mode=quick&club={CODE}", f"game.html?watch={CODE}", f"game.html?room={CODE}&club={CODE}&fixture=x", f"game.html#room={CODE}&mode=quick&club={CODE}", f"game.html#watch={CODE}"])
def test_the_game_offers_the_computer_and_no_friends(at):
    got = draw("game/GameApp.jsx", "GameApp", at, LOCAL)
    assert "Strategic timeout!" in got["html"] and 'id="solo"' in got["html"] and ("Your invitation is fine" in got["html"]) == (CODE in at)
    assert not re.search(r'id="(join|create|code)"|Just watch|You have been challenged', got["html"]) and got["sockets"] == []


@pytest.mark.parametrize("page,name", [("home/Home.jsx", "Home"), ("analyst/PlayerCard.jsx", "")])
def test_no_page_sends_people_to_start_a_friends_match(page, name):
    if name:
        assert "community.html#play" not in draw(page, name, "", LOCAL)["html"]
    else:
        assert "!PAUSED && <p><a href={`community.html" in (SRC / page).read_text(encoding="utf-8")


# ---------- what people saved ----------
def test_an_old_party_and_club_can_be_read():
    a, c = draw("adda/Closed.jsx", "Closed", local=LOCAL)["html"], draw("community/Closed.jsx", "Closed", local=LOCAL)["html"]
    assert all(x in a for x in ("Block C Auction", "you hosted", "Asha, Dev", "Test Batter", "Mumbai, ₹2 crore", "Paisa waste, obviously"))
    assert all(x in c for x in ("Colony Board", "Asha, Dev", "The pavilion", "Who has the ball"))


def test_a_damaged_party_shows_what_is_left_and_stays_as_it_is():
    log = PARTY["log"]
    bad = [None, 7, {**log[0], "at": -1e300}, {"seq": 9, "by": "h", "at": AT, "b": {"k": "sold", "amount": 1, "team": "mi"}}, {"seq": 10, "by": "x", "at": AT, "b": {"k": "mood", "mood": "out"}}]
    odd = [{"seq": 11, "by": "g", "at": AT, "b": {"k": "say", "text": {"a": 1}}}, {"seq": 12, "by": "nobody", "at": AT, "b": {"k": "say", "text": "hello"}}, {"seq": 13, "by": "h", "at": AT, "b": {"k": "lot"}}, {"seq": 14, "by": "h", "at": AT, "b": {"k": "sold", "amount": "x", "team": "zzz"}}]
    local = {f"adda:{CODE}": json.dumps({"log": log + bad + odd}), "adda:BROKEN": '{"log":[', "adda:EMPTYA": "null", "adda:NUMBER": '{"log":[1,2]}', "adda:NOBODY": '{"log":[]}'}
    got = draw("adda/Closed.jsx", "Closed", local=local)
    assert got["same"] and "Paisa waste, obviously" in got["html"] and "5 damaged entries" in got["html"] and "3 parties could not be opened" in got["html"]
    assert "Unknown player" in got["html"] and "Someone" in got["html"] and "Invalid Date" not in got["html"]


def test_a_damaged_club_does_not_hide_itself_or_the_others():
    bad = [None, entry("a" * 20, 4, 6, {"k": "say", "room": "pavilion", "text": "x"}, at=-1e300), {"a": 1}, entry("a" * 20, 5, 7, None)]
    local = {**LOCAL, f"club:{CODE}": json.dumps(CLUB + bad), "club:BROKEN": "{", "clubs": json.dumps([CODE, "BROKEN"])}
    got = draw("community/Closed.jsx", "Closed", local=local)
    assert got["same"] and "Who has the ball" in got["html"] and "4 damaged entries" in got["html"] and "1 club could not be opened" in got["html"]
    seen = node(f"globalThis.localStorage = shop({json.dumps(local)}); const {{ clubs }} = await import({uri('community/results.js')}); console.log(JSON.stringify(clubs().map(c => [c.code, c.club.name])));")
    assert seen == [[CODE, "Colony Board"]]                                    # the leaderboard and home page read clubs this way


def test_people_you_hid_stay_hidden_and_an_empty_club_is_not_called_damaged():
    got = draw("community/Closed.jsx", "Closed", local={**LOCAL, "hidden": json.dumps(["b" * 20]), "club:EMPTYA": "[]"})["html"]
    assert "Colony Board" in got and "Who has the ball" not in got and "could not be opened" not in got
    assert "Paisa waste" not in draw("adda/Closed.jsx", "Closed", local={**LOCAL, f"adda-hide:{CODE}": json.dumps(["g"])})["html"]


def test_calls_on_a_match_that_has_not_started_stay_sealed():
    got = node(f"""globalThis.localStorage = shop({{}}); const S = await import({uri('shared/saved.js')}), {{ matchId }} = await import({uri('community/predict.js')}), l = {json.dumps(CLUB)}, starts = {AT} + 864e5, id = matchId(['csk', 'mi'], starts);
    l.push({{ a: 'b'.repeat(20), n: 3, t: 6, at: {AT} + 6000, b: {{ k: 'tip', match: id, win: 'mi', toss: 'csk' }} }}); const at = now => S.club('{CODE}', l, {{ now }}).calls.map(m => m.by.map(x => x.name + ' ' + x.text)); console.log(JSON.stringify([at(starts - 864e5), at(starts + 1)]));""")
    assert got == [[], [["Dev Toss: Chennai, Winner: Mumbai"]]]


def test_a_damaged_player_record_is_put_by_before_anything_is_written_over_it():
    side = {"name": "A", "team": "mi", "runs": 1, "wickets": 0, "balls": 2, "balls_": []}
    good = {"id": "solo-1-1", "mode": "quick", "at": AT, "winner": 0, "first": 0, "seat": 0, "sides": [side, side]}
    raw = json.dumps({"name": "Asha", "team": "csk", "shown": "oops", "points": None, "matches": [good, None, {"id": 3}, {**good, "at": -1e300}, {**good, "sides": [side, None]}, {**good, "mode": "gone"}]})
    run = lambda text: node(f"globalThis.localStorage = shop({{ player: {json.dumps(text)} }}); const M = await import({uri('shared/me.js')}); M.setMe({{ nick: 'x' }}); console.log(JSON.stringify([M.getMe(), localStorage.getItem('player:damaged')]));")
    me, kept = run(raw)
    assert (me["name"], me["shown"], me["points"], [m["id"] for m in me["matches"]]) == ("Asha", [], 0, ["solo-1-1"]) and kept == raw
    assert run('{"name":')[1] == '{"name":'
    for bad in ({"name": "Asha", "matches": {"0": good}}, {"name": "Asha", "daily": "x"}, 7):
        assert run(json.dumps(bad))[1] == json.dumps(bad)
    assert run(json.dumps({"name": "Asha", "matches": [good]}))[1] is None     # a healthy one is left alone


def test_a_partly_damaged_match_is_shown_without_holes_and_the_original_is_kept():
    side = {"id": "a", "name": "A", "team": "mi", "runs": 16, "wickets": 1, "balls": 6, "extras": 0, "fours": 1, "sixes": 2, "dots": 1, "ducks": 0, "golden": 0, "took": 1, "lbw": 0, "stray": 0, "yorkers": 0, "worstOver": 9, "best": {"name": "X", "runs": 12, "balls": 4}, "shots": {"Pull": 2}, "balls_": ["6", "6", "4", "0", "W", "wd"]}
    whole = {"id": "solo-1-1", "at": AT, "mode": "quick", "overs": 2, "wickets": 3, "computer": True, "level": "hard", "winner": 0, "first": 0, "seat": 0, "text": "by 7 runs", "sides": [side, {**side, "runs": 9}], "lastBall": False, "tight": False, "lastPair": False, "series": None, "resumed": False}
    run = lambda m: node(f"""globalThis.localStorage = shop({{ player: {json.dumps(json.dumps({"name": "Asha", "matches": [m]}))} }}); const M = await import({uri('shared/me.js')}), R = await import({uri('shared/record.js')}), L = await import({uri('shared/lines.js')}); M.setMe({{ nick: 'x' }});
    const l = M.getMe().matches, m = l[0]; console.log(JSON.stringify({{ m, shown: JSON.stringify([R.totals(l), R.badges(l).map(b => String(b.n)), R.rivalries(l), R.verdictLine(m), R.highlights(m), R.hero(m), L.frontPage(m)].map(x => JSON.parse(JSON.stringify(x, (k, v) => typeof v === 'number' && !Number.isFinite(v) ? 'NaN' : v)))), kept: localStorage.getItem('player:damaged') }}));""")
    got = run(whole)
    assert got["m"] == whole and got["kept"] is None                              # a sound match is not touched
    for key in ["text", "level", "computer", "overs", "wickets", "lastBall", "tight"]:
        for value in (..., 7.5, {"a": 1}):
            m = {k: v for k, v in whole.items() if k != key} if value is ... else {**whole, key: value}
            got = run(m)
            assert "undefined" not in got["shown"] and "NaN" not in got["shown"] and "[object" not in got["shown"], (key, value)
            assert (got["kept"] is None) == (value is ...) and got["m"]["text"] == "by 7 runs", (key, value)
            assert "last ball" not in got["shown"], (key, value)
            assert got["kept"] is None or json.loads(got["kept"])["matches"] == [m]
    for key in side:
        if key in ("name", "team", "runs", "wickets", "balls", "balls_"):
            continue
        for value in (..., {"x": "y"}, -1):
            bad = {k: v for k, v in side.items() if k != key} if value is ... else {**side, key: value}
            got = run({**whole, "sides": [bad, whole["sides"][1]]})
            assert "undefined" not in got["shown"] and "NaN" not in got["shown"] and '"x"' not in got["shown"], (key, value)
            assert (got["kept"] is None) == (value is ...), (key, value)
    friend = {**whole, "id": "ROOM-1-0"}; del friend["computer"]
    got = run(friend)                                                            # its level would be lost, so the original is kept
    assert got["m"]["level"] == "" and json.loads(got["kept"])["matches"] == [friend]
    # an older match, one run short: a run out last says "last ball", a last ball that cannot be read does not
    old = lambda *balls: run({**{k: v for k, v in whole.items() if k != "tight"}, "text": "by 1 run", "lastBall": True, "sides": [{**side, "runs": 9}, {**side, "runs": 8, "balls_": list(balls)}]})["shown"]
    assert "It went to the last ball" in old("6", "0", "1", "1", "0", "W") and "It went to the last ball" not in old("1", "1", "0", "0", "0", "??")
    lost = run({**whole, "sides": [{k: v for k, v in side.items() if k not in ("sixes", "fours", "dots")}, whole["sides"][1]]})["m"]["sides"][0]
    assert (lost["sixes"], lost["fours"], lost["dots"]) == (2, 1, 1)              # its own balls still tell


def test_a_friends_match_left_in_the_tab_is_neither_joined_nor_lost():
    friend = json.dumps({"room": CODE, "token": "t", "seat": 0, "guest": "g", "log": [{"k": "x"}]})
    got = node(f"""globalThis.localStorage = shop({{}}); globalThis.sessionStorage = shop({{ match: {json.dumps(friend)} }}); const S = await import({uri('game/slot.js')}), first = S.loadMatch();
    S.saveMatch({{ solo: true, log: [] }}); const mine = S.loadMatch(); S.clearMatch(); const after = S.loadMatch(), same = sessionStorage.getItem('match'); sessionStorage.removeItem('match');
    sessionStorage.setItem('match', JSON.stringify({{ solo: true, log: [null] }})); const damaged = S.loadMatch(); S.setAside(); console.log(JSON.stringify([first, mine, after, same, damaged, sessionStorage.getItem('match'), localStorage.getItem('match:damaged')]));""")
    assert got == [None, {"solo": True, "log": []}, None, friend, None, None, '{"solo":true,"log":[null]}']


def test_every_damaged_player_record_is_kept_not_only_the_first():
    got = node(f"""const bad = ['{{"name":', '[1]', '{{"name":"Asha","matches":"x"}}', '{{"name":"Asha","team":"zz"}}', '{{"name":"Asha","matches":[{{"id":"x","mode":{{"toString":1}}}}]}}']; globalThis.localStorage = shop({{ player: bad[0] }}); const M = await import({uri('shared/me.js')});
    for (const b of [...bad, bad[1]]) {{ localStorage.setItem('player', b); M.setMe({{ nick: 'x' }}); }} const all = Object.keys(localStorage).filter(k => k.startsWith('player:')).map(k => localStorage.getItem(k));
    const {{ savedCopy }} = await import({uri('shared/copy.js')}), sent = Object.keys(savedCopy()).filter(k => k.startsWith('player:')).length;
    // No room for a copy: the damaged record is left where it is, and the page is told nothing was saved.
    const put = localStorage.setItem; localStorage.setItem('player', '{{"last":'); Object.defineProperty(localStorage, 'setItem', {{ value: (k, v) => {{ if (k.includes('damaged')) throw new Error('full'); put(k, v); }} }});
    const M2 = M.setMe({{ nick: 'y' }}); M.addMatch({{ id: 'one' }}); M.addMatch({{ id: 'two' }}); const held = [localStorage.getItem('player'), M.getMe().nick, M.getMe().matches.map(m => m.id)]; localStorage.setItem('player', '{{"name":"Asha"}}');
    console.log(JSON.stringify([JSON.stringify(all) === JSON.stringify(bad), sent, M2, ...held, M.setMe({{ nick: 'z' }})]));""")
    assert got == [True, 5, False, '{"last":', "y", ["one", "two"], True]


def test_a_solo_match_that_cannot_be_read_is_kept_before_the_next_one_takes_its_place():
    got = node(f"""globalThis.localStorage = shop({{}}); globalThis.sessionStorage = shop({{ match: '{{"solo":true,"log":[' }}); const S = await import({uri('game/slot.js')}), solo = {{ solo: true, log: [] }}, out = [S.loadMatch()];
    S.saveMatch(solo); S.saveMatch(solo); out.push(S.loadMatch()); sessionStorage.setItem('match', '{{"solo":true,"log":[null]}}'); S.clearMatch(); out.push(sessionStorage.getItem('match'));
    sessionStorage.setItem('match', '{{"solo":true,"log":7}}'); S.setAside(); out.push(Object.keys(localStorage).sort().map(k => [k, localStorage.getItem(k)]));
    sessionStorage.setItem('match', '{{"solo":'); Object.defineProperty(localStorage, 'setItem', {{ value() {{ throw new Error('full'); }} }}); S.saveMatch(solo); out.push(sessionStorage.getItem('match:damaged'), S.loadMatch()); S.setAside(); out.push(sessionStorage.getItem('match'));
    sessionStorage.setItem('match', '{{"solo"'); Object.defineProperty(sessionStorage, 'setItem', {{ value() {{ throw new Error('full'); }} }}); S.saveMatch(solo); S.clearMatch(); S.setAside(); out.push(sessionStorage.getItem('match')); console.log(JSON.stringify(out));""")
    assert got == [None, {"solo": True, "log": []}, None, [["match:damaged", '{"solo":true,"log":['], ["match:damaged:2", '{"solo":true,"log":[null]}'], ["match:damaged:3", '{"solo":true,"log":7}']], '{"solo":', {"solo": True, "log": []}, None, '{"solo"']


def test_a_download_leaves_out_predictions_until_they_are_revealed():
    secret = {"tips": {"2": {"g": {"sold": True, "price": 777}}}, "rate": {}}
    tip = lambda n, t, m, **v: entry("b" * 20, n, t, {"k": "tip", "match": m, **v})
    starts = AT + 864e5
    got = node(f"""globalThis.localStorage = shop({{}}); const {{ savedCopy }} = await import({uri('shared/copy.js')}), P = await import({uri('community/predict.js')}), id = P.matchId(['csk', 'mi'], {starts});
    const party = {json.dumps(json.dumps({**PARTY, "secret": secret}))}, club = {json.dumps(CLUB)}, tip = (n, match) => ({{ ...{json.dumps(tip(3, 6, ""))}, n, t: 3 + n, b: {{ k: 'tip', match, win: 'mi', toss: 'csk' }} }}); club.push(tip(3, id), tip(4, '2099-01-01-csk-mi'), tip(5, '2020-01-01-csk-mi'), tip(6, 'nonsense'), tip(7), tip(8, {{ toString: 1, valueOf: 1 }})); const said = n => ({{ a: (n ? 'a' : 'b').repeat(20), n: 9, t: 30 + n, at: {starts} + 2000, b: {{ k: 'outcome', match: id, toss: 'csk', win: 'mi', score: 150 }}, p: '', s: '' }});
    const box = shop({{ 'adda:QWERTY': party, 'adda:BROKEN': party.slice(0, -4), 'club:QWERTY': JSON.stringify(club), 'club:BROKEN': JSON.stringify(club).slice(0, -9), 'match:damaged': '{{"solo":', 'match:damaged:2': '{{"token":"t","log":' }}), before = JSON.stringify(box);
    const at = now => {{ const c = savedCopy(box, now); return [JSON.parse(c['club:QWERTY']).filter(e => e.b?.k === 'tip').map(e => e.n), JSON.parse(c['club:QWERTY']).length]; }}, c = savedCopy(box, {starts} - 1);
    console.log(JSON.stringify({{ sealed: at({starts} + 1000), open: at({starts} + 864e5), agreed: [[said(0)], [said(0), said(1)]].map(s => JSON.parse(savedCopy(shop({{ 'club:QWERTY': JSON.stringify([...club, ...s]) }}), {starts} + 3000)['club:QWERTY']).filter(e => e.b?.k === 'tip').map(e => e.n)),
      odd: Object.values(savedCopy(shop({{ 'adda:ODDONE': JSON.stringify(party), 'adda:ODDTWO': `[${{party}}]`, 'club:ODDONE': JSON.stringify([club]), 'club:ODDTWO': JSON.stringify({{ club }}) }}), 0)).every(x => x.startsWith('Left out')), log: JSON.parse(c['adda:QWERTY']).log.length, hosting: JSON.parse(c['adda:QWERTY']).hosting, leak: /777|"secret"/.test(JSON.stringify([c['adda:QWERTY'], c['adda:BROKEN']])), said: c['adda:BROKEN'].includes('Paisa waste'), broken: [/tip/.test(c['club:BROKEN']), c['club:BROKEN'].includes('Who has the ball')], matches: Object.keys(c).filter(k => k.startsWith('match')), same: before === JSON.stringify(box) }}));""")
    assert got == {"sealed": [[5], 6], "open": [[3, 5], 7], "agreed": [[5], [3, 5]], "odd": True, "log": len(PARTY["log"]), "hosting": True, "leak": False, "said": True, "broken": [False, True], "matches": ["match:damaged"], "same": True}


def test_the_copy_people_download_has_everything_but_the_key():
    local = {**LOCAL, "adda:BROKEN": "{", "identity": '{"key":"private"}', "theme": "day", "sb-token": "x"}
    got = node(f"globalThis.localStorage = shop({json.dumps(local)}); const {{ savedCopy }} = await import({uri('shared/copy.js')}); console.log(JSON.stringify(savedCopy()));")
    assert got == {k: v for k, v in local.items() if k not in ("identity", "theme", "sb-token")}


# ---------- when a page breaks ----------
def test_every_page_has_a_way_back_when_it_breaks():
    roots = [p for p in SRC.rglob("*.jsx") if "createRoot(" in p.read_text(encoding="utf-8")]
    assert len(roots) == 5 and all(re.search(r"<StrictMode>\s*<Guard", p.read_text(encoding="utf-8")) for p in roots)
    got = node("""const { build } = await import('esbuild'), { createRequire } = await import('node:module');
    const out = await build({ stdin: { contents: `import { renderToString } from 'react-dom/server'; import { Guard } from './src/shared/Guard.jsx'; const g = p => { const x = new Guard(p); x.props = p; x.state = Guard.getDerivedStateFromError(new Error('x')); return renderToString(x.render()); }; export const all = [g({}), g({ aside() {} }), g({ small: true })];`, resolveDir: process.cwd() }, bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic' });
    const m = { exports: {} }; new Function('module', 'exports', 'require', out.outputFiles[0].text)(m, m.exports, createRequire(process.cwd() + '/x.js')); console.log(JSON.stringify(m.exports.all));""")
    assert all(x in got[0] for x in ("Bad light stopped play", "Load the page again", "Go to the home page", "Download my saved data")) and "unfinished match" not in got[0]
    assert "Start without the unfinished match" in got[1] and "cannot be shown" in got[2]


# ---------- the host's badge, and deploys ----------
def test_bars_along_the_bottom_make_room_for_the_host_badge():
    css = {f: (SRC / f).read_text(encoding="utf-8") for f in ("styles/style.css", "styles/site.css", "styles/game.css", "adda/adda.css")}
    lift = lambda frame: [float(x) * 16 for t in css.values() for sel, x in re.findall(r"(:root:has\([^{]*)\{ --lift: ([\d.]+)rem", t) if frame in sel and float(x)]
    assert len(lift("#nl-badge-frame")) == 2 and min(lift("#nl-badge-frame")) >= 61     # heights measured with Netlify's own script
    owner = [float(x) * 16 for t in css.values() for x in re.findall(r":root:has\(#nl-hud-frame\)[^{]*\{ --lift: ([\d.]+)rem", t)]
    assert len(owner) == 2 and min(owner) >= 78
    bars = [r for t in css.values() for r in re.findall(r"[^{}]+\{[^{}]*position: fixed[^{}]*\}", t) if re.search(r"inset: auto 0|[\s;]bottom:", r)]
    assert len(bars) >= 3 and all("--lift" in r for r in bars), [r for r in bars if "--lift" not in r]


def test_a_failed_test_stops_both_deploys():
    toml, flow = (ROOT / "netlify.toml").read_text(encoding="utf-8"), (ROOT / ".github/workflows/tests.yml").read_text(encoding="utf-8")
    assert re.search(r'^\s*command = "npm run build && python -m pytest[^;|]*"$', toml, re.M)   # && : the first failure fails the build
    publish = flow.split("\n  publish:")[1]
    assert "needs: test" in publish and "always()" not in flow and "continue-on-error" not in flow and "python -m pytest" in flow.split("\n  publish:")[0]
