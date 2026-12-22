"""Coach briefing: five bullets that explain a team the solver has already chosen.

The LLM only sees the facts below and only returns text, so it cannot change the team.
Its answer is used only if it has exactly five bullets, names nobody outside the facts
and quotes no number that is not in the facts. Anything else (no key, network error,
rate limit, bad answer) gives the template briefing instead.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import time
from pathlib import Path

import duckdb
import pandas as pd
from pydantic import BaseModel, Field

from .solver import PHASES, Selection

MODEL = "claude-opus-5-6"
CACHE_DIR = Path("data/llm_cache")
MAX_CALLS_PER_HOUR = 20

SYSTEM = """You brief a cricket coach on a team that an optimiser has already picked.
Write exactly 5 short bullets (one or two plain sentences each) from the JSON facts:
the batting order, the bowling plan, the Impact Player swap and why that starter goes off,
the venue (say so if there is no venue data), and the main weakness or doubt in the numbers.

Rules:
- Name only players who appear in the JSON. Never mention any other player, past or present.
- The team is final. Do not suggest changes, alternatives or other players.
- Use only numbers that appear in the JSON, written as digits. Do not calculate new ones.
- Do not add outside knowledge about players, form, injuries, pitch or weather.
- Ratings are runs per 100 balls better (+) or worse (-) than the league average.
- Scores are model estimates for comparing options, not predictions."""

# Capitalised words that are not names, beyond those already in the facts.
NOT_NAMES = set("i ipl xi pp mid death impact player powerplay middle overs over bat bowl batting "
                "bowling first second captain wicketkeeper coach model indian premier league".split())


class Briefing(BaseModel):
    bullets: list[str] = Field(min_length=5, max_length=5)


def venue_stats(con: duckdb.DuckDBPyConnection, venue: str, as_of: str) -> dict | None:
    """First-innings average and chase record at grounds whose name contains `venue`."""
    n, avg, decided, chased = con.execute("""
        WITH g AS (SELECT * FROM matches WHERE contains(lower(venue), lower(?)) AND date < CAST(? AS DATE)),
        inn AS (SELECT match_id, batting_team, sum(runs_total) AS runs
                FROM deliveries JOIN g USING (match_id) WHERE innings = 1 GROUP BY 1, 2)
        SELECT count(*), avg(runs), count(winner), count(*) FILTER (winner <> batting_team)
        FROM g JOIN inn USING (match_id)""", [venue, as_of]).fetchone()
    if not n:
        return None
    return {"ground": venue, "ipl_matches": n, "average_first_innings": round(avg),
            "matches_with_a_winner": decided, "won_by_chasing_team": chased}


def build_facts(team: str, as_of: str, rated: pd.DataFrame, sel: Selection,
                keep_replaced: Selection | None, venue: dict | None) -> dict:
    """Everything the briefing may use. `keep_replaced` is the best team in which the
    replaced starter stays on, so the gap is the solver's own reason for the swap."""
    info = rated.set_index("player")
    name = lambda p: info.loc[p, "display_name"]
    per100 = lambda p, kind: {ph: round(100 * float(info.loc[p, f"{kind}_{ph}"])) for ph in PHASES}
    facts = {
        "team": team, "scenario": sel.scenario.replace("_", " ").lower(), "data_before": as_of,
        "model_score": round(sel.objective, 1),
        "batting_order": [{"slot": k, "name": name(p), "batting_rating": per100(p, "bat"),
                           "weighted_balls_faced": round(float(info.loc[p, "bat_n"]))}
                          for k, p in enumerate(sel.batting_order, 1)],
        "bowling_plan": [{"name": name(p), "overs": o, "total_overs": sum(o.values()),
                          "bowling_rating": per100(p, "bowl"),
                          "weighted_balls_bowled": round(float(info.loc[p, "bowl_n"]))}
                         for p, o in sorted(sel.overs.items(), key=lambda kv: -sum(kv[1].values()))],
        "venue": venue,
    }
    if sel.impact_player:
        cost = None if keep_replaced is None else round(sel.objective - keep_replaced.objective, 1)
        facts["impact_swap"] = {
            "impact_player": name(sel.impact_player), "replaced": name(sel.replaced),
            "impact_player_job": "bowl" if sel.scenario == "BAT_FIRST" else "bat",
            "replaced_player_is_a_proven_bowler": bool(info.loc[sel.replaced, "can_bowl"]),
            "runs_lost_if_replaced_player_stays_on": cost,
        }
    return facts


