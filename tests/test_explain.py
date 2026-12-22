"""The briefing must never name an outside player, invent a number, or fail without the LLM."""
import json

import anthropic
import httpx2
import pytest

from cricket_ai import explain as ex
from cricket_ai.solver import solve
from tests.test_rules import RULES, exposure, random_squad

KNOWN = {"kohli", "bumrah", "short"}


@pytest.fixture
def facts():
    sq = random_squad(4)
    sq["display_name"] = ["Player " + "ABCDEFGHIJKLMNOPQRSTUV"[i] * 3 for i in range(len(sq))]
    sq["bat_n"], sq["bowl_n"] = 100.0, 90.0
    best = solve(sq, exposure(), "BAT_FIRST", RULES)[0]
    keep = solve(sq, exposure(), "BAT_FIRST", RULES, locked_in=[best.replaced])[0]
    venue = {"ground": "Testground", "ipl_matches": 98, "average_first_innings": 166,
             "matches_with_a_winner": 96, "won_by_chasing_team": 45}
    return ex.build_facts("Test Team", "2026-05-01", sq, best, keep, venue)


def client(bullets=None, status=200, stop="end_turn", sent=None):
    """The real SDK talking to a fake server, so the request and parsing are exercised too."""
    def handler(request):
        if sent is not None:
            sent.append(json.loads(request.content))
        if status != 200:
            return httpx2.Response(status, json={"type": "error", "error": {"type": "api_error", "message": "down"}})
        return httpx2.Response(200, json={
            "id": "msg_1", "type": "message", "role": "assistant", "model": ex.MODEL, "stop_reason": stop,
            "stop_sequence": None, "usage": {"input_tokens": 1, "output_tokens": 1},
            "content": [{"type": "text", "text": json.dumps({"bullets": bullets})}]})
    return anthropic.Anthropic(api_key="test", max_retries=0,
                               http_client=httpx2.Client(transport=httpx2.MockTransport(handler)))


def good(facts):
    swap = facts["impact_swap"]
    return [f"{facts['batting_order'][0]['name']} opens.", f"{swap['impact_player']} replaces {swap['replaced']}.",
            "Testground averages 166 over 98 matches.", "The bowling plan covers all phases.", "Ratings are estimates."]


def test_good_answer_is_used_then_cached(facts, tmp_path):
    sent = []
    c = client(good(facts), sent=sent)
    assert ex.explain(facts, KNOWN, c, tmp_path) == (good(facts), "LLM")
    assert ex.explain(facts, KNOWN, c, tmp_path) == (good(facts), "LLM, cached")
    assert len(sent) == 1
    assert "Name only players who appear in the JSON" in sent[0]["system"]
    assert json.loads(sent[0]["messages"][0]["content"]) == facts
    assert sent[0]["output_config"]["format"]["type"] == "json_schema"
    assert sent[0]["output_config"]["effort"] == "low"


@pytest.mark.parametrize("bad", [
    "Kohli should open instead.",           # known IPL player at the start of a sentence
    "It is time to bring in Zzyzx.",        # unknown capitalised word
    "Expect about 7777 runs.",              # number that is not in the facts
    "",
])
def test_bad_bullets_fall_back_to_the_template(facts, tmp_path, bad):
    bullets, source = ex.explain(facts, KNOWN, client(good(facts)[:4] + [bad]), tmp_path)
    assert bullets == ex.template_briefing(facts) and source.startswith("template")
    assert [p.name for p in tmp_path.iterdir()] == ["calls.json"]  # rejected answers are not cached


@pytest.mark.parametrize("kwargs", [
    {"bullets": ["only one"]}, {"status": 500}, {"status": 401},
    {"bullets": ["a"] * 5, "stop": "refusal"}, {"bullets": ["a"] * 5, "stop": "max_tokens"}])
def test_llm_failures_fall_back_to_the_template(facts, tmp_path, kwargs):
    bullets, source = ex.explain(facts, KNOWN, client(**kwargs), tmp_path)
    assert bullets == ex.template_briefing(facts) and source.startswith("template")


def test_no_key_makes_no_call_and_still_briefs(facts, tmp_path, monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    bullets, source = ex.explain(facts, KNOWN, cache_dir=tmp_path)
    assert bullets == ex.template_briefing(facts) and "ANTHROPIC_API_KEY" in source
    assert not list(tmp_path.iterdir())


def test_rate_limit(facts, tmp_path, monkeypatch):
    monkeypatch.setattr(ex, "MAX_CALLS_PER_HOUR", 1)
    sent = []
    c = client(good(facts), sent=sent)
    ex.explain(facts, KNOWN, c, tmp_path)
    _, source = ex.explain({**facts, "team": "Other Team"}, KNOWN, c, tmp_path)
    assert "limit" in source and len(sent) == 1


def test_template_names_no_outside_player(facts):
    bullets = ex.template_briefing(facts)
    assert len(bullets) == 5
    assert not [p for p in ex.problems(bullets, facts, KNOWN) if p.startswith("name")]


def test_facts_name_only_the_chosen_twelve(facts):
    names = {b["name"] for b in facts["batting_order"] + facts["bowling_plan"]}
    names |= {facts["impact_swap"]["impact_player"], facts["impact_swap"]["replaced"]}
    assert len(names) == 12
    assert facts["impact_swap"]["runs_lost_if_replaced_player_stays_on"] >= 0
