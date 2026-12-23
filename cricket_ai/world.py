"""T20 matches from outside the IPL: internationals and leagues on Cricsheet.

Usage:
    python -m cricket_ai.world                  # download about 45 MB, build data/world.duckdb
    python -m cricket_ai.world --no-download

Players are matched by Cricsheet ID, not by name. Kept apart from data/ipl.duckdb on purpose: the team
picker and its backtests use IPL matches only. Same licence as the IPL data (see ingest.py).
"""
from __future__ import annotations

import argparse
import json
import os
import urllib.request
import zipfile

import duckdb
import pandas as pd

from cricket_ai.ingest import parse
from cricket_ai.ratings import PHASES, RatingConfig, _cost_sql

DB = "data/world.duckdb"
COMPETITIONS = {
    "ipl": "IPL", "t20s": "T20 internationals", "sma": "Syed Mushtaq Ali Trophy", "bbl": "Big Bash League",
    "psl": "Pakistan Super League", "cpl": "Caribbean Premier League", "ilt": "International League T20",
    "sat": "SA20", "bpl": "Bangladesh Premier League", "ntb": "T20 Blast", "mlc": "Major League Cricket",
    "lpl": "Lanka Premier League", "ssm": "Super Smash", "npl": "Nepal Premier League",
    "ctc": "CSA T20 Challenge", "mct": "Major Clubs T20 Tournament", "ipt": "Inter-Provincial T20 Trophy",
    "msl": "Mzansi Super League", "etpl": "European T20 Premier League", "pro20": "CSA Pro20",
}
# Internationals count only between these sides; the gap to the rest is too wide to compare.
FULL_MEMBERS = {"Afghanistan", "Australia", "Bangladesh", "England", "India", "Ireland", "New Zealand",
                "Pakistan", "South Africa", "Sri Lanka", "West Indies", "Zimbabwe"}
# What one ball outside the IPL counts for, chosen on IPL 2023-24 by scripts/check_world.py.
WEIGHTS = {"bat": 1.0, "bowl": 0.25}
COLUMNS = ["comp", "match_id", "date", "season", "phase", "batter", "bowler", "runs_batter", "faced_ball",
           "batter_out", "bowler_runs", "bowler_wicket", "legal_ball"]


def keep(comp: str, d: dict) -> bool:
    return comp != "t20s" or set(d["info"]["teams"]) <= FULL_MEMBERS


def rows(comp: str, match_id: str, d: dict) -> list[tuple]:
    """One tuple per delivery, in COLUMNS order, with players as Cricsheet IDs."""
    ids = d["info"].get("registry", {}).get("people", {})
    m, _, balls = parse(d, match_id)
    return [(comp, match_id, m["date"], m["season"], b["phase"], ids.get(b["batter"]), ids.get(b["bowler"]),
             b["runs_batter"], b["faced_ball"], b["batter_out"], b["bowler_runs"], b["bowler_wicket"],
             b["legal_ball"]) for b in balls]


def build(folder: str, db: str = DB) -> None:
    tmp = db + ".new"
    if os.path.exists(tmp):
        os.remove(tmp)
    con = duckdb.connect(tmp)
    con.execute("CREATE TABLE deliveries (comp VARCHAR, match_id VARCHAR, date DATE, season VARCHAR, phase VARCHAR,"
                " batter VARCHAR, bowler VARCHAR, runs_batter TINYINT, faced_ball TINYINT, batter_out TINYINT,"
                " bowler_runs TINYINT, bowler_wicket TINYINT, legal_ball TINYINT)")
    seen: set[str] = set()

    def flush(batch: list[tuple]) -> None:
        df = pd.DataFrame(batch, columns=COLUMNS)  # noqa: F841 (DuckDB reads it by name)
        con.execute("INSERT INTO deliveries SELECT * FROM df")

    for comp in COMPETITIONS:
        with zipfile.ZipFile(os.path.join(folder, f"{comp}.zip")) as z:
            batch, n = [], 0
            for name in z.namelist():
                mid = name[:-5]
                if not name.endswith(".json") or mid in seen:
                    continue
                d = json.loads(z.read(name))
                if not keep(comp, d):
                    continue
                seen.add(mid)
                n += 1
                batch += rows(comp, mid, d)
                if len(batch) > 50_000:            # small batches, so memory use stays low
                    flush(batch)
                    batch = []
            if batch:
                flush(batch)
        print(f"{COMPETITIONS[comp]}: {n} matches")
    con.close()
    os.replace(tmp, db)


