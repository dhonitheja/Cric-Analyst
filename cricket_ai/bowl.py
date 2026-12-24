"""Who should bowl the next over? A mid-match helper for the fielding captain.

    python -m cricket_ai.bowl configs/squads/ipl_2026/csk.json --batters "RG Sharma" "RD Rickelton" \
        --overs 6 --used "KK Ahmed=3" "MJ Henry=3" --last "MJ Henry" --score 65/0 --target 211

Plans every remaining over exactly (4-over cap, nobody bowls two in a row), so a strong
death bowler is saved when that is worth more. Bowlers are valued by their phase ratings.
The record against the two batters at the crease only nudges the next over, because past
meetings barely predict the next one (see docs/details.md). Only data before `as_of` is used.

It knows nothing about field settings, the pitch, dew, injuries or bowler type
(pace/spin): the ball-by-ball data does not hold them.
"""
from __future__ import annotations

import argparse
from dataclasses import dataclass, field

import duckdb
import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp

from .ingest import phase_of
from .ratings import RatingConfig, _cost_sql, player_ratings

KAPPA_PAIR = 800.0   # pseudo-balls; makes the matchup effect about the right size on IPL 2023-24
MIN_GAIN = 0.5       # runs; closer than this is a captain's call
INNINGS_OVERS = 20


@dataclass
class Choice:
    bowler: str
    value: float                 # runs saved versus average over all remaining overs
    plan: list[str]              # bowler of each remaining over, this one first
    pair: dict = field(default_factory=dict)   # batter -> (balls, runs, dismissals)


def pair_records(con: duckdb.DuckDBPyConnection, bowlers: list[str], batters: list[str], as_of: str,
                 cfg: RatingConfig = RatingConfig()) -> tuple[dict, dict]:
    """({(bowler, batter): shrunk edge in runs per ball}, {(bowler, batter): (balls, runs, outs)}).
    The edge is what the bowler did beyond what both players' ratings already explain."""
    r = player_ratings(con, sorted({*bowlers, *batters}), as_of, cfg).set_index("player")
    rows = con.execute(f"""
        WITH d AS (SELECT d.*, m.season FROM deliveries d JOIN matches m USING (match_id)
                   WHERE m.date < CAST($as_of AS DATE)),
        base AS (SELECT season, phase, sum(bowler_runs) / count(*) AS r, sum(bowler_wicket) / count(*) AS w
                 FROM d GROUP BY 1, 2)
        SELECT bowler, batter, phase, count(*), sum(b.r - bowler_runs + {_cost_sql(cfg)} * (bowler_wicket - b.w)),
               sum(faced_ball), sum(runs_batter), sum(bowler_wicket)
        FROM d JOIN base b USING (season, phase)
        WHERE list_contains($bowlers, bowler) AND list_contains($batters, batter) GROUP BY 1, 2, 3""",
        {"as_of": as_of, "bowlers": list(bowlers), "batters": list(batters)}).fetchall()
    total, record = {}, {}
    for bo, ba, ph, n, v, balls, runs, outs in rows:
        s, k = total.get((bo, ba), (0.0, 0))
        total[bo, ba] = (s + v - n * (r.at[bo, f"bowl_{ph}"] - r.at[ba, f"bat_{ph}"]), k + n)
        a = record.get((bo, ba), (0, 0, 0))
        record[bo, ba] = (a[0] + int(balls), a[1] + int(runs), a[2] + int(outs))
    return {k: s / (n + KAPPA_PAIR) for k, (s, n) in total.items()}, record


def best_plan(values: np.ndarray, left: list[int], barred: int | None,
              first: int | None = None) -> tuple[float, list[int]] | None:
    """Best legal bowler for each remaining over. values[over, bowler] is runs saved, left[b] the
    overs b still has, barred bowled the last over, first (optional) must bowl next."""
    T, B = values.shape
    rows, ub = [], []
    for b in range(B):
        row = np.zeros((T, B)); row[:, b] = 1
        rows.append(row.ravel()); ub.append(left[b])
        for t in range(T - 1):
            row = np.zeros((T, B)); row[t:t + 2, b] = 1
            rows.append(row.ravel()); ub.append(1)
    one = np.zeros((T, T * B))
    for t in range(T):
        one[t, t * B:(t + 1) * B] = 1
    lo, hi = np.zeros((T, B)), np.ones((T, B))
    if barred is not None:
        hi[0, barred] = 0
    if first is not None:
        if hi[0, first] == 0:
            return None
        lo[0, first] = 1
    res = milp(-values.ravel(), integrality=np.ones(T * B), bounds=Bounds(lo.ravel(), hi.ravel()),
               constraints=[LinearConstraint(np.array(rows), -np.inf, ub), LinearConstraint(one, 1, 1)])
    if res.status != 0 or res.x is None:
        return None
    return float(-res.fun), [int(b) for b in res.x.reshape(T, B).argmax(axis=1)]


