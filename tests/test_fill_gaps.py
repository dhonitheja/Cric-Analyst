import numpy as np
import pandas as pd

from cricket_ai.pick import fill_gaps
from cricket_ai.ratings import trusted_at_death


def squad(balls, pos=5.0):
    return pd.DataFrame({"bowl_n": balls, "bowl_n_DEATH": [b / 4 for b in balls], "can_bowl": [b >= 60 for b in balls], "usual_pos": pos})


def test_short_squad_trusts_more_bowlers():
    assert fill_gaps(squad([90.0] * 5 + [40.0] * 3 + [10.0])).can_bowl.sum() == 8
    assert fill_gaps(squad([90.0] * 7 + [40.0] * 3)).can_bowl.sum() == 7      # enough already: bar stays


def test_bowler_who_never_batted_goes_low():
    r = fill_gaps(squad([90.0, 5.0, 0.0], pos=np.nan))
    assert r.usual_pos[:2].tolist() == [10, 10] and np.isnan(r.usual_pos[2])  # no data at all: still unknown


def test_death_overs_go_to_the_experienced():
    r = pd.DataFrame({"can_bowl": [True] * 6 + [False], "bowl_n_DEATH": [90, 40, 20, 12, 5, 0, 50]})
    assert trusted_at_death(r).tolist() == [True] * 4 + [False] * 3
    r["bowl_n_DEATH"] = [9, 8, 7, 6, 5, 0, 50]                                # short of data: the four most experienced
    assert trusted_at_death(r).tolist() == [True] * 4 + [False] * 3
