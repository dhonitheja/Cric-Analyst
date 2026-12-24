"""Compare the solver's team with the team actually picked, for every IPL 2025 and 2026 match.

    python scripts/backtest.py          # needs data/ipl.duckdb, data/raw and configs/player_facts.json

Ratings, batting-slot values and keeper status use only data before the match date.
The squad pool is everyone the team used that season, so it includes players who may
have been injured or not yet signed on the day: a known advantage for the model.
Writes data/backtest.csv and docs/backtest.svg, and prints the numbers quoted in docs/details.md.
"""
import json
import argparse
import csv
from datetime import date
from urllib.parse import urlparse
import os
import sys
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from dataclasses import replace

import duckdb
import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from cricket_ai import venue, world  # noqa: E402
from cricket_ai.pick import load_rules, rate_squad  # noqa: E402
from cricket_ai.solver import solve  # noqa: E402

WORLD_DB = world.DB
DB, FACTS, SEASONS = "data/ipl.duckdb", "configs/player_facts.json", ("2025", "2026")


def read_match(path: str) -> dict:
    """Teams actually fielded: starters, Impact Player swap, who bowled, who batted first."""
    with open(path, encoding="utf-8") as f:
        d = json.load(f)
    info = d["info"]
    innings = [i for i in d["innings"] if not i.get("super_over")]
    swaps, subs_in, bowled = {}, set(), set()
    for inn in innings:
        for over in inn.get("overs", []):
            for ball in over["deliveries"]:
                bowled.add(ball["bowler"])
                for r in ball.get("replacements", {}).get("match", []):
                    subs_in.add((r["team"], r["in"]))
                    if r["reason"] == "impact_player":
                        swaps[r["team"]] = (r["in"], r["out"])
    teams = {}
    for team, players in info["players"].items():
        teams[team] = {
            "xi": [p for p in players if (team, p) not in subs_in],
            "swap": swaps.get(team),
            "bowled": sorted(bowled & set(players)),
            "scenario": "BAT_FIRST" if innings[0]["team"] == team else "BOWL_FIRST",
        }
    ids = info["registry"]["people"]
    return {"match_id": os.path.splitext(os.path.basename(path))[0], "date": info["dates"][0],
            "season": info["dates"][0][:4], "winner": info.get("outcome", {}).get("winner"),
            "ids": {p: ids[p] for ps in info["players"].values() for p in ps}, "teams": teams}


def evaluate(con, match: dict, pools: dict, facts: dict, batting: dict | None = None, grounds: dict | None = None) -> list[dict]:
    """One row per team: the model's team and score, and the actual team's score."""
    rules, rows = load_rules(), []
    for team, t in match["teams"].items():
        row = {"match_id": match["match_id"], "date": match["date"], "season": match["season"],
               "team": team, "scenario": t["scenario"], "status": "ok",
               "won": None if match["winner"] is None else match["winner"] == team}
        rows.append(row)
        if t["swap"] is None or len(t["xi"]) != 11 or t["swap"][1] not in t["xi"]:
            row["status"] = "no Impact Player used"
            continue
        actual = set(t["xi"]) | {t["swap"][0]}
        row["actual"] = sorted(actual)
        pool = pools.get((match["match_id"], team), pools.get((match["season"], team), {}))
        if not pool:
            row["status"] = "no prior roster"
            continue
        if not actual <= set(pool):
            row["status"] = "actual team not fully in roster"
            row["missing"] = sorted(actual - set(pool))
            continue
        squad = pd.DataFrame([{
            "player": p, "overseas": facts[i]["overseas"] is True, "captain": False,
            "wicketkeeper": (facts[i]["first_stumping"] or "9999") < match["date"],
        } for p, i in pool.items()])
        rated, exposure = rate_squad(con, squad, match["date"], batting=batting and batting[match["date"]])
        if grounds:
            rated = venue.at_ground(rated, {p: grounds["kinds"].get(i) for p, i in pool.items()}, grounds["lean"].get(match["match_id"]))

        keeper_rule = rules if rated.wicketkeeper.any() else replace(rules, min_wicketkeepers=0)
        ours = solve(rated, exposure, t["scenario"], keeper_rule)
        # The actual team only has to be legal: no keeper, six-bowler or idle-player test, and anyone
        # who bowled that day may bowl, at any stage. This helps the actual team, never the model.
        theirs = rated[rated.player.isin(actual)].copy()
        theirs["can_bowl"] |= theirs.player.isin(t["bowled"])
        theirs["can_death"] = theirs.can_bowl
        real = solve(theirs, exposure, t["scenario"],
                     replace(rules, min_wicketkeepers=0, min_bowling_options=0, must_bat_by=None,
                             min_impact_overs=0),
                     fixed_swap=t["swap"])
        row |= {"pool": len(pool), "actual": sorted(actual),
                "actual_overseas": int(theirs.overseas.sum())}
        if ours:
            picked = set(ours[0].xi) | {ours[0].impact_player}
            row |= {"model": sorted(picked), "common": len(picked & actual),
                    "model_score": ours[0].objective}
        if real:
            row["actual_score"] = real[0].objective
        if not (ours and real):
            row["status"] = "model found no team" if not ours else "actual team not scoreable"
    return rows


