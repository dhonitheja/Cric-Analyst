"""Clubs and Auction Adda on the server: the project's own migrations in a real PostgreSQL, its server function, and the real Supabase client, one for each friend.
Everything runs on this computer (dev/server.mjs). What a hosted project does by itself, such as its human check, is not tested here."""
import json
import os
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
MODULES = next((p for p in (Path(os.environ.get("REALPG", ROOT / "none")), ROOT / "node_modules", ROOT / ".preview/node_modules") if (p / "embedded-postgres").exists()), None)


@pytest.fixture(scope="module")
def r(tmp_path_factory):
    if not MODULES:
        pytest.skip("embedded-postgres is not installed")
    x = subprocess.run(["node", ROOT / "tests/clubs.mjs", MODULES.as_posix(), (tmp_path_factory.mktemp("clubs") / "data").as_posix()], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=240)
    assert x.returncode == 0, x.stderr
    got = json.loads(next(line for line in x.stdout.splitlines() if line.startswith("{")))
    assert got.get("failed") is None and got["loud"] == [] and [k for k, v in got.items() if isinstance(v, dict) and "error" in v] == [], got
    return got


def test_a_club_has_a_name_a_flag_a_captain_and_its_own_words(r):
    c = r["club"]
    assert c["named"] == ["ok", "ok"] and c["joined"] == [1, 2, 1] and c["said"] == "ok"
    assert c["seen"] == ["Block C", 3, 5, "Dev", True, 10], "the friends see the captain's name, flag and colour, and a name cannot turn the text around"
    assert c["refused"] == ["no"] * 5 + ["elsewhere"] and c["kept"] == "Block C" and c["captainDeletes"] == ["ok", True]


def test_the_same_action_counts_once(r):
    how, messages, numbers = r["club"]["once"]
    assert how == ["again"] * 4 + ["ok"] and messages == numbers == 1


def test_leaving_removing_and_a_new_captain(r):
    c = r["club"]
    assert c["left"] == [True, True, "no"] and c["back"] == [1, 1], "a seat is free at once, and the same link brings them back with everything said"
    assert c["notCaptain"] == "no" and c["removed"] == [True, "You were removed", "This invitation has"] and c["newLink"] == [1, True]
    assert c["pass"] == ["no", True, True, "no", "ok", 2, "This invitation has"] and c["heir"] is True


def test_a_club_of_ten_is_full(r):
    assert r["fullClub"]["seats"] == list(range(1, 10)) and r["fullClub"]["people"] == 10 and r["fullClub"]["told"] == ["Every seat is taken:"]


def test_an_auction_party_seats_twenty_and_keeps_predictions_sealed(r):
    p = r["party"]
    assert p["seats"] == 20 and p["full"] == 4 and p["room"] == "ok" and p["tip"] == ["ok", "ok"]
    assert p["sealed"] == [False, "refused", 2] and p["opened"] == [0, 777] and p["tooLate"] == "no"


def test_no_player_is_sold_twice_and_no_purse_goes_below_nothing(r):
    p = r["party"]
    assert p["guests"] == ["no"] * 3 and p["poor"] == "no" and p["twice"] == ["no", "ok"] and p["sales"] == [1, 1] and p["purse"] is True
    assert p["after"] == ["no"] * 3 and p["over"] == ["no", "ok", "no", "no"] and p["balance"] == 0 and p["unsold"] == "ok" and p["same"] == 1 and p["table"] == 3


def test_a_party_goes_on_without_its_host(r):
    p = r["party"]
    assert p["chat"] == "ok" and p["early"] == "no" and p["takes"] == [True, True, "ok", "no"] and p["cheer"] is True
    assert {k: v for k, v in r["lockWithoutHost"].items() if k != "ms"} == {"early": "no", "late": "ok", "open": 1}


def test_the_mock_auction_is_judged_by_the_server(r):
    m = r["mock"]
    assert [m["enter0"], m["enter1"], m["enter2"]] == ["ok"] * 3 and m["notBoss"] == m["unknown"] == "no" and m["same"] == ["no", "ok"], "the same price at the same moment: one bid stands"
    assert m["hammer"] == ["The time is not up yet.", "A newer bid came in.", "no", "no"] and m["knocks"] == ["no", "ok"] and m["sold"] == [1, True, True, 1, "no", "no"]
    assert m["chairEarly"] == "no" and m["chair"] == ["ok", "ok", "no"]


