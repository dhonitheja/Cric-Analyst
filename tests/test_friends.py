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
    x = subprocess.run(["node", ROOT / "tests/friends.mjs", MODULES.as_posix(), tmp_path_factory.mktemp("friends").as_posix(), CHROME], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=240)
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
