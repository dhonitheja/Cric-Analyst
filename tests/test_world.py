import json
import zipfile

import duckdb
import pandas as pd
import pytest

from cricket_ai import world


def match(date, teams, balls):
    """balls: (batter, bowler, runs). IDs are the lower-case names."""
    names = {n for b, w, _ in balls for n in (b, w)} | {"Other"}
    return {"info": {"teams": teams, "dates": [date], "season": date[:4], "overs": 20,
                     "players": {teams[0]: sorted(names)}, "registry": {"people": {n: n.lower() for n in names}}},
            "innings": [{"team": teams[0], "overs": [{"over": 0, "deliveries": [
                {"batter": b, "bowler": w, "non_striker": "Other", "runs": {"batter": r, "extras": 0, "total": r}}
                for b, w, r in balls]}]}]}


@pytest.fixture
def db(tmp_path):
    """Star bats in both the IPL and the BBL, and scores less against the average in the IPL."""
    games = {
        "ipl": {"1": match("2024-04-01", ["A", "B"], [("Star", "Bowl", 2)] * 60 + [("Rest", "Bowl", 2)] * 60)},
        "bbl": {"2": match("2024-01-01", ["C", "D"], [("Star", "Bowl", 4), ("Rest2", "Bowl", 0), ("New", "Bowl", 4)] * 100),
                "3": match("2026-01-01", ["C", "D"], [("Later", "Bowl", 6)] * 50)},
        "t20s": {"4": match("2024-02-01", ["India", "Bhutan"], [("Weak", "Bowl", 6)] * 50),
                 "5": match("2024-02-01", ["India", "England"], [("Strong", "Bowl", 1)] * 50)},
    }
    for comp in world.COMPETITIONS:
        with zipfile.ZipFile(tmp_path / f"{comp}.zip", "w") as z:
            for mid, d in games.get(comp, {}).items():
                z.writestr(f"{mid}.json", json.dumps(d))
    world.build(str(tmp_path), str(tmp_path / "w.duckdb"))
    return duckdb.connect(str(tmp_path / "w.duckdb"), read_only=True)


def test_internationals_need_two_full_members(db):
    assert {b for b, in db.execute("SELECT DISTINCT batter FROM deliveries WHERE comp = 't20s'").fetchall()} == {"strong"}


def test_ratings_ignore_later_matches(db):
    r = world.world_ratings(db, ["later", "new"], "2025-01-01")
    assert set(r[r.kind == "bat"].id) == {"new"}
    career, pairs = world.records(db, ["later", "new", "bowl"], "2025-01-01")
    assert "later" not in career.index and set(pairs.batter) == {"new"}


def test_a_weaker_league_is_marked_down(db):
    """New matched Star in the BBL. Star was only average in the IPL, so New's BBL value must shrink."""
    r = world.world_ratings(db, ["new"], "2025-01-01", {"bat": 1.0, "bowl": 1.0}).query("kind == 'bat'").iloc[0]
    raw = 4 - 8 / 3                      # runs a ball above that BBL season's average
    assert 0 < r.sv / r.n < raw


def test_weight_scales_only_other_competitions(db):
    n = lambda w, who: world.world_ratings(db, [who], "2025-01-01", {"bat": w, "bowl": w}).query("kind == 'bat'").n.sum()
    assert n(0.5, "new") == pytest.approx(n(1.0, "new") / 2)
    assert n(0.0, "rest") == pytest.approx(n(1.0, "rest"))


def test_records_add_up(db):
    career, pairs = world.records(db, ["star", "bowl"], "2025-01-01")
    assert career.loc["star", ["matches", "comps", "runs", "faced"]].tolist() == [2, 2, 520, 160]
    assert pairs.iloc[0][["balls", "runs", "outs"]].tolist() == [160, 520, 0]


def test_batting_table_covers_everyone_and_ignores_later_matches(db):
    t = world.batting(db, {"New Name": "new", "Later Name": "later", "Nobody": "zzz"}, "2025-01-01")
    assert list(t.index) == ["New Name", "Later Name", "Nobody"] and list(t.columns) == ["bat_PP", "bat_MID", "bat_DEATH"]
    assert t.loc["New Name", "bat_PP"] > t.loc["Nobody", "bat_PP"] == pytest.approx(-0.30)
    assert t.loc["Later Name"].tolist() == t.loc["Nobody"].tolist()


def test_replacement_batting_leaves_bowling_alone(monkeypatch):
    from cricket_ai import pick
    ipl = pd.DataFrame({"player": ["a", "b"], "bat_PP": [0.1, 0.2], "bowl_PP": [0.3, 0.4]})
    monkeypatch.setattr(pick, "player_ratings", lambda *_: ipl.copy())
    monkeypatch.setattr(pick, "slot_exposure", lambda *_: None)
    new = pd.DataFrame({"bat_PP": [9.0, 8.0]}, index=["b", "a"])     # a different order on purpose
    squad = pd.DataFrame({"player": ["a", "b"]})
    assert pick.rate_squad(None, squad, "2025-01-01", batting=new)[0].bat_PP.tolist() == [8.0, 9.0]
    assert pick.rate_squad(None, squad, "2025-01-01", batting=new)[0].bowl_PP.tolist() == [0.3, 0.4]
    assert pick.rate_squad(None, squad, "2025-01-01")[0].bat_PP.tolist() == [0.1, 0.2]


def test_run_split_adds_up_and_ignores_later_matches(db):
    split = world.run_split(db, ["star", "rest2", "later"], "2025-01-01")
    assert split == {"star": [0, 0, 120, 400, 0], "rest2": [100, 0, 0, 0, 0]}