def test_a_lost_line_a_flaky_line_and_a_refresh_lose_and_double_nothing(r):
    x = r["lost"]
    assert x["sent"] == ["ok"] and x["live"] is True and x["same"] is True and x["took"] < 15000
    assert x["flaky"] == [True, 11, True, 0] and x["refresh"] == [True, "live", "ok", True, "elsewhere"]


def test_joining_over_a_slow_network_costs_at_most_two_copies(r):
    """Clubs of 2, 5 and 10 and parties of 5, 10 and 20, everybody joining at once, with up to two seconds each way."""
    assert r["slow"]["worst"] <= 2 and r["slow"]["whole"] is True and r["slow"]["all"] == 46 and max(r["slow"]["ms_by_delay"].values()) < 45000


def test_strange_input_limits_and_a_deleted_account(r):
    e = r["edges"]
    assert e["long"] == "no" and e["odd"] is True and e["burst"] is True and e["stranger"] == ["no", 0, True, True]
    assert e["deleted"] == [False, "Guest", True, 1]


def test_nobody_can_read_a_call_before_it_closes(r):
    s = r["sealed"]
    assert s["called"] == ["ok", "ok", "ok", "no", "no"] and s["peek"] == [[False, 1, True], [False, 0, True], [True, 1, True]], "a friend and the captain find nothing in the list, the table or the function, and everybody reads their own"
    assert s["live"] is False and s["pages"] is False, "not in a live message and not in anybody's page"
    assert s["write"] == [True, "no", "no"] and s["early"] == "no", "no browser writes a call or opens the calls before the time"


def test_calls_open_for_everybody_when_they_close(r):
    s, late = r["sealed"], "Too late: that has closed."
    assert s["half"] == [late, "ok", "no", "ok", "no"], "toss and eleven close 35 minutes before; of a mixed call only the open part counts, and one page opens them for all"
    assert s["tossOpen"] == ["csk", 11, 2, 0, ["toss", "xi"], False, 1], "the winner and the total are still hidden"
    assert s["open"] == [late, "ok", "no"] and s["all"] == ["csk", 180, "mi", 180, 0], "at the first ball the rest, and no copy stays behind"
    assert s["big"] and s["own"] == "srh" and s["tooBig"] == "no" and s["bigOpen"] == ["ok", True, 10, 4], "ten full elevens at once, and the call of somebody who has left"


def test_a_match_that_was_called_or_has_started_is_not_played_again(r):
    s = r["sealed"]
    assert s["first"] == "That match is not on the list." and s["stays"] == ["Only the captain, or whoever added it, can take a match off.", "Those two teams are on the list already, on that day or the one beside it."]
    assert s["slip"] == ["Somebody has called that match already. Only the captain can take it off now.", "ok", 0, "You took that match off after somebody had called it. With a later time, another member has to add it.", "no", "ok", "ok", "ok", "The first calls have closed, so it stays on the list.",
        "That match was taken off after somebody had called it, and its first time has passed. It cannot come back with a later one."], "a wrong time can be put right by two members, and by nobody once the match was to start"
    assert s["odd"] == "That was not understood."
    assert s["share"] == ["You have added enough matches for now.", "ok"], "one member cannot use up the list for the others"
    assert s["played"] == ["no", "no"] and s["free"] == ["ok"] * 3 and s["gone"] == ["That match has started, so it stays on the list.", "no"]
    assert s["past"] == "That match has started already, so nobody can call it any more."


def test_the_live_feed_and_a_match_somebody_typed_in():
    """The same two teams put down for the day beside it are the same match, and the earlier of the two times closes the calls, as the server does."""
    code = f"import * as P from {json.dumps((ROOT / 'src/community/predict.js').as_uri())};" + """
      const H = 36e5, T = Date.parse('2027-04-05T10:00:00Z'), typed = (teams, starts) => ({ id: P.matchId(teams, starts), teams, starts, by: 'x' }), club = l => ({ matches: Object.fromEntries(l.map(m => [m.id, m])), outcomes: {}, opened: {}, called: {}, tips: {}, gone: [], founder: 'x' }), live = [{ teams: ['csk', 'mi'], starts: T }];
      const twin = P.matches(club([typed(['mi', 'csk'], T + 9 * H), typed(['gt', 'rr'], T)]), live), early = P.matches(club([typed(['csk', 'mi'], T - 8 * H)]), live)[0], late = P.matches(club([typed(['csk', 'mi'], T + 5 * H)]), live)[0];
      console.log(JSON.stringify([twin.map(m => [m.teams.join(), m.twin?.starts - T || 0]).sort(), [early.starts === T, P.isOpen(early, 'win', T - 9 * H), P.isOpen(early, 'win', T - 7 * H)], [P.isOpen(late, 'win', T - H), P.isOpen(late, 'win', T + H)]]));"""
    x = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=30, cwd=ROOT)
    assert x.returncode == 0, x.stderr
    assert json.loads(x.stdout) == [[["csk,mi", 9 * 3600000], ["gt,rr", 0]], [True, True, False], [True, False]]


