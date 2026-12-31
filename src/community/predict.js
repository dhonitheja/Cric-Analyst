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

/** The calls in an entry that make sense for this match: {part: value}. */
const callsIn = (b, teams) => Object.fromEntries(Object.entries({ toss: teams.includes(b.toss) && b.toss, win: teams.includes(b.win) && b.win, score: runs(b.score) && b.score, xi: teams.includes(b.xi?.team) && eleven(b.xi.names) && { team: b.xi.team, names: eleven(b.xi.names) } }).filter(([, v]) => v !== false && v != null));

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
    const { [b.match]: _, ...matches } = c.matches, { [b.match]: __, ...outcomes } = c.outcomes, { [b.match]: was, ...called } = c.called;
    return { ...c, matches, outcomes, called, gone: was || c.tips[b.match] ? [...c.gone, { ...M, off: by }] : c.gone };      // gone: it had calls, see mayList
  }
  if (b.k === 'tip') {
    if (said) return c;                                                       // somebody already wrote the result down
    const v = callsIn(b, teams), mine = { ...c.tips[b.match]?.[by] };
    // Older calls stay, so one changed too late does not wipe out the one made in time.
    for (const k in v) mine[k] = [...(mine[k] ?? []).slice(-9), { v: v[k], at }];
    return { ...c, tips: { ...c.tips, [b.match]: { ...c.tips[b.match], [by]: mine } } };
  }
  // These two are written by the server alone. "called" says that somebody made or changed a call, and nothing about it. "calls" is what everybody called, once it is closed.
  if (b.k === 'called') return { ...c, called: { ...c.called, [b.match]: { ...c.called[b.match], [by]: at } } };
  if (b.k === 'calls') {
    const all = { ...c.tips[b.match] };
    for (const [who, x] of Object.entries(b.tips)) all[who] = { ...all[who], ...Object.fromEntries(Object.entries(x).map(([k, [v, when]]) => [k, [...(all[who]?.[k] ?? []), { v, at: when }]])) };
    return { ...c, tips: { ...c.tips, [b.match]: all }, opened: { ...c.opened, [b.match]: [...new Set([...(c.opened[b.match] ?? []), ...b.parts])] } };
  }
  if (b.k === 'outcome') {
    if (!M || at < M.starts || (b.win !== 'none' && !teams.includes(b.win)) || (b.toss !== null && !teams.includes(b.toss)) || (b.score !== null && !runs(b.score)) || (b.win !== 'none' && (b.toss === null || b.score === null))) return c;
    const xi = Object.fromEntries(teams.map(t => [t, eleven(b.xi?.[t])]).filter(([, l]) => l));
    return { ...c, outcomes: { ...c.outcomes, [b.match]: { ...said, [by]: { toss: b.toss, win: b.win, score: b.score, xi } } } };
  }
  return c;
}

/* ---------- the server's side: calls stay with it until nobody can change theirs ---------- */
const AHEAD = 100, CALL = 700, PIECE = 3000, bytes = x => new TextEncoder().encode(JSON.stringify(x)).length;      // matches one person may add ahead of time, bytes of one person's calls on a match, bytes of one entry when they are published
const NEAR = 36 * 60 * MIN, near = (list, teams, starts) => Object.values(list).filter(m => [...m.teams].sort().join() === [...teams].sort().join() && Math.abs(m.starts - starts) < NEAR);      // two teams never meet twice within a day and a half: another day is another name for the same match
/** Why a match may not be added or taken off now, or ''. One that has started stays, and one with calls on it only the captain takes off, before the first calls close.
    It comes back with a later time, or under the next day's name, only through somebody else than who took it off, and only until it was to start:
    so a wrong time can be put right, and nobody alone can call a match with its result known. */
