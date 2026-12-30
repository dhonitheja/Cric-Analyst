// The IPL season's matches and results, for the predictions room. Same key and rules as match-day.mjs; one saved answer for five minutes.
import { IPL, TEAMS, answer, dayInIndia, refuse, starters } from './match-day.mjs';

const at = s => Date.parse(/Z|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
/** Fixtures as the page wants them. A result is given only for a finished match, and a missing part stays null rather than being guessed. */
export const season = fixtures => fixtures.filter(f => TEAMS[f.localteam_id] && TEAMS[f.visitorteam_id] && Number.isFinite(at(f.starting_at)) && !['Postp.', 'Cancl.'].includes(f.status)).map(f => {
  const ids = [f.localteam_id, f.visitorteam_id], over = f.status === 'Finished', off = f.status === 'Aban.' || (over && !ids.includes(f.winner_team_id));
  const first = (Array.isArray(f.runs) ? f.runs : f.runs?.data ?? []).find(r => r.inning === 1);
  return {
    teams: ids.map(id => TEAMS[id]), starts: at(f.starting_at),
    result: over || off ? {
      toss: ids.includes(f.toss_won_team_id) ? TEAMS[f.toss_won_team_id] : null, win: off ? 'none' : TEAMS[f.winner_team_id],
      score: Number.isInteger(first?.score) ? first.score : null, xi: Object.fromEntries(ids.map(id => [TEAMS[id], starters(f, id)]).filter(([, l]) => l)),
    } : null,
  };
});

export default async req => {
  const no = refuse(req); if (no) return no;
  const token = process.env.SPORTMONKS_TOKEN;
  if (!token) return answer({ connected: false }, 200, 0);
  const year = dayInIndia(Date.now()).slice(0, 4), seen = new Map();
  try {
    // Their page size is not documented, so pages are read until one brings nothing new.
    for (let page = 1; page <= 10; page++) {
      const url = new URL('https://cricket.sportmonks.com/api/v2.0/fixtures');
      url.search = new URLSearchParams({ api_token: token, include: 'lineup,runs', 'filter[league_id]': IPL, 'filter[starts_between]': `${year}-01-01,${year}-12-31`, page });
      const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(`status ${r.status}`);
      const fresh = (await r.json()).data.filter(f => !seen.has(f.id)); if (!fresh.length) break;
      fresh.forEach(f => seen.set(f.id, f));
    }
    return answer({ connected: true, matches: season([...seen.values()]) }, 200, 300);
  } catch (e) {
    console.error('Season data failed:', e.name, /^status \d+$/.test(e.message) ? e.message : '');   // never the address: it holds the key
    return answer({ connected: true, failed: true }, 502, 30);
  }
};

export const config = { path: '/api/season' };
