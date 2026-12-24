/* A friends' league: everyone plays everyone once, then the play-offs. Worked out from confirmed results only. No page code. */
/** Rounds of [a, b]. With an odd number someone rests each round. */
export function rounds(ids) {
  const ring = ids.length % 2 ? [...ids, null] : [...ids], n = ring.length, out = [];
  for (let r = 0; r < n - 1; r++) {
    out.push(Array.from({ length: n / 2 }, (_, i) => (r % 2 ? [ring[n - 1 - i], ring[i]] : [ring[i], ring[n - 1 - i]])).filter(p => p[0] !== null && p[1] !== null));
    ring.splice(1, 0, ring.pop());
  }
  return out;
}
/** Net run rate the IPL way: a side bowled out counts as having faced all its overs. */
const faced = (s, m) => (s.wickets >= m.wickets && !(m.winner !== null && s.runs > Math.min(m.sides[0].runs, m.sides[1].runs)) ? m.overs * 6 : s.balls);
/** results: {fixture id: match card}. sides are matched to members by id. */
export function standings(ids, results) {
  const rows = new Map(ids.map(id => [id, { id, played: 0, won: 0, lost: 0, tied: 0, points: 0, scored: 0, off: 0, given: 0, to: 0 }]));
  for (const m of results) m.sides.forEach((s, i) => {
    const r = rows.get(s.id), o = m.sides[1 - i]; if (!r || !rows.has(o.id)) return;
    r.played++; r.scored += s.runs; r.off += faced(s, m); r.given += o.runs; r.to += faced(o, m);
    if (m.winner === null) { r.tied++; r.points++; } else if (m.winner === i) { r.won++; r.points += 2; } else r.lost++;
  });
  return [...rows.values()].map(r => ({ ...r, rate: (r.off ? 6 * r.scored / r.off : 0) - (r.to ? 6 * r.given / r.to : 0) })).sort((a, b) => b.points - a.points || b.rate - a.rate || b.won - a.won);
}
export const CUPS = { q1: 'Qualifier 1', el: 'Eliminator', q2: 'Qualifier 2', final: 'Final' };
/** The whole league: fixtures with who plays, the table, the play-offs as they become known, and the champion. done: {fixture id: card} */
export function season(league, done) {
  const stage = (key, name, round, a, b) => { const id = `${league.id}:${key}`; return { id, name, round, a, b, when: league.when?.[id] ?? 0, card: done[id] ?? null }; };
  const played = rounds(league.members).flatMap((r, i) => r.map(([a, b]) => stage(`${i + 1}-${a.slice(0, 6)}-${b.slice(0, 6)}`, `Round ${i + 1}`, i + 1, a, b)));
  const table = standings(league.members, played.filter(f => f.card).map(f => f.card)), ready = played.every(f => f.card), top = table.map(r => r.id), cups = [];
  // A tied play-off goes to whoever finished higher, as in the IPL when a Super Over cannot be played.
  const win = f => (!f?.card ? null : f.card.winner === null ? (top.indexOf(f.a) < top.indexOf(f.b) ? f.a : f.b) : f.card.sides[f.card.winner].id), lose = f => { const w = win(f); return w && (w === f.a ? f.b : f.a); };
  if (ready && league.members.length >= 4) {
    const q1 = stage('q1', CUPS.q1, 90, top[0], top[1]), el = stage('el', CUPS.el, 91, top[2], top[3]); cups.push(q1, el);
    if (win(q1) && win(el)) { const q2 = stage('q2', CUPS.q2, 92, lose(q1), win(el)); cups.push(q2); if (win(q2)) cups.push(stage('final', CUPS.final, 93, win(q1), win(q2))); }
  } else if (ready) cups.push(stage('final', CUPS.final, 93, top[0], top[1]));
  const final = cups.find(f => f.id.endsWith(':final'));
  return { ...league, fixtures: [...played, ...cups], table, champion: win(final) };
}
