"""Hard invariants: whatever the ratings, the solver must never break an IPL rule.

Runs on synthetic squads (no database needed), across many random seeds.
"""
import numpy as np
import pandas as pd
import pytest

from cricket_ai.solver import PHASE_OVERS, PHASES, Rules, solve

RULES = Rules()


def exposure() -> pd.DataFrame:
    # roughly the shape seen in real IPL data: top order faces most balls
    pp = [13, 12, 7, 3, 1, 0.3, 0.1, 0, 0, 0, 0]
    mid = [6, 8, 10, 11, 8, 5, 3, 1, 0.5, 0.2, 0]
    death = [0.7, 1, 2, 3, 4.4, 4.6, 4, 3, 1.7, 0.9, 0.4]
    return pd.DataFrame({"PP": pp, "MID": mid, "DEATH": death}, index=range(1, 12))


def random_squad(seed: int, n: int = 22, n_overseas: int = 8) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    rows = []
    for i in range(n):
        can_bowl = i >= 9 or rng.random() < 0.2
        rows.append({
            "player": f"P{i:02d}",
            "overseas": i < n_overseas,
            "wicketkeeper": i in (1, 5),
            "captain": i == 3,
            "can_bowl": bool(can_bowl),
            "usual_pos": float(rng.integers(1, 12)) if rng.random() < 0.8 else np.nan,
            **{f"bat_{p}": rng.normal(-0.1, 0.15) for p in PHASES},
            **{f"bowl_{p}": rng.normal(-0.05, 0.1) for p in PHASES},
        })
    return pd.DataFrame(rows)


def batters(sel, sq):
    if sel.scenario == "BAT_FIRST":
        return set(sel.xi)
    return (set(sel.xi) - {sel.replaced}) | {sel.impact_player}


def fielders(sel, sq):
    if sel.scenario == "BAT_FIRST":
        return (set(sel.xi) - {sel.replaced}) | {sel.impact_player}
    return set(sel.xi)


def legal_order(overs):
    """Over-by-over bowlers for a phase plan with nobody bowling twice in a row, or None."""
    phase = [ph for ph in PHASES for _ in range(PHASE_OVERS[ph])]
    left = {(p, ph): n for p, o in overs.items() for ph, n in o.items()}
    order, dead = [], set()

    def fill():
        if len(order) == len(phase):
            return True
        last = order[-1] if order else None
        state = (last, tuple(left.values()))
        if state in dead:
            return False
        ph = phase[len(order)]
        for p in sorted(overs, key=lambda q: -left[q, ph]):
            if p != last and left[p, ph]:
                left[p, ph] -= 1
                order.append(p)
                if fill():
                    return True
                order.pop()
                left[p, ph] += 1
        dead.add(state)
        return False

    return order if fill() else None


def check(sel, sq):
    info = sq.set_index("player")
    # 11 starters, 1 distinct Impact Player who replaces a starter
    assert len(sel.xi) == 11 and len(set(sel.xi)) == 11
    assert sel.impact_player not in sel.xi
    assert sel.replaced in sel.xi
    # overseas: max 4 across XI + Impact (so an overseas Impact only if <=3 overseas start)
    os_count = sum(info.loc[p, "overseas"] for p in sel.xi + [sel.impact_player])
    assert os_count <= RULES.max_overseas
    # batting order: 11 different players, all allowed to bat in this scenario
    assert len(sel.batting_order) == 11 and len(set(sel.batting_order)) == 11
    assert set(sel.batting_order) == batters(sel, sq)
    # bowling: 20 overs, 6/9/5 by phase, <=4 each, only capable fielders bowl
    assert sum(sum(o.values()) for o in sel.overs.values()) == 20
    for ph in PHASES:
        assert sum(o[ph] for o in sel.overs.values()) == PHASE_OVERS[ph]
    for p, o in sel.overs.items():
        assert sum(o.values()) <= RULES.max_overs_per_bowler
        assert info.loc[p, "can_bowl"]
        assert p in fielders(sel, sq)
    order = legal_order(sel.overs)
    assert order, "plan needs back-to-back overs"
    assert all(a != b for a, b in zip(order, order[1:]))
    # depth and wicketkeeper in the fielding side
    f = fielders(sel, sq)
    assert sum(info.loc[p, "can_bowl"] for p in f) >= RULES.min_bowling_options
    assert any(info.loc[p, "wicketkeeper"] for p in f)
    # no passengers: whoever does not bowl bats in the top seven
    assert all(p in sel.overs or p in sel.batting_order[:RULES.must_bat_by] for p in {*sel.xi, sel.impact_player})
    # batting first, the Impact Player comes on to bowl at least two overs
    if sel.scenario == "BAT_FIRST":
        assert sum(sel.overs[sel.impact_player].values()) >= 2
    # only bowlers trusted at the death bowl there
    if "can_death" in info:
        assert all(info.loc[p, "can_death"] for p, o in sel.overs.items() if o["DEATH"])
    # captain starts and stays on
    cap = info.index[info["captain"]][0]
    assert cap in sel.xi and sel.replaced != cap


