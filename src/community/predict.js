/* Calls on real IPL matches: what counts, when each one closes, and what it earned. No page code, so tests run it in Node.
   A match is named by its day in India and its two teams, so one a member typed in and the same one from the live feed are one match. */
import { SHORT } from '../analyst/helpers.js';

const MIN = 6e4, IST = 330 * MIN, own = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
/** What can be called, with how long before the first ball it closes. Teams are named at the toss, half an hour before. */
export const PARTS = { toss: { name: 'Toss', shut: 35 * MIN }, xi: { name: 'Playing eleven', shut: 35 * MIN }, win: { name: 'Winner', shut: 0 }, score: { name: 'First innings', shut: 0 } };
export const matchId = (teams, starts) => `${new Date(starts + IST).toISOString().slice(0, 10)}-${[...teams].sort().join('-')}`;
const teamsOf = id => { const m = /^20\d\d-\d\d-\d\d-([a-z]+)-([a-z]+)$/.exec(id); return m && m[1] < m[2] && own(SHORT, m[1]) && own(SHORT, m[2]) ? [m[1], m[2]] : null; };
const runs = v => Number.isInteger(v) && v >= 0 && v <= 400;
const eleven = v => (Array.isArray(v) && v.length === 11 && v.every(p => typeof p === 'string' && p && p.length <= 40) && new Set(v).size === 11 ? [...v].sort() : null);

/** One entry of the club's notebook. Anything against the rules changes nothing. */
export function step(c, by, b, at) {
  if (b.k === 'match') {
    const teams = b.teams;
    if (!Array.isArray(teams) || teams.length !== 2 || teams[0] === teams[1] || !teams.every(t => own(SHORT, t)) || !Number.isFinite(b.starts) || Math.abs(b.starts - at) > 400 * 864e5) return c;
    const id = matchId(teams, b.starts);
    return own(c.matches, id) ? c : { ...c, matches: { ...c.matches, [id]: { id, teams: [...teams], starts: b.starts, by } } };
  }
  const teams = typeof b.match === 'string' && teamsOf(b.match); if (!teams) return c;
  const M = own(c.matches, b.match) ? c.matches[b.match] : null, said = c.outcomes[b.match];
  if (b.k === 'match-off') {
    if (!M || (by !== M.by && by !== c.founder) || agreedOutcome(said)) return c;
    const { [b.match]: _, ...matches } = c.matches, { [b.match]: __, ...outcomes } = c.outcomes; return { ...c, matches, outcomes };
  }
  if (b.k === 'tip') {
    if (said) return c;                                                       // somebody already wrote the result down
    const v = { toss: teams.includes(b.toss) && b.toss, win: teams.includes(b.win) && b.win, score: runs(b.score) && b.score, xi: teams.includes(b.xi?.team) && eleven(b.xi.names) && { team: b.xi.team, names: eleven(b.xi.names) } };
    const mine = { ...c.tips[b.match]?.[by] };
    // Older calls stay, so one changed too late does not wipe out the one made in time.
    for (const k in PARTS) if (v[k] !== false && v[k] != null) mine[k] = [...(mine[k] ?? []).slice(-9), { v: v[k], at }];
    return { ...c, tips: { ...c.tips, [b.match]: { ...c.tips[b.match], [by]: mine } } };
  }
  if (b.k === 'outcome') {
    if (!M || at < M.starts || (b.win !== 'none' && !teams.includes(b.win)) || (b.toss !== null && !teams.includes(b.toss)) || (b.score !== null && !runs(b.score)) || (b.win !== 'none' && (b.toss === null || b.score === null))) return c;
    const xi = Object.fromEntries(teams.map(t => [t, eleven(b.xi?.[t])]).filter(([, l]) => l));
    return { ...c, outcomes: { ...c.outcomes, [b.match]: { ...said, [by]: { toss: b.toss, win: b.win, score: b.score, xi } } } };
  }
  return c;
}

