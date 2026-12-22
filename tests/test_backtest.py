"""The backtest must reproduce real team sheets and must not see the match it is judging.

Needs data/ipl.duckdb and data/raw (run `python -m cricket_ai.ingest` first); skipped otherwise.
"""
import json
import os

import duckdb
import pytest

from cricket_ai.solver import solve
from scripts.backtest import DB, FACTS, evaluate, read_match, season_pools
from scripts.build_player_facts import classify
from tests.test_rules import RULES, check, exposure, random_squad

needs_db = pytest.mark.skipif(not (os.path.exists(DB) and os.path.isdir("data/raw")), reason="data not built")


def test_fixed_swap_is_respected():
    sq = random_squad(2)
    s = solve(sq, exposure(), "BAT_FIRST", RULES, fixed_swap=("P15", "P06"))[0]
    check(s, sq)
    assert (s.impact_player, s.replaced) == ("P15", "P06")


def test_overseas_needs_evidence():
    assert classify({"India"}, set())[0] is False
    assert classify(set(), {"Syed Mushtaq Ali Trophy", "Indian Premier League"})[0] is False
    assert classify({"Australia"}, {"Indian Premier League"})[0] is True
    assert classify(set(), {"Big Bash League", "Indian Premier League"})[0] is True
    assert classify(set(), {"Indian Premier League"})[0] is None


@needs_db
def test_backtest_uses_only_earlier_matches():
    src = duckdb.connect(DB, read_only=True)
    ids = [r[0] for r in src.execute("SELECT match_id FROM matches WHERE season = '2025' ORDER BY date, match_id").fetchall()]
    matches = [read_match(f"data/raw/{i}.json") for i in ids]
    pools = season_pools(matches)
    with open(FACTS, encoding="utf-8") as f:
        facts = json.load(f)
    match = matches[40]
    full = evaluate(src, match, pools, facts)

    past = duckdb.connect()  # holds nothing from the match day onwards
    past.execute(f"ATTACH '{DB}' AS src (READ_ONLY)")
    past.execute("CREATE TABLE matches AS SELECT * FROM src.matches WHERE date < CAST(? AS DATE)", [match["date"]])
    past.execute("CREATE TABLE deliveries AS SELECT * FROM src.deliveries "
                 "WHERE match_id IN (SELECT match_id FROM matches)")
    earlier = evaluate(past, match, pools, facts)
    assert [r["status"] for r in full] == ["ok", "ok"]
    for a, b in zip(full, earlier):
        assert a["model"] == b["model"] and len(a["actual"]) == 12
        assert a["model_score"] == pytest.approx(b["model_score"])
        assert a["actual_score"] == pytest.approx(b["actual_score"])
