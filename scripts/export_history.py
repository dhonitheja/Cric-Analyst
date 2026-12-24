"""Every IPL season for the pages that use the past: Time Machine, Mystery Wheel, comparisons and the daily puzzles.

    python scripts/export_history.py     # needs data/ipl.duckdb and data/raw; writes public/history/

One file a season: who played for whom, every match with its elevens, orders and overs, and each player's form for the simulations:
counts from all their IPL matches up to the end of that season, put on that season's scoring level (a strike rate of 130 meant more in 2008
than in 2026), with every older season counting a little less. players.json has plain career totals, and compare.json the plain counts by phase.
"""
from __future__ import annotations

import glob
import json
import os
import shutil
from collections import defaultdict
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "history"
# Renamed franchises count as one team; sides that are gone keep their own code.
TEAMS = {
    "Chennai Super Kings": "csk", "Delhi Daredevils": "dc", "Delhi Capitals": "dc", "Gujarat Titans": "gt", "Kolkata Knight Riders": "kkr", "Lucknow Super Giants": "lsg",
    "Mumbai Indians": "mi", "Kings XI Punjab": "pbks", "Punjab Kings": "pbks", "Royal Challengers Bangalore": "rcb", "Royal Challengers Bengaluru": "rcb", "Rajasthan Royals": "rr",
    "Sunrisers Hyderabad": "srh", "Deccan Chargers": "dec", "Pune Warriors": "pwi", "Kochi Tuskers Kerala": "ktk", "Rising Pune Supergiants": "rps", "Rising Pune Supergiant": "rps", "Gujarat Lions": "gl",
}
YEARS = {"2007/08": 2008, "2009/10": 2010, "2020/21": 2020}
PHASES = ["PP", "MID", "DEATH"]
FADE = 0.85                     # what a ball counts a season later; chosen on 2016 to 2020, checked on 2021 to 2026


def overseas_players() -> set[str]:
    out = set(json.loads((ROOT / "configs" / "past_overseas.json").read_text(encoding="utf-8"))["players"])
    for path in sorted(glob.glob(str(ROOT / "configs" / "squads" / "*" / "*.json"))):
        for p in json.loads(Path(path).read_text(encoding="utf-8"))["players"]:
            (out.add if p.get("overseas") else out.discard)(p["name"])
    return out


def keepers() -> set[str]:
    """Anyone with a stumping in the IPL has kept wicket. A few keepers never made one: they are added by hand."""
    out = {"R Dravid", "NS Naik", "AT Carey", "PBB Rajapaksa", "Rahmanullah Gurbaz", "BR Sharath", "BKG Mendis", "MDKJ Perera"}
    for path in glob.glob(str(ROOT / "data" / "raw" / "*.json")):
        for inn in json.loads(Path(path).read_text(encoding="utf-8"))["innings"]:
            for over in inn.get("overs", []):
                for ball in over["deliveries"]:
                    for w in ball.get("wickets", []):
                        if w["kind"] == "stumped":
                            out |= {f["name"] for f in w.get("fielders", []) if "name" in f and not f.get("substitute")}
    for path in glob.glob(str(ROOT / "configs" / "squads" / "*" / "*.json")):
        out |= {p["name"] for p in json.loads(Path(path).read_text(encoding="utf-8"))["players"] if p.get("wicketkeeper")}
    return out


def tidy(rows):
    return [[round(v, 1) if v % 1 else int(v) for v in (round(x, 1) for x in r)] for r in rows]