@pytest.mark.parametrize("seed", range(40))
@pytest.mark.parametrize("scenario", ["BAT_FIRST", "BOWL_FIRST"])
def test_invariants_random_squads(seed, scenario):
    sq = random_squad(seed)
    sels = solve(sq, exposure(), scenario, RULES, top_k=3)
    assert sels, "solver found no lineup"
    for s in sels:
        check(s, sq)
    # alternatives must be different selections and no better than the best
    keys = {(tuple(sorted(s.xi)), s.impact_player) for s in sels}
    assert len(keys) == len(sels)
    assert all(s.objective <= sels[0].objective + 1e-6 for s in sels)


def test_overseas_cap_holds_when_overseas_players_are_the_best():
    sq = random_squad(7)
    for p in PHASES:  # make every overseas player far better than everyone else
        sq.loc[sq.overseas, f"bat_{p}"] = 1.0
        sq.loc[sq.overseas, f"bowl_{p}"] = 1.0
    for sc in ("BAT_FIRST", "BOWL_FIRST"):
        s = solve(sq, exposure(), sc, RULES)[0]
        check(s, sq)
        n_os_xi = sq.set_index("player").loc[s.xi, "overseas"].sum()
        imp_os = sq.set_index("player").loc[s.impact_player, "overseas"]
        assert not (n_os_xi == 4 and imp_os), "overseas Impact Player with 4 overseas starters"


def test_specialist_cannot_bowl_every_powerplay_or_death_over():
    sq = random_squad(2)
    sq.loc[sq.player == "P15", "bowl_PP"] = 5.0
    sq.loc[sq.player == "P16", "bowl_DEATH"] = 5.0
    for sc in ("BAT_FIRST", "BOWL_FIRST"):
        s = solve(sq, exposure(), sc, RULES)[0]
        check(s, sq)
        assert s.overs["P15"]["PP"] == 3 and s.overs["P16"]["DEATH"] == 3


def test_untrusted_bowlers_never_bowl_at_the_death():
    sq = random_squad(4)
    sq["can_death"] = sq.can_bowl & ~sq.player.isin(["P15", "P16"])
    sq.loc[sq.player.isin(["P15", "P16"]), "bowl_DEATH"] = 5.0          # tempting, but not trusted
    for sc in ("BAT_FIRST", "BOWL_FIRST"):
        check(solve(sq, exposure(), sc, RULES)[0], sq)


def test_included_player_is_in_the_twelve_and_costs_something():
    sq = random_squad(6)
    for sc in ("BAT_FIRST", "BOWL_FIRST"):
        best = solve(sq, exposure(), sc, RULES)[0]
        for p in set(sq.player) - {*best.xi, best.impact_player}:
            for s in solve(sq, exposure(), sc, RULES, included=[p]):
                check(s, sq)
                assert p in {*s.xi, s.impact_player} and s.objective <= best.objective + 1e-6


def test_unavailable_and_locked_players():
    sq = random_squad(3)
    s = solve(sq, exposure(), "BAT_FIRST", RULES, locked_in=["P20"], locked_out=["P10", "P11"])[0]
    check(s, sq)
    assert "P20" in s.xi
    assert "P10" not in s.xi + [s.impact_player]
    assert "P11" not in s.xi + [s.impact_player]


def test_infeasible_returns_empty():
    sq = random_squad(1)
    sq["wicketkeeper"] = False  # no keeper in the squad -> no legal XI
    assert solve(sq, exposure(), "BAT_FIRST", RULES) == []


def test_no_impact_player_mode():
    # matches cut to 10 overs or fewer have no Impact Player
    sq = random_squad(5)
    rules = Rules(impact_player=False)
    s = solve(sq, exposure(), "BAT_FIRST", rules)[0]
    assert s.impact_player is None and s.replaced is None
    assert set(s.batting_order) == set(s.xi)
