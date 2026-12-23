"""How much a ground has helped spin over pace, and what has happened there.

lean() compares each bowler with their own average, so a ground does not look good for spin just because good
spinners play there. It is pulled toward zero for grounds with few balls. Only data before `as_of` is used.
Pitch reports, dew, weather and boundary sizes are not in the data.
"""
from __future__ import annotations

import json
from pathlib import Path

import duckdb
import pandas as pd

from .ratings import PHASES, RatingConfig, _cost_sql
from .world import SPLIT_SQL

HALF_LIFE, KAPPA = 730.0, 250.0   # days, and pseudo-deliveries per bowling type; chosen on 2023 and 2024 by scripts/check_grounds.py


def grounds(path: str = "configs/venues.json") -> dict[str, dict]:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def ground_of(venue: str, known: dict[str, dict]) -> str | None:
    """Cricsheet spells the same ground several ways."""
    return next((k for k, g in known.items() if any(m in venue for m in g["match"])), None)


def bowling_kinds(path: str = "configs/player_styles.json") -> dict[str, str]:
    """{Cricsheet ID: "spin" or "pace"}, for players whose style is known."""
    styles = json.loads(Path(path).read_text(encoding="utf-8")).values()
    return {s["id"]: "pace" if s["kind"] == "pace" else "spin" for s in styles if s.get("id") and s.get("kind")}


def ground_matches(con: duckdb.DuckDBPyConnection) -> pd.DataFrame:
    known = grounds()
    m = con.execute("SELECT match_id, venue FROM matches").df()
    return m.assign(ground=m.venue.map(lambda v: ground_of(v or "", known))).dropna(subset=["ground"])[["match_id", "ground"]]


def lean(con: duckdb.DuckDBPyConnection, kinds: dict[str, str], as_of: str,
         half_life: float = HALF_LIFE, kappa: float = KAPPA) -> pd.DataFrame:
    """Per ground: edge (runs per ball spin gains on pace, against other grounds), and what to add to each type's rating.

    spin and pace are set so that the average ball bowled in the data gains nothing: a ground moves overs between
    bowlers, it does not make a whole team better."""
    con.register("ground_matches", ground_matches(con))
    con.register("kinds", pd.DataFrame(list(kinds.items()), columns=["id", "kind"]))
    df = con.execute(f"""
        WITH d AS (SELECT d.*, season, pow(0.5, date_diff('day', m.date, CAST($as_of AS DATE)) / $hl) AS w
                   FROM deliveries d JOIN matches m USING (match_id) WHERE m.date < CAST($as_of AS DATE)),
        base AS (SELECT season, phase, sum(bowler_runs) / count(*) AS r, sum(bowler_wicket) / count(*) AS q FROM d GROUP BY ALL),
        who AS (SELECT DISTINCT match_id, player, player_id FROM match_players)
        SELECT player_id AS id, kind, ground, sum(w) AS n,
               sum(w * (base.r - bowler_runs + {_cost_sql(RatingConfig())} * (bowler_wicket - base.q))) AS sv
        FROM d JOIN base USING (season, phase) JOIN who ON who.match_id = d.match_id AND who.player = d.bowler
        JOIN kinds ON kinds.id = player_id LEFT JOIN ground_matches g ON g.match_id = d.match_id
        GROUP BY ALL""", {"as_of": as_of, "hl": half_life}).df()
    con.unregister("ground_matches"); con.unregister("kinds")
    if df.empty:
        return pd.DataFrame(columns=["edge", "spin", "pace"])
    own = df.groupby("id")[["sv", "n"]].sum()
    df["sv"] -= df.n * df.id.map(own.sv / own.n)
    t = df.groupby(["ground", "kind"])[["sv", "n"]].sum()
    rate = (t.sv / (t.n + kappa)).unstack("kind").reindex(columns=["spin", "pace"]).fillna(0.0)
    share = df[df.kind == "spin"].n.sum() / df.n.sum()
    edge = rate.spin - rate.pace
    return pd.DataFrame({"edge": edge, "spin": edge * (1 - share), "pace": -edge * share})


def at_ground(rated: pd.DataFrame, kind_of: dict[str, str], row: pd.Series | None) -> pd.DataFrame:
    """The same squad with bowling ratings moved for a ground. kind_of is by player name; unknown types stay put."""
    if row is None:
        return rated
    r = rated.copy()
    add = r.player.map(kind_of).map({"spin": row.spin, "pace": row.pace}).fillna(0.0)
    for ph in PHASES:
        r[f"bowl_{ph}"] += add
    return r


def ground_facts(con: duckdb.DuckDBPyConnection, as_of: str, since: str = RatingConfig().exposure_since) -> pd.DataFrame:
    """Per ground, full-length matches since `since`: how many, average first innings, and chases won of those with a winner."""
    con.register("ground_matches", ground_matches(con))
    df = con.execute("""
        WITH g AS (SELECT * FROM matches JOIN ground_matches USING (match_id)
                   WHERE overs_limit = 20 AND date >= CAST(? AS DATE) AND date < CAST(? AS DATE)),
        i AS (SELECT match_id, sum(runs_total) AS runs, any_value(bowling_team) AS chaser FROM deliveries WHERE innings = 1 GROUP BY 1)
        SELECT ground, count(*) AS matches, avg(runs) AS first, count(winner) AS decided, count(*) FILTER (winner = chaser) AS chased
        FROM g JOIN i USING (match_id) GROUP BY 1""", [since, as_of]).df()
    con.unregister("ground_matches")
    return df.set_index("ground")


def ground_records(con: duckdb.DuckDBPyConnection, players: list[str], as_of: str) -> dict[str, dict[str, dict]]:
    """{ground: {player: {"bat": [runs, balls, outs, then the five numbers of world.run_split], "bowl": [balls, runs, wickets]}}}, all IPL seasons."""
    con.register("ground_matches", ground_matches(con))
    out: dict = {}
    for job, who, cols in (("bat", "batter", f"sum(runs_batter), sum(faced_ball), sum(batter_out), {SPLIT_SQL}"),
                           ("bowl", "bowler", "sum(legal_ball), sum(bowler_runs), sum(bowler_wicket)")):
        for g, p, *v in con.execute(f"""SELECT ground, {who}, {cols} FROM deliveries JOIN matches USING (match_id) JOIN ground_matches USING (match_id)
                                        WHERE date < CAST(? AS DATE) AND list_contains(?, {who}) GROUP BY 1, 2 ORDER BY 1, 2""", [as_of, players]).fetchall():
            out.setdefault(g, {}).setdefault(p, {})[job] = [int(x) for x in v]
    con.unregister("ground_matches")
    return out
