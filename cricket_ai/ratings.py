"""Phase-level player ratings: runs above average, recency-weighted and shrunk.

Batting value per ball  = (runs - avg runs) - dismissal_cost * (out - avg out rate)
Bowling value per ball  = (avg conceded - runs conceded) + wicket_value * (wicket - avg wicket rate)

Both are recency-weighted (exponential half-life) and Empirical-Bayes shrunk
toward a replacement-level prior, so a player with 30 balls of data cannot
outrank one with 900 balls of proven output. Only data before `as_of` is used
(no look-ahead leakage).
"""
from __future__ import annotations

from dataclasses import dataclass

import duckdb
import pandas as pd

PHASES = ("PP", "MID", "DEATH")


@dataclass(frozen=True)
class RatingConfig:
    half_life_days: float = 365.0
    kappa_bat: float = 120.0          # pseudo-balls of prior for batting
    kappa_bowl: float = 150.0         # pseudo-deliveries of prior for bowling
    prior_bat: float = -0.30          # unproven batter assumed tail-end level, runs/ball vs average
    prior_bowl: float = -0.10         # replacement-level bowler, runs/ball vs average
    dismissal_cost: tuple = (("PP", 7.0), ("MID", 6.0), ("DEATH", 3.0))
    deliveries_per_over: float = 6.3  # legal balls + typical extras
    min_bowl_deliveries: float = 60.0  # recency-weighted, to be trusted with overs
    # Recency-weighted balls bowled in overs 16-20, to be trusted with those overs. In IPL 2023-24,
    # captains gave 86% of them to bowlers with at least this many.
    min_death_deliveries: float = 12.0
    # First batting slot of players who had bowled 60+ balls before ever batting in the IPL:
    # median 10, and 96% at 8 or lower (83 players, 2008-2026).
    unbatted_bowler_pos: float = 10.0
    exposure_since: str = "2023-01-01"  # Impact Player era, for batting-slot exposure

    def cost(self, phase: str) -> float:
        return dict(self.dismissal_cost)[phase]


def _cost_sql(cfg: RatingConfig) -> str:
    return "CASE phase " + " ".join(
        f"WHEN '{p}' THEN {cfg.cost(p)}" for p in PHASES) + " END"


def trusted_at_death(r: pd.DataFrame, cfg: RatingConfig = RatingConfig()) -> pd.Series:
    """Who may bowl the last five overs: enough recent balls there, or one of the squad's four most
    experienced there, so that a squad short of data still has a legal plan."""
    most = r["bowl_n_DEATH"].where(r["can_bowl"]).rank(ascending=False, method="min") <= 4
    return r["can_bowl"] & ((r["bowl_n_DEATH"] >= cfg.min_death_deliveries) | most)