def world_ratings(con: duckdb.DuckDBPyConnection, ids: list[str], as_of: str, weights: dict[str, float] = WEIGHTS,
                  cfg: RatingConfig = RatingConfig()) -> pd.DataFrame:
    """Phase ratings like ratings.player_ratings, by Cricsheet ID, with matches outside the IPL added.

    A ball outside the IPL counts `weights` of an IPL ball. Its value is first moved by the gap between that
    competition and the IPL, measured on players who appeared in both. Only matches before as_of are used.
    """
    cost = _cost_sql(cfg)
    con.execute("CREATE OR REPLACE TEMP TABLE wanted AS SELECT unnest(?::VARCHAR[]) AS id", [ids])
    con.execute(f"""CREATE OR REPLACE TEMP TABLE v AS
        WITH d AS (SELECT *, pow(0.5, date_diff('day', date, CAST($as_of AS DATE)) / $hl) AS w
                   FROM deliveries WHERE date < CAST($as_of AS DATE)),
        base AS (SELECT comp, season, phase, sum(runs_batter) / sum(faced_ball) AS bat, sum(batter_out) / sum(faced_ball) AS out,
                        avg(bowler_runs) AS bowl, avg(bowler_wicket) AS wkt FROM d GROUP BY ALL)
        SELECT comp, phase, 'bat' AS kind, batter AS id, sum(w * faced_ball) AS n,
               sum(w * faced_ball * (runs_batter - b.bat - {cost} * (batter_out - b.out))) AS sv
        FROM d JOIN base b USING (comp, season, phase) GROUP BY ALL
        UNION ALL
        SELECT comp, phase, 'bowl', bowler, sum(w), sum(w * (b.bowl - bowler_runs + {cost} * (bowler_wicket - b.wkt)))
        FROM d JOIN base b USING (comp, season, phase) GROUP BY ALL""", {"as_of": as_of, "hl": cfg.half_life_days})
    # The gap is pulled towards zero by 500 balls, so a league that shares few players barely moves.
    return con.execute("""
        WITH pc AS (SELECT comp, kind, id, sum(n) AS n, sum(sv) / nullif(sum(n), 0) AS r FROM v GROUP BY ALL),
        gap AS (SELECT o.comp, o.kind, sum((i.r - o.r) * i.n * o.n / (i.n + o.n)) / (sum(i.n * o.n / (i.n + o.n)) + 500) AS g
                FROM pc o JOIN pc i ON i.comp = 'ipl' AND o.comp <> 'ipl' AND i.kind = o.kind AND i.id = o.id
                WHERE i.n > 0 AND o.n > 0 GROUP BY ALL)
        SELECT id, kind, phase, sum(n * k) AS n, sum(k * (sv + n * coalesce(g, 0))) AS sv,
               sum(CASE WHEN comp = 'ipl' THEN n ELSE 0 END) AS n_ipl
        FROM (SELECT *, CASE WHEN comp = 'ipl' THEN 1 WHEN kind = 'bat' THEN $bat ELSE $bowl END AS k FROM v)
        LEFT JOIN gap USING (comp, kind) WHERE id IN (SELECT id FROM wanted) GROUP BY ALL""",
        weights).df()


def shrink(r: pd.DataFrame, cfg: RatingConfig = RatingConfig()) -> pd.Series:
    """Pull each world_ratings row towards the same prior the IPL ratings use."""
    k = r.kind.map({"bat": cfg.kappa_bat, "bowl": cfg.kappa_bowl})
    return (r.sv + k * r.kind.map({"bat": cfg.prior_bat, "bowl": cfg.prior_bowl})) / (r.n + k)


