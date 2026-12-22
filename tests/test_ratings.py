"""Ratings must only use data before `as_of` (no look-ahead leakage).

Tests marked needs_db use data/ipl.duckdb (run `python -m cricket_ai.ingest` first)
and are skipped without it.
"""
import os

import duckdb
import numpy as np
import pandas as pd
import pytest

from cricket_ai.ratings import player_ratings

DB = "data/ipl.duckdb"
needs_db = pytest.mark.skipif(not os.path.exists(DB), reason="database not built")
PLAYERS = ["V Kohli", "JJ Bumrah", "RD Gaikwad", "SV Samson", "Rashid Khan"]


@needs_db
def test_no_future_data_used():
    as_of = "2024-01-01"
    full = duckdb.connect(DB, read_only=True)
    a = player_ratings(full, PLAYERS, as_of)

    past = duckdb.connect()  # in-memory copy holding only matches before as_of
    past.execute(f"ATTACH '{DB}' AS src (READ_ONLY)")
    past.execute("CREATE TABLE matches AS SELECT * FROM src.matches WHERE date < ?", [as_of])
    past.execute("CREATE TABLE deliveries AS SELECT * FROM src.deliveries "
                 "WHERE match_id IN (SELECT match_id FROM matches)")
    b = player_ratings(past, PLAYERS, as_of)

    cols = [c for c in a.columns if c.startswith(("bat_", "bowl_"))]
    np.testing.assert_allclose(a[cols].to_numpy(float), b[cols].to_numpy(float), rtol=1e-9)


def test_proven_bowler_who_never_batted_gets_a_tail_position():
    ball = {"season": "2026", "phase": "MID", "innings": 1, "batter": "Batter", "batter_pos": 3,
            "runs_batter": 1, "faced_ball": 1, "batter_out": 0, "bowler_runs": 1, "bowler_wicket": 0}
    d = pd.DataFrame([{**ball, "match_id": "1", "bowler": "Proven"}] * 80
                     + [{**ball, "match_id": "1", "bowler": "Newcomer"}] * 6).drop(columns="season")
    m = pd.DataFrame({"match_id": ["1"], "season": ["2026"], "date": pd.to_datetime(["2026-04-01"])})
    con = duckdb.connect()
    con.execute("CREATE TABLE deliveries AS SELECT * FROM d")
    con.execute("CREATE TABLE matches AS SELECT match_id, season, CAST(date AS DATE) AS date FROM m")
    pos = player_ratings(con, ["Batter", "Proven", "Newcomer"], "2026-04-02").set_index("player").usual_pos
    assert pos["Batter"] == 3
    assert pos["Proven"] == 10
    assert np.isnan(pos["Newcomer"])   # too little evidence: stays unknown


@needs_db
def test_established_players_rate_sensibly():
    con = duckdb.connect(DB, read_only=True)
    r = player_ratings(con, ["JJ Bumrah", "Unknown Debutant"], "2027-03-01").set_index("player")
    assert r.loc["JJ Bumrah", "bowl_DEATH"] > 0          # elite death bowler is above average
    assert r.loc["Unknown Debutant", "bat_n"] == 0       # no data -> pure prior
    assert r.loc["Unknown Debutant", "can_bowl"] == False
