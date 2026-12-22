import duckdb
import pandas as pd
import pytest

from cricket_ai.pick import validate_squad_identity


def connection():
    con = duckdb.connect()
    con.execute("CREATE TABLE matches(match_id VARCHAR, date DATE)")
    con.execute("CREATE TABLE match_players(match_id VARCHAR, player VARCHAR, player_id VARCHAR)")
    con.execute("INSERT INTO matches VALUES ('old', '2025-01-01'), ('future', '2026-01-01')")
    con.execute("INSERT INTO match_players VALUES ('old', 'A Batter', 'abc'), ('future', 'New Batter', 'def')")
    return con


def test_identity_accepts_exact_name_and_unseen_player():
    sq = pd.DataFrame({"player": ["A Batter", "Rookie"], "person_id": ["abc", "new"]})
    validate_squad_identity(connection(), sq, "2025-06-01")


def test_identity_rejects_mismatched_name_or_id():
    con = connection()
    with pytest.raises(ValueError, match="IPL records name it"):
        validate_squad_identity(con, pd.DataFrame({"player": ["Wrong Name"], "person_id": ["abc"]}), "2025-06-01")
    with pytest.raises(ValueError, match="IPL records use"):
        validate_squad_identity(con, pd.DataFrame({"player": ["A Batter"], "person_id": ["wrong"]}), "2025-06-01")


def test_identity_uses_only_earlier_matches_and_rejects_duplicates():
    con = connection()
    validate_squad_identity(con, pd.DataFrame({"player": ["Other Name"], "person_id": ["def"]}), "2025-06-01")
    with pytest.raises(ValueError, match="Duplicate squad player"):
        validate_squad_identity(con, pd.DataFrame({"player": ["A Batter", "A Batter"]}), "2025-06-01")
