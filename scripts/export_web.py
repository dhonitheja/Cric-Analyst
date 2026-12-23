"""Write everything the website shows to public/data.json.

    python scripts/export_web.py      # needs data/ipl.duckdb, data/world.duckdb and data/backtest.csv

The site is static, so each "what if this player is out?" answer is solved here in advance,
one absence at a time. The briefing is always the free template, never the paid LLM.
"""
import json
import os
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache

import duckdb
import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from cricket_ai.bowl import pair_records  # noqa: E402
from cricket_ai.explain import build_facts, template_briefing  # noqa: E402
from cricket_ai.fields import CATCHERS, PLANS, SPOTS, movement  # noqa: E402
from cricket_ai.matchplan import TYPES, facing, innings_values, type_records  # noqa: E402
from cricket_ai.pick import fill_gaps, load_rules, load_squad, rate_squad  # noqa: E402
from cricket_ai.situations import batting_options, batting_rates  # noqa: E402
from cricket_ai.solver import PHASE_OVERS, PHASES, solve  # noqa: E402
from cricket_ai.venue import at_ground, bowling_kinds, ground_facts, ground_matches, ground_records, grounds, lean  # noqa: E402
from cricket_ai.world import COMPETITIONS, DB as WORLD_DB, records, run_split, shrink, world_ratings  # noqa: E402

DB, AS_OF, OUT = "data/ipl.duckdb", "2027-03-01", "public/data.json"
TEAMS = {t: f"configs/squads/ipl_2027/{t}.json" for t in ("csk", "dc", "gt", "kkr", "lsg", "mi", "pbks", "rcb", "rr", "srh")}
SCENARIOS = ("BAT_FIRST", "BOWL_FIRST")


def unrated(con, players: list[str]) -> set[str]:
    """Players with no IPL match before AS_OF. The model knows nothing about them, so any pick would be a coin toss."""
    seen = con.execute("""SELECT DISTINCT player FROM match_players JOIN matches USING (match_id)
                          WHERE date < CAST(? AS DATE) AND list_contains(?, player)""", [AS_OF, players]).fetchall()
    return set(players) - {p for p, in seen}


def legal_order(overs: dict[str, dict[str, int]]) -> list[str]:
    """One over-by-over order that keeps the solver's overs per phase, nobody twice in a row."""
    left = {(p, ph): n for p, o in overs.items() for ph, n in o.items()}
    phases = [ph for ph in PHASES for _ in range(PHASE_OVERS[ph])]

    def fill(done: list[str]) -> list[str] | None:
        if len(done) == len(phases):
            return done
        ph = phases[len(done)]
        # most overs left first, so nobody is stranded with back-to-back overs
        for p in sorted(overs, key=lambda b: -left[b, ph]):
            if left[p, ph] and (not done or done[-1] != p):
                left[p, ph] -= 1
                if found := fill(done + [p]):
                    return found
                left[p, ph] += 1
        return None

    return fill([])


def sheet(con, team, rated, exposure, scenario, rules, rates) -> dict | None:
    found = solve(rated, exposure, scenario, rules)
    if not found:
        return None
    s = found[0]
    keep = solve(rated, exposure, scenario, rules, locked_in=[s.replaced])
    facts = build_facts(team, AS_OF, rated, s, keep[0] if keep else None, None)
    return {
        "xi": s.xi, "impact": s.impact_player, "replaced": s.replaced, "order": s.batting_order,
        "overs": s.overs, "sequence": legal_order(s.overs),
        "score": round(s.objective, 1), "bat": round(s.batting_value, 1), "bowl": round(s.bowling_value, 1),
        "briefing": template_briefing(facts),
        "options": [{"title": o.situation.title, "overs": o.situation.overs_done, "wickets": o.situation.wickets,
                     "usual": o.usual, "best": o.best, "gain": round(o.gain, 1), "balls": round(o.balls),
                     "closest": o.closest, "cost": round(o.closest_cost, 1)}
                    for o in batting_options(con, s.batting_order, AS_OF, rates)],
    }