def next_over(ratings, pairs: dict, bowlers: list[str], batters: list[str], overs_done: int,
              used: dict[str, int], last: str | None, max_overs: int = 4,
              cfg: RatingConfig = RatingConfig()) -> list[Choice]:
    """Every legal choice for the next over, best first. `ratings` is indexed by player."""
    phases = [phase_of(o) for o in range(overs_done, INNINGS_OVERS)]
    values = np.array([[ratings.at[b, f"bowl_{ph}"] for b in bowlers] for ph in phases]) * cfg.deliveries_per_over
    # ponytail: matchup counts for the next over only; later batters are unknown
    values[0] += [cfg.deliveries_per_over * sum(pairs.get((b, x), 0.0) for x in batters) / len(batters)
                  for b in bowlers]
    left = [max_overs - used.get(b, 0) for b in bowlers]
    barred = bowlers.index(last) if last in bowlers else None
    out = []
    for i, b in enumerate(bowlers):
        found = best_plan(values, left, barred, i) if left[i] > 0 else None
        if found:
            out.append(Choice(b, found[0], [bowlers[j] for j in found[1]]))
    return sorted(out, key=lambda c: -c.value)


def phase_record(con, bowlers: list[str], phase: str, as_of: str) -> dict:
    """{bowler: (balls, economy)} in this phase, whole IPL career."""
    return {b: (int(n), float(e)) for b, n, e in con.execute("""
        SELECT bowler, sum(legal_ball), 6 * sum(bowler_runs) / sum(legal_ball)
        FROM deliveries JOIN matches m USING (match_id)
        WHERE m.date < CAST(? AS DATE) AND phase = ? AND list_contains(?, bowler)
        GROUP BY 1 HAVING sum(legal_ball) > 0""", [as_of, phase, list(bowlers)]).fetchall()}


def similar_chases(con, overs_done: int, wickets: int, needed: int, as_of: str,
                   since: str = RatingConfig().exposure_since) -> tuple[int, int]:
    """(chases, won): same overs gone, wickets within 1, runs needed within 10."""
    n, won = con.execute("""
        WITH t AS (SELECT match_id, sum(runs_total) + 1 AS target FROM deliveries WHERE innings = 1 GROUP BY 1),
        c AS (
            SELECT d.match_id, any_value(t.target) - coalesce(sum(runs_total) FILTER ("over" < $o), 0) AS need,
                   count(*) FILTER ("over" < $o AND wicket_kind IS NOT NULL
                                    AND wicket_kind NOT IN ('retired hurt', 'retired not out')) AS wkts,
                   any_value(m.winner) = any_value(d.batting_team) AS won, max("over") AS last_over
            FROM deliveries d JOIN matches m USING (match_id) JOIN t USING (match_id)
            WHERE innings = 2 AND overs_limit = 20 AND m.winner IS NOT NULL
              AND m.date >= CAST($since AS DATE) AND m.date < CAST($as_of AS DATE)
            GROUP BY d.match_id)
        SELECT count(*), coalesce(sum(won::INT), 0) FROM c
        WHERE last_over >= $o AND abs(need - $need) <= 10 AND abs(wkts - $w) <= 1""",
        {"o": overs_done, "w": wickets, "need": needed, "since": since, "as_of": as_of}).fetchone()
    return int(n), int(won)


def format_choices(choices: list[Choice], names: dict[str, str], batters: list[str], overs_done: int,
                   records: dict, pairs: dict, top: int = 3) -> str:
    n = lambda p: names.get(p, p)
    phase = {"PP": "powerplay", "MID": "middle overs", "DEATH": "last five overs"}[phase_of(overs_done)]
    best = choices[0]
    lines = [f"Over {overs_done + 1}, next bowler:"]
    for i, c in enumerate(choices[:top]):
        gap = best.value - c.value
        tag = "best" if not i else "about equal, captain's call" if gap < MIN_GAIN else f"costs about {gap:.1f} runs"
        balls, econ = records.get(c.bowler, (0, 0.0))
        seen = f"{balls} balls in {phase}, {econ:.1f} an over" if balls else f"never bowled in {phase} in the IPL"
        lines.append(f"  {i + 1}. {n(c.bowler)} ({tag}): {seen}")
        for x in batters:
            b, r, w = pairs.get((c.bowler, x), (0, 0, 0))
            lines.append(f"       v {n(x)}: " + (f"{r} runs off {b} balls, out {w}" if b else "never met in the IPL"))
    lines.append("Rest of the innings: " + ", ".join(
        f"{overs_done + 1 + k} {n(b)}" for k, b in enumerate(best.plan)))
    return "\n".join(lines)


