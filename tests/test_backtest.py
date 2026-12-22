"""The backtest must reproduce real team sheets and must not see the match it is judging.

Needs data/ipl.duckdb and data/raw (run `python -m cricket_ai.ingest` first); skipped otherwise.
"""
import json
import os

import duckdb
import pandas as pd
import pytest

from cricket_ai.solver import solve
from scripts.backtest import DB, FACTS, evaluate, read_match, season_pools, observed_pools, dated_pools, add_baselines
from scripts.build_player_facts import classify
from tests.test_rules import RULES, check, exposure, random_squad

needs_db = pytest.mark.skipif(not (os.path.exists(DB) and os.path.isdir("data/raw")), reason="data not built")


def test_baselines_use_previous_actual_even_if_its_model_was_not_scoreable():
    df = pd.DataFrame([
        {"match_id": "1", "date": "2025-01-01", "season": "2025", "team": "A", "actual": ["a", "b"], "pool": None, "common": None},
        {"match_id": "2", "date": "2025-01-02", "season": "2025", "team": "A", "actual": ["a", "c"], "pool": 15, "common": 10},
    ])
    result = add_baselines(df)
    assert pd.isna(result.loc[0, "previous_common"])
    assert result.loc[1, "previous_common"] == 1
    assert result.loc[1, "random_common"] == pytest.approx(144 / 15)


def test_observed_pool_never_sees_future_players():
    def match(mid, date, players):
        return {"match_id": mid, "date": date, "season": "2025", "ids": {p: p for p in players},
                "teams": {"A": {"xi": players, "swap": None}}}
    a = match("1", "2025-01-01", ["a", "b"])
    b = match("2", "2025-01-02", ["b", "c"])
    pools = observed_pools([b, a])
    assert pools["1", "A"] == {}
    assert pools["2", "A"] == {"a": "a", "b": "b"}


def test_dated_pool_requires_coverage(tmp_path):
    path = tmp_path / "rosters.json"
    path.write_text("{}", encoding="utf-8")
    with pytest.raises(ValueError, match="Missing dated roster"):
        dated_pools([{"match_id": "1", "teams": {"A": {}}}], str(path), registry={})


def test_dated_pool_checks_identity_and_publication(tmp_path):
    names = [f"P{i}" for i in range(12)]
    registry = {f"id{i}": {name} for i, name in enumerate(names)}
    match = {"match_id": "1", "date": "2025-03-22", "ids": {}, "teams": {"A": {}}}
    players = {name: {"id": f"id{i}", "url": "https://example.org/squad", "published": "2025-03-20"}
               for i, name in enumerate(names)}
    path = tmp_path / "rosters.json"
    def load():
        path.write_text(json.dumps({"1": {"A": {"players": players}}}), encoding="utf-8")
        return dated_pools([match], str(path), registry)
    assert load()["1", "A"] == {name: f"id{i}" for i, name in enumerate(names)}
    players["P0"]["published"] = "2025-03-22"
    with pytest.raises(ValueError, match="not before match"):
        load()
    players["P0"]["published"] = "2025-03-20"
    players["P0"]["id"] = "id1"
    with pytest.raises(ValueError, match="Unknown Cricsheet name/ID"):
        load()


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
