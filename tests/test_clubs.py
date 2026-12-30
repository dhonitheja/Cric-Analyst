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
