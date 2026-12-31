# Gully Cric: details and test results

Picks an IPL Playing XI, Impact Player, batting order and 20-over bowling plan from a franchise squad, using ball-by-ball data and an exact optimizer. **The math picks the team; an AI layer only explains it.** The IPL selection and bowling rules listed below are hard constraints.

> Status: v0.1, the core engine, an LLM coach briefing, a backtest and a website with a 3D ground. Next: dew adjustments.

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
| Nobody is a passenger: whoever does not bowl bats in the top seven | everyone in the twelve |
| Batting first, the Impact Player bowls at least two overs | he comes on only to bowl |
| Overs 16-20 only for bowlers with 12+ recent-weighted balls there (or the squad's four most experienced, if it is short) | per player |
| Captain starts and stays on | lock |
| Bat first: Impact Player comes in to bowl. Bowl first: comes in to bat | scenario-specific eligibility |

It solves in well under a second and can return the top-N distinct alternatives.

## Quick start

```bash
pip install -r requirements.txt
python -m cricket_ai.ingest                                   # downloads Cricsheet data, builds data/ipl.duckdb
python -m cricket_ai.pick configs/squads/ipl_2027/csk.json    # bat-first and bowl-first sheets
python -m cricket_ai.pick configs/squads/ipl_2027/mi.json --top 3 --out "JJ Bumrah"
python -m cricket_ai.pick configs/squads/ipl_2027/csk.json --brief --venue Chidambaram   # adds a coach briefing
python scripts/backtest.py                                    # reproduces the results below
python scripts/backtest.py --pool observed                    # past appearances only; writes data/backtest_observed.csv
python scripts/backtest.py --pool dated --rosters rosters.json # independently sourced match-day rosters
python scripts/backtest.py --batting world                    # batting rated on all T20s, compared with the run above
python scripts/backtest.py --ground                           # bowling moved for the ground, compared with the run above
python scripts/backtest_order.py                              # next-batter backtest, IPL 2025-26
python scripts/backtest_bowl.py                               # next-bowler backtest, IPL 2025-26
python -m pytest -q                                           # rule, leakage, briefing and backtest tests
```

Add another team: `python scripts/make_squad_template.py "Royal Challengers Bengaluru" 2026 configs/squads/ipl_2026/rcb.json`, then fill in the overseas / wicketkeeper / captain flags.

## Two-player match

Play the computer on your own, or a friend live. Two friends play a live match in the browser, on laptops or phones, wherever they are: one bowls, one bats, then they swap. Two overs and three wickets each. Open `game.html` on the website, press "Challenge a friend" and send your friend the link.

- **No server of ours** (`src/engine/link.js`): the page is built to plain static files (`dist/`), so Vercel, Netlify and GitHub Pages can host it. Moves travel, encrypted with a key made from the match code, through three free public message relays, [HiveMQ](https://www.mqtt-dashboard.com), [EMQX](https://www.emqx.com/en/mqtt/public-mqtt5-broker) and [shiftr.io](https://www.shiftr.io/try). Any one is enough. The last one uses port 443, for networks that block unusual ports. They come with no guarantee; if none can be reached, no match can be played.
- **Playing the computer** (`src/engine/bot.js`) needs no connection. It sends the same messages as a second browser, so rules and physics are shared. It mistimes shots like a casual player: in 1,500 simulated innings it scored about 20 in its two overs, usually between 9 and 30.
- A wrong match code gives up after 30 seconds with "No match found".
- The player who starts the match must keep the page open. Either player can refresh and carry on.
- **Physics** (`src/engine/sim.js`): gravity, air drag, bounce, swing and spin, simplified. Pace bowlers bowl at about 124 to 144 km/h, by the style on their record. Fielders speed up before they reach full pace, and can dive. The ball travels to the bat at 45% of real speed on the Standard level and 70% on Pro, because few people can react to full speed through a screen. Pro also has a tighter timing window and no timing ring. After the hit the ball moves at real speed.
- **Skill first:** timing, aim and shot choice decide most of it. The ratings above change the batter's timing window by at most 20% and the bowler's accuracy by at most 32%. Player bodies are generic, not likenesses.
- **Rules:** wides, no-balls, free hits, catches, bowled, run outs and ties. So are lbw, with the ball's path shown, and stumpings off spin. There are no byes or reviews yet.

## Live weather

The Grounds section loads the forecast for the chosen ground and match day from [Open-Meteo](https://open-meteo.com/) (`src/analyst/weather.js`). It needs no key, is free for non-commercial use only and must be credited. The visitor's browser asks Open-Meteo directly, so Open-Meteo sees their IP address. Dew is a rule of thumb that has not been checked against matches, and none of it changes the team sheet.

## Live toss and teams

The "Toss and teams" section compares the named teams with the model's twelve for the same toss. `netlify/functions/match-day.mjs` asks [Sportmonks](https://www.sportmonks.com/cricket-api/indian-premier-league-api/) for today's IPL matches and shares each answer with every visitor for two minutes. Without a key the page shows a sample match, marked as made up.

To connect it:

1. Start a Sportmonks cricket plan that includes the IPL and create an API token.
2. At the host (Vercel or Netlify), open the site's environment variables and add `SPORTMONKS_TOKEN` with that token. Never put it in this repository or in the page.
3. Deploy the site again.

This works on Vercel and Netlify. GitHub Pages cannot run the function or hide a key. The format follows the provider's published IPL example and has not been tried with a real key. Teams count as named once exactly eleven starters are listed.

There is no live pitch data. Each ground and day has a pitch note that visitors write for themselves; it stays in their own browser and does not change the team sheet.

## The name and the sign

The site is called Gully Cric. Saved data, the match link's salt, the repository and the web addresses keep their old names, because changing them would lose people's records or break links.

- `public/logo.svg` is the only copy of the logo: a bat, a tennis ball and a wicket made of bricks. The menu, the browser tab, the loading screen and the share pictures all use it. `icon-192.png` (iPhone home screen) and `preview.jpg` (link previews) are pictures of it, so make them again if it changes.
- Page titles and posters use Shrikhand (SIL Open Font License), from sign painting in Gujarat. Newspapers use Fraunces, everything small Barlow and Inter.
- Link previews need a full address, so all eight pages name the Vercel site in `og:image`. Change it there if the main address changes.

## Community (`community.html`)

While playing with friends is paused, the page shows a notice board (`Board.jsx`): ten posters, each "Open now" or "Coming soon". Create Club and Join Club open real forms that are switched off (`Doors.jsx`). The code that will send them is `src/rooms/club.js`. It refuses to run while paused, and no page includes it. Everything below describes the older clubs.


A private club for up to ten friends, joined with a six-letter code or a WhatsApp link. No accounts: each browser makes its own signing key on the first visit.

- **Dressing room:** members, who is here now, open challenges to accept or watch, results, head to head.
- **Talk:** a room for everyone, and rooms for matches and players, with stickers, polls, shared cards, a coin toss and a 3D ground (`src/community/scene.js`).
- **Predictions:** each club calls the toss, playing eleven, winner and first innings total of real IPL matches, with a table for the whole season (points are in `src/community/predict.js`). Calls stay hidden until they close: toss and eleven 35 minutes before the first ball, the rest at the first ball. Without `SPORTMONKS_TOKEN`, a member adds each match and two members must write down the same result. With it, fixtures and results come from `/api/season` (`netlify/functions/season.mjs`), which has not been run with a real key. The time of a call comes from the caller's own clock, so someone technical could cheat.
- **League:** everyone plays everyone, then play-offs. Table and net run rate come only from matches both players' browsers report with the same score.
- **Auction:** a mock auction in play money. Base prices and squad strength come from the ratings that pick the team sheets. Any number of sides can be run by the computer.
- **Beat the Analyst:** decisions with an answer from the model or the ball-by-ball record.

How it works: every browser keeps the whole club as a list of signed entries and swaps what others are missing, encrypted, through the relays above (`src/engine/clubLink.js`, `src/community/club.js`). So nobody can write in somebody else's name, and a club catches up whenever two members are online together. It also means that anyone with the code can read the club, there is nobody to moderate it, and a member's browser data is the only copy. Clearing site data makes a new player.

## Matches

| Mode | |
|---|---|
| Quick match | Two overs, three wickets |
| Super over | Six balls, two wickets |
| Gully cricket | Brick wickets and house rules: one tip one hand, hitting the building is out, a broken window costs runs, last man stands |
| Best of three | First to two wins |
| Practice nets | Batting or bowling only, no result |

The computer has four levels. `src/engine/judge.js` works out every ball from what the players did (ball, aim, timing); a player never sends a score. Between friends it runs in the challenger's browser, so a challenger who edits the page could cheat. To rule that out, connect the server below. The other player's choice of ball stays hidden until it is bowled.

Profile, badges, rivalries and leaderboards are counted from finished matches kept in the browser. They are never mixed with IPL statistics.

## Server for playing with friends (Supabase, being built)

Friends' matches, clubs and auction parties are paused. They will return on a server that decides who is in a room and in which order things happen. Nothing is connected yet.

- `supabase/migrations`: rooms, members, invitations and entries. Browsers can read the rooms they are in and write nothing. A match has 2 people, a club 10 and an auction party 20, and the database itself refuses more. Invitations expire, run out and can be cancelled. Matches and parties are deleted 30 days after their last activity, clubs after 12 months.
- `supabase/functions/tidy`: deletes those rooms and their pictures.
- `supabase/schedule.sql`: runs that once a day.
- `src/rooms`: the browser's side: guest sign-in, invitation links, and one room that stays right when the connection drops or a second window opens. No page uses it yet.
- `dev/rooms.html`: a page to try it with `npm run dev` on a test project. It is not part of the site.
- `supabase/undo.sql`: takes all of it back on a test project, with every room.
- `supabase/unseal.sql`: takes back only the third step, `20261231000000_sealed.sql`, on a test project. Rooms and people stay; calls on matches that have not closed are lost. Put the earlier version of the server function `act` back first.
- `scripts/seat_race.mjs`: signs in 50 players beforehand, then lets them join one room at the same moment, and more, on a test project.
- `tests/rooms_later.sql`: shows that people watching, reactions and banter can be added without changing what is there. An entry is only what changes the game; talk gets its own table, watchers their own channel.
- `supabase/old`: the first design. Do not set it up on any project. It stays only because its tests check match and auction rules that are still used.

Leave `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` empty: the pages do not use the new rooms yet.

Database tests: `npm install --no-save embedded-postgres@17.12.0-beta.19 @electric-sql/pglite`, then `python -m pytest -q tests/test_rooms.py tests/test_server.py tests/test_adda.py`.

## Backtest: IPL 2025 and 2026

For a stricter availability check, `--pool observed` permits only players who appeared for that team earlier in the season. It has no future-squad leakage, but excludes debutants and only scores matches whose full actual twelve are in that observed pool. It is a conservative proxy, not proof of who was fit or contracted. `--pool dated` requires a sourced roster for every team sheet and writes a separate CSV. Each player needs a Cricsheet name and ID, an HTTPS source URL, and the source's publication date before the match. The loader checks identity and dates, but cannot verify that the page really supports the claim or that a registered player was fit to play. Build this file from independently dated squad and availability sources; do not derive it from the match being evaluated. The figures below remain from the season-pool run until the dated roster is complete and rerun.

Dated roster format (the example shows the shape, not a complete roster):

```json
{"1473438": {"Kolkata Knight Riders": {"players": {
  "A Player": {"id": "Cricsheet person ID", "url": "https://source.example/dated-squad", "published": "2025-03-16"}
}}}}
```

The observed-pool run scores 128 of 296 team sheets: the model shares 10.0 of 12 players with the actual team and a random 12 from the pool shares 8.6. On the **same 122 sheets with a previous recorded twelve**, the model shares 10.0, random shares 8.6, and repeating the previous twelve shares 11.0. Both baseline values are saved beside the model result in `data/backtest_observed.csv`. Another 123 sheets cannot be compared because the actual team includes someone who had not previously appeared for that side that season; 19 have no prior roster, 16 did not use an Impact Player, and 10 produce no legal model team. These results describe a selected subset, so they are not a replacement for a sourced match-day roster backtest.

When a squad player has a Cricsheet person ID in `configs/player_styles.json`, the picker now checks that the ID and IPL name agree with earlier match records before assigning ratings. A mismatch stops the run instead of silently giving that player a newcomer prior. The 24 players without an ID or IPL record remain unresolved; check their identity when new match data arrives.

For each of the 148 matches, players were rated using only earlier matches. The solver then picked a team, and we compared it with the team that actually played. **This does not show that the model beats coaches, and on this evidence it does not predict results.**

![Number of team sheets by players in common between the model and the actual team](backtest.svg)

| Agreement with the actual XI + Impact Player | Players in common, of 12 |
|---|---|
| Random 12 from the same pool | 7.2 |
| **Model** (271 team sheets) | **9.2** |
| Repeating the team's previous 12 (after each team's first match) | 10.5 |

- **Simply repeating the last team predicts selection better than the model does.** On the 243 sheets where both can be compared, the model gets 9.2.
- **The model's score does not pick winners.** The actual team with the higher score won 53.2% of 124 matches (margin of error 8.8 points), which is not distinguishable from a coin toss.
- **Our teams score higher on the model's own scale (−15.0 against −19.9 runs on average). That is expected, not evidence:** the solver maximises that score. It picks from a season-long pool that can include players who were injured or had not yet joined.

| Team | Model often picked, team left out | Team often picked, model left out |
|---|---|---|
| Gujarat Titans | K Khejroliya (21 sheets) | R Tewatia (24), Arshad Khan (12) |
| Punjab Kings | LH Ferguson (21), Harpreet Brar (19) | M Jansen (24), Vijaykumar Vyshak (12), N Wadhera (12) |
| Lucknow Super Giants | M Siddharth (12) | RR Pant (13) |
| Royal Challengers Bengaluru | Rasikh Salam (15), PD Salt (12) | Suyash Sharma (11) |

Agreement was highest for Rajasthan Royals (9.8) and lowest for Chennai (8.4) and Mumbai (8.5).

The no-passenger and death-over rules were added after a reader pointed out picks that neither bowled nor batted high. The 12-ball bar was chosen on IPL 2023 and 2024, where captains gave 86% of the last five overs to bowlers who cleared it. Agreement on 2025 and 2026 went from 9.13 to 9.21, too small a change to call an improvement. The later rule that a bowling Impact Player bowls at least two overs left it at 9.20. That rule often changes only who is named Impact Player: the same twelve can score the same with a one-over bowler starting instead.

**What was left out.** 25 of 296 team sheets are not compared: in 16 the team used no Impact Player, and in 9 early-season games the model found no legal team because the pool had only 5 proven bowlers.

**Assumptions.** Captains are not in the data, so no captain was locked. The actual team was not held to our keeper, six-bowler, no-passenger, two-over and death-over rules, and anyone who bowled that day was allowed to bowl. Overseas and keeper status come from Cricsheet records (`configs/player_facts.json`); two players with only IPL matches on record, A Mhatre and M Tiwari, are unknown and counted as not overseas.

### Would worldwide batting data pick better teams?

No, on this test. Batting was re-rated on all T20s (see Website for the data) and every match was picked again:

| Players in common, of 12 | IPL batting data | All-T20 batting data | Difference (95% interval) |
|---|---|---|---|
| Everyone used that season (271 sheets) | 9.20 | 9.19 | -0.01 (-0.12 to +0.10) |
| Only players already seen that season (128 sheets) | 10.04 | 10.04 | 0.00 (-0.13 to +0.13) |

It was worse in 2025 and better in 2026, which looks like chance. The higher-scoring actual team won just as often as before (53.2%). The all-T20 ratings do predict a batter's next IPL season better, but that did not bring the picks closer to the teams captains chose. The rule set before the run was to switch only for a clear gain, so the picker still uses IPL data. This measures agreement with captains, not whether a team was right.

### Would picking for the ground help?

No, on this test, although the ground effect looks real. For each ground, `cricket_ai/venue.py` measures how much better spin has done there than pace, comparing each bowler with their own average. Settings were chosen on 2023 and 2024 (`scripts/check_grounds.py`), then checked on 2025 and 2026:

- **Spin or pace: it carries over.** The slope was +0.89 (95% interval +0.08 to +1.82, 142 matches), where 1 means the measured lean held up in full and 0 that it was noise.
- **A player's own record at a ground: little or nothing.** Batters +0.37 (-0.03 to +0.78), bowlers -0.08 (-0.58 to +0.40).

Then every match was picked again with bowling ratings moved for the ground (`scripts/backtest.py --ground`):

| Players in common, of 12 | Without the ground | With the ground | Difference (95% interval) |
|---|---|---|---|
| Everyone used that season (271 sheets) | 9.20 | 9.17 | -0.02 (-0.09 to +0.05) |
| Only players already seen that season (128 sheets) | 10.04 | 9.98 | -0.06 (-0.16 to +0.04) |

The rule set before the run was to use the ground only for a clear gain, so the team sheet does not. The website's ground picker shows the lean and the change it would suggest, as advice. This measures agreement with captains, not whether a team was right. Bowling type is known only for players in the current squads, who bowled about 84% of the balls since 2024.

## If the innings does not go to plan

The batting order is a starting plan; captains change it with the match situation. The first team sheet therefore also says who should bat next in three situations: 3 down after 5 overs, 3 down after 11, and 5 down after 17. For each choice of next batter it works out the expected runs in the rest of the innings, ball by ball, from scoring and dismissal rates by phase. It suggests a change only if that adds at least 1 run, and shows how often that player has moved up before.

Checked on the 1,683 times a new batter came in during IPL 2025 and 2026, using only earlier matches:

| Who came in next? | Matches the captain's choice |
|---|---|
| Next player by usual position | 58.8% |
| **Model** | **59.1%** |

- **It is no better than the usual order at predicting captains.** It changed the order 87 times; the captain chose the model's player in 42.5% of those and the usual player in 35.6%. When captains sent someone up 2 or more places (260 times), the model named the same player 24 times.
- **Its run estimates are close on average:** 81.4 expected against 77.6 actual for the rest of the innings.
- Agreeing with captains does not show that a choice was right, and the model ignores the chase target, the pitch, left-right pairs and the bowlers still to come.
- The rates were first pulled toward tail-end batters, which put estimates about 16 runs too low on IPL 2023 and 2024. They are now pulled toward batters in the same part of the order. That change was chosen on 2023 and 2024, although the first version had already been run on 2025 and 2026.

## Who bowls the next over?

A mid-match helper for the fielding captain. Example: MI chase 211 and are 65/0 after 6 overs against CSK.

```bash
python -m cricket_ai.bowl configs/squads/ipl_2026/csk.json --batters "RG Sharma" "RD Rickelton" --overs 6 --used "MJ Henry=3" "KK Ahmed=3" --last "KK Ahmed" --score 65/0 --target 211
```

It plans every remaining over exactly (4-over cap, nobody bowls two in a row) and ranks the choices for the next one. It shows each bowler's IPL record in that part of the innings, their record against both batters, and how similar chases ended. If you leave out `--bowlers`, it uses the model's own team.

**Batter v bowler history is only a small nudge.** On IPL 2023-26, about half of the pairs in a match had never met before. Where a bowler had been clearly on top of a batter (24+ balls, best third), the past edge of about 1.6 runs an over shrank to +0.3 in 2023-24 and -0.3 in 2025-26. Batters who had been on top kept about a fifth of their edge.

Checked on 1,728 overs from the 7th on in IPL 2025 and 2026 chases, using only earlier matches:

| | Overs 7-20 | Last four overs |
|---|---|---|
| Captain chose the model's bowler | 27.8% | 37.0% |
| A random legal choice would match | 21.5% | 26.5% |
| Captain's choice within 0.5 runs of the model's | 79.9% | 89.5% |
| A random legal choice within 0.5 runs | 71.9% | 82.7% |

- **There is no evidence that its choices concede fewer runs.** Overs where captain and model agreed went for the same as the others (gap 0.0 runs an over, standard error 0.25). In the last four overs they went for 0.4 fewer, with a standard error of 0.5.
- Most choices are close, so the plan matters more for not running out of good death overs than for any single over.
- It cannot suggest field settings: the data has no fielder positions. It also has no bowler type (pace or spin), pitch or dew.
- The target is used for the required rate and the similar chases, not for the choice of bowler.

## Website

```bash
npm install                                                  # install React and Vite
npm run dev                                                  # local dev server (all pages)
npm run build                                                # production build to dist/
python -m cricket_ai.world                                   # other T20 data for fields and records, about 45 MB, one minute
python scripts/export_web.py                                 # rebuild public/data.json after new data, squads or solver changes (about 2.5 minutes)
python scripts/export_stats.py                               # rebuild public/stats.json for career and ground records
```

The chosen team stands on a 3D ground in batting order. You can switch team and toss, send on the Impact Player, watch the bowling plan bowled over by over, see a suggested field for any batter against any bowler, on a map and in 3D, open a player's numbers, rule out one player and see the full re-pick, and read the bowling plan, batter v bowler records and backtest.

- It is a static page (HTML, CSS, JavaScript and a bundled copy of Three.js), so any static host can serve it. Two things come from other sites: the forecast (see Live weather) and, in Auction Adda, a post whose Play button somebody presses. `privacy.html` tells visitors the same.
- Every team sheet is solved in advance by the Python engine. The page itself never picks a player, and it covers one absence at a time.
- "Why not him?" explains any player left out: the export re-solves the team with that player forced in, and the page shows what it costs and who makes way.
- The address keeps the team, toss and ruled-out player (`?team=kkr&toss=bowl`), so a link opens the same sheet.
- The briefing on the page is always the template, so the site makes no paid API calls.
- Fields are ordinary coaching fields, not learned: the data has no shot directions or fielder positions. The bowler type, phase and ratings choose the field. An entered match situation can make it more attacking or defensive, and a bowling plan (yorkers, short, wide, slower balls) swaps in its own field.
- Fields and all-T20 records use 8,286 matches: the IPL, internationals between full members and 18 other leagues. Each league is adjusted for its gap to the IPL. **The team picker does not use this data** (see "Would worldwide batting data pick better teams?"). Rating players before each season and comparing with what they then did (`scripts/check_world.py`), the correlation for batting rose from 0.23 with IPL data alone to 0.28 on IPL 2025-26, and for bowling barely moved (0.19 to 0.20). The weights were chosen on 2023-24.
- "Plan the match" takes any two teams and either innings: which bowlers to attack or respect in their planned overs, and what a wicket costs at each stage, from full first innings since 2023. Records against kinds of bowling are shown as history only. Over 42,799 balls of IPL 2023-26 they had no link with later results (`scripts/check_types.py`, correlation 0.002), so no plan uses them.
- 24 of the 249 players could not be matched to a Cricsheet ID, so they have no T20 record on the page.
- Figures are generic poses based on each player's job, not likenesses. Without WebGL the page still works, minus the 3D ground.

### Security headers

`vercel.json` and `netlify.toml` send them; GitHub Pages cannot send headers. Vercel enforces the full content policy. On Netlify it only reports: a page that would break one of its rules says so in the browser's console and still works. A new outside address, or a change to the small theme script in the page heads, needs a change in both files too; `tests/test_site_headers.py` fails until they agree. The servers for playing with friends are not in it while that is paused.

### Hosting on Vercel

`vercel.json` holds the build command, the headers and the page addresses without `.html` (`/game`, `/auction-adda` and so on). The three functions are written once, in `netlify/functions`; the files in `api` hand them to Vercel. An unknown address gets `public/404.html`. Vercel does not run the tests itself, so it must build from this repository's `main`, which accepts only commits that passed them on GitHub.

### Going back to an earlier version

- **Vercel:** Deployments, open the menu of the previous production deployment, "Instant Rollback". The free plan can go back one deployment only, and after it new merges no longer go live until you promote a deployment.
- **Netlify:** Deploys, choose the last good production deploy, "Publish deploy". No new build is needed. Then lock publishing, or the next merge replaces it.
- **GitHub Pages:** open a pull request that reverts the merge (`git revert -m 1 <merge commit>`). It is published after the tests pass on `main`.
- What people saved is in their own browsers and is not touched by either. Links to matches made by this version have the code after `#`; versions before it only read it after `?` and open the ordinary Play page.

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
- Team sheets don't adjust for the ground (tested, see "Would picking for the ground help?"), dew, opposition or batter-vs-bowler matchups (the next-over helper uses matchups as a small nudge).
- A newcomer with no IPL record has no usual batting position, so the solver can place them anywhere at no cost. Proven bowlers who have never batted are assumed to bat at 10.
- The IPL 2027 squads (`configs/squads/ipl_2027/`) cover all ten teams and come from team announcements, Wikipedia, a fan-made site and press reports after the 16 December 2026 auction; each file names its sources. Overseas and wicketkeeper flags are hand-entered. Injuries and later replacements are not tracked.
- Player photos cover 75 of the 249 players and come from Wikimedia Commons under free licences; the rest show initials. `scripts/fetch_player_photos.py` checks the licence, the author and that the source names the player. It cannot check the face, so a person must look at new photos before they are published. Credits are at the foot of the website.
- 48 of the 249 players in the ten squads have never played in the IPL. The website lists them, with their other T20 records where known, but never picks them; `pick.py` still can, as a tie-break with nothing behind it.
- Delhi have only five bowlers with enough recent IPL balls to pass the usual bar, and the rules need six. For a squad that short, the bar is halved, so some Delhi bowling ratings rest on little data.
- Scores are model estimates for comparing options, not match predictions.

## Data

Ball-by-ball data from [Cricsheet](https://cricsheet.org), used under the Open Data Commons Attribution License.

## Auction Adda (`/auction-adda`)

A watch party for the real IPL auction. Code in `src/adda/`, its own page, nothing shared with the match game.

- `engine.js` and `meme.js` are the rules. A party is one ordered list of events; an authority checks each action and adds to the list, and every screen folds the same list. Predictions stay with the authority until they lock.
- `score.js` works out points, receipts, moods, report cards and awards from that list. `lines.js` holds the roasts.
- **Without Supabase** (`room.js`) the host's browser is the authority. The host's page has to stay open; actions wait and are sent again when it comes back. Actions are signed, everything is encrypted with a key made from the party code, and predictions are encrypted to the host alone. Two limits: a host with developer tools could read sealed predictions, and somebody removed from a party still knows its code, so start a new party to shut them out completely.
- **With Supabase** (`cloud.js`) the edge function `adda` is the authority, so neither limit applies. This first version is kept in `supabase/old` and must not be set up; see "Server for playing with friends".
- **Sales** are typed in by the host, or come from a licensed feed through `netlify/functions/auction-live.mjs`. The rehearsal uses made-up players and is labelled on every screen.

### Meme Dugout

- `links.js` recognises Instagram, X, YouTube, GIPHY and Tenor links and keeps only the kind and the post's number. Player addresses are built from those, never taken from a message. Other https links become a card with a button.
- Posts play in each platform's own frame, sandboxed, after a press of Play. Names and "deleted or private" come from the official oEmbed answers. No platform HTML or script runs in the page, and no media is copied.
- Pictures are checked by content, redrawn as a JPEG of at most 110 kB (which drops location data) and named by their SHA-256. They go over the encrypted link, or into a private Supabase bucket. An animated GIF file cannot be uploaded; share its GIPHY or Tenor link.
- `public/adda.webmanifest` makes the page installable and adds it to Android's share menu. iPhones do not offer that to websites, so paste the link there. There is no offline mode: a party needs a connection.