def batting(con: duckdb.DuckDBPyConnection, ids: dict[str, str], as_of: str) -> pd.DataFrame:
    """bat_PP, bat_MID, bat_DEATH per player name, from all T20s. ids: {name: Cricsheet ID}."""
    r = world_ratings(con, sorted(set(ids.values())), as_of).query("kind == 'bat'").reset_index(drop=True)
    tab = r.assign(rate=shrink(r)).pivot(index="id", columns="phase", values="rate").reindex(
        index=list(ids.values()), columns=list(PHASES)).fillna(RatingConfig().prior_bat)
    return tab.set_axis(list(ids), axis=0).add_prefix("bat_")


def records(con: duckdb.DuckDBPyConnection, ids: list[str], as_of: str) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Career totals per player, and totals for each batter against each bowler, over every match in the database."""
    p = {"ids": ids, "as_of": as_of}
    career = con.execute("""
        WITH d AS (SELECT * FROM deliveries WHERE date < CAST($as_of AS DATE)),
        a AS (SELECT batter AS id, match_id, comp, runs_batter AS runs, faced_ball AS faced, batter_out AS outs, 0 AS balls, 0 AS conceded, 0 AS wickets FROM d
              UNION ALL SELECT bowler, match_id, comp, 0, 0, 0, legal_ball, bowler_runs, bowler_wicket FROM d)
        SELECT id, count(DISTINCT match_id) AS matches, count(DISTINCT comp) AS comps, sum(runs) AS runs, sum(faced) AS faced,
               sum(outs) AS outs, sum(balls) AS balls, sum(conceded) AS conceded, sum(wickets) AS wickets
        FROM a WHERE id IN (SELECT unnest($ids::VARCHAR[])) GROUP BY 1""", p).df().set_index("id")
    pairs = con.execute("""
        SELECT batter, bowler, sum(faced_ball) AS balls, sum(runs_batter) AS runs, sum(least(batter_out, bowler_wicket)) AS outs
        FROM deliveries WHERE date < CAST($as_of AS DATE) AND batter IN (SELECT unnest($ids::VARCHAR[]))
        AND bowler IN (SELECT unnest($ids::VARCHAR[])) GROUP BY 1, 2 HAVING sum(faced_ball) > 0""", p).df()
    return career, pairs


SPLIT_SQL = """sum(CASE WHEN runs_batter = 0 THEN faced_ball ELSE 0 END), sum(CASE WHEN runs_batter = 1 THEN 1 ELSE 0 END),
               sum(CASE WHEN runs_batter IN (0, 1, 4, 6) THEN 0 ELSE runs_batter END),
               sum(CASE WHEN runs_batter = 4 THEN 4 ELSE 0 END), sum(CASE WHEN runs_batter = 6 THEN 6 ELSE 0 END)"""


def run_split(con: duckdb.DuckDBPyConnection, ids: list[str], as_of: str) -> dict[str, list[int]]:
    """{id: [balls faced without a run, runs from ones, from twos and threes, from fours, from sixes]}.

    The rare five or seven (overthrows) goes with the twos and threes, so the last four always add up to the runs.
    """
    rows = con.execute(f"""
        SELECT batter, {SPLIT_SQL}
        FROM deliveries WHERE date < CAST(? AS DATE) AND batter IN (SELECT unnest(?::VARCHAR[])) GROUP BY 1""", [as_of, ids]).fetchall()
    return {i: [int(n) for n in r] for i, *r in rows}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-download", action="store_true")
    a = ap.parse_args()
    folder = os.path.join("data", "world")
    os.makedirs(folder, exist_ok=True)
    if not a.no_download:
        for comp in COMPETITIONS:
            kind = "json" if comp == "ipl" else "male_json"
            urllib.request.urlretrieve(f"https://cricsheet.org/downloads/{comp}_{kind}.zip",
                                       os.path.join(folder, f"{comp}.zip"))
    build(folder)


if __name__ == "__main__":
    main()