def main() -> None:
    from .pick import load_rules, load_squad, rate_squad
    from .solver import solve

    ap = argparse.ArgumentParser()
    ap.add_argument("squad", help="squad file of the fielding team")
    ap.add_argument("--batters", nargs=2, required=True, help="the two at the crease (Cricsheet names)")
    ap.add_argument("--overs", type=int, required=True, help="complete overs bowled so far")
    ap.add_argument("--used", nargs="*", default=[], metavar="NAME=OVERS", help="overs bowled by each bowler")
    ap.add_argument("--last", help="who bowled the last over")
    ap.add_argument("--bowlers", nargs="*", help="who can bowl today (default: the model's team)")
    ap.add_argument("--score", default="0/0", help="runs/wickets")
    ap.add_argument("--target", type=int, help="runs needed to win, if the other team is chasing")
    ap.add_argument("--db", default="data/ipl.duckdb")
    ap.add_argument("--as-of", default="2027-03-01")
    a = ap.parse_args()

    try:
        used = {k: int(v) for k, v in (u.rsplit("=", 1) for u in a.used)}
        runs, wickets = map(int, a.score.split("/"))
    except ValueError:
        ap.error("use --used \"NAME=OVERS\" and --score RUNS/WICKETS")
    rules = load_rules()
    if not 0 <= a.overs < INNINGS_OVERS:
        ap.error("--overs must be 0 to 19")
    if sum(used.values()) != a.overs or any(not 0 < v <= rules.max_overs_per_bowler for v in used.values()):
        ap.error(f"--used must add up to {a.overs} overs, 1 to {rules.max_overs_per_bowler} each")
    if a.overs and a.last not in used:
        ap.error("--last must name one of the --used bowlers")

    cfg, squad = load_squad(a.squad)
    con = duckdb.connect(a.db, read_only=True)
    rated, exposure = rate_squad(con, squad, a.as_of)
    names = dict(zip(rated["player"], rated["display_name"]))
    bowlers = a.bowlers
    if not bowlers:
        s = solve(rated, exposure, "BAT_FIRST" if a.target else "BOWL_FIRST", rules)[0]
        side = set(s.xi) | ({s.impact_player} - {s.replaced} if a.target else set())
        side -= {s.replaced} if a.target else set()
        bowlers = rated[rated.player.isin(side) & rated.can_bowl].player.tolist()
    bowlers = list(dict.fromkeys([*bowlers, *used]))
    if unknown := [b for b in bowlers if b not in names]:
        ap.error(f"not in this squad file: {', '.join(unknown)}")
    known = {r[0] for r in con.execute("SELECT DISTINCT player FROM match_players").fetchall()}
    if unknown := [b for b in a.batters if b not in known]:
        ap.error(f"no IPL record under this name: {', '.join(unknown)}")

    edge, pairs = pair_records(con, bowlers, a.batters, a.as_of)
    choices = next_over(rated.set_index("player"), edge, bowlers, a.batters, a.overs, used, a.last,
                        rules.max_overs_per_bowler)
    if not choices:
        raise SystemExit("No legal way to bowl the remaining overs with these bowlers.")
    if a.target:
        need, left = a.target - runs, INNINGS_OVERS - a.overs
        if need <= 0:
            ap.error("the target is already reached")
        n, won = similar_chases(con, a.overs, wickets, need, a.as_of)
        print(f"{need} needed off {left * 6} balls ({need / left:.1f} an over), {wickets} down.")
        print(f"Chasing teams in a similar spot since {RatingConfig().exposure_since[:4]} won {won} of {n}"
              + (" (too few to lean on)." if n < 20 else "."))
    print(format_choices(choices, names, a.batters, a.overs, phase_record(con, bowlers, phase_of(a.overs), a.as_of), pairs))


if __name__ == "__main__":
    main()
