# Gully Cric

**Big Talk. Two Overs.** Street cricket in the browser, with a serious IPL analyst at the back of the tea stall.

Give it an IPL squad and it picks the best team it can: the playing XI, the Impact Player, the batting order and a 20-over bowling plan.

**[Open the website](https://cric-anly-7q1k.vercel.app/)**

## What it does

### Pick a team

- **Picks a team** for each of the ten IPL 2027 squads, batting first or bowling first.
- **Follows the rules:** four overseas players at most, four overs per bowler, a wicketkeeper, and nobody bowling two overs in a row.
- **Re-picks the team** when you rule a player out.
- **Answers "Why not him?"** for any player it left out.
- **Helps plan a match:** suggested fields, which bowlers to attack, and what each ground favours.
- **Shows IPL records** for batters, bowlers and grounds.
- **Shows match day conditions:** a weather forecast for the stadium and a pitch note you write yourself. The real toss and playing XI need a data key (see below); without one the page shows a labelled sample.

### Play and meet friends

- **A short match in 3D**, against the computer (friends online are paused for now): two overs, a super over, gully cricket, a best of three, or practice in the nets.
- **Community**, private clubs for friends (paused for now, the page shows what is coming): chat, stickers, predictions on real IPL matches, leagues, mock auctions, badges and rivalries.
- **Auction Adda** (paused for now), a watch party for the real IPL auction. Join with a six-letter code, seal your predictions before each sale, react, roast and collect awards. The host enters each sale, and a rehearsal with made-up players is always labelled.
- **Meme Dugout**, inside Auction Adda. Share Instagram, X, YouTube and GIF links that play in their own official players, make memes, and hold 60-second meme battles.

Nobody needs an account. Without a server, the host's page has to stay open during an Auction Adda party.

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

To run the tests, first `npm run build`, then `python -m pytest -q`.

### Optional connections

The website works without any of these. Add them to the site's environment variables at the host (Vercel or Netlify). The two `VITE_` settings also work locally in a `.env.local` file; see `.env.example`.

| Setting | What it adds |
| --- | --- |
| `SPORTMONKS_TOKEN` | Real toss and playing XI on match day |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Leave empty for now. The server for playing with friends is still being built |
| `AUCTION_FEED_URL`, `AUCTION_FEED_TOKEN` | Live auction sales from a feed you hold a licence for |

Never put a Supabase service role key in a `VITE_` setting: those are visible to everyone.

Full method, test results and limits: [docs/details.md](docs/details.md).

Built with Python, DuckDB, SciPy, React and Three.js. Match data from Cricsheet, under the Open Data Commons Attribution License.
