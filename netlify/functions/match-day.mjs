// Today's IPL matches, toss and teams, from Sportmonks. The key stays here: set SPORTMONKS_TOKEN at the host (Vercel or Netlify), never in the page.
// Everyone shares one saved answer for two minutes, so visitors do not use up the plan's calls.
export const IPL = 1, TEAMS = { 2: 'csk', 3: 'dc', 1976: 'gt', 5: 'kkr', 1979: 'lsg', 6: 'mi', 4: 'pbks', 8: 'rcb', 7: 'rr', 9: 'srh' };
export const dayInIndia = at => new Date(at).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/** The eleven who start, or null until exactly eleven are named. */
export const starters = (f, id) => { const l = (f.lineup ?? []).filter(p => p.lineup?.team_id === id && !p.lineup.substitution).map(p => String(p.fullname)); return l.length === 11 ? l : null; };

/** Only what the page needs. A team counts as named once exactly eleven players start. */
export function tidy(fixtures, day) {
  return fixtures
    .filter(f => TEAMS[f.localteam_id] && TEAMS[f.visitorteam_id] && dayInIndia(f.starting_at) === day)
    .sort((a, b) => a.starting_at.localeCompare(b.starting_at))
    .map(f => {
      const ids = [f.localteam_id, f.visitorteam_id];
      const subs = id => (f.lineup ?? []).filter(p => p.lineup?.team_id === id && p.lineup.substitution).map(p => String(p.fullname));
      return {
        id: f.id, starts: f.starting_at, city: f.venue?.city ?? '',
        teams: ids.map(id => TEAMS[id]),
        toss: ids.includes(f.toss_won_team_id) && ['batting', 'bowling'].includes(f.elected)
          ? { won: TEAMS[f.toss_won_team_id], chose: f.elected === 'batting' ? 'bat' : 'bowl' } : null,
        named: ids.map(id => (starters(f, id) ? { xi: starters(f, id), subs: subs(id) } : null)),
      };
    });
}

export const answer = (body, status, seconds) => Response.json(body, { status, headers: {
  'Cache-Control': 'public, max-age=0, must-revalidate',
  'Netlify-CDN-Cache-Control': seconds ? `public, durable, s-maxage=${seconds}, stale-while-revalidate=${seconds}` : 'no-store',
  'Vercel-CDN-Cache-Control': seconds ? `public, s-maxage=${seconds}, stale-while-revalidate=${seconds}` : 'no-store',
} });

/** These answers depend on nothing the visitor sends, so only plain GET and HEAD requests are served. */
export const refuse = req => (req && !['GET', 'HEAD'].includes(req.method) ? new Response(null, { status: 405, headers: { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' } })
  : req && new URL(req.url).search ? new Response(null, { status: 400, headers: { 'Cache-Control': 'no-store' } }) : null);

export default async req => {
  const no = refuse(req); if (no) return no;
  const token = process.env.SPORTMONKS_TOKEN;
  if (!token) return answer({ connected: false }, 200, 0);
  const now = Date.now(), url = new URL('https://cricket.sportmonks.com/api/v2.0/fixtures');
  // A day either side, because their dates are in UTC; tidy() keeps today in India.
  url.search = new URLSearchParams({
    api_token: token, include: 'venue,lineup', 'filter[league_id]': IPL,
    'filter[starts_between]': `${dayInIndia(now - 864e5)},${dayInIndia(now + 864e5)}`,
  });
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`status ${r.status}`);
    return answer({ connected: true, matches: tidy((await r.json()).data, dayInIndia(now)) }, 200, 120);
  } catch (e) {
    console.error('Match data failed:', e.name, /^status \d+$/.test(e.message) ? e.message : '');   // never the address: it holds the key
    return answer({ connected: true, failed: true }, 502, 30);
  }
};

export const config = { path: '/api/match-day' };
