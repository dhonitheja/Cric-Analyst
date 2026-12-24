# IPL AI Analyst

Give it an IPL squad and it picks the best team it can: the playing XI, the Impact Player, the batting order and a 20-over bowling plan.

**[Open the website](https://cric-analyst.netlify.app/)**

## What it does

- **Picks a team** for each of the ten IPL 2027 squads, batting first or bowling first.
- **Follows the rules:** four overseas players at most, four overs per bowler, a wicketkeeper, and nobody bowling two overs in a row.
- **Re-picks the team** when you rule a player out.
- **Answers "Why not him?"** for any player it left out.
- **Helps plan a match:** suggested fields, which bowlers to attack, and what each ground favours.
- **Shows IPL records** for batters, bowlers and grounds.
- **Has a two-over match to play**, against the computer or a friend online, with super overs, gully rules and a best of three.
- **Has the Dugout**, a private club for friends: chat, predictions on real IPL matches, leagues, mock auctions, badges and rivalries.

## How it works

1. It reads every ball of 1,243 IPL matches from [Cricsheet](https://cricsheet.org).
2. It rates each player in the powerplay, middle and last five overs. Recent matches count more.
3. An exact optimizer finds the highest-rated team that follows every rule.

Math picks the team. AI never chooses a player; it can only explain the result.

## What it does not do

It does not predict who wins. On IPL 2025 and 2026 it matched about 9 of the 12 players each team really used. Repeating the team's last twelve matched more, about 10 or 11.

It also does not know about injuries, dew or auction prices.

## Run it yourself

You need Python 3.11, and Node.js for the website.

```bash
pip install -r requirements.txt
python -m cricket_ai.ingest                                   # download the match data
python -m cricket_ai.pick configs/squads/ipl_2027/csk.json    # pick a team

npm install
npm run dev                                                   # open the website locally
```

Full method, test results and limits: [docs/details.md](docs/details.md).

Built with Python, DuckDB, SciPy, React and Three.js. Match data from Cricsheet, under the Open Data Commons Attribution License.
