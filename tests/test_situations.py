"""Next-batter options: the maths on small cases, then no look-ahead."""
import os

import duckdb
import numpy as np
import pytest

from cricket_ai.situations import (SITUATIONS, Option, batting_options, batting_rates, expected_runs,
                                   format_options, next_batter_values, promotions)

DB = "data/ipl.duckdb"
needs_db = pytest.mark.skipif(not os.path.exists(DB), reason="database not built")


def bat(r, q, n=500.0):
    return {"r": [r] * 3 if np.isscalar(r) else r, "q": [q] * 3 if np.isscalar(q) else q, "n": n}


def test_expected_runs_without_dismissals_is_rate_times_balls():
    order = [bat(1.0, 0), bat(2.0, 0), bat(9.0, 0)]
    assert expected_runs(order, 100, 0.1) == pytest.approx(20 * (1.5 + 0.1))
    assert expected_runs(order, 120, 0.1) == 0


def test_expected_runs_matches_simulation():
    rng = np.random.default_rng(0)
    order = [bat([1.2, 1.3, 1.8], [.05, .04, .1]), bat(1.0, .15), bat([.8, .9, 2.0], .2), bat(.7, .3)]
    totals = []
    for _ in range(20000):
        a, b, nxt, runs = 0, 1, 2, 0.0
        for ball in range(80, 120):
            ph = 1 if ball < 90 else 2
            striker = a if rng.random() < .5 else b
            runs += order[striker]["r"][ph] + 0.05
            if rng.random() < order[striker]["q"][ph]:
                if nxt == len(order):
                    break
                a, b, nxt = (b if striker == a else a), nxt, nxt + 1
        totals.append(runs)
    assert expected_runs(order, 80, 0.05) == pytest.approx(np.mean(totals), abs=4 * np.std(totals) / 20000 ** .5)


def test_death_hitter_is_held_back_early_and_sent_late():
    rates = {"partner": bat(1.3, .04), "steady": bat([1.2, 1.3, 1.3], .03),
             "hitter": bat([.8, .8, 2.6], [.15, .15, .10]), "tail": bat(.6, .2)}
    waiting = ["steady", "hitter", "tail"]
    early = next_batter_values("partner", waiting, rates, 0.05, 30, 3)
    late = next_batter_values("partner", waiting, rates, 0.05, 108, 5)
    assert max(early, key=early.get) == "steady"
    assert max(late, key=late.get) == "hitter"


def test_format_flags_thin_data():
    text = format_options([Option(SITUATIONS[0], "A", "B", 2.0, 10.0, 0, 0, 0, "A", 2.0),
                           Option(SITUATIONS[2], "A", "A", 0.0, 500.0, 0, 0, 0, "B", 0.2)], {"B": "Bee"})
    assert "send Bee ahead of A" in text and "treat with care" in text and "keep the order, A (sending Bee instead makes no real difference)" in text


@needs_db
def test_no_future_data_used():
    as_of, players = "2024-01-01", ["DL Chahar", "SN Thakur", "RA Jadeja", "V Kohli"]
    full = duckdb.connect(DB, read_only=True)
    past = duckdb.connect()
    past.execute(f"ATTACH '{DB}' AS src (READ_ONLY)")
    past.execute("CREATE TABLE matches AS SELECT * FROM src.matches WHERE date < ?", [as_of])
    past.execute("CREATE TABLE deliveries AS SELECT * FROM src.deliveries "
                 "WHERE match_id IN (SELECT match_id FROM matches)")
    (a, ea), (b, eb) = (batting_rates(c, players, as_of) for c in (full, past))
    assert ea == pytest.approx(eb)
    for p in players:
        np.testing.assert_allclose(a[p]["r"] + a[p]["q"], b[p]["r"] + b[p]["q"], rtol=1e-9)
    assert promotions(full, players, as_of) == promotions(past, players, as_of)


@needs_db
def test_options_only_use_players_still_to_bat():
    order = ["RD Gaikwad", "DP Conway", "AM Rahane", "S Dube", "RA Jadeja", "MM Ali", "MS Dhoni",
             "DL Chahar", "SN Thakur", "M Theekshana", "TU Deshpande"]
    for o in batting_options(duckdb.connect(DB, read_only=True), order, "2024-01-01"):
        assert o.usual == order[o.situation.wickets + 1]
        assert o.best in order[o.situation.wickets + 1:]
        assert o.gain == 0 if o.best == o.usual else o.gain >= 1
