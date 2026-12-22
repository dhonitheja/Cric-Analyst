"""Ratings must only use data before `as_of` (no look-ahead leakage).

Needs data/ipl.duckdb (run `python -m cricket_ai.ingest` first); skipped otherwise.
"""
import os

import duckdb
import numpy as np
import pytest

from cricket_ai.ratings import player_ratings

DB = "data/ipl.duckdb"
pytestmark = pytest.mark.skipif(not os.path.exists(DB), reason="database not built")
PLAYERS = ["V Kohli", "JJ Bumrah", "RD Gaikwad", "SV Samson", "Rashid Khan"]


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


def test_established_players_rate_sensibly():
    con = duckdb.connect(DB, read_only=True)
    r = player_ratings(con, ["JJ Bumrah", "Unknown Debutant"], "2027-03-01").set_index("player")
    assert r.loc["JJ Bumrah", "bowl_DEATH"] > 0          # elite death bowler is above average
    assert r.loc["Unknown Debutant", "bat_n"] == 0       # no data -> pure prior
    assert r.loc["Unknown Debutant", "can_bowl"] == False