export function mayList(c, by, b, at) {
  if (b.k === 'match') {
    if (!Array.isArray(b.teams) || b.teams.length !== 2 || !b.teams.every(t => own(SHORT, t)) || !Number.isFinite(b.starts)) return 'That was not understood.';
    if (b.starts <= at) return 'That match has started already, so nobody can call it any more.';
    if (near(c.matches, b.teams, b.starts).length) return 'Those two teams are on the list already, on that day or the one beside it.';
    const was = near(c.gone, b.teams, b.starts).filter(m => b.starts > m.starts);
    if (was.some(m => at >= m.starts)) return 'That match was taken off after somebody had called it, and its first time has passed. It cannot come back with a later one.';
    if (was.some(m => m.off === by)) return 'You took that match off after somebody had called it. With a later time, another member has to add it.';
    return Object.values(c.matches).filter(m => m.by === by && m.starts > at).length >= AHEAD ? 'You have added enough matches for now.' : '';
  }
  const M = own(c.matches, b.match) && c.matches[b.match], captain = by === c.founder, callers = Object.keys(c.called[b.match] ?? c.tips[b.match] ?? {});
  if (!M) return 'That match is not on the list.';
  if (!captain && by !== M.by) return 'Only the captain, or whoever added it, can take a match off.';
  if (at >= M.starts) return 'That match has started, so it stays on the list.';
  if (!callers.length) return '';
  if (!captain && callers.some(w => w !== by)) return 'Somebody has called that match already. Only the captain can take it off now.';
  return at >= M.starts - PARTS.toss.shut ? 'The first calls have closed, so it stays on the list.' : '';
}
/** One person's call: {no: why}, or {call: {part: [value, time]}} with the parts that are still open. */
export function seal(c, b, at) {
  const M = own(c.matches, b.match) && c.matches[b.match]; if (!M) return { no: 'That match is not on the list.' };
  const all = Object.entries(callsIn(b, M.teams)); if (!all.length || bytes(all) > CALL - 100) return { no: 'That was not understood.' };
  const open = all.filter(([k]) => at < M.starts - PARTS[k].shut); return open.length ? { call: Object.fromEntries(open.map(([k, v]) => [k, [v, at]])) } : { no: 'Too late: that has closed.' };
}
/** The parts of a match that nobody can change any more and that are not on the list yet. The server's clock decides. */
export const due = (c, id, at) => (own(c.matches, id) && own(c.called, id) ? Object.keys(PARTS).filter(k => at >= c.matches[id].starts - PARTS[k].shut && !c.opened[id]?.includes(k)) : []);
/** The entries that publish them. calls: everybody's sealed calls, {who: {part: [value, time]}}. done: nothing is left to hide. */
export function publish(c, id, at, calls) {
  const parts = due(c, id, at), list = [{ k: 'calls', match: id, parts, tips: {} }];
  for (const [who, x] of Object.entries(calls)) {
    const mine = Object.fromEntries(Object.entries(x).filter(([k]) => parts.includes(k))); if (!Object.keys(mine).length) continue;
    if (Object.keys(list.at(-1).tips).length && bytes(list.at(-1)) + bytes(mine) > PIECE) list.push({ ...list[0], tips: {} });
    list.at(-1).tips[who] = mine;
  }
  return { list, done: Object.keys(PARTS).every(k => parts.includes(k) || c.opened[id]?.includes(k)) };
}
/** The club with my own sealed calls in it, for my own page. mine: {match: {part: [value, time]}} */
export const withMine = (c, me, mine) => ({ ...c, tips: { ...c.tips, ...Object.fromEntries(Object.entries(mine).map(([id, x]) => [id, { ...c.tips[id], [me]: { ...Object.fromEntries(Object.entries(x).map(([k, [v, at]]) => [k, [{ v, at }]])), ...c.tips[id]?.[me] } }])) } });

/** The result two members both wrote down. An eleven counts once two agree on it too. */
export function agreedOutcome(said) {
  const all = Object.values(said ?? {}), main = o => JSON.stringify([o.toss, o.win, o.score]);
  const twice = (list, key) => list.find((o, i) => list.some((x, j) => j !== i && key(x) === key(o)));
  const o = twice(all, main); if (!o) return null;
  const xi = {}; for (const t of new Set(all.flatMap(x => Object.keys(x.xi)))) { const l = twice(all.filter(x => x.xi[t]), x => x.xi[t].join()); if (l) xi[t] = l.xi[t]; }
  return { toss: o.toss, win: o.win, score: o.score, xi };
}

/** Would this change a result that two members have agreed on? An eleven that is still missing may be added. */
export function unsettles(was, now) {
  const a = agreedOutcome(was), b = agreedOutcome(now), main = o => JSON.stringify([o.toss, o.win, o.score]);
  return !!a && (!b || main(a) !== main(b) || Object.keys(a.xi).some(t => a.xi[t].join() !== b.xi[t]?.join()));
}

/** The club's matches with the live ones laid over them, first to last. The live feed has the last word on times and results. */
export function matches(club, live = []) {
  const all = Object.fromEntries(Object.values(club.matches).map(m => [m.id, { ...m, result: agreedOutcome(club.outcomes[m.id]), opened: club.opened[m.id] }]));
  for (const m of live) {
    const id = matchId(m.teams, m.starts), typed = all[id], twin = near(all, m.teams, m.starts).find(x => !x.live && x.id !== id); if (twin) delete all[twin.id];      // the same match, put down for another day. The server has only that one
    all[id] = { ...typed, ...m, id, live: true, result: m.result ?? typed?.result ?? null, ...(typed && { listed: typed.starts }), ...(twin && { twin }) };
  }
  return Object.values(all).sort((a, b) => a.starts - b.starts || (a.id < b.id ? -1 : 1));
}
/** listed: the time on the club's own list. The server goes by it, and by nothing a page tells it, so the earlier of the two closes a call. */
export const isOpen = (m, part, now) => now < Math.min(m.starts, m.listed ?? Infinity) - PARTS[part].shut && !m.result && !m.opened?.includes(part);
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
