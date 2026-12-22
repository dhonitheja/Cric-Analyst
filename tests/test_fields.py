import json
from pathlib import Path

import pytest

from cricket_ai.fields import CATCHERS, MODES, PLANS, SPOTS, movement, outside_circle

ALL = [(m, ph, mode, names) for m, phases in PLANS.items() for ph, modes in phases.items() for mode, names in modes.items()]
STRIKER_Z = -8.75
DATA = json.loads(Path("web/data.json").read_text(encoding="utf-8"))


def test_every_situation_has_a_field():
    assert len(ALL) == 3 * 3 * 3 and {m for m, *_ in ALL} == {"pace", "in", "away"}


@pytest.mark.parametrize("m,ph,mode,names", ALL, ids=[f"{m}-{ph}-{mode}" for m, ph, mode, _ in ALL])
def test_field_is_legal(m, ph, mode, names):
    spots = [SPOTS[n] for n in names]
    assert len(names) == len(set(names)) == 9                                  # plus bowler and keeper
    assert sum(outside_circle(x, z) for x, z in spots) <= (2 if ph == "PP" else 5)
    assert sum(x > 0 for x, _ in spots) <= 5                                   # leg side
    assert sum(x > 0 and z < STRIKER_Z for x, z in spots) <= 2                 # behind square on the leg side
    assert all((x * x + z * z) ** .5 < 66 for x, z in spots)                   # inside the rope


def test_attack_has_at_least_as_many_catchers_and_no_more_boundary_riders():
    for m, phases in PLANS.items():
        for modes in phases.values():
            catch = [len(CATCHERS & set(modes[k])) for k in MODES]
            deep = [sum(outside_circle(*SPOTS[n]) for n in modes[k]) for k in MODES]
            assert catch == sorted(catch, reverse=True) and deep == sorted(deep)


def test_spin_direction_depends_on_the_batters_hand():
    assert movement("off", "R") == "in" and movement("off", "L") == "away"
    assert movement("leg", "R") == "away" and movement("leg", "L") == "in"
    assert movement("pace", "R") == movement("pace", "L") == "pace"


def test_everyone_with_ipl_data_can_be_given_a_field():
    for team in DATA["teams"].values():
        for p, q in team["players"].items():
            assert not q["rated"] or q["hand"] in ("L", "R"), p
            assert not q["bowls"] or q["kind"] in ("pace", "off", "leg"), p
    assert DATA["fields"]["plans"] == PLANS


@pytest.mark.parametrize("style,kind", [
    ("Right-arm fast-medium", "pace"), ("Slow left-arm orthodox", "leg"), ("Left-arm unorthodox spin", "off"),
    ("Left-arm wrist spin", "off"), ("Right-arm off-break", "off"), ("Legbreak googly", "leg"), ("", None)])
def test_bowling_kind(style, kind):
    from scripts.build_player_styles import bowling_kind
    assert bowling_kind(style) == kind
