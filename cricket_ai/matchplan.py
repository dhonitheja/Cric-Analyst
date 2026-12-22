"""Numbers behind the website's match plan, for both sides of an innings. All of it comes from past balls, never an LLM:

  - innings_values: runs still to come for each over and number of wickets down, and so what a wicket costs
  - facing: which batting positions face the ball in each over
  - type_records: how a batter has done against right-arm pace, left-arm pace and the two directions of spin

It knows nothing about the pitch, dew, weather, field, ball speed or length: the data does not hold them.
"""
from __future__ import annotations

import duckdb
import numpy as np
import pandas as pd

from .ratings import RatingConfig

OVERS = 20
TYPES = ("right pace", "left pace", "off", "leg")   # off turns in to a right-hander, leg turns away


def bowler_type(kind: str | None, style: str | None) -> str | None:
    """kind is "pace", "off" or "leg" as in configs/player_styles.json."""
    if kind == "pace":
        return "left pace" if "left" in (style or "").lower() else "right pace"
    return kind if kind in TYPES else None


def innings_values(con: duckdb.DuckDBPyConnection, as_of: str, since: str = RatingConfig().exposure_since) -> np.ndarray:
    """v[over, down]: average runs still to come in a first innings, at the start of an over with `down` wickets lost.

    Worked backwards ball by ball from how teams really scored and lost wickets in each over since `since`.
    It describes what teams did, not the best they could have done.
    """
    df = con.execute("""
        WITH d AS (SELECT d.*, CASE WHEN wicket_kind IS NOT NULL AND wicket_kind NOT IN ('retired hurt', 'retired not out') THEN 1 ELSE 0 END AS out
                   FROM deliveries d JOIN matches m USING (match_id)
                   WHERE innings = 1 AND overs_limit = 20 AND m.date >= CAST(? AS DATE) AND m.date < CAST(? AS DATE)),
        s AS (SELECT *, sum(out) OVER (PARTITION BY match_id ORDER BY "over", ball ROWS UNBOUNDED PRECEDING) - out AS down FROM d)
        SELECT "over" AS o, down, sum(runs_total) AS r, sum(out) AS q, sum(legal_ball) AS n FROM s GROUP BY ALL""", [since, as_of]).df()
    v = np.zeros((OVERS + 1, 11))
    for o in range(OVERS - 1, -1, -1):
        here = df[df.o == o]
        n0 = max(1.0, here.n.sum())
        r, q = np.zeros(10), np.zeros(10)
        for w in range(10):
            # Rare states (one down in the last over) borrow from the whole over, as if it had 150 more balls.
            x = here[here.down == w]
            r[w] = (x.r.sum() + 150 * here.r.sum() / n0) / (x.n.sum() + 150)
            q[w] = (x.q.sum() + 150 * here.q.sum() / n0) / (x.n.sum() + 150)
        now = v[o + 1].copy()
        for _ in range(6):
            now[:10] = r + (1 - q) * now[:10] + q * now[1:]
        v[o] = now
    # Late on, teams with more wickets left did not always score more. A wicket still never helps.
    return np.maximum.accumulate(v[:OVERS, 9::-1], axis=1)[:, ::-1]


def facing(con: duckdb.DuckDBPyConnection, as_of: str, since: str = RatingConfig().exposure_since) -> np.ndarray:
    """share[over, slot]: how often each batting position faces the ball in that over of a first innings."""
    out = np.zeros((OVERS, 11))
    for o, pos, n in con.execute("""
            SELECT "over", batter_pos, sum(faced_ball) FROM deliveries JOIN matches m USING (match_id)
            WHERE innings = 1 AND overs_limit = 20 AND batter_pos <= 11 AND m.date >= CAST(? AS DATE) AND m.date < CAST(? AS DATE)
            GROUP BY ALL""", [since, as_of]).fetchall():
        out[o, pos - 1] = n
    return out / out.sum(axis=1, keepdims=True)


def type_records(con: duckdb.DuckDBPyConnection, styles: dict[str, dict], as_of: str) -> dict:
    """{(batter, type): (balls, runs, outs)} in every T20 we have, against bowlers whose style we know.

    con is the all-T20 database and styles is configs/player_styles.json. This is history, not a forecast:
    scripts/check_types.py found it says nothing about later seasons, so no plan uses it.
    """
    st = pd.DataFrame([{"name": p, "id": s["id"], "type": bowler_type(s.get("kind"), s.get("bowling"))}
                       for p, s in styles.items() if s.get("id")]).drop_duplicates("id")
    con.register("st", st)
    rows = con.execute("""
        SELECT a.name, b.type, sum(faced_ball), sum(runs_batter), sum(batter_out)
        FROM deliveries d JOIN st a ON a.id = d.batter JOIN st b ON b.id = d.bowler
        WHERE date < CAST(? AS DATE) AND b.type IS NOT NULL GROUP BY ALL HAVING sum(faced_ball) > 0""", [as_of]).fetchall()
    con.unregister("st")
    return {(p, t): (int(n), int(r), int(o)) for p, t, n, r, o in rows}