@lru_cache(maxsize=1)
def rated_team(key: str) -> tuple:
    con = duckdb.connect(DB, read_only=True)
    con.execute("SET threads = 1")
    cfg, squad = load_squad(TEAMS[key])
    known = squad[~squad.player.isin(unrated(con, squad.player.tolist()))]
    rated, exposure = rate_squad(con, known, AS_OF)
    return con, cfg["team"], fill_gaps(rated), exposure, batting_rates(con, known.player.tolist(), AS_OF)


def work(job: tuple[str, str | None]) -> dict:
    """Both team sheets for one team with one player (or nobody) unavailable."""
    key, out = job
    con, team, rated, exposure, rates = rated_team(key)
    rated = rated[rated.player != out]
    return {sc: sheet(con, team, rated, exposure, sc, load_rules(), rates) for sc in SCENARIOS}


def why_not(job: tuple[str, str]) -> dict:
    """What the best team that must include this left-out player looks like, for each toss."""
    key, p = job
    _, _, rated, exposure, _ = rated_team(key)
    out = {}
    for sc in SCENARIOS:
        usual = solve(rated, exposure, sc, load_rules())[0]
        was = {*usual.xi, usual.impact_player}
        if p in was:
            continue
        forced = solve(rated, exposure, sc, load_rules(), included=[p])
        if not forced:
            out[sc] = None
            continue
        now = {*forced[0].xi, forced[0].impact_player}
        out[sc] = {"cost": round(usual.objective - forced[0].objective, 1), "in": sorted(now - was), "out": sorted(was - now)}
    return out


def ground_change(job: tuple[str, str, dict]) -> dict:
    """What a ground would change in one team's two sheets if its lean toward spin or pace were trusted.

    Advice only: with it, scripts/backtest.py --ground agreed less with real teams, so the sheets do not use it."""
    key, _, row = job
    _, _, rated, exposure, _ = rated_team(key)
    ids, out = bowling_kinds(), {}
    kind = {p: ids.get(i) for p, i in rated[["player", "person_id"]].itertuples(index=False)}
    here = at_ground(rated, kind, pd.Series(row))
    for sc in SCENARIOS:
        usual, new = (solve(r, exposure, sc, load_rules())[0] for r in (rated, here))
        same = solve(here[here.player.isin([*usual.xi, usual.impact_player])], exposure, sc, load_rules(), fixed_swap=(usual.impact_player, usual.replaced))[0]
        was, now = ({*s.xi, s.impact_player} for s in (usual, new))
        spin = lambda s: sum(sum(o.values()) for p, o in s.overs.items() if kind[p] == "spin")
        out[sc] = {"in": sorted(now - was), "out": sorted(was - now), "gain": round(new.objective - same.objective, 1), "spin": [spin(usual), spin(new)]}
    return out


def venues(con, squads: dict, ex) -> dict:
    known, edge, facts = grounds(), lean(con, bowling_kinds(), AS_OF), ground_facts(con, AS_OF)
    records = ground_records(con, sorted({p for _, sq in squads.values() for p in sq.player}), AS_OF)
    jobs = [(k, g, edge.loc[g].to_dict()) for g in known for k in squads]
    done = {(k, g): r for (k, g, _), r in zip(jobs, ex.map(ground_change, jobs, chunksize=12))}
    con.register("gm", ground_matches(con))
    most = {k: con.execute("""SELECT ground FROM matches JOIN gm USING (match_id) WHERE ? IN (team1, team2) AND date >= '2025-01-01' AND date < CAST(? AS DATE)
                              GROUP BY 1 ORDER BY count(*) DESC, 1 LIMIT 1""", [cfg["team"], AS_OF]).fetchone()[0] for k, (cfg, _) in squads.items()}
    return {"most": most, "grounds": {g: {
        "name": v["name"], "city": v["city"], "edge": round(6 * float(edge.edge[g]), 2),
        **{c: int(facts.at[g, c]) for c in ("matches", "decided", "chased")}, "first": round(float(facts.at[g, "first"])),
        "change": {k: done[k, g] for k in squads}, "records": records.get(g, {})} for g, v in known.items()}}


