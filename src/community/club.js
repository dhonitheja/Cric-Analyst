/* What a club's notebook adds up to: members, talk, polls, matches, leagues and auctions. Every browser folds the same signed entries in
   the same order, so all see the same club. An entry that breaks a rule changes nothing. No page code, so tests run it in Node. */
import { SHORT } from '../analyst/helpers.js';
import { GAMES, tidyRules } from '../engine/sim.js';
import { LIMITS } from '../engine/clubLink.js';
import { open as openAuction, reduce as auctionStep } from './auction.js';
import { step as predict } from './predict.js';
import { LIMIT, REACTIONS, tidy } from './store.js';
import { time } from '../shared/safe.js';

const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : ''), CODE = /^[A-Z]{6}$/;
const START = { name: '', founder: '', members: {}, order: [], rooms: {}, dares: [], results: {}, leagues: {}, auctions: {}, matches: {}, tips: {}, outcomes: {}, removed: [] };
const has = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
const count = v => Number.isInteger(v) && v >= 0 && v <= 999, maybe = (v, ok) => v == null || ok(v);
/** Parts of a match card that older ones may lack. Present and wrong, the card is refused: the pages draw them as they are. */
const drawn = m => [m.first].every(v => maybe(v, x => x === 0 || x === 1)) && [m.overs, m.wickets].every(v => maybe(v, count)) && maybe(m.at, v => v >= 0 && v < 4.2e12) && maybe(m.level, v => typeof v === 'string') && maybe(m.series, v => Array.isArray(v.wins) && v.wins.length === 2 && v.wins.every(count))
  && m.sides.every(s => ['extras', 'dots', 'lbw', 'stray', 'yorkers', 'worstOver'].every(k => maybe(s[k], count)) && maybe(s.best, b => typeof b.name === 'string' && count(b.runs) && count(b.balls)) && maybe(s.shots, x => typeof x === 'object' && Object.values(x).every(count)) && maybe(s.balls_, l => Array.isArray(l) && l.length <= 999 && l.every(x => typeof x === 'string' && x.length <= 3)));
/** A finished match, fit to keep: only the fields the club uses. */
function card(m) {
  if (typeof m?.id !== 'string' || m.id.length > 60 || !Object.hasOwn(GAMES, m.mode) || ![0, 1, null].includes(m.winner) || !Array.isArray(m.sides) || m.sides.length !== 2 || m.computer) return null;
  if (!m.sides.every(s => s && typeof s.id === 'string' && Object.hasOwn(SHORT, s.team) && ['runs', 'wickets', 'balls', 'sixes', 'fours', 'ducks', 'golden', 'took'].every(k => count(s[k]))) || !drawn(m)) return null;
  return { ...m, text: clean(m.text, 40), sides: m.sides.map(s => ({ balls_: [], ...s, name: clean(s.name, LIMIT.name) || 'Player' })) };
}
const same = (a, b) => a.winner === b.winner && a.sides.every((s, i) => s.id === b.sides[i].id && s.runs === b.sides[i].runs && s.wickets === b.sides[i].wickets && s.balls === b.sides[i].balls);

