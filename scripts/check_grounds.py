"""Does a ground that has helped spin keep helping it? And does anyone have a ground that suits them?

    python scripts/check_grounds.py 2023 2024      # choose settings here
    python scripts/check_grounds.py 2025 2026      # then look once here

For each season, only earlier matches set the lean. Each match then says how much better spin did than pace, after
taking out every bowler's own average before that season. A slope of 1 means the lean held up in full, 0 that it was noise.
"""
import os
import sys

import duckdb
import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from cricket_ai.ratings import RatingConfig, _cost_sql  # noqa: E402
from cricket_ai.venue import HALF_LIFE, KAPPA, bowling_kinds, ground_matches, lean  # noqa: E402


def values(con) -> pd.DataFrame:
    """Runs better than the season and phase average: one row per match, player and job."""
    con.register("gm", ground_matches(con))
    out = []
    for job, col, n, v in (("bowl", "bowler", "1", "base.r - bowler_runs + {c} * (bowler_wicket - base.q)"),
                           ("bat", "batter", "faced_ball", "faced_ball * (runs_batter - base.rb - {c} * (batter_out - base.qb))")):
        out.append(con.execute(f"""
            WITH d AS (SELECT d.*, season, date FROM deliveries d JOIN matches USING (match_id)),
            base AS (SELECT season, phase, sum(bowler_runs) / count(*) AS r, sum(bowler_wicket) / count(*) AS q,
                            sum(runs_batter) / sum(faced_ball) AS rb, sum(batter_out) / sum(faced_ball) AS qb FROM d GROUP BY ALL),
            who AS (SELECT DISTINCT match_id, player, player_id FROM match_players)
            SELECT '{job}' AS job, d.match_id, year(date) AS y, ground, player_id AS id, sum({n}) AS n, sum({v.format(c=_cost_sql(RatingConfig()))}) AS v
            FROM d JOIN base USING (season, phase) JOIN who ON who.match_id = d.match_id AND who.player = d.{col}
            LEFT JOIN gm ON gm.match_id = d.match_id GROUP BY ALL HAVING sum({n}) > 0""").df())
    return pd.concat(out)


def slope(df: pd.DataFrame) -> str:
    """Ball-weighted slope through zero of y on x; the interval resamples whole matches."""
    a = df.assign(a=df.w * df.x * df.y, b=df.w * df.x ** 2).groupby("match_id")[["a", "b"]].sum().to_numpy()
    s = a[np.random.default_rng(0).integers(len(a), size=(4000, len(a)))].sum(axis=1)
    lo, hi = np.percentile(s[:, 0] / s[:, 1], [2.5, 97.5])
    return f"slope {a[:, 0].sum() / a[:, 1].sum():+.2f} (95% {lo:+.2f} to {hi:+.2f}), {len(a)} matches"


def spin_test(con, val, kinds, years, hl, k) -> pd.DataFrame:
    out = []
    for y in years:
        b = val[(val.job == "bowl") & val.id.isin(kinds)]
        past = b[b.y < y].groupby("id")[["v", "n"]].sum()
        now = b[(b.y == y) & b.ground.notna()].copy()
        now["v"] -= now.n * now.id.map(past.v / (past.n + 150)).fillna(0.0)
        t = now.assign(kind=now.id.map(kinds)).groupby(["match_id", "ground", "kind"])[["v", "n"]].sum().unstack("kind").dropna()
        g = pd.DataFrame({"y": t.v.spin / t.n.spin - t.v.pace / t.n.pace, "w": t.n.spin * t.n.pace / (t.n.spin + t.n.pace)}).reset_index()
        start = str(con.execute("SELECT min(date) FROM matches WHERE year(date) = ?", [y]).fetchone()[0])
        g["y"] -= np.average(g.y, weights=g.w)     # spin against pace overall that season is not about the ground
        out.append(g.assign(x=g.ground.map(lean(con, kinds, start, hl, k).edge)).dropna())
    return pd.concat(out)


def own_test(val, job, years) -> pd.DataFrame:
    out, v = [], val[(val.job == job) & val.ground.notna()]
    for y in years:
        past = v[v.y < y]
        o = past.groupby("id")[["v", "n"]].sum()
        level = o.v / (o.n + 120)
        h = past.groupby(["id", "ground"])[["v", "n"]].sum().reset_index()
        h = h[h.n >= 60]
        h["x"] = (h.v - h.n * h.id.map(level)) / (h.n + 120)
        now = v[v.y == y].merge(h[["id", "ground", "x"]], on=["id", "ground"])
        out.append(now.assign(y=now.v / now.n - now.id.map(level), w=now.n))
    return pd.concat(out)


def main() -> None:
    years = [int(a) for a in sys.argv[1:]] or [2023, 2024]
    con = duckdb.connect("data/ipl.duckdb", read_only=True)
    val, kinds = values(con), bowling_kinds()
    print(f"Seasons {years}. Setting in use: half-life {HALF_LIFE:.0f} days, kappa {KAPPA:.0f}")
    tune = max(years) < 2025
    for hl in (365, 730, 1460) if tune else (HALF_LIFE,):
        for k in (250, 500, 1000, 2000) if tune else (KAPPA,):
            t = spin_test(con, val, kinds, years, hl, k)
            gain = 100 * (1 - (t.w * (t.y - t.x) ** 2).sum() / (t.w * t.y ** 2).sum())
            print(f"spin or pace, half-life {hl:.0f}, kappa {k:.0f}: {slope(t)}; error {gain:+.2f}% better than no lean")
    for job in ("bat", "bowl"):
        print(f"own record at the ground, {job}: {slope(own_test(val, job, years))}")


if __name__ == "__main__":
    main()
