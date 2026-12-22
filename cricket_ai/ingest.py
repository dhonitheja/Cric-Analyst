"""Load Cricsheet IPL ball-by-ball JSON into a DuckDB database.

Usage:
    python -m cricket_ai.ingest            # downloads data, builds data/ipl.duckdb
    python -m cricket_ai.ingest --no-download --raw-dir path/to/json

Cricsheet data is licensed under the Open Data Commons Attribution License.
"""
from __future__ import annotations

import argparse
import glob
import io
import json
import os
import urllib.request
import zipfile

import duckdb
import pandas as pd

IPL_ZIP_URL = "https://cricsheet.org/downloads/ipl_json.zip"
PEOPLE_URL = "https://cricsheet.org/register/people.csv"

# Dismissals that are NOT credited to the bowler.
NON_BOWLER_WICKETS = {
    "run out", "retired hurt", "retired out", "obstructing the field",
    "retired not out", "handled the ball", "timed out",
}


def phase_of(over_idx: int) -> str:
    if over_idx < 6:
        return "PP"
    if over_idx < 15:
        return "MID"
    return "DEATH"


def download(raw_dir: str, data_dir: str) -> None:
    os.makedirs(raw_dir, exist_ok=True)
    print(f"Downloading {IPL_ZIP_URL} ...")
    with urllib.request.urlopen(IPL_ZIP_URL) as r:
        zipfile.ZipFile(io.BytesIO(r.read())).extractall(raw_dir)
    print(f"Downloading {PEOPLE_URL} ...")
    urllib.request.urlretrieve(PEOPLE_URL, os.path.join(data_dir, "people.csv"))


def parse_match(path: str) -> tuple[dict, list[dict], list[dict]]:
    with open(path, encoding="utf-8") as f:
        return parse(json.load(f), os.path.splitext(os.path.basename(path))[0])


def parse(d: dict, match_id: str) -> tuple[dict, list[dict], list[dict]]:
    info = d["info"]
    toss = info.get("toss", {})
    outcome = info.get("outcome", {})
    match = {
        "match_id": match_id,
        "season": str(info.get("season")),
        "date": info["dates"][0],
        "venue": info.get("venue"),
        "city": info.get("city"),
        "team1": info["teams"][0],
        "team2": info["teams"][1],
        "toss_winner": toss.get("winner"),
        "toss_decision": toss.get("decision"),
        "winner": outcome.get("winner"),
        "overs_limit": info.get("overs", 20),
    }
    registry = info.get("registry", {}).get("people", {})
    players = [
        {"match_id": match_id, "team": team, "player": p, "player_id": registry.get(p)}
        for team, plist in info.get("players", {}).items() for p in plist
    ]

    rows: list[dict] = []
    teams = info["teams"]
    for inn_no, inn in enumerate(d.get("innings", []), start=1):
        if inn.get("super_over"):
            continue
        bat_team = inn["team"]
        bowl_team = teams[1] if teams[0] == bat_team else teams[0]
        order: dict[str, int] = {}
        for over in inn.get("overs", []):
            ov = over["over"]
            for ball_no, dl in enumerate(over["deliveries"], start=1):
                for who in (dl["batter"], dl["non_striker"]):
                    if who not in order:
                        order[who] = len(order) + 1
                ex = dl.get("extras", {})
                wides, noballs = ex.get("wides", 0), ex.get("noballs", 0)
                wkts = dl.get("wickets", [])
                bowler_wkt = sum(1 for w in wkts if w["kind"] not in NON_BOWLER_WICKETS)
                batter_out = int(any(w["player_out"] == dl["batter"] for w in wkts))
                rows.append({
                    "match_id": match_id,
                    "innings": inn_no,
                    "batting_team": bat_team,
                    "bowling_team": bowl_team,
                    "over": ov,
                    "ball": ball_no,
                    "phase": phase_of(ov),
                    "batter": dl["batter"],
                    "non_striker": dl["non_striker"],
                    "bowler": dl["bowler"],
                    "batter_pos": order[dl["batter"]],
                    "runs_batter": dl["runs"]["batter"],
                    "runs_extras": dl["runs"]["extras"],
                    "runs_total": dl["runs"]["total"],
                    "wides": wides,
                    "noballs": noballs,
                    "legal_ball": int(wides == 0 and noballs == 0),
                    "faced_ball": int(wides == 0),
                    "bowler_runs": dl["runs"]["batter"] + wides + noballs,
                    "bowler_wicket": bowler_wkt,
                    "batter_out": batter_out,
                    "wicket_kind": wkts[0]["kind"] if wkts else None,
                })
    return match, players, rows


def build(raw_dir: str, db_path: str, people_csv: str | None) -> None:
    files = sorted(glob.glob(os.path.join(raw_dir, "*.json")))
    if not files:
        raise SystemExit(f"No JSON files found in {raw_dir}")
    matches, players, deliveries = [], [], []
    for f in files:
        m, p, r = parse_match(f)
        matches.append(m)
        players.extend(p)
        deliveries.extend(r)

    con = duckdb.connect(db_path)
    for name, df in (
        ("matches", pd.DataFrame(matches)),
        ("match_players", pd.DataFrame(players)),
        ("deliveries", pd.DataFrame(deliveries)),
    ):
        con.register("tmp_df", df)
        con.execute(f"CREATE OR REPLACE TABLE {name} AS SELECT * FROM tmp_df")
        con.unregister("tmp_df")
    con.execute("ALTER TABLE matches ALTER COLUMN date TYPE DATE")
    if people_csv and os.path.exists(people_csv):
        con.execute(
            "CREATE OR REPLACE TABLE people AS SELECT * FROM read_csv_auto(?, all_varchar=true)",
            [people_csv],
        )
    n_m = con.execute("SELECT count(*) FROM matches").fetchone()[0]
    n_d = con.execute("SELECT count(*) FROM deliveries").fetchone()[0]
    con.close()
    print(f"Built {db_path}: {n_m} matches, {n_d} deliveries")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-dir", default="data")
    ap.add_argument("--raw-dir", default=None)
    ap.add_argument("--no-download", action="store_true")
    a = ap.parse_args()
    raw_dir = a.raw_dir or os.path.join(a.data_dir, "raw")
    os.makedirs(a.data_dir, exist_ok=True)
    if not a.no_download:
        download(raw_dir, a.data_dir)
    build(raw_dir, os.path.join(a.data_dir, "ipl.duckdb"), os.path.join(a.data_dir, "people.csv"))


if __name__ == "__main__":
    main()