/** How many seats are taken. Somebody who left gives theirs up; nobody who comes later can take one that is in use. */
export const seats = c => c.order.filter(id => !c.members[id].left).length;
function step(c, { a: by, b, at, n }, players) {
  const me = c.members[by], id = `${by.slice(0, 8)}-${n}`;
  if (b.k === 'me') {
    const name = clean(b.name, LIMIT.name);
    if (!name || !Object.hasOwn(SHORT, b.team) || ((!me || me.left) && seats(c) >= LIMITS.members)) return c;
    const badges = Array.isArray(b.shown) ? b.shown.filter(x => typeof x === 'string').slice(0, 3) : [];
    return { ...c, order: me ? c.order : [...c.order, by], members: { ...c.members, [by]: { id: by, name, nick: clean(b.nick, 24), team: b.team, number: count(b.number) ? b.number : 0, look: count(b.look) ? b.look % 4 : 0, spoon: b.spoon === true, shown: badges, joined: me?.joined ?? at, left: false } } };
  }
  if (!me || me.left) return c;                                                            // say who you are first
  if (b.k === 'club') return !c.founder || by === c.founder ? { ...c, founder: by, name: clean(b.name, LIMIT.title) || c.name } : c;
  if (b.k === 'leave') return { ...c, members: { ...c.members, [by]: { ...me, left: true } } };
  const inRoom = fn => { const list = c.rooms[b.room] ?? [], next = fn(list); return next === list ? c : { ...c, rooms: { ...c.rooms, [b.room]: next } }; };
  const change = fn => inRoom(l => (l.some(m => m.id === b.id) ? l.map(m => (m.id === b.id ? fn(m) : m)) : l));
  if (typeof b.room === 'string' && b.room.length < 60 && /^(pavilion$|[mp]-)/.test(b.room)) {
    if (b.k === 'say') { const m = tidy({ ...b, id, at, by }); return m ? inRoom(l => [...l, m]) : c; }
    if (b.k === 'del') return inRoom(l => (l.some(m => m.id === b.id && m.by === by) ? l.filter(m => m.id !== b.id) : l));
    if (b.k === 'vote') return change(m => (m.poll && Number.isInteger(b.option) && b.option in m.poll.options ? { ...m, poll: { ...m.poll, votes: { ...m.poll.votes, [by]: b.option } } } : m));
    if (b.k === 'react') return !REACTIONS.includes(b.emoji) ? c : change(m => {
      const had = m.reactions?.[b.emoji] ?? [], next = had.includes(by) ? had.filter(x => x !== by) : [...had, by];
      return { ...m, reactions: { ...m.reactions, [b.emoji]: next } };
    });
  }
  if (b.k === 'dare') return CODE.test(b.code) ? { ...c, dares: [...c.dares.filter(d => d.by !== by).slice(-20), { by, code: b.code, rules: tidyRules(b.rules), to: has(c.members, b.to) ? b.to : '', fixture: clean(b.fixture, 60), at }] } : c;
  if (b.k === 'dare-off') return { ...c, dares: c.dares.filter(d => d.by !== by) };
  if (b.k === 'result') {
    const m = card(b.m); if (!m || !m.sides.some(s => s.id === by)) return c;
    const had = c.results[m.id], says = { ...had?.says, [by]: m }, two = m.sides.map(s => says[s.id]);
    return { ...c, dares: c.dares.filter(d => !m.id.startsWith(d.code)), results: { ...c.results, [m.id]: { says, at: had?.at ?? at, fixture: clean(b.fixture, 60) || had?.fixture || '', card: m, agreed: !!(two[0] && two[1] && same(two[0], two[1])) } } };
  }
  if (b.k === 'league') {
    const members = Array.isArray(b.members) ? [...new Set(b.members)].filter(x => has(c.members, x)).slice(0, 10) : [], name = clean(b.name, LIMIT.title);
    return members.length >= 2 && name ? { ...c, leagues: { ...c.leagues, [id]: { id, by, name, members, rules: tidyRules({ mode: ['super', 'quick'].includes(b.mode) ? b.mode : 'quick', lobby: true }), when: {}, at } } } : c;
  }
  if (b.k === 'when') {
    const L = has(c.leagues, b.league) && c.leagues[b.league], f = clean(b.fixture, 60);
    return L && L.members.includes(by) && f.startsWith(L.id) && (b.at === 0 || time(b.at)) ? { ...c, leagues: { ...c.leagues, [L.id]: { ...L, when: { ...L.when, [f]: b.at } } } } : c;
  }
  if (['match', 'match-off', 'tip', 'outcome'].includes(b.k)) return predict(c, by, b, at);
  if (b.k === 'auction') return { ...c, auctions: { ...c.auctions, [id]: { ...openAuction(id, by, b.cfg), at } } };
  if (has(c.auctions, b.auction) && players) {
    const A = c.auctions[b.auction], next = auctionStep(A, by, b, players);
    return next === A ? c : { ...c, auctions: { ...c.auctions, [A.id]: { ...next, moved: at } } };
  }
  return c;
}
export const fold = (entries, players) => entries.reduce((c, e) => { try { return step(c, e, players); } catch { return c; } }, START);
export const agreed = c => Object.values(c.results).filter(r => r.agreed).map(r => r.card);
export const byFixture = c => Object.fromEntries(Object.values(c.results).filter(r => r.agreed && r.fixture).map(r => [r.fixture, r.card]));
/** My finished matches with somebody in this club that the club has not been told about. */
export const untold = (c, me, matches, code) => matches.filter(m => m.club === code && !m.computer && !c.results[m.id]?.says[me]);
