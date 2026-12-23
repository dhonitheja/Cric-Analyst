import json
import subprocess
from pathlib import Path

import pytest

from cricket_ai.fields import CATCHERS, MODES, PLANS, SPOTS, movement, outside_circle

ALL = [(m, ph, mode, names) for m, phases in PLANS.items() for ph, modes in phases.items() for mode, names in modes.items()]
STRIKER_Z = -8.75
DATA = json.loads(Path("public/data.json").read_text(encoding="utf-8"))


def test_every_situation_has_a_field():
    assert len(ALL) == 8 * 3 * 3
    assert set(PLANS) == {"pace", "in", "away", "yorkers", "short", "wide", "slower", "wide spin"}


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


def js(expr):
    """Run an expression against the website's own rules."""
    code = f"import {{ situation, fieldFor, phaseOf, MODES }} from '{Path('src/engine/fields.js').resolve().as_uri()}';" \
           f"import {{ readFileSync }} from 'node:fs'; const data = JSON.parse(readFileSync('public/data.json'));" \
           f"console.log(JSON.stringify({expr}))"
    out = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8")
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_match_situation_moves_the_field_the_right_way():
    base = {"chase": False, "over": 10, "runs": 80, "wickets": 3, "target": 180, "fresh": False}
    cases = [({}, None, 0),
             ({"fresh": True}, None, -1),
             ({"over": 7, "runs": 40, "wickets": 4, "fresh": True}, None, -2),     # collapse and a new batter
             ({"wickets": 1}, None, 1),                                            # wickets in hand
             ({"over": 17, "wickets": 5}, None, 1),                                # last three overs
             ({"chase": True, "over": 16, "runs": 160}, 0, 0),                     # 20 off 24: only wickets help
             ({"chase": True, "over": 16, "runs": 120}, 2, 0),                     # 60 off 24: catchers on the rope
             ({"chase": True, "over": 10, "runs": 95}, None, 0),                   # 85 off 60: in the balance
             ({"chase": True, "runs": 180}, None, 0)]                              # already won
    got = js(f"{json.dumps([base | c for c, *_ in cases])}.map(situation)")
    assert [(g.get("fix"), g["shift"]) for g in got] == [(fix, shift) for _, fix, shift in cases]
    assert all(g["why"] for g in got[1:])


def test_phases_follow_the_over():
    assert js("[0, 5, 6, 14, 15, 19].map(phaseOf)") == ["PP", "PP", "MID", "MID", "DEATH", "DEATH"]


def test_every_plan_situation_and_hand_gives_a_known_field():
    bad = js("""(() => { const bad = [], F = data.fields;
      const at = o => ({ chase: true, over: o, runs: 8 * o, wickets: 9, target: 170, fresh: true });
      for (const kind of ['pace', 'off', 'leg']) for (const hand of 'RL') for (const plan of kind === 'pace' ? ['', 'yorkers', 'short', 'wide', 'slower'] : ['', 'wide'])
        for (let o = 0; o < 20; o++) for (const match of ['', at(o)]) for (const bat of [-99, -18, 99]) {
          const f = fieldFor(F, { hand, bat: [bat, bat, bat] }, { kind, bowl: [0, 0, 0] }, { phase: phaseOf(o), plan, match });
          const n = f.spots.filter(s => s.out).length;
          if (f.spots.length !== 9 || !MODES.includes(f.mode) || n > (o < 6 ? 2 : 5) || (!match && f.mode !== f.rated)) bad.push([kind, hand, plan, o]);
        } return bad; })()""")
    assert bad == []
