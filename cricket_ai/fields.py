"""Suggested fields for a batter and bowler. Nine places; the bowler and keeper make eleven.

These are ordinary coaching fields written by hand, not learned: Cricsheet has no shot directions or
fielder positions, so nothing here says where a particular batter hits the ball. Three things choose
the field: how the ball moves to this batter, the phase, and how the two ratings compare. On the website
the match situation can change the mode, and a chosen bowling plan replaces the movement (web/fields.js).

Metres from the middle of the pitch, for a right-hander batting at z = -8.75 and facing +z.
Their off side is x < 0. For a left-hander, flip x.
"""
import math

SPOTS = {
    "slip": (-5.2, -18.5), "gully": (-10.5, -16), "short leg": (3.4, -6.8),
    "short third": (-12, -24), "backward point": (-20, -13), "point": (-21, -7), "cover": (-20, 3),
    "extra cover": (-16, 12), "mid-off": (-9, 20), "mid-on": (9, 20), "midwicket": (19, 4),
    "square leg": (20, -8), "short fine leg": (11, -24),
    "deep third": (-30, -52), "deep point": (-60, -9), "deep cover": (-58, 16), "deep extra cover": (-46, 39),
    "long-off": (-21, 57), "long-on": (21, 57), "cow corner": (43, 42), "deep midwicket": (55, 23),
    "deep square leg": (60, -5), "fine leg": (30, -52),
}
MODES = ("attack", "standard", "defend")
CATCHERS = {"slip", "gully", "short leg"}


def _plans() -> dict[str, dict[str, tuple[str, str, str]]]:
    spin_in = ("slip, short leg, cover, mid-off, midwicket, deep cover, long-on, deep midwicket, deep square leg",
               "short third, point, cover, midwicket, deep cover, long-off, long-on, deep midwicket, deep square leg",
               "short third, backward point, cover, short fine leg, deep cover, long-off, long-on, deep midwicket, deep square leg",
               "backward point, cover, midwicket, short fine leg, deep cover, long-off, long-on, cow corner, deep square leg")
    spin_away = ("slip, backward point, cover, mid-off, midwicket, deep cover, long-on, deep midwicket, deep square leg",
                 "short third, backward point, cover, midwicket, deep point, deep extra cover, long-off, long-on, deep midwicket",
                 "short third, backward point, extra cover, short fine leg, deep point, deep extra cover, long-off, long-on, deep midwicket",
                 "backward point, cover, midwicket, short fine leg, deep point, deep extra cover, long-off, long-on, cow corner")
    return {
        "pace": {
            "PP": ("slip, gully, backward point, cover, mid-off, mid-on, midwicket, fine leg, deep square leg",
                   "slip, backward point, cover, mid-off, mid-on, midwicket, short fine leg, deep third, deep square leg",
                   "short third, backward point, cover, mid-off, mid-on, midwicket, short fine leg, deep cover, deep midwicket"),
            "MID": ("slip, backward point, cover, mid-off, midwicket, deep third, fine leg, deep square leg, long-on",
                    "short third, backward point, extra cover, mid-off, deep cover, fine leg, deep square leg, deep midwicket, long-on",
                    "short third, point, cover, short fine leg, deep point, long-off, long-on, deep midwicket, deep square leg"),
            "DEATH": ("short third, backward point, cover, mid-off, short fine leg, deep cover, long-on, deep midwicket, deep square leg",
                      "short third, point, extra cover, short fine leg, deep cover, long-off, long-on, deep midwicket, deep square leg",
                      "backward point, cover, midwicket, short fine leg, deep third, deep cover, long-off, long-on, deep midwicket")},
        "in": {
            "PP": ("slip, point, cover, mid-off, mid-on, midwicket, short fine leg, deep midwicket, deep square leg",
                   "short third, point, cover, mid-off, mid-on, midwicket, short fine leg, deep midwicket, deep square leg",
                   "short third, point, cover, mid-off, midwicket, square leg, short fine leg, long-on, deep midwicket"),
            "MID": spin_in[:3], "DEATH": spin_in[1:]},
        "away": {
            "PP": ("slip, backward point, cover, extra cover, mid-off, mid-on, midwicket, deep point, deep midwicket",
                   "short third, backward point, cover, mid-off, mid-on, midwicket, short fine leg, deep cover, deep midwicket",
                   "short third, backward point, cover, extra cover, mid-on, midwicket, short fine leg, long-off, deep midwicket"),
            "MID": spin_away[:3], "DEATH": spin_away[1:]},
    }


