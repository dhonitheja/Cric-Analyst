/* Passes on an authorised live auction feed, if one is connected. There is no free public one, so nothing comes with the site: get a licence
   from a data provider and set AUCTION_FEED_URL (and AUCTION_FEED_TOKEN if it needs one) at the host, Vercel or Netlify. They stay on the server.
   The feed, or a small adapter in front of it, answers with amounts in lakh:
   { "at": ISO time, "lot": { "player", "role", "overseas", "base", "bid", "team" } or null, "sold": [{ "player", "role", "overseas", "base", "price", "team" }] }   price 0 is unsold.
   Anything else is dropped. Never invents a value. */
import { refuse } from './match-day.mjs';

const TEAMS = ['csk', 'dc', 'gt', 'kkr', 'lsg', 'mi', 'pbks', 'rcb', 'rr', 'srh'], ROLES = ['bat', 'bowl', 'all', 'keep'];
const money = v => (Number.isInteger(v) && v > 0 && v <= 10000 ? v : 0);
const player = x => (typeof x?.player === 'string' && x.player.trim() ? { name: x.player.trim().slice(0, 40), role: ROLES.includes(x.role) ? x.role : 'bat', overseas: x.overseas === true } : null);
export function read(d) {
  if (!d || !Array.isArray(d.sold) || Number.isNaN(Date.parse(d.at))) return null;
  const lot = player(d.lot), team = t => (TEAMS.includes(t) ? t : '');
  return {
    at: new Date(d.at).toISOString(), lot: lot && money(d.lot.base) ? { player: lot, base: money(d.lot.base), bid: money(d.lot.bid), team: team(d.lot.team) } : null,
    sold: d.sold.slice(-400).map(x => ({ player: player(x), base: money(x?.base), price: money(x?.price), team: team(x?.team) })).filter(x => x.player && x.base && (x.price ? x.team : !x.team)),
  };
}
const say = (body, status = 200, age = 3) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${age}`, 'Vercel-CDN-Cache-Control': `public, s-maxage=${age}` } });
export default async req => {
  const no = refuse(req); if (no) return no;
  const url = process.env.AUCTION_FEED_URL, token = process.env.AUCTION_FEED_TOKEN;
  if (!url) return say({ off: true }, 200, 300);
  try {
    const r = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(6000) }), d = r.ok ? read(await r.json()) : null;
    return d ? say(d) : say({ error: 'The feed gave no usable answer.' }, 502);
  } catch { return say({ error: 'The feed could not be reached.' }, 502); }
};
export const config = { path: '/api/auction-live' };
