"""Export IPL career batting, bowling (no-balls, wides, wicket types), and ground stats to public/stats.json.

All figures are computed strictly before AS_OF (matching scripts/export_web.py) from data/ipl.duckdb.
Note: Cricsheet has no clock-time per over, so ground "over rate" is reported as runs per over (run rate).

Usage (from ipl-ai-analyst/):
    python scripts/export_stats.py
"""
from __future__ import annotations

import json
import os
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
DB = ROOT / "data" / "ipl.duckdb"
SQUADS_DIR = ROOT / "configs" / "squads" / "ipl_2027"
OUT = ROOT / "public" / "stats.json"
AS_OF = "2027-03-01"

VENUE_ALIASES = {
    "M Chinnaswamy Stadium, Bangalore": "M Chinnaswamy Stadium, Bengaluru",
    "Feroz Shah Kotla, Delhi": "Arun Jaitley Stadium, Delhi",
    "Arun Jaitley Stadium": "Arun Jaitley Stadium, Delhi",
    "Punjab Cricket Association Stadium, Mohali, Chandigarh": "IS Bindra Stadium, Mohali",
    "Punjab Cricket Association IS Bindra Stadium, Mohali, Chandigarh": "IS Bindra Stadium, Mohali",
    "Sardar Patel Stadium, Motera, Ahmedabad": "Narendra Modi Stadium, Ahmedabad",
    "Subrata Roy Sahara Stadium, Pune": "MCA Stadium, Pune",
    "Maharashtra Cricket Association Stadium, Pune": "MCA Stadium, Pune",
    "Rajiv Gandhi International Stadium, Uppal": "Rajiv Gandhi Intl Stadium, Hyderabad",
    "Bharat Ratna Shri Atal Bihari Vajpayee Ekana Cricket Stadium, Lucknow": "Ekana Cricket Stadium, Lucknow",
    "Andhra Cricket Association-Visakhapatnam District Cricket Association Stadium, Visakhapatnam": "ACA-VDCA Stadium, Visakhapatnam",
    "Maharaja Yadavindra Singh International Cricket Stadium, New Chandigarh": "New PCA Stadium, New Chandigarh",
    "Himachal Pradesh Cricket Association Stadium, Dharamsala": "HPCA Stadium, Dharamsala",
    "Saurashtra Cricket Association Stadium, Rajkot": "SCA Stadium, Rajkot",
    "Dr DY Patil Sports Academy, Navi Mumbai": "DY Patil Stadium, Navi Mumbai",
}


def load_squad_map() -> tuple[list[str], dict[str, dict]]:
    players: dict[str, dict] = {}
    for path in sorted(SQUADS_DIR.glob("*.json")):
        team = path.stem
        cfg = json.loads(path.read_text(encoding="utf-8"))
        for p in cfg["players"]:
            if p.get("available", True):
                players[p["name"]] = {"team": team, "name": p.get("display_name") or p["name"]}
    return sorted(players), players


