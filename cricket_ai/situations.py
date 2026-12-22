"""Who should bat next if the innings does not go to plan?

The team sheet's batting order is the starting plan. For a given match situation this
module compares every choice of next batter by the expected runs in the rest of the
innings, worked out ball by ball from each player's scoring and dismissal rates. The
rest of the order keeps its sequence behind the promoted player.

Only data before `as_of` is used. It maximises expected runs, so it knows nothing about
a chase target, the pitch, left-right pairs or the bowlers still to come.
"""
from __future__ import annotations

from dataclasses import dataclass

import duckdb
import numpy as np
import pandas as pd

from .ratings import PHASES, RatingConfig, player_ratings

BALLS = 120


@dataclass(frozen=True)
class Situation:
    title: str
    overs_done: int
    wickets: int


SITUATIONS = (
    Situation("Early wickets fall", 5, 3),
    Situation("Middle overs, runs needed", 11, 3),
    Situation("Last overs", 17, 5),
)
MIN_GAIN = 1.0      # runs; a smaller edge is not worth changing the order for
THIN_BALLS = 60.0   # recency-weighted balls faced; below this a player's rates are mostly prior


@dataclass
class Option:
    situation: Situation
    usual: str           # next in the planned order
    best: str            # best next batter; equal to `usual` when the order should stay
    gain: float          # expected extra runs from sending `best` instead of `usual`
    balls: float         # recency-weighted balls behind the rates of `best`
    times_promoted: int  # past innings where `best` batted 2+ places above their usual position
    promoted_runs: int
    promoted_balls: int
    closest: str         # best choice other than `best`, and the expected runs it gives up
    closest_cost: float


def batting_rates(con: duckdb.DuckDBPyConnection, players: list[str], as_of: str,
                  cfg: RatingConfig = RatingConfig()) -> tuple[dict, float]:
    """{player: {"r": runs per ball by phase, "q": dismissals per ball by phase, "n": balls}}
    and average extras per legal ball. Each player also carries "usual", their usual batting
    position. Rates are shrunk toward what batters in the same part of the order do (1-3, 4-7
    or 8-11); a player with no known position counts as 8-11."""
    usual = player_ratings(con, list(players), as_of, cfg).set_index("player").usual_pos.fillna(11)
    group = lambda pos: "top" if pos < 4 else "middle" if pos < 8 else "tail"
    df = con.execute("""
        WITH d AS (
            SELECT d.*, m.season,
                   pow(0.5, date_diff('day', m.date, CAST($as_of AS DATE)) / $hl) AS w
            FROM deliveries d JOIN matches m USING (match_id) WHERE m.date < CAST($as_of AS DATE)
        ), base AS (
            SELECT season, phase, sum(runs_batter) / sum(faced_ball) AS mr,
                   sum(batter_out) / sum(faced_ball) AS mq FROM d GROUP BY 1, 2
        ), x AS (
            SELECT d.batter, d.phase, d.batter_pos, d.w * d.faced_ball AS n,
                   d.w * (d.runs_batter - b.mr * d.faced_ball) AS dr,
                   d.w * (d.batter_out - b.mq * d.faced_ball) AS dq,
                   d.w * d.runs_batter AS r, d.w * d.batter_out AS q
            FROM d JOIN base b USING (season, phase)
        )
        SELECT 'all' AS kind, NULL AS player, phase, sum(n) AS n, sum(r) AS a, sum(q) AS b FROM x GROUP BY phase
        UNION ALL
        SELECT CASE WHEN batter_pos < 4 THEN 'top' WHEN batter_pos < 8 THEN 'middle' ELSE 'tail' END AS g,
               NULL, phase, sum(n), sum(dr), sum(dq) FROM x GROUP BY g, phase
        UNION ALL
        SELECT 'player', batter, phase, sum(n), sum(dr), sum(dq) FROM x
        WHERE list_contains($players, batter) GROUP BY batter, phase""",
        {"as_of": as_of, "hl": cfg.half_life_days, "players": list(players)}).df()
    extras = con.execute("""
        SELECT sum(runs_extras) / sum(legal_ball) FROM deliveries JOIN matches m USING (match_id)
        WHERE m.date < CAST(? AS DATE)""", [as_of]).fetchone()[0]
    rows = {(k, p if isinstance(p, str) else None, ph): (n, a, b)
            for k, p, ph, n, a, b in df.itertuples(index=False)}
    out = {}
    for p in players:
        r, q, total = [], [], 0.0
        for ph in PHASES:
            n_all, runs, outs = rows["all", None, ph]
            n_grp, grp_r, grp_q = rows.get((group(usual[p]), None, ph), (0.0, 0.0, 0.0))
            prior_r, prior_q = (grp_r / n_grp, grp_q / n_grp) if n_grp else (0.0, 0.0)
            n, dr, dq = rows.get(("player", p, ph), (0.0, 0.0, 0.0))
            r.append(max(0.0, runs / n_all + (dr + cfg.kappa_bat * prior_r) / (n + cfg.kappa_bat)))
            q.append(min(0.5, max(0.005, outs / n_all + (dq + cfg.kappa_bat * prior_q) / (n + cfg.kappa_bat))))
            total += n
        out[p] = {"r": r, "q": q, "n": total, "usual": float(usual[p])}
    return out, float(extras)


