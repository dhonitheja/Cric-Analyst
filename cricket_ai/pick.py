"""Pick the Playing XI + Impact Player for a squad.

    python -m cricket_ai.pick configs/squads/ipl_2027/csk.json --as-of 2027-03-01
    python -m cricket_ai.pick configs/squads/ipl_2027/csk.json --out "Noor Ahmad" --top 3
    python -m cricket_ai.pick configs/squads/ipl_2027/csk.json --brief --venue Chidambaram
"""
from __future__ import annotations

import argparse
import json

import duckdb
import pandas as pd

from .explain import build_facts, explain, known_player_words, venue_stats
from .ratings import RatingConfig, player_ratings, slot_exposure
from .situations import batting_options, format_options
from .solver import PHASES, Rules, Selection, solve


def load_squad(path: str) -> tuple[dict, pd.DataFrame]:
    with open(path, encoding="utf-8") as f:
        cfg = json.load(f)
    df = pd.DataFrame(cfg["players"]).rename(columns={"name": "player"})
    df = df[df["available"]].copy()
    return cfg, df


def load_rules(path: str = "configs/tournaments/ipl.json") -> Rules:
    with open(path, encoding="utf-8") as f:
        t = json.load(f)
    return Rules(xi_size=t["xi_size"], max_overseas=t["max_overseas"],
                 max_overs_per_bowler=t["max_overs_per_bowler"],
                 min_wicketkeepers=t["min_wicketkeepers"],
                 min_bowling_options=t["min_bowling_options"],
                 impact_player=t["impact_player"])


def rate_squad(con, squad: pd.DataFrame, as_of: str, cfg: RatingConfig = RatingConfig(), batting: pd.DataFrame | None = None):
    """batting: optional replacement batting ratings by player name, from world.batting."""
    r = player_ratings(con, squad["player"].tolist(), as_of, cfg)
    if batting is not None:
        r[batting.columns] = batting.loc[r.player].to_numpy()
    merged = squad.merge(r, on="player", how="left")
    return merged, slot_exposure(con, as_of, cfg)


def fill_gaps(rated: pd.DataFrame, cfg: RatingConfig = RatingConfig()) -> pd.DataFrame:
    """Make a real squad pickable where IPL data is thin. Not in rate_squad, so the backtest is unaffected.
    A squad with under 7 trusted bowlers (6 must field, 1 may be out) also trusts those with half the usual balls.
    Someone who has bowled but never batted bats at 10, not wherever the solver likes."""
    r = rated.copy()
    if r.can_bowl.sum() < 7:
        r["can_bowl"] = r.bowl_n >= cfg.min_bowl_deliveries / 2
    r.loc[r.usual_pos.isna() & (r.bowl_n > 0), "usual_pos"] = cfg.unbatted_bowler_pos
    return r


def format_selection(sel: Selection, names: dict[str, str]) -> str:
    n = lambda p: names.get(p, p)
    lines = [f"=== {sel.scenario.replace('_', ' ').title()}  (model score {sel.objective:+.1f}) ==="]
    lines.append("Batting order:")
    for k, p in enumerate(sel.batting_order, 1):
        lines.append(f"  {k:>2}. {n(p)}")
    if sel.impact_player:
        lines.append(f"Impact Player: {n(sel.impact_player)}  (replaces {n(sel.replaced)})")
    lines.append("Bowling plan (overs PP / MID / DEATH):")
    for p, o in sorted(sel.overs.items(), key=lambda kv: -sum(kv[1].values())):
        lines.append(f"  {n(p):<22} {o['PP']} / {o['MID']} / {o['DEATH']}  = {sum(o.values())}")
    lines.append(f"Batting score {sel.batting_value:+.1f}, bowling score {sel.bowling_value:+.1f}  (estimated runs; compare between options, not as a prediction)")
    return "\n".join(lines)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("squad")
    ap.add_argument("--db", default="data/ipl.duckdb")
    ap.add_argument("--as-of", default="2027-03-01", help="use only data before this date")
    ap.add_argument("--scenario", choices=["BAT_FIRST", "BOWL_FIRST", "BOTH"], default="BOTH")
    ap.add_argument("--top", type=int, default=1, help="also return near-optimal alternatives")
    ap.add_argument("--out", nargs="*", default=[], help="players unavailable for this match")
    ap.add_argument("--lock", nargs="*", default=[], help="players who must start")
    ap.add_argument("--brief", action="store_true",
                    help="add a coach briefing (uses the paid Claude API if ANTHROPIC_API_KEY is set)")
    ap.add_argument("--venue", help="part of the ground name, for the briefing only")
    a = ap.parse_args()

    cfg, squad = load_squad(a.squad)
    squad = squad[~squad["player"].isin(a.out)]
    con = duckdb.connect(a.db, read_only=True)
    rated, exposure = rate_squad(con, squad, a.as_of)
    rated = fill_gaps(rated)
    names = dict(zip(rated["player"], rated["display_name"]))
    print(f"{cfg['team']} - {len(rated)} available players, data before {a.as_of}\n")
    rules = load_rules()
    venue = venue_stats(con, a.venue, a.as_of) if a.brief and a.venue else None
    if a.brief and a.venue and venue is None:
        print(f"No IPL matches found at a ground matching {a.venue!r}\n")
    scenarios = ["BAT_FIRST", "BOWL_FIRST"] if a.scenario == "BOTH" else [a.scenario]
    for sc in scenarios:
        sels = solve(rated, exposure, sc, rules, top_k=a.top, locked_in=a.lock)
        for i, s in enumerate(sels):
            if i:
                print(f"\n-- Alternative {i} --")
            print(format_selection(s, names))
            if i == 0:
                print(format_options(batting_options(con, s.batting_order, a.as_of), names))
        if a.brief and sels:
            best = sels[0]
            keep = solve(rated, exposure, sc, rules, locked_in=a.lock + [best.replaced]) if best.replaced else []
            facts = build_facts(cfg["team"], a.as_of, rated, best, keep[0] if keep else None, venue)
            bullets, source = explain(facts, known_player_words(con))
            print(f"\nCoach briefing [{source}]")
            print("\n".join(f"  - {b}" for b in bullets))
        print()


if __name__ == "__main__":
    main()