def careers(con, players: list[str]) -> dict:
    out = {p: {"runs": 0, "faced": 0, "wickets": 0, "balls": 0, "conceded": 0} for p in players}
    q = """SELECT {who}, {cols} FROM deliveries JOIN matches USING (match_id)
           WHERE date < CAST(? AS DATE) AND list_contains(?, {who}) GROUP BY 1"""
    for p, r, f in con.execute(q.format(who="batter", cols="sum(runs_batter), sum(faced_ball)"), [AS_OF, players]).fetchall():
        out[p] |= {"runs": int(r), "faced": int(f)}
    for p, w, b, c in con.execute(q.format(who="bowler", cols="sum(bowler_wicket), sum(legal_ball), sum(bowler_runs)"),
                                  [AS_OF, players]).fetchall():
        out[p] |= {"wickets": int(w), "balls": int(b), "conceded": int(c)}
    return out


def world(ids: dict[str, str]) -> tuple[dict[str, dict], dict[str, list[int]], dict]:
    """All-T20 ratings and career totals per player, batter-v-bowler totals, and what the database covers."""
    con = duckdb.connect(WORLD_DB, read_only=True)
    r = world_ratings(con, list(ids.values()), AS_OF)
    r["rate"] = shrink(r)
    rate = r.set_index(["id", "kind", "phase"])
    prior = {k: float(shrink(pd.DataFrame({"kind": [k], "n": [0.0], "sv": [0.0]})).iloc[0]) for k in ("bat", "bowl")}
    career, pairs = records(con, list(ids.values()), AS_OF)
    out, split = {}, run_split(con, list(ids.values()), AS_OF)
    for p, i in ids.items():
        rates = {k: [round(100 * float(rate.rate.get((i, k, ph), prior[k]))) for ph in PHASES] for k in ("bat", "bowl")}
        seen = {f"{k}N": round(sum(float(rate.n.get((i, k, ph), 0)) for ph in PHASES)) for k in ("bat", "bowl")}
        out[p] = rates | seen | ({c: int(v) for c, v in career.loc[i].items()} if i in career.index else {"matches": 0}) | ({"split": split[i]} if i in split else {})
    name = {i: p for p, i in ids.items()}
    n, last = con.execute("SELECT count(DISTINCT match_id), max(date) FROM deliveries WHERE date < CAST(? AS DATE)", [AS_OF]).fetchone()
    return (out, {f"{name[a]}|{name[b]}": [int(x) for x in v] for a, b, *v in pairs.itertuples(index=False)},
            {"matches": n, "last": str(last), "comps": list(COMPETITIONS.values())})


def style(p: str, r: pd.Series, s: dict, played: bool, w: dict | None) -> dict:
    """Batting hand, and bowling type for anyone who would be given the ball. None where no source was found."""
    bowls = r.can_bowl or r.bowl_n >= 30 or (w or {}).get("balls", 0) >= 60 or (not played and re.search(r"bowl|all.?round", s.get("role", ""), re.I))
    return {"hand": s.get("hand"), "kind": s.get("kind") if bowls else None, "style": s.get("bowling") if bowls else ""}


def fields(teams: dict) -> dict:
    """Field plans, and where "attack" and "defend" start: the outer thirds of (batter - bowler) rating gaps,
    in runs per 100 balls, over every top-seven batter against every bowler in another team."""
    cuts = {}
    for i, ph in enumerate(PHASES):
        gaps = [a["world"]["bat"][i] - b["world"]["bowl"][i] for t in teams for u in teams if t != u
                for a in teams[t]["players"].values() if a["rated"] and a["slot"] and a["slot"] < 8
                for b in teams[u]["players"].values() if b["bowls"]]
        cuts[ph] = [round(float(np.percentile(gaps, q))) for q in (100 / 3, 200 / 3)]
    return {"spots": SPOTS, "plans": PLANS, "cuts": cuts, "catchers": sorted(CATCHERS),
            "moves": {k + h: movement(k, h) for k in ("pace", "off", "leg") for h in "RL"}}


def match_plan(con, teams: dict, styles: dict) -> dict:
    """What the page needs to plan both innings of any pairing from the two team sheets."""
    seen = type_records(duckdb.connect(WORLD_DB, read_only=True), styles, AS_OF)
    names = sorted({p for t in teams.values() for p in t["players"]})
    return {"share": [[round(float(x), 3) for x in r] for r in facing(con, AS_OF)],
            "runs": [[round(float(x), 1) for x in r] for r in innings_values(con, AS_OF)],
            "types": list(TYPES), "records": {p: [seen.get((p, t), (0, 0, 0)) for t in TYPES] for p in names if any((p, t) in seen for t in TYPES)}}