def _bowling_plans() -> dict[str, dict[str, tuple[str, str, str]]]:
    """Fields for a chosen way of bowling. The first four are for pace; "wide spin" is for any spinner."""
    return {
        "yorkers": {                                                   # hit straight, or squeezed behind the wicket
            "PP": ("slip, backward point, cover, extra cover, mid-off, mid-on, midwicket, square leg, fine leg",
                   "short third, backward point, cover, mid-off, mid-on, midwicket, square leg, fine leg, deep cover",
                   "short third, backward point, cover, extra cover, midwicket, square leg, short fine leg, long-off, long-on"),
            "MID": ("slip, backward point, cover, midwicket, square leg, short fine leg, long-off, long-on, deep midwicket",
                    "short third, backward point, cover, midwicket, short fine leg, deep cover, long-off, long-on, deep midwicket",
                    "short third, backward point, cover, short fine leg, deep cover, long-off, long-on, deep midwicket, deep square leg"),
            "DEATH": ("short third, backward point, cover, extra cover, midwicket, short fine leg, long-off, long-on, deep midwicket",
                      "short third, backward point, cover, midwicket, short fine leg, long-off, long-on, deep midwicket, deep square leg",
                      "short third, backward point, extra cover, short fine leg, deep cover, long-off, long-on, deep midwicket, deep square leg")},
        "short": {                                                     # pulled and hooked, or edged over the slips
            "PP": ("slip, gully, short leg, backward point, cover, mid-off, mid-on, fine leg, deep square leg",
                   "slip, backward point, cover, mid-off, mid-on, midwicket, square leg, fine leg, deep square leg",
                   "short third, backward point, cover, mid-off, mid-on, midwicket, square leg, fine leg, deep square leg"),
            "MID": ("slip, gully, backward point, cover, mid-off, midwicket, fine leg, deep square leg, deep midwicket",
                    "slip, backward point, cover, mid-off, midwicket, deep third, fine leg, deep square leg, deep midwicket",
                    "backward point, cover, mid-off, midwicket, deep third, deep point, fine leg, deep square leg, deep midwicket"),
            "DEATH": ("slip, backward point, cover, mid-off, midwicket, deep third, fine leg, deep square leg, deep midwicket",
                      "short third, backward point, cover, mid-off, deep cover, long-on, fine leg, deep square leg, deep midwicket",
                      "backward point, cover, mid-off, mid-on, deep third, deep cover, fine leg, deep square leg, deep midwicket")},
        "wide": {                                                      # the off side is packed
            "PP": ("slip, gully, backward point, cover, extra cover, mid-off, mid-on, midwicket, deep point",
                   "slip, backward point, cover, extra cover, mid-off, mid-on, midwicket, deep third, deep cover",
                   "short third, backward point, cover, extra cover, mid-off, mid-on, midwicket, deep point, deep extra cover"),
            "MID": ("slip, backward point, cover, extra cover, mid-off, midwicket, deep third, deep cover, long-on",
                    "short third, backward point, cover, extra cover, midwicket, deep point, deep extra cover, long-off, long-on",
                    "short third, backward point, extra cover, midwicket, deep point, deep extra cover, long-off, long-on, deep midwicket"),
            "DEATH": ("short third, backward point, cover, extra cover, midwicket, deep point, deep extra cover, long-off, long-on",
                      "short third, backward point, cover, short fine leg, deep point, deep extra cover, long-off, long-on, deep midwicket",
                      "backward point, cover, midwicket, short fine leg, deep third, deep point, deep extra cover, long-off, long-on")},
        "slower": {                                                    # mistimed high to the leg side and straight
            "PP": ("slip, backward point, cover, extra cover, mid-off, mid-on, midwicket, square leg, deep midwicket",
                   "short third, backward point, cover, mid-off, mid-on, midwicket, short fine leg, deep midwicket, deep square leg",
                   "short third, backward point, cover, extra cover, mid-off, midwicket, short fine leg, long-on, deep midwicket"),
            "MID": ("backward point, cover, extra cover, mid-off, midwicket, short fine leg, long-on, deep midwicket, deep square leg",
                    "short third, backward point, cover, extra cover, short fine leg, long-off, long-on, deep midwicket, deep square leg",
                    "short third, backward point, cover, short fine leg, deep cover, long-off, long-on, cow corner, deep square leg"),
            "DEATH": ("short third, backward point, cover, extra cover, short fine leg, long-off, long-on, deep midwicket, deep square leg",
                      "short third, backward point, extra cover, short fine leg, deep cover, long-off, long-on, cow corner, deep square leg",
                      "backward point, cover, midwicket, short fine leg, deep cover, long-off, long-on, cow corner, deep square leg")},
        "wide spin": {
            "PP": ("slip, backward point, cover, extra cover, mid-off, mid-on, midwicket, square leg, deep cover",
                   "short third, backward point, cover, extra cover, mid-off, mid-on, midwicket, deep cover, deep midwicket",
                   "short third, backward point, cover, extra cover, mid-on, midwicket, short fine leg, deep point, long-off"),
            "MID": ("slip, backward point, cover, extra cover, mid-off, midwicket, deep cover, long-on, deep midwicket",
                    "short third, backward point, cover, extra cover, midwicket, deep point, deep extra cover, long-off, long-on",
                    "short third, backward point, cover, midwicket, deep point, deep extra cover, long-off, long-on, deep midwicket"),
            "DEATH": ("short third, backward point, cover, extra cover, midwicket, deep point, deep extra cover, long-off, long-on",
                      "short third, backward point, cover, midwicket, deep point, deep extra cover, long-off, long-on, deep midwicket",
                      "backward point, cover, extra cover, midwicket, deep third, deep point, deep extra cover, long-off, long-on")},
    }


# PLANS[movement or bowling plan][phase][mode] -> nine names from SPOTS
PLANS = {m: {ph: dict(zip(MODES, (p.split(", ") for p in three))) for ph, three in phases.items()}
         for m, phases in (_plans() | _bowling_plans()).items()}


def movement(kind: str, hand: str) -> str:
    """kind: "pace", or which way spin turns to a right-hander ("off" = in, "leg" = away)."""
    if kind == "pace":
        return "pace"
    return "in" if (kind == "off") == (hand == "R") else "away"


def outside_circle(x: float, z: float) -> bool:
    """The circle is two half-circles of 30 yards round the middle stumps, joined by straight lines."""
    return math.hypot(x, max(abs(z) - 10.06, 0)) > 27.43