def test_a_result_that_two_members_agreed_on_stays():
    """Nobody takes it back or turns it round: not one of the two, not a third with a first one's old version. An eleven that is still missing may be added."""
    code = f"import * as P from {json.dumps((ROOT / 'src/community/predict.js').as_uri())}; import * as K from {json.dumps((ROOT / 'src/community/club.js').as_uri())};" + """
      const T = Date.parse('2027-04-05T14:00:00Z'), teams = ['csk', 'mi'], match = P.matchId(teams, T), at = T + 5 * 36e5, xi = Array.from({ length: 11 }, (_, i) => `p${i}`), id = 'abcd'.split('');
      let c = K.fold([]); const put = (a, b, when = at) => { const no = K.judge(c, { a, b, at: when }, new Map()); if (!no) c = K.step(c, { a, b, at: when, n: 1 }, new Map()); return no; };
      for (const w of id) put(w, { k: 'me', name: w, team: 'csk' }, T - 9e6); put('a', { k: 'match', teams, starts: T }, T - 9e6);
      const say = (a, o = {}) => put(a, { k: 'outcome', match, win: 'csk', toss: 'mi', score: 180, xi: {}, ...o }), now = () => { const r = P.agreedOutcome(c.outcomes[match]); return r && [r.win, r.score, Object.keys(r.xi)]; };
      const open = [say('a', { score: 170 }), now(), say('b'), say('c'), now()], shut = [say('b', { score: 181 }), say('d', { score: 170 }), say('c', { win: 'none', toss: null, score: null }), now()];
      const more = [say('b', { xi: { mi: xi } }), say('c', { xi: { mi: xi } }), now(), say('c'), now()]; console.log(JSON.stringify([open, shut, more]));"""
    x = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=30, cwd=ROOT)
    assert x.returncode == 0, x.stderr
    no = "Two of you agreed on that result, so it stays."
    assert json.loads(x.stdout) == [["", None, "", "", ["csk", 180, []]], [no, no, no, ["csk", 180, []]], ["", "", ["csk", 180, ["mi"]], no, ["csk", 180, ["mi"]]]]


def test_every_time_a_match_was_taken_off_is_remembered():
    """The captain alone takes a called match off, puts it down earlier, calls it, takes that off too: the first time still counts."""
    code = f"import * as P from {json.dumps((ROOT / 'src/community/predict.js').as_uri())}; import * as K from {json.dumps((ROOT / 'src/community/club.js').as_uri())};" + """
      const H = 36e5, T = Date.parse('2027-04-05T14:00:00Z'), now = T - 40 * H, teams = ['csk', 'mi'], early = T - 15 * H; let c = { ...K.fold([]), founder: 'cap' };
      const go = b => { c = P.step(c, 'cap', b, now); }; for (const starts of [T, early]) { const match = P.matchId(teams, starts); go({ k: 'match', teams, starts }); go({ k: 'called', match }); go({ k: 'match-off', match }); }
      console.log(JSON.stringify([c.gone.length, ...['cap', 'dev'].map(by => P.mayList(c, by, { k: 'match', teams, starts: T + 32 * H }, now).slice(0, 23)), P.mayList(c, 'cap', { k: 'match', teams, starts: T + 40 * H }, now)]));"""
    x = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=30, cwd=ROOT)
    assert x.returncode == 0, x.stderr
    assert json.loads(x.stdout) == [2, "You took that match off", "", ""]