def world_batting(matches: list[dict], pools: dict) -> dict:
    """All-T20 batting ratings for every pool player on each match date, from matches before that date."""
    ids = {p: i for pool in pools.values() for p, i in pool.items()}
    con = duckdb.connect(WORLD_DB, read_only=True)
    return {d: world.batting(con, ids, d) for d in sorted({m["date"] for m in matches})}


def ground_leans(matches: list[dict]) -> dict:
    """What each match's ground adds to spin and pace, from matches before that date."""
    con, kinds = duckdb.connect(DB, read_only=True), venue.bowling_kinds()
    where = venue.ground_matches(con).set_index("match_id").ground
    by_date = {d: venue.lean(con, kinds, d) for d in sorted({m["date"] for m in matches})}
    return {"kinds": kinds, "lean": {m["match_id"]: by_date[m["date"]].loc[where[m["match_id"]]] for m in matches
                                     if m["match_id"] in where and where[m["match_id"]] in by_date[m["date"]].index}}


def compare(path: str, df: pd.DataFrame, what: str) -> None:
    """Same team sheets, with and without a change to the ratings. The interval resamples whole matches."""
    base = pd.read_csv(path, dtype={"match_id": str, "season": str})
    both = df.merge(base[["match_id", "team", "common"]], on=["match_id", "team"], suffixes=("", "_ipl")).dropna(subset=["common", "common_ipl"])
    gap = (both.common - both.common_ipl).groupby(both.match_id).agg(["sum", "size"]).to_numpy()
    draws = gap[np.random.default_rng(0).integers(len(gap), size=(10_000, len(gap)))].sum(axis=1)
    lo, hi = np.percentile(draws[:, 0] / draws[:, 1], [2.5, 97.5])
    d = both.common - both.common_ipl
    print(f"\n{what}, same {len(both)} sheets: {both.common.mean():.3f} against {both.common_ipl.mean():.3f}, "
          f"difference {d.mean():+.3f} (95% interval {lo:+.3f} to {hi:+.3f}); better {(d > 0).sum()}, worse {(d < 0).sum()}, same {(d == 0).sum()}")
    print(d.groupby(both.season).mean().round(3).to_string())


def _work(args):
    matches, pools, facts, batting, grounds = args
    con = duckdb.connect(DB, read_only=True)
    con.execute("SET threads = 1")
    return [r for m in matches for r in evaluate(con, m, pools, facts, batting, grounds)]


def season_pools(matches: list[dict]) -> dict:
    pools: dict = {}
    for m in matches:
        for team, t in m["teams"].items():
            players = set(t["xi"]) | ({t["swap"][0]} if t["swap"] else set())
            pools.setdefault((m["season"], team), {}).update({p: m["ids"][p] for p in sorted(players)})
    return pools


def observed_pools(matches: list[dict]) -> dict:
    """Players previously seen for this team this season, never future appearances.

    This is a conservative availability proxy, not an injury or contract record.
    Debutants are absent until their second appearance.
    """
    pools, seen = {}, {}
    from itertools import groupby
    for _, day in groupby(sorted(matches, key=lambda x: (x["date"], x["match_id"])), key=lambda x: x["date"]):
        games = list(day)
        for m in games:
            for team in m["teams"]:
                pools[(m["match_id"], team)] = seen.get((m["season"], team), {}).copy()
        for m in games:
            for team, t in m["teams"].items():
                key = (m["season"], team)
                players = set(t["xi"]) | ({t["swap"][0]} if t["swap"] else set())
                seen.setdefault(key, {}).update({p: m["ids"][p] for p in players})
    return pools


