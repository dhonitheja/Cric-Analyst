"""The match plan's numbers: runs still to come, who faces, and records by kind of bowling."""
import json
from pathlib import Path

import duckdb
import numpy as np
import pytest

from cricket_ai.matchplan import TYPES, bowler_type, facing, innings_values, type_records
from cricket_ai.world import DB

PLAN = json.loads(Path("public/data.json").read_text(encoding="utf-8"))["plan"]


def ipl(runs_per_ball, date="2024-04-01"):
    con = duckdb.connect()
    con.execute("CREATE TABLE matches (match_id VARCHAR, date DATE, overs_limit INT)")
    con.execute("""CREATE TABLE deliveries (match_id VARCHAR, innings INT, "over" INT, ball INT, batter_pos INT, runs_total INT,
                   faced_ball INT, legal_ball INT, wicket_kind VARCHAR)""")
    con.execute("INSERT INTO matches VALUES ('1', ?, 20), ('later', '2026-01-01', 20)", [date])
    # In match 1 a wicket falls at the end of every other over. The later match scores 6 off every ball.
    con.executemany("INSERT INTO deliveries VALUES (?, 1, ?, ?, ?, ?, 1, 1, ?)",
                    [(m, o, b, 1 + o // 2, r, "bowled" if m == "1" and b == 5 and o % 2 else None)
                     for m, r in (("1", runs_per_ball), ("later", 6)) for o in range(20) for b in range(6)])
    return con


def test_values_add_up_and_ignore_later_matches():
    v = innings_values(ipl(1), "2025-01-01")
    assert v.shape == (20, 10)
    assert v[19, 0] == pytest.approx(6, abs=.01)          # six balls, a run each
    assert 100 < v[0, 0] <= 120
    assert (np.diff(v, axis=1) <= 1e-9).all()             # a wicket never helps
    assert innings_values(ipl(1), "2026-06-01")[0, 0] > v[0, 0] + 50


def test_facing_shares_add_to_one():
    share = facing(ipl(1), "2025-01-01")
    assert share.sum(axis=1) == pytest.approx(np.ones(20))
    assert share[0, 0] == share[19, 9] == 1


def test_bowler_types():
    assert bowler_type("pace", "Left-arm fast") == "left pace"
    assert bowler_type("pace", "Right-arm fast-medium") == "right pace"
    assert bowler_type("leg", "Slow left-arm orthodox") == "leg"
    assert bowler_type(None, None) is None


def test_type_records_ignore_later_matches():
    con = duckdb.connect()
    con.execute("CREATE TABLE deliveries (date DATE, batter VARCHAR, bowler VARCHAR, faced_ball INT, runs_batter INT, batter_out INT)")
    con.execute("""INSERT INTO deliveries VALUES ('2024-01-01', 'a', 'b', 1, 4, 0), ('2024-01-02', 'a', 'b', 1, 0, 1),
                   ('2024-01-02', 'a', 'unknown', 1, 6, 0), ('2025-01-01', 'a', 'b', 1, 6, 0)""")
    styles = {"Bat": {"id": "a", "hand": "R"}, "Bowl": {"id": "b", "kind": "pace", "bowling": "Left-arm fast"}}
    assert type_records(con, styles, "2025-01-01") == {("Bat", "left pace"): (2, 4, 1)}


def test_exported_plan():
    assert PLAN["types"] == list(TYPES)
    assert len(PLAN["runs"]) == len(PLAN["share"]) == 20
    assert all(len(r) == 10 and r == sorted(r, reverse=True) for r in PLAN["runs"])
    assert all(sum(r) == pytest.approx(1, abs=.01) for r in PLAN["share"])
    assert all(len(r) == 4 and all(n >= out >= 0 for n, _, out in r) for r in PLAN["records"].values())


@pytest.mark.skipif(not (Path("data/ipl.duckdb").exists() and Path(DB).exists()), reason="needs the databases")
def test_values_match_what_teams_scored():
    con = duckdb.connect("data/ipl.duckdb", read_only=True)
    real = con.execute("""SELECT avg(s) FROM (SELECT sum(runs_total) AS s FROM deliveries JOIN matches USING (match_id)
        WHERE innings = 1 AND overs_limit = 20 AND date >= '2023-01-01' AND date < '2027-01-01' GROUP BY match_id)""").fetchone()[0]
    assert innings_values(con, "2027-01-01")[0, 0] == pytest.approx(real, abs=5)
