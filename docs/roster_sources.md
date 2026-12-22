# Dated roster evidence

The backtest's `--pool dated` input is intentionally empty until each match-day
roster has evidence published before that match. A season squad announcement
establishes registration at that date; it does not establish match-day fitness
or availability. Do not copy the played XI from the match being scored into
the candidate roster.

Starting primary sources:

| Published | Evidence | Scope |
| --- | --- | --- |
| 2024-10-31 | [IPL 2025 retentions](https://www.iplt20.com/news/article/tata-ipl-2025-player-retentions-list-announced) | Retained players only, before the 2025 auction |
| 2024-11-25 | [IPL 2025 auction teams](https://www.iplt20.com/auction/2025/teams) | Auction squads; check later replacements |
| 2025-03-16 | [KKR replace injured Umran Malik with Chetan Sakariya](https://www.iplt20.com/news/article/kkr-pick-chetan-sakariya-as-a-replacement-for-umran-malik) | KKR change before the 2025 opener |
| 2025-11-15 | [IPL 2026 retentions](https://www.iplt20.com/news/article/tata-ipl-2026-player-retentions-announced) | Retained players only, before the 2026 auction |

For each match, collect the latest registered squad, then apply dated signings,
withdrawals, replacements and known injuries before the match. Record the URL
and publication date for every included player. A roster built only from
registration evidence should be described as **eligible**, not **available**.
The validator checks names, Cricsheet IDs, URL shape, and date ordering; a
human must still confirm what each source says.
