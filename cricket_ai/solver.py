"""Exact Playing XI + Impact Player selection as a Mixed-Integer Linear Program.

The solver jointly chooses:
  x[i]   player i starts in the XI
  y[i]   player i is the Impact Player
  z[i]   starter i is replaced by the Impact Player
  b[i,k] player i bats at slot k (1..11)
  o[i,p] overs bowled by player i in phase p (PP=6, MID=9, DEATH=5)

Objective: maximise expected runs above average from batting (slot exposure x
phase rating) + bowling (overs x phase rating). Every IPL rule is a hard
constraint, so the answer can never break the rules.

Scenarios:
  BAT_FIRST  - XI bats; the Impact Player usually comes in to bowl.
               batters: x;  bowlers/fielders: x + y - z
  BOWL_FIRST - XI bowls; the Impact Player usually comes in to bat.
               bowlers/fielders: x;  batters: x + y - z
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
import pandas as pd
from scipy.optimize import Bounds, LinearConstraint, milp

PHASES = ("PP", "MID", "DEATH")
PHASE_OVERS = {"PP": 6, "MID": 9, "DEATH": 5}


@dataclass
class Rules:
    xi_size: int = 11
    max_overseas: int = 4          # across XI + Impact Player
    max_overs_per_bowler: int = 4
    min_wicketkeepers: int = 1
    min_bowling_options: int = 6   # capable bowlers in the fielding side
    impact_player: bool = True
    must_bat_by: int | None = 7    # anyone who does not bowl bats this high or higher; None: no such rule
    min_impact_overs: int = 2      # batting first, the Impact Player only bowls: at least this many overs
    familiarity_penalty: float = 1.0  # runs per slot away from usual position
    deliveries_per_over: float = 6.3


@dataclass
class Selection:
    scenario: str
    objective: float
    xi: list[str]
    impact_player: str | None
    replaced: str | None
    batting_order: list[str]
    overs: dict[str, dict[str, int]] = field(default_factory=dict)  # player -> phase -> overs
    batting_value: float = 0.0
    bowling_value: float = 0.0


def solve(squad: pd.DataFrame, exposure: pd.DataFrame, scenario: str = "BAT_FIRST",
          rules: Rules = Rules(), top_k: int = 1, locked_in: list[str] | None = None,
          locked_out: list[str] | None = None,
          fixed_swap: tuple[str, str] | None = None,
          included: list[str] | None = None) -> list[Selection]:
    """fixed_swap=(impact player, replaced starter) scores a given substitution
    instead of choosing one. With a 12-player squad this fixes the whole team.
    included: players who must be in the twelve, as starter or Impact Player.

    squad needs columns: player, overseas, wicketkeeper, captain, can_bowl,
    usual_pos, bat_PP/MID/DEATH, bowl_PP/MID/DEATH. Optional: can_death, who may bowl
    the last five overs (everyone if missing)."""
    if scenario not in ("BAT_FIRST", "BOWL_FIRST"):
        raise ValueError(scenario)
    sq = squad.reset_index(drop=True)
    n, K = len(sq), rules.xi_size
    if n < K + (1 if rules.impact_player else 0):
        raise ValueError(f"Need at least {K + 1} available players, got {n}")

    # ---- variable layout ----
    ix = lambda i: i
    iy = lambda i: n + i
    iz = lambda i: 2 * n + i
    ib = lambda i, k: 3 * n + i * K + k
    o0 = 3 * n + n * K
    io = lambda i, p: o0 + i * 3 + p
    nv = o0 + 3 * n

    # ---- objective (milp minimises, so negate) ----
    c = np.zeros(nv)
    for i, r in sq.iterrows():
        for k in range(K):
            v = sum(exposure.loc[k + 1, ph] * r[f"bat_{ph}"] for ph in PHASES)
            if pd.notna(r.get("usual_pos")):
                v -= rules.familiarity_penalty * abs((k + 1) - r["usual_pos"])
            c[ib(i, k)] = -v
        for p, ph in enumerate(PHASES):
            c[io(i, p)] = -rules.deliveries_per_over * r[f"bowl_{ph}"]

    A, lo, hi = [], [], []

    def add(coefs: dict[int, float], lb: float, ub: float) -> None:
        row = np.zeros(nv)
        for j, v in coefs.items():
            row[j] += v
        A.append(row); lo.append(lb); hi.append(ub)

    INF = np.inf
    # XI, Impact, replaced
    add({ix(i): 1 for i in range(n)}, K, K)
    nimp = 1 if rules.impact_player else 0
    add({iy(i): 1 for i in range(n)}, nimp, nimp)
    add({iz(i): 1 for i in range(n)}, nimp, nimp)
    for i in range(n):
        add({ix(i): 1, iy(i): 1}, 0, 1)        # starter and Impact are different people
        add({iz(i): 1, ix(i): -1}, -INF, 0)    # only a starter can be replaced
    # overseas cap across XI + Impact (an overseas Impact only if <=3 overseas start)
    add({**{ix(i): 1 for i in range(n) if sq.loc[i, "overseas"]},
         **{iy(i): 1 for i in range(n) if sq.loc[i, "overseas"]}}, -INF, rules.max_overseas)

    # who bats / who fields in this scenario
    def bat_terms(i):
        return {ix(i): 1} if scenario == "BAT_FIRST" else {ix(i): 1, iy(i): 1, iz(i): -1}

    def field_terms(i):
        return {ix(i): 1, iy(i): 1, iz(i): -1} if scenario == "BAT_FIRST" else {ix(i): 1}

    # batting order: each slot filled once, only by an eligible batter
    for k in range(K):
        add({ib(i, k): 1 for i in range(n)}, 1, 1)
    for i in range(n):
        add({**{ib(i, k): 1 for k in range(K)}, **{j: -v for j, v in bat_terms(i).items()}}, -INF, 0)

    # bowling: 20 overs split by phase, max 4 per bowler, only capable fielders bowl
    for p, ph in enumerate(PHASES):
        add({io(i, p): 1 for i in range(n)}, PHASE_OVERS[ph], PHASE_OVERS[ph])
    for i in range(n):
        cap = rules.max_overs_per_bowler if sq.loc[i, "can_bowl"] else 0
        add({**{io(i, p): 1 for p in range(3)},
             **{j: -cap * v for j, v in field_terms(i).items()}}, -INF, 0)
    # no passengers: everyone in the twelve bowls at least one over or bats in the top seven
    if rules.must_bat_by is not None:
        for i in range(n):
            add({ix(i): 1, iy(i): 1, **{ib(i, k): -1 for k in range(rules.must_bat_by)},
                 **{io(i, p): -1 for p in range(3)}}, -INF, 0)
    # batting first, the Impact Player comes on only to bowl, so one over is not worth the swap
    if scenario == "BAT_FIRST":
        for i in range(n):
            add({iy(i): rules.min_impact_overs, **{io(i, p): -1 for p in range(3)}}, -INF, 0)
    # depth: enough bowling options in the fielding side
    add({j: v for i in range(n) if sq.loc[i, "can_bowl"] for j, v in field_terms(i).items()},
        rules.min_bowling_options, INF)
    # wicketkeeper in the fielding side
    wk = {}
    for i in range(n):
        if sq.loc[i, "wicketkeeper"]:
            for j, v in field_terms(i).items():
                wk[j] = wk.get(j, 0) + v
    add(wk, rules.min_wicketkeepers, INF)

    # locks
    lock_in = set(locked_in or []) | set(sq.loc[sq["captain"].astype(bool), "player"])
    for i in range(n):
        name = sq.loc[i, "player"]
        if name in lock_in:
            add({ix(i): 1, iz(i): -1}, 1, 1)   # starts and is not substituted out
        if name in set(included or []):
            add({ix(i): 1, iy(i): 1}, 1, 1)
        if name in set(locked_out or []):
            add({ix(i): 1, iy(i): 1}, 0, 0)
        if fixed_swap and name == fixed_swap[0]:
            add({iy(i): 1}, 1, 1)
        if fixed_swap and name == fixed_swap[1]:
            add({iz(i): 1}, 1, 1)

    integrality = np.ones(nv)
    lb = np.zeros(nv)
    ub = np.ones(nv)
    # Nobody bowls two overs in a row, so a bowler gets at most every other over of a
    # phase: 3 of 6 in the powerplay, 3 of 5 at the death. Any plan within these caps
    # can be put in a legal over-by-over order.
    for p, ph in enumerate(PHASES):
        ub[o0 + p::3] = min(rules.max_overs_per_bowler, (PHASE_OVERS[ph] + 1) // 2)
    if "can_death" in sq:
        ub[o0 + PHASES.index("DEATH")::3][~sq["can_death"].to_numpy(dtype=bool)] = 0

    results: list[Selection] = []
    for _ in range(top_k):
        res = milp(c, constraints=LinearConstraint(np.array(A), lo, hi),
                   integrality=integrality, bounds=Bounds(lb, ub),
                   options={"time_limit": 30})
        if res.status != 0 or res.x is None:
            break
        xv = np.round(res.x).astype(int)
        sel = _decode(sq, xv, n, K, ix, iy, iz, ib, io, c, scenario)
        results.append(sel)
        # no-good cut: next solution must differ in XI or Impact Player
        chosen = [ix(i) for i in range(n) if xv[ix(i)]] + [iy(i) for i in range(n) if xv[iy(i)]]
        add({j: 1 for j in chosen}, -INF, len(chosen) - 1)
    return results


def _decode(sq, xv, n, K, ix, iy, iz, ib, io, c, scenario) -> Selection:
    names = sq["player"].tolist()
    xi = [names[i] for i in range(n) if xv[ix(i)]]
    imp = next((names[i] for i in range(n) if xv[iy(i)]), None)
    rep = next((names[i] for i in range(n) if xv[iz(i)]), None)
    order = [next(names[i] for i in range(n) if xv[ib(i, k)]) for k in range(K)]
    overs = {}
    for i in range(n):
        o = {ph: int(xv[io(i, p)]) for p, ph in enumerate(PHASES)}
        if sum(o.values()):
            overs[names[i]] = o
    bat_val = -sum(c[ib(i, k)] * xv[ib(i, k)] for i in range(n) for k in range(K))
    bowl_val = -sum(c[io(i, p)] * xv[io(i, p)] for i in range(n) for p in range(3))
    return Selection(scenario, float(bat_val + bowl_val), xi, imp, rep, order, overs,
                     float(bat_val), float(bowl_val))
