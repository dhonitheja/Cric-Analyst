"""Next-over helper: legal plans, exact answer on small cases, no look-ahead."""
import itertools
import os

import duckdb
import numpy as np
import pandas as pd
import pytest

from cricket_ai.bowl import best_plan, format_choices, next_over, pair_records, similar_chases

DB = "data/ipl.duckdb"
needs_db = pytest.mark.skipif(not os.path.exists(DB), reason="database not built")


def ratings(**rows):
    return pd.DataFrame(rows, index=["bowl_PP", "bowl_MID", "bowl_DEATH"]).T


def test_best_plan_matches_brute_force():
    rng = np.random.default_rng(1)
    for _ in range(25):
        v, left, barred = rng.normal(size=(4, 4)), rng.integers(1, 4, 4).tolist(), int(rng.integers(4))
        legal = [p for p in itertools.product(range(4), repeat=4) if p[0] != barred
                 and all(a != b for a, b in zip(p, p[1:])) and all(p.count(b) <= left[b] for b in range(4))]
        best = max(sum(v[t, b] for t, b in enumerate(p)) for p in legal)
        assert best_plan(v, left, barred)[0] == pytest.approx(best)


def test_plans_are_legal_and_ranked():
    r = ratings(a=[.1, .2, .3], b=[0, .1, .2], c=[.2, 0, -.1], d=[0, 0, 0], e=[-.1, .1, 0], f=[-.2, -.2, -.2])
    used = {"a": 3, "b": 3}
    choices = next_over(r, {}, list(r.index), ["x", "y"], 6, used, "a")
    assert "a" not in [c.bowler for c in choices]                  # bowled the last over
    assert [c.value for c in choices] == sorted((c.value for c in choices), reverse=True)
    for c in choices:
        assert c.plan[0] == c.bowler and len(c.plan) == 14
        assert all(p != q for p, q in zip(c.plan, c.plan[1:]))
        assert all(c.plan.count(b) + used.get(b, 0) <= 4 for b in r.index)


def test_death_specialist_is_saved():
    r = ratings(star=[0, .3, .9], mid=[0, .1, 0], x=[0, 0, 0], y=[0, 0, 0], z=[0, 0, 0])
    used = {"star": 2, "x": 3, "y": 3, "z": 2, "mid": 2}           # 12 bowled, star has 2 left
    best = next_over(r, {}, list(r.index), ["p", "q"], 12, used, "x")[0]
    assert best.bowler != "star" and best.plan[3:].count("star") == 2


def test_matchup_only_breaks_near_ties():
    r = ratings(a=[0, 0, .10], b=[0, 0, .11], c=[0, 0, .5])
    used = {"a": 3, "b": 3, "c": 3}
    pick = lambda edge: next_over(r, edge, ["a", "b", "c"], ["x", "y"], 19, used, None)[0].bowler
    assert pick({}) == "c"
    assert pick({("a", "x"): .05}) == "c"


def test_no_legal_plan_returns_empty():
    r = ratings(a=[0, 0, 0], b=[0, 0, 0])
    assert next_over(r, {}, ["a", "b"], ["x", "y"], 10, {}, None) == []


def test_format_says_when_pair_never_met():
    r = ratings(a=[0, 0, .3], b=[0, 0, .1])
    text = format_choices(next_over(r, {}, ["a", "b"], ["x", "y"], 19, {}, None), {"a": "Ann"}, ["x", "y"], 19,
                          {"a": (60, 8.0)}, {("a", "x"): (12, 20, 1)})
    assert "1. Ann (best): 60 balls" in text and "v x: 20 runs off 12 balls, out 1" in text
    assert "never met" in text and "never bowled in last five overs" in text


@needs_db
def test_no_future_data_used():
    as_of, bowlers, batters = "2024-01-01", ["JJ Bumrah", "DL Chahar", "SN Thakur"], ["V Kohli", "RG Sharma"]
    full, past = duckdb.connect(DB, read_only=True), duckdb.connect()
    past.execute(f"ATTACH '{DB}' AS src (READ_ONLY)")
    past.execute("CREATE TABLE matches AS SELECT * FROM src.matches WHERE date < ?", [as_of])
    past.execute("CREATE TABLE deliveries AS SELECT * FROM src.deliveries "
                 "WHERE match_id IN (SELECT match_id FROM matches)")
    (ea, ra), (eb, rb) = (pair_records(c, bowlers, batters, as_of) for c in (full, past))
    assert ra == rb and ea == pytest.approx(eb)
    assert similar_chases(full, 6, 0, 150, as_of) == similar_chases(past, 6, 0, 150, as_of)