def main() -> None:
    con = duckdb.connect(str(ROOT / "data" / "ipl.duckdb"), read_only=True)
    year = lambda s: YEARS.get(s) or int(s)
    away, gloves = overseas_players(), keepers()
    display = {p["name"]: p.get("display_name") or p["name"] for path in sorted(glob.glob(str(ROOT / "configs" / "squads" / "*" / "*.json"))) for p in json.loads(Path(path).read_text(encoding="utf-8"))["players"]}

    sides = defaultdict(list)
    for mid, team, player in con.execute("SELECT match_id, team, player FROM match_players ORDER BY rowid").fetchall():
        sides[mid, team].append(player)
    too_many = [(k, [p for p in v if p in away]) for k, v in sides.items() if sum(p in away for p in v) > 4]
    if too_many:
        raise SystemExit(f"More than four overseas players in a side, so configs/past_overseas.json is wrong: {too_many[:5]}")

    balls = defaultdict(list)
    for row in con.execute("""SELECT match_id, innings, batting_team, over, batter, non_striker, bowler, runs_batter, runs_total, legal_ball, faced_ball, bowler_runs, bowler_wicket, batter_out, wicket_kind, phase
                              FROM deliveries WHERE innings <= 2 ORDER BY rowid""").fetchall():
        balls[row[0]].append(row)

    career = defaultdict(lambda: {"bat": [[0] * 6 for _ in PHASES], "bowl": [[0] * 4 for _ in PHASES]})
    form = defaultdict(lambda: {"bat": [[0.0] * 6 for _ in PHASES], "bowl": [[0.0] * 4 for _ in PHASES]})
    level = None
    lines = {}
    seasons = defaultdict(list)
    for m in con.execute("SELECT match_id, season, date, venue, city, team1, team2, toss_winner, toss_decision, winner, overs_limit FROM matches ORDER BY date, match_id").fetchall():
        seasons[year(m[1])].append(m)

    shutil.rmtree(OUT, ignore_errors=True)
    OUT.mkdir(parents=True)
    index = []
    for y in sorted(seasons):
        year_rows = con.execute("""SELECT phase, sum(faced_ball), sum(runs_batter), sum(batter_out), sum(CASE WHEN faced_ball = 1 AND runs_batter = 0 THEN 1 ELSE 0 END), sum(CASE WHEN runs_batter = 4 THEN 1 ELSE 0 END), sum(CASE WHEN runs_batter = 6 THEN 1 ELSE 0 END),
                                          sum(legal_ball), sum(bowler_runs), sum(bowler_wicket), sum(CASE WHEN legal_ball = 1 AND runs_total = 0 THEN 1 ELSE 0 END)
                                   FROM deliveries JOIN matches USING (match_id) WHERE innings <= 2 AND season = ? GROUP BY 1""", [seasons[y][0][1]]).fetchall()
        this_year = [next([int(v) for v in r[1:]] for r in year_rows if r[0] == p) for p in PHASES]
        if level:
            for f in form.values():
                for k in range(3):
                    now, was = this_year[k], level[k]
                    f["bat"][k] = [v * FADE * (1 if j == 0 else (now[j] / now[0]) / (was[j] / was[0])) for j, v in enumerate(f["bat"][k])]
                    f["bowl"][k] = [v * FADE * (1 if j == 0 else (now[6 + j] / now[6]) / (was[6 + j] / was[6])) for j, v in enumerate(f["bowl"][k])]
        level = this_year
        season, squads, games = defaultdict(lambda: [0] * 7), defaultdict(dict), []
        for mid, _, date, venue, city, t1, t2, toss, decision, winner, limit in seasons[y]:
            teams, inn = [t1, t2], []
            for i in (1, 2):
                rows = [b for b in balls[mid] if b[1] == i]
                order, overs, by, runs, wickets = [], [], [], 0, 0
                for b in rows:
                    _, _, bat_team, over, batter, other, bowler, rb, rt, legal, faced, br, bw, out, kind, phase = b
                    k = PHASES.index(phase)
                    for p in (batter, other):
                        if p not in order:
                            order.append(p)
                    while len(by) < over:
                        by.append([runs, wickets])
                    if len(overs) <= over:
                        overs += [None] * (over + 1 - len(overs))
                    overs[over] = overs[over] or bowler                       # who began it, if two shared an over
                    gone = kind is not None and kind != "retired hurt"
                    runs += rt
                    wickets += gone
                    for book in (career, form):
                        for j, v in enumerate((faced, rb, out, int(faced and rb == 0), int(rb == 4), int(rb == 6))):
                            book[batter]["bat"][k][j] += v
                        for j, v in enumerate((legal, br, bw, int(legal and rt == 0))):
                            book[bowler]["bowl"][k][j] += v
                    s = season[batter]
                    s[0] += rb; s[1] += faced; s[2] += out
                    s = season[bowler]
                    s[3] += bw; s[4] += legal; s[5] += br
                by.append([runs, wickets])
                inn.append({"team": teams.index(rows[0][2]), "order": order, "overs": overs, "by": by, "balls": sum(b[9] for b in rows)} if rows else None)
            for t in teams:
                for p in sides[mid, t]:
                    season[p][6] += 1
                    squads[TEAMS[t]][p] = squads[TEAMS[t]].get(p, 0) + 1
            games.append({"id": mid, "date": str(date), "venue": (venue or "").split(",")[0], "city": city or "", "teams": [TEAMS[t] for t in teams], "names": teams, "xi": [sides[mid, t] for t in teams],
                          "toss": teams.index(toss), "bat": decision == "bat", "win": teams.index(winner) if winner in teams else None, "limit": limit, "inn": inn})
        names = sorted({p for sq in squads.values() for p in sq})
        at = {p: i for i, p in enumerate(names)}
        for g in games:                                                        # names become places in the list, which halves the file
            g["xi"] = [[at[p] for p in x] for x in g["xi"]]
            g["inn"] = [i and {**i, "order": [at[p] for p in i["order"]], "overs": [None if p is None else at[p] for p in i["overs"]]} for i in g["inn"]]
        players = [[p, int(p in away), int(p in gloves), tidy(form[p]["bat"]), tidy(form[p]["bowl"]), season[p]] for p in names]
        for p in names:
            line = lines.setdefault(p, {"teams": {}, "years": [], "best": [0, 0]})
            line["years"].append(y)
            line["best"] = [max(line["best"][0], season[p][0]), max(line["best"][1], season[p][3])]
            line["played"] = line.get("played", 0) + season[p][6]
            for t, sq in squads.items():
                if p in sq:
                    line["teams"][t] = line["teams"].get(t, 0) + sq[p]
        out = {"season": y, "players": players, "squads": {t: sorted((at[p] for p in sq), key=lambda i: -sq[names[i]]) for t, sq in squads.items()}, "matches": games}
        extras = con.execute("SELECT phase, sum(1 - legal_ball), sum(legal_ball), sum(runs_total - runs_batter) FROM deliveries JOIN matches USING (match_id) WHERE innings <= 2 AND season = ? GROUP BY 1", [seasons[y][0][1]]).fetchall()
        out["extras"] = [next([int(a), int(b), int(c)] for q, a, b, c in extras if q == p) for p in PHASES]
        out["year"] = this_year                                                # sets how free-scoring the simulated matches are
        (OUT / f"{y}.json").write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
        index.append({"season": y, "matches": len(games), "teams": {TEAMS[n]: n for g in games for n in g["names"]}, "champion": TEAMS[seasons[y][-1][9]] if seasons[y][-1][9] else None})

    sums = lambda rows: [sum(r[j] for r in rows) for j in range(len(rows[0]))]
    everyone = [[p, display.get(p, ""), int(p in away), int(p in gloves), l["years"], l["teams"], l["played"], sums(career[p]["bat"]), sums(career[p]["bowl"]), l["best"]] for p, l in sorted(lines.items())]
    (OUT / "compare.json").write_text(json.dumps({p: [career[p]["bat"], career[p]["bowl"], season[p] if y == lines[p]["years"][-1] else None] for p in sorted(lines)}, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    (OUT / "players.json").write_text(json.dumps(everyone, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    (OUT / "index.json").write_text(json.dumps(index, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"Wrote {len(index)} seasons, {len(everyone)} players, {sum(os.path.getsize(f) for f in glob.glob(str(OUT / '*'))) // 1024} kB")


if __name__ == "__main__":
    main()
