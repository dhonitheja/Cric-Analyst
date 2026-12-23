"""Grounds: names, the lean toward spin or pace, and what the website shows."""
import json
from pathlib import Path

import duckdb
import pandas as pd
import pytest

from cricket_ai.venue import at_ground, ground_facts, ground_of, ground_records, grounds, lean

DATA = json.loads(Path("public/data.json").read_text(encoding="utf-8"))
KINDS = {"s": "spin", "p": "pace"}


def ipl():
    """At Chennai the spinner goes for 0 a ball and the quick for 2; at Mumbai the reverse. A later match says the opposite."""
    con = duckdb.connect()
    con.execute("CREATE TABLE matches (match_id VARCHAR, season VARCHAR, date DATE, venue VARCHAR, winner VARCHAR, overs_limit INT)")
    con.execute("CREATE TABLE match_players (match_id VARCHAR, player VARCHAR, player_id VARCHAR)")
    con.execute("""CREATE TABLE deliveries (match_id VARCHAR, innings INT, phase VARCHAR, batter VARCHAR, bowler VARCHAR, bowling_team VARCHAR,
                   runs_batter INT, runs_total INT, faced_ball INT, legal_ball INT, batter_out INT, bowler_runs INT, bowler_wicket INT)""")
    for m, day, venue, spin, pace in (("1", "2025-04-01", "MA Chidambaram Stadium, Chepauk, Chennai", 0, 2), ("2", "2025-04-02", "Wankhede Stadium", 2, 0),
                                      ("later", "2026-04-01", "MA Chidambaram Stadium", 6, 0)):
        con.execute("INSERT INTO matches VALUES (?, ?, ?, ?, 'B', 20)", [m, day[:4], day, venue])
        for who, i, r in (("Spinner", "s", spin), ("Quick", "p", pace)):
            con.execute("INSERT INTO match_players VALUES (?, ?, ?)", [m, who, i])
            con.executemany("INSERT INTO deliveries VALUES (?, 1, 'MID', 'Bat', ?, 'B', ?, ?, 1, 1, 0, ?, 0)", [(m, who, r, r, r)] * 60)
    return con


def test_ground_names():
    known = grounds()
    assert ground_of("M.Chinnaswamy Stadium".replace(".", " "), known) == ground_of("M Chinnaswamy Stadium, Bengaluru", known) == "bengaluru"
    assert ground_of("Feroz Shah Kotla", known) == "delhi"
    assert ground_of("Lord's", known) is None


def test_lean_finds_the_spin_ground_and_ignores_later_matches():
    e = lean(ipl(), KINDS, "2025-06-01")
    assert e.edge["chennai"] > 0 > e.edge["mumbai"]
    assert e.edge["chennai"] < 2                                             # pulled toward zero: the raw gap is 2 runs a ball
    assert (e.spin * .5 + e.pace * .5).abs().max() < 1e-9                    # nothing gained by a half-and-half attack
    assert lean(ipl(), KINDS, "2026-06-01").edge["chennai"] < e.edge["chennai"]


def test_only_bowling_of_known_types_moves():
    r = pd.DataFrame({"player": ["S", "P", "?"], "bat_PP": 1.0} | {f"bowl_{ph}": 0.0 for ph in ("PP", "MID", "DEATH")})
    new = at_ground(r, {"S": "spin", "P": "pace", "?": None}, pd.Series({"spin": .1, "pace": -.05}))
    assert new.bowl_MID.tolist() == [.1, -.05, 0] and new.bat_PP.tolist() == [1, 1, 1] and r.bowl_MID.tolist() == [0, 0, 0]
    assert at_ground(r, {}, None) is r


def test_facts_and_records():
    f = ground_facts(ipl(), "2025-06-01").loc["chennai"]
    assert (f.matches, f["first"], f.decided, f.chased) == (1, 120, 1, 1)
    assert ground_records(ipl(), ["Bat", "Quick"], "2025-06-01")["chennai"] == {"Bat": {"bat": [120, 120, 0, 60, 0, 120, 0, 0]}, "Quick": {"bowl": [60, 120, 0]}}


@pytest.mark.parametrize("key", grounds())
def test_website_grounds(key):
    g = DATA["venues"]["grounds"][key]
    assert g["chased"] <= g["decided"] <= g["matches"] and 120 < g["first"] < 240 and abs(g["edge"]) < 2
    for team, t in DATA["teams"].items():
        for sc, c in g["change"][team].items():
            s = t["sheets"][""][sc]
            twelve = {*s["xi"], s["impact"]}
            assert set(c["out"]) <= twelve and not set(c["in"]) & twelve and len(c["in"]) == len(c["out"]) and set(c["in"]) <= set(t["players"])
            after = twelve - set(c["out"]) | set(c["in"])
            assert sum(t["players"][p]["overseas"] for p in after) <= 4 and any(t["players"][p]["captain"] for p in after)
            assert c["gain"] >= 0 and all(0 <= n <= 20 for n in c["spin"])


def test_ground_pies_add_up():
    for g in DATA["venues"]["grounds"].values():
        for r in g["records"].values():
            if "bat" in r:
                runs, balls, _, dots, *parts = r["bat"]
                assert sum(parts) == runs and 0 <= dots <= balls


def test_every_team_starts_at_a_known_ground():
    assert set(DATA["venues"]["most"]) == set(DATA["teams"]) and set(DATA["venues"]["most"].values()) <= set(grounds())
