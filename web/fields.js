/* Picks a suggested field. Hand-written coaching rules, not learned from data. No page code here, so tests can run it in Node. */
export const MODES = ['attack', 'standard', 'defend'];
export const phaseOf = over => over < 6 ? 'PP' : over < 15 ? 'MID' : 'DEATH';

/* What the match asks for. m: {chase, over: overs bowled, runs, wickets, target, fresh: batter just came in}.
   Returns fix (a mode that settles it) or shift (steps towards attack, -, or defence, +), and the reasons. */
export function situation({ chase, over, runs, wickets, target, fresh }) {
  const need = target - runs, balls = 120 - 6 * over, rate = 6 * need / balls;
  if (chase && need <= 0) return { shift: 0, why: ['The target has already been reached, so the score is ignored.'] };
  const ask = `They need ${need} off ${balls} balls`;
  if (chase && rate <= 6) return { fix: 0, shift: 0, why: [`${ask}, which is comfortable, so only wickets can stop them.`] };
  if (chase && rate >= 12) return { fix: 2, shift: 0, why: [`${ask}, so they have to hit boundaries. Catchers wait on the rope.`] };
  let shift = 0; const why = chase ? [`${ask}.`] : [];
  if (fresh) { shift--; why.push('The batter has just come in.'); }
  if (wickets >= 3 + Math.floor(over / 5)) { shift--; why.push(`${wickets} down after ${over} ${over === 1 ? 'over' : 'overs'} is trouble, so press for another.`); }
  else if (over >= 6 && wickets <= over / 7 && !fresh) { shift++; why.push('They have wickets in hand and can hit out.'); }
  if (over >= 17 && !fresh) { shift++; why.push('In the last three overs every boundary counts.'); }
  return { shift, why };
}

/* Uses all-T20 ratings (world) where a player could be matched, else the IPL ones.
   F: data.fields. q, r: batter and bowler. plan: '' or yorkers, short, wide, slower. match: '' or see situation(). */
export function fieldFor(F, q, r, { phase, plan, match }) {
  const i = ['PP', 'MID', 'DEATH'].indexOf(phase), move = F.moves[r.kind + q.hand];
  const gap = (q.world ?? q).bat[i] - (r.world ?? r).bowl[i], [low, high] = F.cuts[phase], rated = gap <= low ? 0 : gap >= high ? 2 : 1;
  const { fix, shift, why } = match ? situation(match) : { shift: 0, why: [] };
  const mode = MODES[fix ?? Math.max(0, Math.min(2, rated + shift))];
  return { move, mode, rated: MODES[rated], why, spots: spotsFor(F, q, r, phase, mode, plan) };
}
/** Nine fielders for one plan, mirrored for a left-hander. The bowler and the keeper are extra. */
export function spotsFor(F, q, r, phase, mode, plan = '') {
  const move = F.moves[r.kind + q.hand], key = plan ? plan + (move === 'pace' ? '' : ' spin') : move;
  return F.plans[key][phase][mode].map(name => {
    const [x, z] = F.spots[name];
    return { name, x: q.hand === 'L' ? -x : x, z, out: Math.hypot(x, Math.max(Math.abs(z) - 10.06, 0)) > 27.43 };
  });
}