def test_a_very_long_party_can_always_be_finished(r):
    x = r["long"]
    assert x["past6000"] == [["ok"] * 4, "ok"] and x["opens"] == [True, True], "past the old limit of 6,000 it goes on, and 18,000 entries open in a page"
    assert x["lastWord"] == ["ok", "This hall is full.", "no"] and x["newcomer"] == "ok" and x["deskGoesOn"] == ["ok", "no", "ok", "ok", "ok"], "talk stops, the host's desk does not"
    assert x["edge"] == ["ok", "no", "ok", "no", "ok", "no"] and x["ended"] == [True, True, 3, True, 39700], "at the last place the player is sold and the day ends"
    assert x["words"] == ["full", "ok", "ok", "ok"] and x["brim"] == ["full", "ok", "full", "ok", "ok"] and x["day"] == ["enough", "enough", "ok", "ok"], "the same when space or a person's day runs out"


def test_an_invitation_lasts_as_long_as_there_are_seats(r):
    s = r["seats"]
    assert s["guests"] == [1] * 12 and s["kept"] == 9, "twelve new people came and went"
    assert s["ten"] == ["full"] + ["in"] * 9 and s["none"] == 0 and s["loop"] and s["people"] == 10, "and still not one more than the seats"


def test_a_missing_captain_and_one_loud_network(r):
    s = r["seats"]
    assert s["captain"] == [False, True], "not after six days, but after seven"
    assert s["counted"] and s["network"] == ["crowded", "ok", "ok", "ok", "ok"], "one network's share for a day ends its talk, nobody else's, and a host still finishes"


def test_twenty_people_at_the_same_moment_all_get_through(r):
    x = r["rush"]
    assert x["ok"] and x["once"] and x["slowest"] < 2000


def test_a_server_function_beside_the_database_that_does_not_answer():
    code = f"import {{ poster }} from {json.dumps((ROOT / 'src/rooms/live.js').as_uri())};" + """
      const asked = []; let down = true, far = false; const db = { functions: { invoke: async name => { const near = name.includes('Region=ap-south-1'); asked.push(near ? 'near' : 'any'); return (near ? down : far) ? { data: null, error: { context: { status: 503 } } } : { data: { how: 'ok' } }; } } };
      const send = poster(db, 'r', 'ap-south-1'), one = async id => { for (let i = 0; i < 4; i++) try { return (await send(id, {}, 't')).how; } catch { /* the page asks again */ } return 'lost'; };
      const how = [await one('a'), await one('b')]; down = false; far = true; how.push(await one('c'), await one('d')); const none = []; await poster({ functions: { invoke: async n => { none.push(n); return { data: { how: 'ok' } }; } } }, 'r')('a', {}, 't');
      console.log(JSON.stringify({ how, asked, none }));"""
    x = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=30, cwd=ROOT)
    assert x.returncode == 0, x.stderr
    assert json.loads(x.stdout) == {"how": ["ok"] * 4, "asked": ["near", "any", "any", "any", "near", "near"], "none": ["act"]}, "one failure, then the way round; and back when that fails"


def test_what_the_independent_review_found(r):
    v = r["review"]
    assert v["resale"] == ["no", "ok", "no", "ok", 1, True, 1000], "a correction cannot sell a player twice"
    assert v["wishes"] == [True, 3, "csk"], "a double click is one, a wish changed back is not lost"
    assert v["pass"] == [20, 10, 0] and v["cheers"] == [True, True, 0], "limits, and no message or row for nothing"
    assert v["unseen"] == [True, False, True, True] and v["heir"] == [1, True, "This invitation has"]
    assert v["strange"] == ["no", "ok", "ok", "ok"] and v["texts"] == ["nothinghere", "half", "a \\u0000 stays, and \\ too 🔥"]
    assert v["long"] == "long" and v["nick"] is False


def test_the_server_knows_the_players_of_this_site():
    x = subprocess.run(["node", "--input-type=module", "-e", f"import fs from 'node:fs'; import {{ lots }} from {json.dumps((ROOT / 'scripts/lots.mjs').as_uri())}; import {{ LOTS }} from {json.dumps((ROOT / 'supabase/functions/act/lots.js').as_uri())}; console.log(JSON.stringify(LOTS) === JSON.stringify(lots(JSON.parse(fs.readFileSync('public/data.json', 'utf8')))))"], cwd=ROOT, capture_output=True, text=True, timeout=60)
    assert x.stdout.strip() == "true", "run: node scripts/lots.mjs" + x.stderr