def expected_runs(order: list[dict], balls_bowled: int, extras: float) -> float:
    """Expected runs from here to the end. order[0] and order[1] are at the crease and the
    others follow in sequence; the innings ends when nobody is left. Each ball is equally
    likely to be faced by either batter."""
    n = len(order)
    if n < 2:
        return 0.0
    r = np.array([o["r"] for o in order]) / 2
    q = np.array([o["q"] for o in order]) / 2
    v = np.zeros((n, n + 1))   # v[a, b]: a and b batting (a < b), b + 1 next; column n = all out
    nxt = np.minimum(np.arange(n) + 1, n)
    for ball in range(BALLS - 1, balls_bowled - 1, -1):
        ph = 0 if ball < 36 else 1 if ball < 90 else 2
        rp, qp = r[:, ph], q[:, ph]
        a_out = v[np.arange(n), nxt]          # a dismissed: b stays with b + 1
        b_out = v[:, nxt]                     # b dismissed: a stays with b + 1
        new = np.zeros_like(v)
        new[:, :n] = (extras + rp[:, None] + rp[None, :]
                      + (1 - qp[:, None] - qp[None, :]) * v[:, :n]
                      + qp[:, None] * a_out[None, :] + qp[None, :] * b_out)
        v = new
    return float(v[0, 1])


def next_batter_values(partner: str, waiting: list[str], rates: dict, extras: float,
                       balls_bowled: int, wickets: int) -> dict[str, float]:
    """Expected runs from here for each choice of next batter. `waiting` is in planned order."""
    slots = 10 - wickets                      # how many more batters can come in
    out = {}
    for p in waiting:
        order = [partner, p] + [w for w in waiting if w != p]
        out[p] = expected_runs([rates[x] for x in order[:slots + 1]], balls_bowled, extras)
    return out


def promotions(con: duckdb.DuckDBPyConnection, players: list[str], as_of: str) -> dict:
    """{player: (innings, runs, balls)} batted 2+ places above the median of their previous
    25 innings (at least 5 needed)."""
    return {p: (int(k), int(r), int(b)) for p, k, r, b in con.execute("""
        WITH i AS (
            SELECT batter AS player, m.date, match_id, innings, min(batter_pos) AS pos,
                   sum(runs_batter) AS runs, sum(faced_ball) AS balls
            FROM deliveries JOIN matches m USING (match_id)
            WHERE m.date < CAST($as_of AS DATE) AND list_contains($players, batter) GROUP BY ALL
        ), u AS (
            SELECT *, median(pos) OVER w AS usual, count(*) OVER w AS k FROM i
            WINDOW w AS (PARTITION BY player ORDER BY date, match_id, innings
                         ROWS BETWEEN 25 PRECEDING AND 1 PRECEDING)
        )
        SELECT player, count(*), sum(runs), sum(balls) FROM u
        WHERE k >= 5 AND usual - pos >= 2 GROUP BY player""",
        {"as_of": as_of, "players": list(players)}).fetchall()}


def batting_options(con: duckdb.DuckDBPyConnection, batting_order: list[str], as_of: str,
                    rates: tuple[dict, float] | None = None) -> list[Option]:
    """Assumes the planned order was followed so far and the latest batter in is still there.
    rates: batting_rates of at least these players, if already worked out."""
    rates, extras = rates or batting_rates(con, batting_order, as_of)
    past = promotions(con, batting_order, as_of)
    options = []
    for s in SITUATIONS:
        partner, waiting = batting_order[s.wickets], batting_order[s.wickets + 1:]
        values = next_batter_values(partner, waiting, rates, extras, s.overs_done * 6, s.wickets)
        usual, best = waiting[0], max(waiting, key=values.get)
        gain = values[best] - values[usual]
        if gain < MIN_GAIN:
            best, gain = usual, 0.0
        k, runs, balls = past.get(best, (0, 0, 0))
        closest = max((p for p in waiting if p != best), key=values.get)
        options.append(Option(s, usual, best, gain, rates[best]["n"], k, runs, balls,
                              closest, values[best] - values[closest]))
    return options


def format_options(options: list[Option], names: dict[str, str]) -> str:
    n = lambda p: names.get(p, p)
    lines = ["If the innings does not go to plan (next batter in):"]
    for o in options:
        s = o.situation
        head = f"  {s.title} ({s.wickets} down after {s.overs_done} overs): "
        if o.best == o.usual:
            edge = (f"costs about {o.closest_cost:.1f} runs" if o.closest_cost >= MIN_GAIN
                    else "makes no real difference")
            lines.append(head + f"keep the order, {n(o.usual)} (sending {n(o.closest)} instead {edge})")
            continue
        seen = (f"moved up {o.times_promoted} times before, {o.promoted_runs} runs off {o.promoted_balls} balls"
                if o.times_promoted else "never moved up before in the IPL")
        thin = "; little batting data, treat with care" if o.balls < THIN_BALLS else ""
        lines.append(head + f"send {n(o.best)} ahead of {n(o.usual)}, {o.gain:+.1f} expected runs ({seen}{thin})")
    return "\n".join(lines)