def dated_pools(matches: list[dict], path: str, registry: dict[str, set[str]] | None = None) -> dict:
    """Load sourced match-day rosters, rejecting unverified identities and late evidence."""
    with open(path, encoding="utf-8") as f:
        rosters = json.load(f)
    if registry is None:
        registry = {}
        with open("data/people.csv", encoding="utf-8", newline="") as f:
            for person in csv.DictReader(f):
                registry.setdefault(person["identifier"], set()).update(
                    x for x in (person["name"], person["unique_name"]) if x)
        for m in matches:
            for name, person_id in m.get("ids", {}).items():
                registry.setdefault(person_id, set()).add(name)
    pools = {}
    for m in matches:
        for team in m["teams"]:
            try:
                entry = rosters[m["match_id"]][team]
            except KeyError as e:
                raise ValueError(f"Missing dated roster for {m['match_id']} / {team}") from e
            pool = {}
            if not isinstance(entry, dict) or not isinstance(entry.get("players"), dict) or len(entry["players"]) < 12:
                raise ValueError(f"Dated roster needs at least 12 sourced players for {m['match_id']} / {team}")
            for name, evidence in entry["players"].items():
                if not isinstance(evidence, dict):
                    raise ValueError(f"Missing player evidence for {name}")
                person_id, url, published = (evidence.get(k) for k in ("id", "url", "published"))
                if person_id not in registry or name not in registry[person_id]:
                    raise ValueError(f"Unknown Cricsheet name/ID for {name}: {person_id}")
                parsed = urlparse(url) if isinstance(url, str) else None
                if not parsed or parsed.scheme != "https" or not parsed.netloc:
                    raise ValueError(f"Missing HTTPS source for {name}")
                try:
                    source_date = date.fromisoformat(published)
                except (TypeError, ValueError) as e:
                    raise ValueError(f"Invalid publication date for {name}") from e
                if source_date >= date.fromisoformat(m["date"]):
                    raise ValueError(f"Source for {name} is not before match {m['match_id']}")
                pool[name] = person_id
            if len(set(pool.values())) != len(pool):
                raise ValueError(f"Duplicate Cricsheet identity for {m['match_id']} / {team}")
            pools[(m["match_id"], team)] = pool
    return pools


def chart(common: pd.Series, path: str) -> None:
    counts = [(k, int((common == k).sum())) for k in range(int(common.min()), 13)]
    w, h, left, base, top = 720, 340, 40, 280, 90
    step = (w - 2 * left) / len(counts)
    peak = max(n for _, n in counts)
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" role="img" '
           'font-family="system-ui, sans-serif" font-size="13" fill="#52514e">',
           f'<title>Players in common between the model and the actual team, {len(common)} team sheets</title>',
           f'<rect width="{w}" height="{h}" fill="#fcfcfb"/>',
           f'<text x="{left}" y="32" font-size="17" fill="#0b0b0b">The model and the team agree on '
           f'{common.mean():.1f} of 12 players on average</text>',
           f'<text x="{left}" y="54">Number of team sheets, by players in common (IPL 2025 and 2026, '
           f'{len(common)} team sheets)</text>']
    for i, (k, n) in enumerate(counts):
        x, bw = left + i * step + step * 0.2, step * 0.6
        bar = (base - top) * n / peak
        mid = x + bw / 2
        if n:
            r = min(4, bar)
            out.append(f'<path d="M{x:.1f} {base}v{-(bar - r):.1f}q0 {-r:.1f} {r:.1f} {-r:.1f}h{bw - 2 * r:.1f}'
                       f'q{r:.1f} 0 {r:.1f} {r:.1f}v{bar - r:.1f}z" fill="#2a78d6"/>')
        out.append(f'<text x="{mid:.1f}" y="{base - bar - 8:.1f}" text-anchor="middle" fill="#0b0b0b">{n}</text>')
        out.append(f'<text x="{mid:.1f}" y="{base + 20}" text-anchor="middle">{k}</text>')
    out += [f'<line x1="{left}" x2="{w - left}" y1="{base}" y2="{base}" stroke="#c3c2b7"/>',
            f'<text x="{w / 2}" y="{base + 44}" text-anchor="middle">Players in common (XI + Impact Player)</text>',
            "</svg>"]
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(out) + "\n")


def add_baselines(df: pd.DataFrame) -> pd.DataFrame:
    """Attach both baselines to the exact sheets on which the model is scored."""
    out = df.sort_values(["date", "match_id", "team"]).copy()
    previous = out.groupby(["season", "team"]).actual.shift()
    out["previous_common"] = [len(set(a) & set(b)) if isinstance(a, list) and isinstance(b, list) else float("nan")
                              for a, b in zip(out.actual, previous)]
    out["random_common"] = 144 / out.pool
    out.loc[out.common.isna(), ["previous_common", "random_common"]] = float("nan")
    return out.reset_index(drop=True)


