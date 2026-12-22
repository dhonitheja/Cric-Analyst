"""Derive overseas and wicketkeeper facts for recent IPL players from Cricsheet records.

    python scripts/build_player_facts.py            # downloads ~130 MB, writes configs/player_facts.json

Nothing is guessed. Each player gets the evidence used:
  overseas = false  played for India, or in Indian domestic cricket
  overseas = true   played for another country, or in a non-Indian franchise league
                    (Cricsheet has no Afghanistan matches, so Afghans fall in the second group)
  overseas = null   only IPL matches on record: unknown, check by hand
  first_stumping    date of the first recorded stumping, i.e. proof the player keeps wicket
"""
import json
import os
import urllib.request
import zipfile
from collections import defaultdict

import duckdb

URL = "https://cricsheet.org/downloads/all_male_json.zip"
ZIP, OUT, SEASONS = "data/all_male_json.zip", "configs/player_facts.json", ["2025", "2026"]
INDIAN_DOMESTIC = ("Syed Mushtaq Ali", "Ranji", "Vijay Hazare")


def classify(countries: set[str], events: set[str]) -> tuple[bool | None, str]:
    if "India" in countries:
        return False, "played for India"
    domestic = sorted(e for e in events if any(d in e for d in INDIAN_DOMESTIC))
    if domestic:
        return False, f"played in {domestic[0]}"
    if countries:
        return True, "played for " + ", ".join(sorted(countries))
    leagues = sorted(events - {"Indian Premier League"})
    if leagues:
        return True, f"no India or Indian domestic record; played in {leagues[0]}"
    return None, "only IPL matches on record"


def main() -> None:
    if not os.path.exists(ZIP):
        print(f"Downloading {URL} ...")
        urllib.request.urlretrieve(URL, ZIP)
    con = duckdb.connect("data/ipl.duckdb", read_only=True)
    names = dict(con.execute(
        """SELECT player_id, min(player) FROM match_players JOIN matches USING (match_id)
           WHERE list_contains(?, season) GROUP BY 1 ORDER BY 2""", [SEASONS]).fetchall())
    countries, events, stumping = defaultdict(set), defaultdict(set), {}
    with zipfile.ZipFile(ZIP) as z:
        for name in z.namelist():
            if not name.endswith(".json"):
                continue
            match = json.loads(z.read(name))
            info = match["info"]
            ids = info["registry"]["people"]
            for team, players in info["players"].items():
                for pid in {ids.get(p) for p in players} & names.keys():
                    if info["team_type"] == "international":
                        countries[pid].add(team)
                    else:
                        events[pid].add(info.get("event", {}).get("name", "unknown event"))
            for inn in match["innings"]:
                for over in inn.get("overs", []):
                    for ball in over["deliveries"]:
                        for w in ball.get("wickets", []):
                            for f in w.get("fielders", []) if w["kind"] == "stumped" else []:
                                pid = ids.get(f.get("name"))
                                if pid in names:
                                    stumping[pid] = min(stumping.get(pid, "9999"), info["dates"][0])
    facts = {}
    for pid, name in names.items():
        overseas, evidence = classify(countries[pid], events[pid])
        facts[pid] = {"name": name, "overseas": overseas, "evidence": evidence,
                      "first_stumping": stumping.get(pid)}
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(facts, f, indent=1, ensure_ascii=False)
    print(f"Wrote {len(facts)} players to {OUT}")
    print("Unknown, check by hand:", [f["name"] for f in facts.values() if f["overseas"] is None])


if __name__ == "__main__":
    main()