def main() -> None:
    with open("configs/player_styles.json", encoding="utf-8") as f:
        styles = json.load(f)
    squad_names = [p["name"] for path in TEAMS.values() for p in json.load(open(path, encoding="utf-8"))["players"]]
    ww, pairs, cover = world({p: styles[p]["id"] for p in squad_names if styles.get(p, {}).get("id")})
    con = duckdb.connect(DB, read_only=True)
    squads = {k: load_squad(path) for k, path in TEAMS.items()}
    new = {k: unrated(con, sq.player.tolist()) for k, (_, sq) in squads.items()}
    jobs = [(k, out) for k, (_, sq) in squads.items() for out in [None, *(p for p in sq.player if p not in new[k])]]
    with ProcessPoolExecutor(min(6, max(1, (os.cpu_count() or 2) // 2))) as ex:
        solved = dict(zip(jobs, ex.map(work, jobs, chunksize=11)))
        left_out = [(k, p) for k, p in jobs if p]
        why = dict(zip(left_out, ex.map(why_not, left_out, chunksize=11)))
        at = venues(con, squads, ex)

    teams = {}
    for k, (cfg, sq) in squads.items():
        r = fill_gaps(rate_squad(con, sq, AS_OF)[0]).set_index("player")
        life = careers(con, sq.player.tolist())
        per100 = lambda p, kind: [round(100 * float(r.at[p, f"{kind}_{ph}"])) for ph in PHASES]
        teams[k] = {
            "name": cfg["team"], "season": cfg["season"], "left": cfg["left"],
            "players": {p: {"name": r.at[p, "display_name"], "overseas": bool(r.at[p, "overseas"]),
                            "keeper": bool(r.at[p, "wicketkeeper"]), "captain": bool(r.at[p, "captain"]),
                            "joined": r.at[p, "joined"], "rated": p not in new[k],
                            "bowls": bool(r.at[p, "can_bowl"]),
                            "slot": None if pd.isna(r.at[p, "usual_pos"]) else float(r.at[p, "usual_pos"]),
                            "bat": per100(p, "bat"), "batN": round(float(r.at[p, "bat_n"])),
                            "bowl": per100(p, "bowl"), "bowlN": round(float(r.at[p, "bowl_n"])), **life[p],
                            **style(p, r.loc[p], styles.get(p, {}), p not in new[k], ww.get(p)), "world": ww.get(p)}
                        for p in r.index},
            "sheets": {out or "": solved[k, out] for kk, out in jobs if kk == k},
            "whyNot": {sc: {p: why[kk, p][sc] for kk, p in left_out if kk == k and sc in why[kk, p]} for sc in SCENARIOS},
        }

        teams[k]["batters"] = r.sort_values("usual_pos").index.tolist()
        teams[k]["bowlers"] = r[r.can_bowl].sort_values("bowl_n", ascending=False).index.tolist()

    side = {p: k for k, t in teams.items() for p in t["players"]}
    _, rec = pair_records(con, [p for t in teams.values() for p in t["bowlers"]], list(side), AS_OF)
    allt20 = {k: v for k, v in pairs.items() if side[k.split("|")[0]] != side[k.split("|")[1]]}
    h2h = {f"{ba}|{bo}": list(v) for (bo, ba), v in rec.items() if v[0] and side[ba] != side[bo]}

    bt = pd.read_csv("data/backtest.csv")
    common = bt[bt.status == "ok"].common.astype(int).value_counts().sort_index()
    matches, last = con.execute("SELECT count(*), max(date) FROM matches WHERE date < CAST(? AS DATE)", [AS_OF]).fetchone()
    balls = con.execute("SELECT count(*) FROM deliveries").fetchone()[0]
    data = {"meta": {"matches": matches, "balls": balls, "last": str(last), "world": cover}, "teams": teams, "h2h": h2h, "h2hAll": allt20, "fields": fields(teams), "plan": match_plan(con, teams, styles), "venues": at,
            "backtest": {str(k): int(v) for k, v in common.items()}}
    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Wrote {OUT}: {os.path.getsize(OUT) / 1024:.0f} KB, {len(jobs) * 2} team sheets")


if __name__ == "__main__":
    main()
