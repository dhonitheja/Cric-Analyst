"""Do matches outside the IPL predict a player's next IPL season better than IPL matches alone?

For each season, players are rated on matches before its first day, then compared with what they did in it.
Weights were chosen on IPL 2023 and 2024; 2025 and 2026 are the test.
"""
import duckdb
import numpy as np
import pandas as pd

from cricket_ai.ratings import RatingConfig, _cost_sql
from cricket_ai.world import DB, shrink, world_ratings

CFG = RatingConfig()
WEIGHTS = (0, 0.25, 0.5, 0.75, 1.0)


def season_errors(con, season: str) -> pd.DataFrame:
    start = con.execute("SELECT min(date) FROM deliveries WHERE comp = 'ipl' AND season = ?", [season]).fetchone()[0]
    c = _cost_sql(CFG)
    real = con.execute(f"""
        WITH d AS (SELECT * FROM deliveries WHERE comp = 'ipl' AND season = $s),
        b AS (SELECT phase, sum(runs_batter) / sum(faced_ball) AS bat, sum(batter_out) / sum(faced_ball) AS out,
                     avg(bowler_runs) AS bowl, avg(bowler_wicket) AS wkt FROM d GROUP BY 1)
        SELECT 'bat' AS kind, batter AS id, phase, sum(faced_ball) AS balls,
               sum(faced_ball * (runs_batter - b.bat - {c} * (batter_out - b.out))) / nullif(sum(faced_ball), 0) AS real
        FROM d JOIN b USING (phase) GROUP BY ALL
        UNION ALL SELECT 'bowl', bowler, phase, count(*), avg(b.bowl - bowler_runs + {c} * (bowler_wicket - b.wkt))
        FROM d JOIN b USING (phase) GROUP BY ALL""", {"s": season}).df().dropna()
    for w in WEIGHTS:
        r = world_ratings(con, real.id.unique().tolist(), str(start), {"bat": w, "bowl": w})
        r[f"w{w}"] = shrink(r)
        real = real.merge(r[["id", "kind", "phase", f"w{w}"] + (["n_ipl"] if w == 0 else [])], how="left", on=["id", "kind", "phase"])
        real[f"w{w}"] = real[f"w{w}"].fillna(real.kind.map({"bat": CFG.prior_bat, "bowl": CFG.prior_bowl}))
    return real.fillna({"n_ipl": 0}).assign(season=season)


def table(df: pd.DataFrame) -> pd.Series:
    """Correlation with the real season, weighted by balls, and the drop in squared error against IPL only."""
    out = {"balls": df.balls.sum()}
    err = {w: np.average((df.real - df[f"w{w}"]) ** 2, weights=df.balls) for w in WEIGHTS}
    for w in WEIGHTS:
        cov = np.cov(df.real, df[f"w{w}"], aweights=df.balls)
        out[f"corr {w}"] = cov[0, 1] / np.sqrt(cov[0, 0] * cov[1, 1])
        out[f"err {w}"] = err[w] - err[0]
    return pd.Series(out)


if __name__ == "__main__":
    con = duckdb.connect(DB, read_only=True)
    pd.set_option("display.width", 220)
    for name, seasons in (("Tuning, 2023-24", ("2023", "2024")), ("Test, 2025-26", ("2025", "2026"))):
        df = pd.concat(season_errors(con, s) for s in seasons)
        df["group"] = np.where(df.n_ipl < 30, "little IPL data", "enough IPL data")
        print(name)
        print(df.groupby("kind")[df.columns.tolist()].apply(table).round(4).to_string())
        print(df.groupby(["kind", "group"])[df.columns.tolist()].apply(table).round(4).to_string(), "\n")
