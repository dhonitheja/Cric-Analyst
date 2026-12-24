/* Everything Auction Adda works out from what really happened in the room: points, receipts, moods, awards and report cards.
   Nothing is kept here: correct a sale and every number follows. No page code, so tests run it in Node. */
import { roleOf } from '../analyst/helpers.js';
import { strength } from '../community/auction.js';
import { MOODS, REACTIONS, TEAMS, VOTED, samePlayer } from './engine.js';
import { memeAwards } from './meme.js';

export const POINTS = { team: 10, sold: 5, exact: 25, close: 15, over: 5, top: 20 };
export const RULES = [
  `Right franchise: ${POINTS.team}. Right about sold or unsold: ${POINTS.sold}. Right about the price line: ${POINTS.over}.`,
  `Exact price: ${POINTS.exact}. If nobody is exact, the closest price gets ${POINTS.close}. Two equally close guesses both get it.`,
  `Most expensive player of the auction: ${POINTS.top}, added when the host ends the day.`,
  'Level on points? More exact prices goes first, then more right franchises. Still level means a shared place.',
];
const day = at => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(at), sum = (l, f) => l.reduce((n, x) => n + f(x), 0), mean = l => (l.length ? sum(l, x => x) / l.length : 0);
const inRoom = s => s.order.filter(id => s.people[id] && !s.banned.includes(id));

/** What each person scored on one finished player. */
export function marks(s, lot) {
  const tips = s.tips[lot.n] ?? {}, sold = !!lot.team, gap = t => Math.abs(t.price - lot.price), priced = Object.values(tips).filter(t => t.sold && t.price), best = sold && priced.length ? Math.min(...priced.map(gap)) : -1;
  return Object.fromEntries(Object.entries(tips).map(([id, t]) => {
    const m = { team: sold && t.team === lot.team, sold: t.sold === sold, exact: sold && t.sold && t.price > 0 && !gap(t), over: lot.line > 0 && t.over !== null && t.over === (lot.price > lot.line) };
    m.close = !m.exact && best > 0 && !!t.sold && t.price > 0 && gap(t) === best;
    m.points = Object.keys(POINTS).reduce((n, k) => n + (m[k] ? POINTS[k] : 0), 0);
    m.asked = (t.sold !== null) + (sold && !!t.team) + (sold && t.price > 0) + (lot.line > 0 && t.over !== null); m.right = m.sold + m.team + (m.exact || m.close) + m.over;
    if (sold && t.price) m.off = gap(t) / lot.price;
    return [id, m];
  }));
}
export const dearest = s => { const sold = s.lots.filter(l => l.team), most = Math.max(0, ...sold.map(l => l.price)); return sold.filter(l => l.price === most); };
export const days = s => [...new Set(s.lots.map(l => day(l.at)))].sort();
/** The prediction table. on: one day (as given by days), or nothing for the whole party. */
export function table(s, on) {
  const rows = new Map(inRoom(s).map(id => [id, { id, points: 0, exact: 0, teams: 0, right: 0, asked: 0, lots: 0, off: [] }]));
  for (const lot of s.lots) if (!on || day(lot.at) === on) for (const [id, m] of Object.entries(marks(s, lot))) { const r = rows.get(id); if (!r) continue; r.points += m.points; r.exact += m.exact; r.teams += m.team; r.right += m.right; r.asked += m.asked; r.lots++; if ('off' in m) r.off.push(m.off); }
  if (s.ended && !on) for (const [id, p] of Object.entries(s.tops)) if (rows.has(id) && dearest(s).some(l => samePlayer(l.player, p))) { const r = rows.get(id); r.points += POINTS.top; r.top = true; }
  const list = [...rows.values()].sort((a, b) => b.points - a.points || b.exact - a.exact || b.teams - a.teams); let place = 0;
  return list.map((r, i) => { const p = list[i - 1]; if (!p || p.points !== r.points || p.exact !== r.exact || p.teams !== r.teams) place = i + 1; return { ...r, place }; });
}
export function approval(reacts) { const v = Object.values(reacts).map(k => REACTIONS[k]?.[2] ?? 0), good = v.filter(x => x > 0).length, bad = v.filter(x => x < 0).length; return good + bad ? Math.round(100 * good / (good + bad)) : null; }