def player_ratings(con: duckdb.DuckDBPyConnection, players: list[str],
                   as_of: str, cfg: RatingConfig = RatingConfig()) -> pd.DataFrame:
    """Return one row per player with bat_/bowl_ rates per phase (runs per ball vs average)."""
    con.execute("CREATE OR REPLACE TEMP TABLE squad(player VARCHAR)")
    con.executemany("INSERT INTO squad VALUES (?)", [(p,) for p in players])
    params = {"as_of": as_of, "hl": cfg.half_life_days}
    cost = _cost_sql(cfg)

    base_cte = f"""
    WITH d AS (
        SELECT d.*, m.season, m.date,
               pow(0.5, date_diff('day', m.date, CAST($as_of AS DATE)) / $hl) AS w
        FROM deliveries d JOIN matches m USING (match_id)
        WHERE m.date < CAST($as_of AS DATE)
    ), base AS (
        SELECT season, phase,
               sum(runs_batter) / sum(faced_ball) AS mu_bat,
               sum(batter_out) / sum(faced_ball)  AS mu_out,
               sum(bowler_runs) / count(*)        AS mu_bowl,
               sum(bowler_wicket) / count(*)      AS mu_wkt
        FROM d GROUP BY season, phase
    )"""

    bat = con.execute(base_cte + f"""
        SELECT d.batter AS player, d.phase,
               sum(d.w * d.faced_ball * (d.runs_batter - b.mu_bat - {cost} * (d.batter_out - b.mu_out))) AS sv,
               sum(d.w * d.faced_ball) AS n
        FROM d JOIN base b USING (season, phase)
        WHERE d.batter IN (SELECT player FROM squad)
        GROUP BY 1, 2""", params).df()

    bowl = con.execute(base_cte + f"""
        SELECT d.bowler AS player, d.phase,
               sum(d.w * (b.mu_bowl - d.bowler_runs + {cost} * (d.bowler_wicket - b.mu_wkt))) AS sv,
               sum(d.w) AS n
        FROM d JOIN base b USING (season, phase)
        WHERE d.bowler IN (SELECT player FROM squad)
        GROUP BY 1, 2""", params).df()

    pos = con.execute("""
        WITH firsts AS (
            SELECT d.batter AS player, d.match_id, d.innings, min(d.batter_pos) AS pos, max(m.date) AS dt
            FROM deliveries d JOIN matches m USING (match_id)
            WHERE m.date < CAST($as_of AS DATE) AND d.batter IN (SELECT player FROM squad)
            GROUP BY 1, 2, 3
        ), recent AS (
            SELECT *, row_number() OVER (PARTITION BY player ORDER BY dt DESC) AS rn FROM firsts
        )
        SELECT player, median(pos) AS usual_pos, count(*) AS recent_innings
        FROM recent WHERE rn <= 25 GROUP BY 1""", {"as_of": as_of}).df()

    out = pd.DataFrame({"player": players})
    for kind, df, kappa, prior in (("bat", bat, cfg.kappa_bat, cfg.prior_bat),
                                   ("bowl", bowl, cfg.kappa_bowl, cfg.prior_bowl)):
        for p in PHASES:
            sub = df[df.phase == p].set_index("player")
            sv = out.player.map(sub["sv"]).fillna(0.0)
            n = out.player.map(sub["n"]).fillna(0.0)
            out[f"{kind}_{p}"] = (sv + kappa * prior) / (n + kappa)
            out[f"{kind}_n_{p}"] = n
    out["bowl_n"] = out[[f"bowl_n_{p}" for p in PHASES]].sum(axis=1)
    out["bat_n"] = out[[f"bat_n_{p}" for p in PHASES]].sum(axis=1)
    out["can_bowl"] = out["bowl_n"] >= cfg.min_bowl_deliveries
    out["can_death"] = trusted_at_death(out, cfg)
    out = out.merge(pos, on="player", how="left")
    # Without a position the solver could bat a tail-ender anywhere at no cost.
    out.loc[out["usual_pos"].isna() & out["can_bowl"], "usual_pos"] = cfg.unbatted_bowler_pos
    return out


def slot_exposure(con: duckdb.DuckDBPyConnection, as_of: str,
                  cfg: RatingConfig = RatingConfig()) -> pd.DataFrame:
    """Average balls faced per team-innings by batting slot (1-11) and phase."""
    df = con.execute("""
        WITH d AS (
            SELECT d.* FROM deliveries d JOIN matches m USING (match_id)
            WHERE m.date >= CAST($since AS DATE) AND m.date < CAST($as_of AS DATE)
        ), inns AS (SELECT count(DISTINCT match_id || '-' || innings) AS n FROM d)
        SELECT batter_pos AS slot, phase, sum(faced_ball) / (SELECT n FROM inns) AS balls
        FROM d WHERE batter_pos <= 11 GROUP BY 1, 2""",
        {"since": cfg.exposure_since, "as_of": as_of}).df()
    tab = df.pivot(index="slot", columns="phase", values="balls").reindex(
        index=range(1, 12), columns=list(PHASES)).fillna(0.0)
    return tab
