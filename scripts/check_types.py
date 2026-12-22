"""Does a batter's record against a type of bowler say anything about later IPL seasons?

    python scripts/check_types.py      # needs data/world.duckdb, a few seconds

For each season, type_edges sees only earlier matches. It is then compared with how much better or worse each batter
did against that type than the two players' ratings alone would suggest. A slope of 1 would mean the measured
difference held up in full, 0 that it was noise. It came out near 0, so the match plan shows these records as history
and never plans with them.
"""
import json

import duckdb
import numpy as np
import pandas as pd

from cricket_ai.matchplan import TYPES, bowler_type
from cricket_ai.ratings import RatingConfig, _cost_sql
from cricket_ai.world import DB, shrink, world_ratings

KAPPA = 1000.0   # pseudo-balls


def type_edges(con: duckdb.DuckDBPyConnection, styles: dict[str, dict], as_of: str) -> dict:
    """{(batter, type): runs per ball better than that batter's own average}, using only balls before as_of.

    A batter's own record is mixed with what batters of the same hand do, as if they had KAPPA more balls of it.
    """
    st = pd.DataFrame([{"name": p, "id": s["id"], "hand": s.get("hand"), "type": bowler_type(s.get("kind"), s.get("bowling"))}
                       for p, s in styles.items() if s.get("id")]).drop_duplicates("id")
    con.register("st", st)
    df = con.execute(f"""
        WITH d AS (SELECT * FROM deliveries WHERE date < CAST($as_of AS DATE)),
        base AS (SELECT comp, season, phase, sum(runs_batter) / sum(faced_ball) AS r, sum(batter_out) / sum(faced_ball) AS q FROM d GROUP BY ALL)
        SELECT a.name AS batter, a.hand, b.type, sum(faced_ball) AS n,
               sum(faced_ball * (runs_batter - base.r - {_cost_sql(RatingConfig())} * (batter_out - base.q))) AS sv
        FROM d JOIN base USING (comp, season, phase) JOIN st a ON a.id = d.batter JOIN st b ON b.id = d.bowler
        WHERE a.hand IS NOT NULL AND b.type IS NOT NULL GROUP BY ALL HAVING sum(faced_ball) > 0""", {"as_of": as_of}).df()
    con.unregister("st")
    if df.empty:
        return {}
    own = df.groupby("batter")[["sv", "n"]].sum()
    df["gap"] = df.sv - df.n * df.batter.map(own.sv / own.n)
    hand = df.groupby(["hand", "type"])[["gap", "n"]].sum()
    hand = (hand.gap / (hand.n + KAPPA)).to_dict()
    seen = {(b, t): (g, n) for b, t, g, n in df[["batter", "type", "gap", "n"]].itertuples(index=False)}
    edge = {}
    for name, h in st[["name", "hand"]].itertuples(index=False):
        for t in TYPES if h in ("L", "R") else ():
            g, n = seen.get((name, t), (0.0, 0.0))
            edge[name, t] = (g + KAPPA * hand.get((h, t), 0.0)) / (n + KAPPA)
    return edge


def season(con, styles: dict, s: str) -> pd.DataFrame:
    start = str(con.execute("SELECT min(date) FROM deliveries WHERE comp = 'ipl' AND season = ?", [s]).fetchall()[0][0])
    edge = type_edges(con, styles, start)
    who = {v["id"]: (p, bowler_type(v.get("kind"), v.get("bowling"))) for p, v in styles.items() if v.get("id")}
    r = world_ratings(con, list(who), start)
    rate = r.assign(rate=shrink(r)).set_index(["id", "kind", "phase"]).rate.to_dict()
    df = con.execute(f"""
        WITH d AS (SELECT * FROM deliveries WHERE comp = 'ipl' AND season = $s AND faced_ball = 1),
        b AS (SELECT phase, avg(runs_batter) AS r, avg(batter_out) AS q FROM d GROUP BY 1)
        SELECT batter, bowler, phase, count(*) AS n, sum(runs_batter - r - {_cost_sql(RatingConfig())} * (batter_out - q)) AS sv
        FROM d JOIN b USING (phase) GROUP BY ALL""", {"s": s}).df()
    df = df[df.batter.isin(who) & df.bowler.isin(who)]
    cfg = RatingConfig()
    df["left"] = [sv - n * (rate.get((a, "bat", ph), cfg.prior_bat) - rate.get((b, "bowl", ph), cfg.prior_bowl))
                  for a, b, ph, n, sv in df.itertuples(index=False)]
    df["edge"] = [edge.get((who[a][0], who[b][1]), np.nan) for a, b in zip(df.batter, df.bowler)]
    df["type"] = [who[b][1] for b in df.bowler]
    g = df.dropna(subset=["edge"]).groupby(["batter", "type"]).agg(n=("n", "sum"), left=("left", "sum"), edge=("edge", "first"))
    return g.assign(left=g.left / g.n, season=s)


def line(g: pd.DataFrame) -> str:
    c = np.cov(g.left, g.edge, aweights=g.n)
    return f"{int(g.n.sum()):6} balls, correlation {c[0, 1] / np.sqrt(c[0, 0] * c[1, 1]):+.3f}, slope {c[0, 1] / c[1, 1]:+.2f}"


if __name__ == "__main__":
    con = duckdb.connect(DB, read_only=True)
    with open("configs/player_styles.json", encoding="utf-8") as f:
        styles = json.load(f)
    seasons = [season(con, styles, s) for s in ("2023", "2024", "2025", "2026")]
    for g in seasons:
        print(g.season.iloc[0], line(g))
    print("all ", line(pd.concat(seasons)))