def report(df: pd.DataFrame) -> None:
    print(f"{df.match_id.nunique()} matches, {len(df)} team sheets")
    print(df.status.value_counts().to_string(), "\n")
    ok = df[df.common.notna()].copy()
    if ok.empty:
        print("No scoreable team sheets; check roster coverage and solver constraints.")
        return
    print("Most overseas players in an actual team:", int(df.actual_overseas.max()))
    # Yardsticks: a random 12 from the same pool, and simply repeating the team's last 12.
    chance = ok.random_common.mean()
    print(f"All scoreable sheets ({len(ok)}): model {ok.common.mean():.2f}, "
          f"random 12 from the same pool {chance:.2f}")
    both = ok[ok.previous_common.notna()]
    if not both.empty:
        print(f"Same sheets with a previous lineup ({len(both)}): model {both.common.mean():.2f}, "
              f"random {both.random_common.mean():.2f}, previous twelve {both.previous_common.mean():.2f}")
    print(ok.groupby("season").common.agg(["mean", "size"]).round(2).to_string(), "\n")
    print(ok.groupby("team").common.mean().sort_values().round(2).to_string(), "\n")

    scored = df[df.status == "ok"].copy()
    scored["gap"] = scored.model_score - scored.actual_score
    print(f"Model score: ours {scored.model_score.mean():+.1f}, actual {scored.actual_score.mean():+.1f}, "
          f"median gap {scored.gap.median():.1f}, actual scored higher in {(scored.gap < -1e-6).sum()} of {len(scored)}")

    # Does the score mean anything? Did the actual team with the higher score win?
    for season, part in [("2025", scored[scored.season == "2025"]), ("2026", scored[scored.season == "2026"]),
                         ("both", scored)]:
        pair = part[part.won.notna()].groupby("match_id").filter(lambda g: len(g) == 2)
        best = pair.loc[pair.groupby("match_id").actual_score.idxmax()]
        n, p = len(best), best.won.astype(bool).mean()
        print(f"Higher-scoring actual team won, {season}: {p:.1%} of {n} (+/- {1.96 * (p * (1 - p) / n) ** .5:.1%})")

    only_model, only_team = Counter(), Counter()
    for r in ok.itertuples():
        for p in set(r.model) - set(r.actual):
            only_model[p, r.team] += 1
        for p in set(r.actual) - set(r.model):
            only_team[p, r.team] += 1
    print("\nPicked by the model, left out by the team:", only_model.most_common(8))
    print("Picked by the team, left out by the model:", only_team.most_common(8))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pool", choices=("season", "observed", "dated"), default="season")
    ap.add_argument("--rosters", help="dated roster JSON; required with --pool dated")
    ap.add_argument("--batting", choices=("ipl", "world"), default="ipl",
                    help="world: rate batting on all T20s (needs data/world.duckdb and the matching ipl run first)")
    ap.add_argument("--ground", action="store_true", help="move bowling ratings for the ground (needs the matching plain run first)")
    a = ap.parse_args()
    if a.ground and a.batting == "world":
        ap.error("test one change at a time")
    if a.pool == "dated" and not a.rosters:
        ap.error("--pool dated requires --rosters")
    con = duckdb.connect(DB, read_only=True)
    ids = [r[0] for r in con.execute(
        "SELECT match_id FROM matches WHERE list_contains(?, season) ORDER BY date", [list(SEASONS)]).fetchall()]
    con.close()
    matches = [read_match(os.path.join("data", "raw", f"{i}.json")) for i in ids]
    pools = (season_pools(matches) if a.pool == "season" else
             observed_pools(matches) if a.pool == "observed" else dated_pools(matches, a.rosters))
    with open(FACTS, encoding="utf-8") as f:
        facts = json.load(f)
    workers = min(6, max(1, (os.cpu_count() or 2) // 2))
    batting = world_batting(matches, pools) if a.batting == "world" else None
    grounds = ground_leans(matches) if a.ground else None
    jobs = [(matches[i::workers * 3], pools, facts, batting, grounds) for i in range(workers * 3)]
    with ProcessPoolExecutor(workers) as ex:
        df = pd.DataFrame([r for rows in ex.map(_work, jobs) for r in rows])
    df = add_baselines(df)
    base = "data/backtest.csv" if a.pool == "season" else f"data/backtest_{a.pool}.csv"
    out = base.replace(".csv", "_world.csv") if a.batting == "world" else base.replace(".csv", "_ground.csv") if a.ground else base
    df.to_csv(out, index=False)
    if out == "data/backtest.csv":
        chart(df.common.dropna().astype(int), "docs/backtest.svg")
    print(f"Pool: {a.pool}; wrote {out}")
    report(df)
    if a.batting == "world":
        compare(base, df, "All-T20 batting against IPL-only")
    if a.ground:
        compare(base, df, "With the ground against without")


if __name__ == "__main__":
    main()
