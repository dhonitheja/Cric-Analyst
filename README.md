# IPL AI Analyst

Picks an IPL Playing XI, Impact Player, batting order and 20-over bowling plan from a franchise squad, using ball-by-ball data and an exact optimizer. **The math picks the team; an AI layer only explains it.** The IPL selection and bowling rules listed below are hard constraints.

> Status: v0.1, the core engine, an LLM coach briefing and a backtest. Next: venue and dew adjustments, and a Streamlit live demo.

## How it works

```
Cricsheet ball-by-ball JSON (1,243 IPL matches, 2008-2026)
        │  cricket_ai/ingest.py
        ▼
DuckDB  ── matches, deliveries, match_players
        │  cricket_ai/ratings.py
        ▼
Player ratings by phase (powerplay / middle / death)
  runs above average, recency-weighted, shrunk for small samples
        │  cricket_ai/solver.py
        ▼
Mixed-Integer Linear Program (scipy / HiGHS)
  XI + Impact Player + batting order + overs per phase
  every IPL rule as a hard constraint
        ▼
Bat-first and bowl-first team sheets (+ near-optimal alternatives)
```

**Ratings.** For every ball, a batter earns `(runs − season/phase average) − dismissal cost × (out − average out rate)`; a bowler earns the opposite, with wicket credit. Values are weighted by recency (1-year half-life) and pulled toward a replacement-level prior, so 30 good balls can't outrank 900 proven ones. Only data before the `--as-of` date is used.

**Optimizer.** Batting-slot values come from how many balls each slot actually faces per phase in the Impact Player era (2023+). The solver maximises total batting + bowling value subject to:

| Rule | Constraint |
|---|---|
| 11 starters + 1 Impact Player replacing a starter | exact counts |
| Max 4 overseas across XI + Impact Player | so an overseas Impact Player only if ≤3 overseas start |
| 20 overs: 6 powerplay / 9 middle / 5 death | exact |
| Max 4 overs per bowler; only proven bowlers bowl | per player |
| No back-to-back overs | max 3 powerplay and 3 death overs per bowler, which always leaves a legal over order |
| At least 6 bowling options and a wicketkeeper in the fielding side | per scenario |
| Captain starts and stays on | lock |
| Bat first: Impact Player comes in to bowl. Bowl first: comes in to bat | scenario-specific eligibility |

It solves in well under a second and can return the top-N distinct alternatives.

## Quick start

```bash
pip install -r requirements.txt
python -m cricket_ai.ingest                                   # downloads Cricsheet data, builds data/ipl.duckdb
python -m cricket_ai.pick configs/squads/ipl_2026/csk.json    # bat-first and bowl-first sheets
python -m cricket_ai.pick configs/squads/ipl_2026/mi.json --top 3 --out "TA Boult"
python -m cricket_ai.pick configs/squads/ipl_2026/csk.json --brief --venue Chidambaram   # adds a coach briefing
python scripts/backtest.py                                    # reproduces the results below
python -m pytest -q                                           # rule, leakage, briefing and backtest tests
```

Add another team: `python scripts/make_squad_template.py "Royal Challengers Bengaluru" 2026 configs/squads/ipl_2026/rcb.json`, then fill in the overseas / wicketkeeper / captain flags.

## Backtest: IPL 2025 and 2026

For each of the 148 matches, players were rated using only earlier matches. The solver then picked a team, and we compared it with the team that actually played. **This does not show that the model beats coaches, and on this evidence it does not predict results.**

![Number of team sheets by players in common between the model and the actual team](docs/backtest.svg)

| Agreement with the actual XI + Impact Player | Players in common, of 12 |
|---|---|
| Random 12 from the same pool | 7.2 |
| **Model** (271 team sheets) | **9.1** |
| Repeating the team's previous 12 (after each team's first match) | 10.5 |

- **Simply repeating the last team predicts selection better than the model does.** On those same 256 sheets the model gets 9.1.
- **The model's score does not pick winners.** The actual team with the higher score won 53.2% of 124 matches (margin of error 8.8 points), which is not distinguishable from a coin toss.
- **Our teams score higher on the model's own scale (−14.5 against −19.9 runs on average). That is expected, not evidence:** the solver maximises that score. It picks from a season-long pool that can include players who were injured or had not yet joined.

| Team | Model often picked, team left out | Team often picked, model left out |
|---|---|---|
| Gujarat Titans | K Khejroliya (20 sheets) | R Tewatia (25), Arshad Khan (12) |
| Punjab Kings | LH Ferguson (19), Harpreet Brar (19), Yash Thakur (15) | M Jansen (24), Vijaykumar Vyshak (12) |
| Lucknow Super Giants | M Siddharth (10) | RR Pant (13) |
| Royal Challengers Bengaluru | MS Bhandage (13), PD Salt (12) | JM Sharma (18), R Shepherd (11) |

Agreement was highest for Royal Challengers Bengaluru and Gujarat Titans (9.6 each) and lowest for Chennai (8.4) and Mumbai (8.5).

**What was left out.** 25 of 296 team sheets are not compared: in 16 the team used no Impact Player, and in 9 early-season games the model found no legal team because the pool had only 5 proven bowlers.

**Assumptions.** Captains are not in the data, so no captain was locked. The actual team was not held to our keeper and six-bowler rules, and anyone who bowled that day was allowed to bowl. Overseas and keeper status come from Cricsheet records (`configs/player_facts.json`); two players with only IPL matches on record, A Mhatre and M Tiwari, are unknown and counted as not overseas.

## Coach briefing

`--brief` turns the solver's output into five bullets: ratings, bowling plan, venue record, and why the replaced starter goes off (the runs lost if that starter stays on).

- The LLM (Claude) receives the facts as JSON and returns only text, so it cannot change the team.
- The answer is checked with Pydantic, then rejected if it names a player or uses a number that is not in the facts. The name check looks for capitalised words, so it is strict but not perfect.
- With no `ANTHROPIC_API_KEY`, or on any error, you get a template briefing instead.
- Answers are cached in `data/llm_cache`, and new calls are limited to 20 an hour. The API is paid.

## Tests

- **Rule invariants** on 80 random squads in both scenarios: XI size, overseas cap (including the Impact Player rule), batting eligibility, 20 overs with phase splits, 4-over cap, a legal over order with no back-to-back overs, bowling depth, wicketkeeper, captain lock.
- **No look-ahead leakage:** ratings computed on the full database equal ratings computed on a copy containing only past matches.

GitHub Actions runs everything except the leakage tests, which need the database. To run those, build it first with `python -m cricket_ai.ingest`; without it they are skipped, not passed.

## Limitations (honest)

- The bowling plan gives overs per phase, not who bowls each over. A legal order always exists, but it is not printed.
- Ratings don't yet adjust for venue, dew, opposition or batter-vs-bowler matchups.
- A newcomer with no IPL record has no usual batting position, so the solver can place them anywhere at no cost. Proven bowlers who have never batted are assumed to bat at 10.
- Squads are the players each team used in 2026; overseas and wicketkeeper flags are hand-entered. IPL 2027 squads need adding after verification.
- Scores are model estimates for comparing options, not match predictions.

## Data

Ball-by-ball data from [Cricsheet](https://cricsheet.org), used under the Open Data Commons Attribution License.