/** Statements the result has contradicted, or that have now come due. */
export const receipts = s => s.claims.flatMap(c => {
  const lot = s.lots.find(l => samePlayer(l.player, c.player) && l.at > c.at); if (!lot) return [];
  const wrong = { max: lot.price > c.max, never: lot.team === c.team, change: lot.team === c.team, unsold: !!lot.team, sure: lot.team !== c.team }[c.kind];
  return wrong ? [{ ...c, lot, own: !!c.fan && lot.team === c.fan }] : [];
});

/* ---------- moods ---------- */
export const moodOf = p => p.moods.at(-1)?.mood;
/** For each franchise with supporters who set a mood: the average now, and after each finished player. */
export function sentiment(s) {
  const all = inRoom(s).flatMap(id => s.people[id].moods.map(m => ({ ...m, id })));
  return Object.keys(TEAMS).map(team => {
    const mine = all.filter(m => m.team === team); if (!mine.length) return null;
    const at = n => { const last = {}; mine.filter(m => m.n <= n).forEach(m => { last[m.id] = m; }); const v = Object.values(last); return v.length ? mean(v.map(m => MOODS[m.mood][2])) : null; };
    const line = Array.from({ length: s.lots.length + 1 }, (_, n) => at(n)), fans = inRoom(s).filter(id => s.people[id].team === team && s.people[id].moods.length);
    return { team, line, now: line.at(-1), fans: fans.map(id => ({ id, mood: moodOf(s.people[id]) })) };
  }).filter(Boolean);
}
/** Two or more supporters of one team who went from happy to unhappy since the last purchase. */
export function collapse(s) {
  const n = s.lots.length, by = {};
  for (const id of inRoom(s)) { const p = s.people[id], [was, now] = p.moods.slice(-2); if (p.team && now && now.n === n && n > 0 && MOODS[was.mood][2] > 0 && MOODS[now.mood][2] < 0) (by[p.team] ??= []).push(p.name); }
  return Object.entries(by).filter(([, l]) => l.length > 1).map(([team, names]) => ({ team, names }));
}
export const BAD = Object.keys(MOODS).filter(k => MOODS[k][2] < 0);

/* ---------- franchises ---------- */
export const spent = (s, team) => sum(s.lots.filter(l => l.team === team), l => l.price);
export const purseAt = (s, team) => s.purses[team] ?? s.purse;
export const left = (s, team) => (purseAt(s, team) ? purseAt(s, team) - spent(s, team) : null);
const KIND = p => (p.keeper ? 'keep' : /all/i.test(roleOf(p)) ? 'all' : p.bowls ? 'bowl' : 'bat');
/** One franchise's report card. data and pool are the site's own ratings (see pool() in community/auction.js); without them the strengths are left out. */
export function report(s, team, data, pool) {
  const buys = s.lots.filter(l => l.team === team), start = s.squads && data ? Object.entries(data.teams[team].players).filter(([id]) => !buys.some(l => l.player.id === id)).map(([id, p]) => ({ id, name: p.name, role: KIND(p), overseas: p.overseas })) : [];
  const squad = [...start, ...buys.map(l => l.player)], count = r => squad.filter(p => p.role === r).length, roles = { bat: count('bat'), bowl: count('bowl'), all: count('all'), keep: count('keep') };
  const gaps = [[roles.keep < 1, 'a wicketkeeper'], [roles.bowl + roles.all < 5, `${5 - roles.bowl - roles.all} more bowling ${roles.bowl + roles.all === 4 ? 'option' : 'options'}`], [roles.bat + roles.keep + roles.all < 6, 'batting'], [squad.length < 11, `${11 - squad.length} players for an eleven`]].filter(g => g[0]).map(g => g[1]);
  const ids = squad.map(p => p.id).filter(id => pool?.has(id)), power = pool && ids.length ? strength(data, pool, ids) : null, votes = Object.assign({}, ...buys.map(l => Object.fromEntries(Object.entries(l.reacts).map(([id, k]) => [`${l.n}/${id}`, k]))));
  const liked = [...buys].filter(l => approval(l.reacts) !== null).sort((a, b) => approval(b.reacts) - approval(a.reacts) || a.price - b.price), split = l => { const a = approval(l.reacts); return a === null ? 99 : Math.abs(a - 50); };
  return {
    team, buys, squad, roles, gaps, overseas: squad.filter(p => p.overseas).length, spent: spent(s, team), left: left(s, team), rated: ids.length, power, approval: approval(votes),
    best: liked[0] ?? null, fought: [...buys].filter(l => Object.keys(l.reacts).length > 1).sort((a, b) => split(a) - split(b))[0] ?? null, value: value(s, team, data, pool),
  };
}
/** What the model thinks a player adds to the squad this site has on file, in runs a match. Null when it has no rating. */
export function gain(data, pool, team, id) {
  if (!pool?.has(id) || !team) return null;
  const now = Object.keys(data.teams[team].players).filter(x => x !== id && pool.has(x));
  return +(strength(data, pool, [...now, id]).total - strength(data, pool, now).total).toFixed(1);
}
/** Runs a match added for each crore, over rated purchases. */
function value(s, team, data, pool) { const l = s.lots.filter(x => x.team === team && pool?.has(x.player.id)); return l.length ? +(sum(l, x => gain(data, pool, team, x.player.id)) / (sum(l, x => x.price) / 100)).toFixed(2) : null; }