def template_briefing(facts: dict) -> list[str]:
    order, plan, venue = facts["batting_order"], facts["bowling_plan"], facts["venue"]
    top = ", ".join(b["name"] for b in order[:3])
    lead = plan[0]
    bullets = [
        f"Batting ({facts['scenario']}): {top} fill the top 3, with {order[3]['name']} at 4 and {order[4]['name']} at 5.",
        f"Bowling: {', '.join(b['name'] + ' ' + str(b['total_overs']) for b in plan)} overs. {lead['name']} bowls "
        f"{lead['overs']['PP']} in the powerplay, {lead['overs']['MID']} in the middle and {lead['overs']['DEATH']} at the death.",
    ]
    swap = facts.get("impact_swap")
    if swap:
        cost = swap["runs_lost_if_replaced_player_stays_on"]
        why = ("No legal team was found with that starter staying on." if cost is None else
               f"Keeping that starter on would cost {cost} runs on the model's estimate"
               + (", so it is close to a tie." if cost < 1 else "."))
        bullets.append(f"Impact Player: {swap['impact_player']} replaces {swap['replaced']} to {swap['impact_player_job']}. {why}")
    else:
        bullets.append("Impact Player: not used in this match.")
    bullets.append(
        f"Venue: {venue['ground']} averages {venue['average_first_innings']} in the first innings over {venue['ipl_matches']} IPL "
        f"matches; the chasing team won {venue['won_by_chasing_team']} of {venue['matches_with_a_winner']}. The model does not use this."
        if venue else "Venue: no ground data given, so nothing here is adjusted for conditions.")
    thin = min(order[:7], key=lambda b: b["weighted_balls_faced"])
    bullets.append(f"Doubt: {thin['name']} has the least batting data in the top 7 "
                   f"({thin['weighted_balls_faced']} recency-weighted balls), so that rating is the least certain.")
    return bullets


def _words(text: str) -> list[str]:
    return re.findall(r"[^\W\d_]+", text)


def problems(bullets: list[str], facts: dict, known_names: set[str]) -> list[str]:
    """Why these bullets must not be shown (empty list = fine). Fails closed: an odd
    capitalised word is rejected, because it may be a player the JSON does not contain."""
    blob = json.dumps(facts, ensure_ascii=False)
    allowed = {w.lower() for w in _words(blob)} | NOT_NAMES
    numbers = [abs(float(x)) for x in re.findall(r"\d+(?:\.\d+)?", blob)]
    bad = []
    for b in bullets:
        if not 0 < len(b.strip()) <= 400:
            bad.append("empty or over-long bullet")
        for m in re.finditer(r"[^\W\d_]+", b):
            w = m.group()
            if not w[0].isupper() or w.lower() in allowed:
                continue
            starts_sentence = not b[:m.start()].strip(" \"'*-") or b[:m.start()].rstrip(" \"'*")[-1] in ".!?:;\n"
            if w.lower() in known_names or not starts_sentence:
                bad.append(f"name not in the facts: {w}")
        for x in re.findall(r"\d+(?:\.\d+)?", b):
            places = len(x.partition(".")[2])
            if not any(round(n, places) == float(x) for n in numbers):
                bad.append(f"number not in the facts: {x}")
    return bad


def known_player_words(con: duckdb.DuckDBPyConnection) -> set[str]:
    names = con.execute("SELECT DISTINCT player FROM match_players").fetchall()
    return {w.lower() for (n,) in names for w in _words(n) if len(w) > 2}


def _take_call_slot(cache_dir: Path) -> None:
    # ponytail: no file lock, two processes at once could go one call over; lock if this serves the public
    log = cache_dir / "calls.json"
    now = time.time()
    calls = [t for t in (json.loads(log.read_text()) if log.exists() else []) if now - t < 3600]
    if len(calls) >= MAX_CALLS_PER_HOUR:
        raise RuntimeError(f"limit of {MAX_CALLS_PER_HOUR} LLM calls an hour reached")
    log.write_text(json.dumps(calls + [now]))


def _ask_llm(facts_json: str, client=None) -> list[str]:
    if client is None:
        import anthropic
        client = anthropic.Anthropic(api_key=os.environ["ANTHROPIC_API_KEY"], timeout=60, max_retries=1)
    r = client.messages.parse(
        model=MODEL, max_tokens=4000, system=SYSTEM, output_config={"effort": "low"},
        messages=[{"role": "user", "content": facts_json}], output_format=Briefing)
    if r.stop_reason != "end_turn" or r.parsed_output is None:
        raise RuntimeError(f"no usable answer: {r.stop_reason}")
    return r.parsed_output.bullets


def explain(facts: dict, known_names: set[str], client=None,
            cache_dir: Path = CACHE_DIR) -> tuple[list[str], str]:
    """Return (five bullets, where they came from). Never raises because of the LLM."""
    try:
        if client is None and not os.environ.get("ANTHROPIC_API_KEY"):
            raise RuntimeError("ANTHROPIC_API_KEY is not set")
        facts_json = json.dumps(facts, ensure_ascii=False, sort_keys=True)
        key = hashlib.sha256(f"{MODEL}\n{SYSTEM}\n{facts_json}".encode()).hexdigest()
        cache_dir.mkdir(parents=True, exist_ok=True)
        cached = cache_dir / f"{key}.json"
        if cached.exists():
            bullets, source = Briefing.model_validate_json(cached.read_text(encoding="utf-8")).bullets, "LLM, cached"
        else:
            _take_call_slot(cache_dir)
            bullets, source = _ask_llm(facts_json, client), "LLM"
        bad = problems(bullets, facts, known_names)
        if bad:
            raise RuntimeError("answer rejected, " + "; ".join(bad))
        if source == "LLM":
            cached.write_text(Briefing(bullets=bullets).model_dump_json(), encoding="utf-8")
        return bullets, source
    except Exception as e:  # any failure at all must still give the coach a briefing
        return template_briefing(facts), f"template ({type(e).__name__}: {e})"