def build_stats(con: duckdb.DuckDBPyConnection) -> dict:
    names, squad_map = load_squad_map()

    bat_rows = con.execute("""
        SELECT d.batter,
               count(DISTINCT d.match_id || '-' || d.innings) AS inns,
               sum(d.runs_batter) AS runs,
               sum(d.faced_ball) AS faced,
               sum(d.batter_out) AS outs,
               sum(CASE WHEN d.runs_batter = 4 THEN 1 ELSE 0 END) AS fours,
               sum(CASE WHEN d.runs_batter = 6 THEN 1 ELSE 0 END) AS sixes
        FROM deliveries d JOIN matches m USING (match_id)
        WHERE m.date < CAST(? AS DATE) AND list_contains(?, d.batter)
        GROUP BY 1
    """, [AS_OF, names]).fetchall()

    bowl_rows = con.execute("""
        SELECT d.bowler,
               count(DISTINCT d.match_id || '-' || d.innings) AS inns,
               sum(d.legal_ball) AS balls,
               sum(d.bowler_runs) AS conceded,
               sum(d.bowler_wicket) AS wickets,
               sum(CASE WHEN d.noballs > 0 THEN 1 ELSE 0 END) AS noballs,
               sum(CASE WHEN d.wides > 0 THEN 1 ELSE 0 END) AS wides
        FROM deliveries d JOIN matches m USING (match_id)
        WHERE m.date < CAST(? AS DATE) AND list_contains(?, d.bowler)
        GROUP BY 1
    """, [AS_OF, names]).fetchall()

    bowl_kinds = con.execute("""
        SELECT d.bowler, d.wicket_kind, count(*) AS n
        FROM deliveries d JOIN matches m USING (match_id)
        WHERE m.date < CAST(? AS DATE) AND list_contains(?, d.bowler)
          AND d.bowler_wicket = 1 AND d.wicket_kind IS NOT NULL
        GROUP BY 1, 2
    """, [AS_OF, names]).fetchall()

    kinds_by_bowler: dict[str, dict[str, int]] = {}
    for bowler, kind, n in bowl_kinds:
        kinds_by_bowler.setdefault(bowler, {})[kind] = int(n)

    players_out: dict[str, dict] = {}
    for p, inns, runs, faced, outs, fours, sixes in bat_rows:
        players_out.setdefault(p, {"team": squad_map[p]["team"], "name": squad_map[p]["name"]})["bat"] = {
            "inns": int(inns), "runs": int(runs), "faced": int(faced),
            "outs": int(outs), "fours": int(fours), "sixes": int(sixes),
        }
    for p, inns, balls, conceded, wickets, noballs, wides in bowl_rows:
        entry = players_out.setdefault(p, {"team": squad_map[p]["team"], "name": squad_map[p]["name"]})
        entry["bowl"] = {
            "inns": int(inns), "balls": int(balls), "conceded": int(conceded),
            "wickets": int(wickets), "noballs": int(noballs), "wides": int(wides),
            "kinds": kinds_by_bowler.get(p, {}),
        }

    # Grounds (with Cricsheet venue aliases merged)
    case_expr = "CASE m.venue " + " ".join(
        f"WHEN '{k.replace(chr(39), chr(39)*2)}' THEN '{v.replace(chr(39), chr(39)*2)}'"
        for k, v in VENUE_ALIASES.items()
    ) + " ELSE m.venue END"

    ground_rows = con.execute(f"""
        WITH base AS (
            SELECT {case_expr} AS venue, d.*
            FROM deliveries d JOIN matches m USING (match_id)
            WHERE m.date < CAST(? AS DATE)
        ), first_inns AS (
            SELECT venue, match_id, sum(runs_total) AS r
            FROM base
            WHERE innings = 1
            GROUP BY 1, 2
        ), fi_avg AS (
            SELECT venue, avg(r) AS avg_first
            FROM first_inns
            GROUP BY 1
        )
        SELECT b.venue,
               count(DISTINCT b.match_id) AS matches,
               count(DISTINCT b.match_id || '-' || b.innings) AS inns,
               sum(b.runs_total) AS runs,
               sum(b.legal_ball) AS balls,
               sum(CASE WHEN b.wicket_kind IS NOT NULL THEN 1 ELSE 0 END) AS wickets,
               sum(CASE WHEN b.noballs > 0 THEN 1 ELSE 0 END) AS noballs,
               sum(CASE WHEN b.wides > 0 THEN 1 ELSE 0 END) AS wides,
               f.avg_first
        FROM base b LEFT JOIN fi_avg f USING (venue)
        GROUP BY 1, f.avg_first
        HAVING count(DISTINCT b.match_id) >= 5
        ORDER BY matches DESC
    """, [AS_OF]).fetchall()

    ground_kinds = con.execute(f"""
        WITH base AS (
            SELECT {case_expr} AS venue, d.wicket_kind
            FROM deliveries d JOIN matches m USING (match_id)
            WHERE m.date < CAST(? AS DATE) AND d.wicket_kind IS NOT NULL
        )
        SELECT venue, wicket_kind, count(*) AS n
        FROM base
        GROUP BY 1, 2
    """, [AS_OF]).fetchall()

    kinds_by_ground: dict[str, dict[str, int]] = {}
    for venue, kind, n in ground_kinds:
        kinds_by_ground.setdefault(venue, {})[kind] = int(n)

    grounds_out = []
    for venue, matches, inns, runs, balls, wickets, noballs, wides, avg_first in ground_rows:
        grounds_out.append({
            "venue": venue,
            "matches": int(matches),
            "inns": int(inns),
            "runs": int(runs),
            "balls": int(balls),
            "rpo": round(6.0 * runs / balls, 2) if balls else 0.0,
            "avgFirst": round(float(avg_first), 1) if avg_first is not None else 0.0,
            "wickets": int(wickets),
            "wktsPerInns": round(wickets / inns, 2) if inns else 0.0,
            "noballs": int(noballs),
            "nbPerMatch": round(noballs / matches, 2) if matches else 0.0,
            "wides": int(wides),
            "wdPerMatch": round(wides / matches, 2) if matches else 0.0,
            "kinds": kinds_by_ground.get(venue, {}),
        })

    totals = con.execute("""
        SELECT count(DISTINCT match_id), sum(runs_total),
               sum(CASE WHEN wicket_kind IS NOT NULL THEN 1 ELSE 0 END),
               sum(CASE WHEN noballs > 0 THEN 1 ELSE 0 END),
               sum(CASE WHEN wides > 0 THEN 1 ELSE 0 END),
               sum(legal_ball)
        FROM deliveries JOIN matches USING (match_id)
        WHERE date < CAST(? AS DATE)
    """, [AS_OF]).fetchone()

    return {
        "asOf": AS_OF,
        "totals": {
            "matches": int(totals[0]),
            "runs": int(totals[1]),
            "wickets": int(totals[2]),
            "noballs": int(totals[3]),
            "wides": int(totals[4]),
            "rpo": round(6.0 * totals[1] / totals[5], 2) if totals[5] else 0.0,
        },
        "players": players_out,
        "grounds": grounds_out,
    }


def main() -> None:
    con = duckdb.connect(str(DB), read_only=True)
    data = build_stats(con)
    con.close()
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {OUT.relative_to(ROOT)}: {os.path.getsize(OUT) / 1024:.1f} KB "
          f"({len(data['players'])} players, {len(data['grounds'])} grounds)")


if __name__ == "__main__":
    main()
