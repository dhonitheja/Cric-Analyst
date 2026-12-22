"""Create a squad JSON from the players a team used in a season.

    python scripts/make_squad_template.py "Royal Challengers Bengaluru" 2026 configs/squads/ipl_2026/rcb.json

Overseas / wicketkeeper / captain flags start as false: fill them in by hand.
"""
import json
import sys

import duckdb

team, season, out = sys.argv[1], sys.argv[2], sys.argv[3]
con = duckdb.connect("data/ipl.duckdb", read_only=True)
players = [r[0] for r in con.execute(
    """SELECT DISTINCT player FROM match_players mp JOIN matches m USING (match_id)
       WHERE mp.team = ? AND m.season = ? ORDER BY player""", [team, season]).fetchall()]
if not players:
    sys.exit(f"No players found for {team!r} in {season}")
json.dump({"team": team, "season": season,
           "note": "Generated from match data. Fill in overseas/wicketkeeper/captain flags by hand.",
           "players": [{"name": p, "display_name": p, "overseas": False, "wicketkeeper": False,
                        "captain": False, "available": True} for p in players]},
          open(out, "w"), indent=2)
print(f"Wrote {len(players)} players to {out}")
