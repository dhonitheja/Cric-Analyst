"""Does the next-batter model agree with captains, and are its run estimates right?

    python scripts/backtest_order.py    # needs data/ipl.duckdb; prints the docs/details.md numbers

For every batter who came in during IPL 2025 and 2026, compares three answers to "who is
next?": the captain's, the model's, and simply the next player by usual position. Rates
and usual positions use only earlier matches.
"""
import os
import sys
from concurrent.futures import ProcessPoolExecutor

import duckdb
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from cricket_ai.situations import MIN_GAIN, batting_rates, next_batter_values  # noqa: E402

DB, SEASONS = "data/ipl.duckdb", (sys.argv[1:] or ["2025", "2026"])


def entries(balls: pd.DataFrame) -> list[dict]:
    """Each new batter after a wicket: who was in, who had batted, score and balls bowled."""
    out, seen, legal, runs, wickets = [], [], 0, 0, 0
    total = int(balls.runs_total.sum())
    for b in balls.itertuples():
        pair = [b.batter, b.non_striker]
        new = [p for p in pair if p not in seen]
        if seen and len(new) == 1:
            out.append({"captain": new[0], "partner": next(p for p in pair if p != new[0]),
                        "batted": list(seen), "wickets": len(seen) - 1, "balls": legal,
                        "rest": total - runs})
        seen += new
        legal += b.legal_ball
        runs += b.runs_total
    return out


def work(match_ids: list[str]) -> list[dict]:
    con, rows = duckdb.connect(DB, read_only=True), []
    con.execute("SET threads = 1")
    for mid in match_ids:
        date, limit = con.execute("SELECT date, overs_limit FROM matches WHERE match_id = ?", [mid]).fetchone()
        if limit != 20:
            continue
        as_of = str(date)
        squad = con.execute("SELECT team, player FROM match_players WHERE match_id = ?", [mid]).df()
        names = squad.player.tolist()
        rates, extras = batting_rates(con, names, as_of)
        d = con.execute('SELECT * FROM deliveries WHERE match_id = ? ORDER BY innings, "over", ball', [mid]).df()
        for (inn, team), balls in d.groupby(["innings", "batting_team"]):
            side = squad[squad.team == team].player
            for e in entries(balls):
                waiting = sorted((p for p in side if p not in e["batted"]), key=lambda p: (rates[p]["usual"], p))
                if e["balls"] >= 120 or len(waiting) < 2 or e["captain"] not in waiting:
                    continue
                v = next_batter_values(e["partner"], waiting, rates, extras, e["balls"], e["wickets"])
                best = max(waiting, key=v.get)
                model = best if v[best] - v[waiting[0]] >= MIN_GAIN else waiting[0]
                rows.append({"match_id": mid, "innings": inn, "over": e["balls"] // 6 + 1,
                             "wickets": e["wickets"], "captain": e["captain"], "usual": waiting[0],
                             "model": model, "captain_promoted": waiting.index(e["captain"]) >= 2,
                             "expected": v[e["captain"]], "rest": e["rest"]})
    return rows


def main() -> None:
    con = duckdb.connect(DB, read_only=True)
    ids = [r[0] for r in con.execute("SELECT match_id FROM matches WHERE list_contains(?, season) "
                                     "ORDER BY date, match_id", [SEASONS]).fetchall()]
    con.close()
    workers = min(6, max(1, (os.cpu_count() or 2) // 2))
    with ProcessPoolExecutor(workers) as ex:
        df = pd.DataFrame([r for rows in ex.map(work, [ids[i::workers * 3] for i in range(workers * 3)]) for r in rows])
    groups = {"all": df.over > 0, "early (overs 1-6, 3+ down)": (df.over <= 6) & (df.wickets >= 3),
              "middle (overs 7-15)": df.over.between(7, 15), "last (overs 17-20)": df.over >= 17}
    for name, mask in groups.items():
        g = df[mask]
        change = g[g.model != g.usual]
        print(f"{name}: {len(g)} entries | captain = usual next {(g.captain == g.usual).mean():.1%}, "
              f"= model {(g.captain == g.model).mean():.1%} | model changes the order {len(change)} times: "
              f"captain chose model's player {(change.captain == change.model).mean():.1%}, "
              f"usual player {(change.captain == change.usual).mean():.1%}")
        print(f"   runs after that point: expected {g.expected.mean():.1f}, actual {g.rest.mean():.1f}, "
              f"correlation {g.expected.corr(g.rest):.2f}")
    up = df[df.captain_promoted]
    print(f"Captain sent someone 2+ places early {len(up)} times; model picked the same player "
          f"{(up.captain == up.model).sum()} times")


if __name__ == "__main__":
    main()
