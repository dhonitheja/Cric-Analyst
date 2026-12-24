/* What to enter next when the room follows a script or a feed instead of the host's typing. One action at a time, or null to wait. */
import { samePlayer } from './engine.js';
import { DEMO } from './demo.js';

export function nextDemo(s) {
  const d = DEMO[s.n - (s.lot ? 1 : 0)]; if (!d || s.paused || s.ended) return null;
  if (!s.lot) return { k: 'lot', player: d.player, base: d.base, line: Math.max(d.base * 2, 300) };
  const at = d.bids.findIndex(([t, a]) => t === s.lot.team && a === s.lot.bid), next = d.bids[at + 1];
  return next ? { k: 'bid', team: next[0], amount: next[1] } : d.bids.length ? { k: 'sold', team: s.lot.team, amount: s.lot.bid } : { k: 'unsold' };
}
/** f: the answer of /api/auction-live. */
export function nextLive(s, f) {
  if (s.paused || s.ended) return null;
  if (s.lot) {
    const end = f.sold.find(x => samePlayer(x.player, s.lot.player));
    if (end) return end.price ? { k: 'sold', team: end.team, amount: end.price } : { k: 'unsold' };
    return f.lot && samePlayer(f.lot.player, s.lot.player) && f.lot.team && f.lot.bid >= s.lot.base && (f.lot.bid !== s.lot.bid || f.lot.team !== s.lot.team) ? { k: 'bid', team: f.lot.team, amount: f.lot.bid } : null;
  }
  const missed = f.sold.find(x => !s.lots.some(l => samePlayer(l.player, x.player))), up = missed ?? (f.lot && !s.lots.some(l => samePlayer(l.player, f.lot.player)) ? f.lot : null);
  return up && { k: 'lot', player: up.player, base: up.base };
}