/** What the friends said they would have done, against what happened. */
export function would(s, lot) {
  const t = Object.values(s.tips[lot.n] ?? {}), said = t.filter(x => x.buy !== null), max = t.filter(x => x.buy && x.max).map(x => x.max), guess = t.filter(x => x.price).map(x => x.price);
  return { buy: said.filter(x => x.buy).length, skip: said.filter(x => !x.buy).length, max: max.length ? Math.round(mean(max)) : 0, guess: guess.length ? Math.round(mean(guess)) : 0, asked: said.length };
}

/* ---------- people ---------- */
export function person(s, id) {
  const p = s.people[id], rows = table(s), r = rows.find(x => x.id === id), own = s.lots.filter(l => p.team && l.team === p.team), mine = own.map(l => l.reacts[id]).filter(Boolean), said = s.chat.filter(m => m.by === id);
  return {
    id, p, ...r, of: rows.length, chat: said.length, reacts: s.lots.filter(l => l.reacts[id]).length, edits: s.edits[id] ?? 0, moods: Math.max(0, p.moods.length - 1), breakdowns: p.moods.filter(m => BAD.includes(m.mood)).length,
    trust: p.moods.filter(m => m.mood === 'trust').length + s.lots.filter(l => l.reacts[id] === 'trust').length + said.filter(m => /trust the process/i.test(m.text)).length,
    approval: approval(Object.fromEntries(mine.map((k, i) => [i, k]))), own: own.length, judged: mine.length, receipts: receipts(s).filter(c => c.by === id), claims: s.claims.filter(c => c.by === id).length,
  };
}
/** Awards for the friends and the franchises. who: person or team ids, more than one if they are level. Awards nobody earned are left out. */
export function awards(s, data, pool) {
  const people = inRoom(s).map(id => person(s, id)), out = [];
  const top = (list, f, min = -Infinity) => { const v = list.map(f).filter(x => Number.isFinite(x) && x > min), m = Math.max(...v); return v.length ? list.filter(x => f(x) === m) : []; };
  const give = (id, name, how, list, why, kind = 'friend') => { if (list.length && list.length <= 3) out.push({ id, name, how, kind, who: [...new Set(list.map(x => x.id ?? x.team))], why: why(list[0]) }); };
  const crowd = people.filter(x => x.lots >= 3);
  give('expert', 'Best Cricket Expert', 'Most prediction points', people.filter(x => x.place === 1 && x.points > 0), x => `${x.points} points`);
  if (crowd.length > 1) give('worst', 'Worst Predictor', 'Lowest share of right answers, from three players or more', top(crowd, x => -x.right / Math.max(1, x.asked)), x => `${x.right} right out of ${x.asked}`);
  give('overthink', 'Biggest Overthinker', 'Changed predictions most often', top(people, x => x.edits, 0), x => `${x.edits} changes of mind`);
  give('emotional', 'Most Emotional Supporter', 'Most changes of mood', top(people, x => x.moods, 0), x => `${x.moods} mood swings`);
  give('defender', 'Certified Management Defender', 'Approved of the most of their own team\u2019s purchases, from two or more', top(people.filter(x => x.judged >= 2 && x.approval >= 60), x => x.approval), x => `${x.approval}% approval`);
  give('price', 'Most Accurate Price Guesser', 'Smallest average miss, from three prices or more', top(people.filter(x => x.off?.length >= 3), x => -mean(x.off)), x => `${Math.round(100 * mean(x.off))}% off on average`);
  if (people.length > 2) give('silent', 'Silent Spectator', 'Fewest messages and reactions', top(people, x => -(x.chat + x.reacts)), x => `${x.chat} messages, ${x.reacts} reactions`);
  give('receipts', 'Archive of the Year', 'Most statements contradicted by the auction', top(people, x => x.receipts.length, 0), x => `${x.receipts.length} receipts`);
  for (const [k, name] of Object.entries(VOTED)) { const v = Object.entries(s.votes[k] ?? {}).filter(([by, who]) => !s.banned.includes(by) && !s.banned.includes(who)), n = {}; v.forEach(([, who]) => { n[who] = (n[who] ?? 0) + 1; }); give(k, name, 'Voted for by the room', top(Object.keys(n).map(id => ({ id, n: n[id] })), x => x.n), x => `${x.n} ${x.n === 1 ? 'vote' : 'votes'}`); }
  const F = Object.keys(TEAMS).map(t => report(s, t, data, pool)).filter(r => r.buys.length), sold = s.lots.filter(l => l.team), team = (id, name, how, list, why) => give(id, name, how, list, why, 'team');
  const votes = (r, key) => sum(r.buys, l => Object.values(l.reacts).filter(k => k === key).length), lotWho = l => ({ id: l.team, l });
  team('best', 'Best Management', 'Highest approval from the room', top(F.filter(r => r.approval !== null), r => r.approval), r => `${r.approval}% approval`);
  if (pool) team('steal', 'Biggest Steal', 'Most runs a match for each crore, on this site\u2019s ratings', top(sold.map(l => ({ ...lotWho(l), g: gain(data, pool, l.team, l.player.id) })).filter(x => x.g > 0), x => x.g / x.l.price), x => `${x.l.player.name}: +${x.g} runs a match for ${(x.l.price / 100).toFixed(2)} crore`);
  team('overpay', 'Biggest Overpayment', 'Furthest above what the room would have paid', top(sold.map(l => ({ ...lotWho(l), m: would(s, l).max })).filter(x => x.m && x.l.price > x.m), x => x.l.price - x.m), x => `${x.l.player.name}: ${(x.l.price / 100).toFixed(2)} crore, room said ${(x.m / 100).toFixed(2)}`);
  team('panic', 'Panic Buying Champions', 'Most Panic Buy reactions', top(F, r => votes(r, 'panic'), 0), r => `${votes(r, 'panic')} panic reactions`);
  team('balance', 'Best Balanced Squad', 'Fewest gaps, then the closest split of batters and bowlers', top(F.filter(r => !r.gaps.length), r => -Math.abs(r.roles.bat + r.roles.keep - r.roles.bowl)), r => `${r.roles.bat + r.roles.keep} batters and keepers, ${r.roles.bowl} bowlers, ${r.roles.all} all-rounders`);
  team('confuse', 'Most Confusing Strategy', 'Room most evenly split, from four votes or more', top(F.filter(r => sum(r.buys, l => Object.keys(l.reacts).length) >= 4 && r.approval !== null), r => -Math.abs(r.approval - 50)), r => `${r.approval}% approval. Nobody agrees`);
  team('biryani', 'Biryani Budget Award', 'Least money left', top(F.filter(r => r.left !== null), r => -r.left), r => `${(r.left / 100).toFixed(2)} crore left`);
  for (const [id, name, how, kind, who] of memeAwards(s, Infinity, Object.fromEntries(F.map(r => [r.team, sum(r.buys, l => Object.values(l.reacts).filter(k => REACTIONS[k][2] < 0).length)])))) give(id, name, how, who, x => x.why, kind);
  team('retire', 'Retirement Planning Award', 'Most IPL seasons a player bought, on average', top(F.filter(r => r.buys.some(l => l.player.seasons)), r => mean(r.buys.map(l => l.player.seasons))), r => `${mean(r.buys.map(l => l.player.seasons)).toFixed(1)} seasons each`);
  return out;
}
