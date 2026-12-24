/* The server's side of a match: replays what is already in, then judges one new action with the same rules as everywhere else.
   Used by supabase/functions/referee. No page or server code, so tests run it in Node. */
import * as C from './sim.js';
import { createJudge, orderOf } from './judge.js';
import { cards } from '../shared/record.js';

/** events: the bodies already in, in order. seat: who is asking, 0 or 1. Gives {event, card}: event null if it is refused, card when it ends a game. */
export function rule(data, { room, seed }, events, seat, action, at) {
  if (![0, 1].includes(seat) || !action || typeof action !== 'object' || Array.isArray(action)) return { event: null };
  const judge = createJudge(data); let s = C.fresh(seed);
  for (const e of events) { if (e.k === 'run') judge(s, e); s = C.next(s, e); }        // the judge remembers the calls of this ball
  const event = judge(s, { ...action, by: seat });
  if (!event) return { event: null };
  const next = C.next(s, event), over = event.k === 'done' && next !== s && next.phase === 'over';
  return { event, card: over ? cards({ room, seat: 0, seed }, [...events, event], at, (t, k) => data.teams[t].players[orderOf(data, t)[k]].name).at(-1) : null };
}