/** The result two members both wrote down. An eleven counts once two agree on it too. */
export function agreedOutcome(said) {
  const all = Object.values(said ?? {}), main = o => JSON.stringify([o.toss, o.win, o.score]);
  const twice = (list, key) => list.find((o, i) => list.some((x, j) => j !== i && key(x) === key(o)));
  const o = twice(all, main); if (!o) return null;
  const xi = {}; for (const t of new Set(all.flatMap(x => Object.keys(x.xi)))) { const l = twice(all.filter(x => x.xi[t]), x => x.xi[t].join()); if (l) xi[t] = l.xi[t]; }
  return { toss: o.toss, win: o.win, score: o.score, xi };
}

/** The club's matches with the live ones laid over them, first to last. The live feed has the last word on times and results. */
export function matches(club, live = []) {
  const all = Object.fromEntries(Object.values(club.matches).map(m => [m.id, { ...m, result: agreedOutcome(club.outcomes[m.id]) }]));
  for (const m of live) { const id = matchId(m.teams, m.starts); all[id] = { ...all[id], ...m, id, live: true, result: m.result ?? all[id]?.result ?? null }; }
  return Object.values(all).sort((a, b) => a.starts - b.starts || (a.id < b.id ? -1 : 1));
}
export const isOpen = (m, part, now) => now < m.starts - PARTS[part].shut && !m.result;
/** The last call somebody made in time. */
export const callOf = (club, m, by, part) => (club.tips[m.id]?.[by]?.[part] ?? []).filter(x => x.at < m.starts - PARTS[part].shut).at(-1)?.v;

/** Points for one call, or null while it cannot be judged. */
export function points(part, call, result) {
  if (call === undefined || !result) return null;
  if (part === 'toss') return result.toss === null ? null : +(call === result.toss);
  if (part === 'win') return result.win === 'none' ? null : 3 * (call === result.win);
  if (part === 'score') { if (result.score === null || result.win === 'none') return null; const off = Math.abs(call - result.score); return off === 0 ? 5 : off <= 5 ? 3 : off <= 15 ? 1 : 0; }
  const real = result.xi?.[call.team]; if (!real) return null;
  return { 11: 5, 10: 3, 9: 2, 8: 1 }[call.names.filter(p => real.includes(p)).length] ?? 0;
}

/** Everyone in the club, best caller first. A call is right when it earned anything. */
export function table(club, list) {
  const rows = club.order.map(id => club.members[id]).filter(m => !m.left).map(m => {
    const r = { id: m.id, name: m.name, team: m.team, points: 0, right: 0, calls: 0, won: 0, run: 0, by: { toss: 0, xi: 0, win: 0, score: 0 } };
    for (const x of list) for (const part in PARTS) {
      const got = points(part, callOf(club, x, m.id, part), x.result); if (got === null) continue;
      r.calls++; r.points += got; r.right += got > 0; r.by[part] += got;
      if (part === 'win') { r.won += got > 0; r.run = got ? r.run + 1 : 0; }
    }
    return r;
  }).sort((a, b) => b.points - a.points || b.right * (a.calls || 1) - a.right * (b.calls || 1) || b.won - a.won || a.name.localeCompare(b.name));
  rows.forEach((r, i) => { r.place = i && rows[i - 1].points === r.points && rows[i - 1].right === r.right && rows[i - 1].calls === r.calls ? rows[i - 1].place : i + 1; });
  return rows.map(r => ({ ...r, title: title(r, rows) }));
}
function title(r, rows) {
  const top = rows[0].points;
  if (!r.calls) return ['😴', 'Has not said a word'];
  if (!r.points) return ['🙈', 'Wrong about everything, so far'];
  if (r.points === top) return ['🧙', 'Baba of the nukkad'];
  if (r.run >= 3) return ['🔥', `${r.run} winners in a row`];
  if (r.points === Math.min(...rows.filter(x => x.calls).map(x => x.points))) return ['🤡', 'Kiss of death'];
  return { toss: ['🪙', 'Coin whisperer'], xi: ['📋', 'Unpaid selector'], win: ['🍿', 'Here for the drama'], score: ['🧮', 'Human calculator'] }[Object.entries(r.by).sort((a, b) => b[1] - a[1])[0][0]];
}
/** A face for one judged call. */
export const face = (part, got) => (got === null ? '⏳' : got === 0 ? { toss: '🪦', xi: '🤡', win: '💀', score: '🫣' }[part] : got >= 5 ? '🤯' : part === 'score' || part === 'xi' ? '🤏' : '😎');
