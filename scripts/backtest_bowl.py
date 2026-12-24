"""Does the next-over helper agree with captains, and do its choices concede less?

    python scripts/backtest_bowl.py    # needs data/ipl.duckdb; prints the docs/details.md numbers

Every over from the 7th on in IPL 2025 and 2026 chases (or the seasons given). Candidates are
players in the fielding side trusted with overs, plus anyone who has already bowled. Ratings
and matchups use only earlier matches.
"""
import os
import sys
from concurrent.futures import ProcessPoolExecutor

import duckdb
import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from cricket_ai.bowl import MIN_GAIN, next_over, pair_records  # noqa: E402
from cricket_ai.ratings import RatingConfig, player_ratings  # noqa: E402

DB, SEASONS = "data/ipl.duckdb", (sys.argv[1:] or ["2025", "2026"])


def work(match_ids: list[str]) -> list[dict]:
    con, rows, cfg = duckdb.connect(DB, read_only=True), [], RatingConfig()
    con.execute("SET threads = 1")
    for mid in match_ids:
        as_of = str(con.execute("SELECT date FROM matches WHERE match_id = ?", [mid]).fetchone()[0])
        d = con.execute('SELECT * FROM deliveries WHERE match_id = ? AND innings = 2 ORDER BY "over", ball', [mid]).df()
        if d.empty:
            continue
        side = [r[0] for r in con.execute("SELECT player FROM match_players WHERE match_id = ? AND team = ?",
                                          [mid, d.bowling_team[0]]).fetchall()]
        faced = sorted({*d.batter, *d.non_striker})
        r = player_ratings(con, sorted({*side, *d.bowler, *faced}), as_of, cfg).set_index("player")
        edge, _ = pair_records(con, side, faced, as_of, cfg)
        used, last = {}, None
        for o, balls in d.groupby("over"):
            captain, first = balls.bowler.iloc[0], balls.iloc[0]
            # a last over cut short by the chase ending is still one decision
            if o >= 6 and sum(used.values()) == o and balls.bowler.nunique() == 1:
                names = [p for p in side if r.at[p, "can_bowl"] or p in used]
                pair = [first.batter, first.non_striker]
                ch = next_over(r, edge, names, pair, o, used, last, cfg=cfg)
                # the matchup is a fixed bonus for bowling this over, so take it off again
                nudge = lambda c: cfg.deliveries_per_over * sum(edge.get((c.bowler, x), 0.0) for x in pair) / 2
                if len(ch) > 1 and captain in [c.bowler for c in ch]:
                    ph, n = first.phase, len(balls)
                    rows.append({"over": o + 1, "options": len(ch),
                                 "near": np.mean([ch[0].value - c.value < MIN_GAIN for c in ch]), "captain": captain, "model": ch[0].bowler,
                                 "plain": max(ch, key=lambda c: c.value - nudge(c)).bowler, "cost": ch[0].value - next(c.value for c in ch if c.bowler == captain),
                                 "balls": n, "runs": balls.bowler_runs.sum(), "wkts": balls.bowler_wicket.sum(),
                                 "bat": balls.batter.map(r[f"bat_{ph}"]).sum(), "phase": ph})
            used[captain], last = used.get(captain, 0) + 1, captain
    return rows


def main() -> None:
    con = duckdb.connect(DB, read_only=True)
    ids = [r[0] for r in con.execute("SELECT match_id FROM matches WHERE list_contains(?, season) AND overs_limit = 20 "
                                     "ORDER BY date, match_id", [SEASONS]).fetchall()]
    con.close()
    workers = min(6, max(1, (os.cpu_count() or 2) // 2))
    with ProcessPoolExecutor(workers) as ex:
        df = pd.DataFrame([r for rows in ex.map(work, [ids[i::workers * 3] for i in range(workers * 3)]) for r in rows])
    # runs above the phase average, less what the batters' ratings already explain
    df["excess"] = df.runs - df.balls * df.groupby("phase").runs.transform("sum") / df.groupby("phase").balls.transform("sum")
    for name, g in {"overs 7-20": df, "overs 7-16": df[df.over <= 16], "last four overs": df[df.over >= 17]}.items():
        same = g.captain == g.model
        a, b = g[same], g[~same]
        rate = lambda x, c: 6 * x[c].sum() / x.balls.sum()
        se = 6 * np.sqrt(a.excess.var() / len(a) + b.excess.var() / len(b)) / g.balls.mean()
        print(f"{name}: {len(g)} overs, {g.options.mean():.1f} legal choices | captain = model {same.mean():.1%}, "
              f"within {MIN_GAIN} runs of it {(g.cost < MIN_GAIN).mean():.1%} (random pick {g.near.mean():.1%}), random {(1 / g.options).mean():.1%}, "
              f"without matchups {(g.captain == g.plain).mean():.1%}")
        print(f"   runs an over v phase average: agreed {rate(a, 'excess'):+.2f}, differed {rate(b, 'excess'):+.2f} "
              f"(gap standard error {se:.2f}); wickets an over {rate(a, 'wkts'):.2f} v {rate(b, 'wkts'):.2f}; "
              f"batters' rating {rate(a, 'bat'):+.2f} v {rate(b, 'bat'):+.2f}")


if __name__ == "__main__":
    main()
