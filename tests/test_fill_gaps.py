import numpy as np
import pandas as pd

from cricket_ai.pick import fill_gaps


def squad(balls, pos=5.0):
    return pd.DataFrame({"bowl_n": balls, "can_bowl": [b >= 60 for b in balls], "usual_pos": pos})


def test_short_squad_trusts_more_bowlers():
    assert fill_gaps(squad([90.0] * 5 + [40.0] * 3 + [10.0])).can_bowl.sum() == 8
    assert fill_gaps(squad([90.0] * 7 + [40.0] * 3)).can_bowl.sum() == 7      # enough already: bar stays


def test_bowler_who_never_batted_goes_low():
    r = fill_gaps(squad([90.0, 5.0, 0.0], pos=np.nan))
    assert r.usual_pos[:2].tolist() == [10, 10] and np.isnan(r.usual_pos[2])  # no data at all: still unknown
