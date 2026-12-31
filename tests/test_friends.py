"""Two friends in two separate browsers, one of them a phone, on the real pages with the server of this computer: tests/friends.mjs. Nothing here touches a hosted project."""
import json
import subprocess

import pytest
from test_clubs import MODULES, ROOT
from test_keyboard import CHROME


@pytest.fixture(scope="module")
def r(tmp_path_factory):
    if not (MODULES and CHROME):
        pytest.skip("needs embedded-postgres and Chrome")
    x = subprocess.run(["node", ROOT / "tests/friends.mjs", MODULES.as_posix(), tmp_path_factory.mktemp("friends").as_posix(), CHROME], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=540)
    assert x.returncode == 0, x.stderr
    got = json.loads(next(line for line in x.stdout.splitlines() if line.startswith("{")))
    assert "failed" not in got and got["errors"] == [], got
    return got


def test_two_friends_make_and_join_one_club(r):
    assert r["clubsMade"] == 1, "two presses in one moment make one club"
    assert r["link"] and r["whatsapp"] and r["seats"] == [8, ["Asha", "Dev"], "Asha", "", False], "free seats, both names, the captain, no link left in the address, and no link for a friend who is not the captain"
    assert r["saidOnce"] == 1 and r["focus"] == "Leave the club" and r["dialogFits"] and r["cut"]
    assert r["beside"], "the server function is asked to run beside the database: three times faster on the hosted project"
    assert r["widePhone"] == [0] * 4 and r["removed"] and r["shut"]


def test_the_same_two_in_one_auction_party(r):
    assert r["guestsFit"] and r["door"], "a seat taken without a word is on the host's screen, and removing somebody takes the dead link away"
    assert r["hallsMade"] == {"rooms": 1, "told": 1} and r["hidden"], "a sealed prediction is not on the host's screen"
    assert r["sales"] == [["open", 1], ["sold", 1]] and r["quiet"], "the hammer pressed three times is one sale and no error"
    assert r["caughtUp"] < 15000 and r["slowRefresh"] < 20000 and r["stillIn"] == 2 and r["partyGoesOn"] and r["summary"]


def test_the_mock_auction_is_a_mode_of_its_own(r):
    assert r["mock"] == [["bid", 1], ["gone", 1]] and r["bidInReach"] is True and r["ended"]
    assert r["oneHall"] == [["Go in"], 1], "inviting the club again replaces the old entry"


def test_predictions_are_sealed_until_the_first_ball(r):
    assert r["called"] == [False, False], "the captain sees that there is a call and not what it is, and a friend cannot take the match off"
    assert r["mineStays"] and r["opened"], "my own call is there after a refresh, and at the first ball both see both"


def test_the_live_feed_puts_a_wrong_day_right(r):
    assert r["wrongDay"] == [[False, True], [False, False]], "no calls that the server would refuse, and a way out for who added it"
    assert r["rightDay"], "the first call puts the match down with the time of the live feed"


def test_small_things_that_stood_in_the_way(r):
    assert r["early"] == "You are early" and r["letIn"], "a friend who comes before the hall has a name is told so, and goes on by itself"
    assert r["sideways"] == [[True] * 4] * 5, "a phone held sideways: the box to write in, Send, the last words, no scrolling sideways"
    assert r["newClubs"].count(1) >= 3 and set(r["newClubs"]) <= {1, "not made"}, "the page loaded again while the club was being made: its name is not lost"


def test_a_very_long_hall_is_finished_in_a_real_browser(r):
    assert r["lastWords"] == 2, "talk ends at 18,000 entries, and the page said before that the hall fills up"
    assert r["longOpens"] < 30000, "the host opens all of it, sells one more player and ends the day"
