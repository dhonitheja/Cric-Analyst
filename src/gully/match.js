/* A Gully Days match: who plays, by which rules, what is kept in the browser, and how the computer plays its part. The score itself is kept by the
   same engine as every other match (sim.js); what the ball did in the lane comes from lane.js. No page code, so tests run it in Node. */
import * as C from '../engine/sim.js';
import { LEVELS, pickBall } from '../engine/bot.js';
import { cards } from '../shared/record.js';
import { attempt, putBy } from '../shared/safe.js';
import * as L from './lane.js';

export const NAME = 12, MOST = 5;
/* ---------- people ---------- */
export const BOWLS = { pace: 'Quick', off: 'Off spin', leg: 'Leg spin' };
/** How somebody looks. Looks never change how well they play. */
export const LOOKS = [
  { name: 'Yellow tee', skin: '#b98058', hair: '#17110d', cut: 'side', top: '#e9b11f', trim: '#c23b22', legs: '#1f2a4a', stripe: '#f3efe2', shoes: '#e8e4da' },
  { name: 'Maroon tee', skin: '#98633f', hair: '#120d0a', cut: 'crop', top: '#8e2430', trim: '#f0d9b5', legs: '#3b3f46', stripe: '', shoes: '#2f4f8f' },
  { name: 'Print shirt', skin: '#cb9670', hair: '#1c1410', cut: 'long', top: '#d8c9a4', trim: '#3a6b5a', legs: '#6b4a2f', stripe: '', shoes: '#4a3526', print: 'leaf' },
  { name: 'Blue tee', skin: '#a77149', hair: '#0f0c0a', cut: 'curls', top: '#2f6fb0', trim: '#f4f1e8', legs: '#8a8f96', stripe: '', shoes: '#d9d4c8' },
  { name: 'Green jersey', skin: '#d7a67e', hair: '#231812', cut: 'tail', top: '#1f7a55', trim: '#f2c230', legs: '#22252b', stripe: '#f2c230', shoes: '#efece4', number: true },
  { name: 'White banian', skin: '#8c5a3a', hair: '#0e0b09', cut: 'cap', top: '#efeadc', trim: '#b9b09a', legs: '#4c5a3c', stripe: '', shoes: '#6b4a2f', bare: true },
];
const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter() : null;
export const letters = text => (seg ? Array.from(seg.segment(text), x => x.segment) : [...text]);
/** A name fit to show: no line breaks or invisible signs, at most so many letters as people count them, and never cut inside one. */
export function nick(text, or = '', max = NAME) {
  const clean = String(text ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').replace(/\s+/g, ' ').trimStart();
  let out = ''; for (const l of letters(clean).slice(0, max)) { if (out.length + l.length > 18) break; out += l; }
  return out.trim() || or;
}
const person = (name, number, hand, bowl, look, bot = false) => ({ name, number, hand, bowl, look, bot });
export const MATES = [person('You', 7, 'R', 'pace', 0), person('Ravi', 10, 'R', 'off', 3), person('Imran', 18, 'L', 'pace', 4), person('Chintu', 3, 'R', 'leg', 5), person('Sana', 22, 'L', 'off', 1)];
export const FOES = [person('Teja', 45, 'R', 'pace', 2), person('Bunny', 9, 'L', 'off', 1), person('Salman', 27, 'R', 'pace', 5), person('Kittu', 1, 'R', 'leg', 3), person('Meena', 14, 'R', 'off', 4)];
export const COMMON = person('Appu', 11, 'R', 'off', 2);
/** Children of the street who fill the empty places in the field. They never bat or bowl. */
export const KIDS = [person('Bittu', '', 'R', 'off', 1, true), person('Golu', '', 'L', 'off', 5, true), person('Pinky', '', 'R', 'off', 4, true)];
export const COLOURS = { yellow: '#f6c324', red: '#e8674c', blue: '#5aa9e6', green: '#4fc07f', white: '#fdf6e4', pink: '#f08db5' };
const one = (v, list, or) => (list.includes(v) ? v : or), whole = (v, a, b, or) => (Number.isInteger(v) && v >= a && v <= b ? v : or);
const tidyPerson = (p, or) => person(nick(p?.name, or.name), whole(p?.number, 0, 99, or.number), one(p?.hand, ['R', 'L'], or.hand), one(p?.bowl, Object.keys(BOWLS), or.bowl), whole(p?.look, 0, LOOKS.length - 1, or.look), p?.bot === true);

/* ---------- rules ---------- */
export const OVERS = [1, 2, 3, 4, 5];
export const RULES = { street: 'Charminar Lane', overs: 2, wickets: 0, tip: true, last: true, trial: true, lbw: false, super: false, turns: false, ball: 'tennis', gap: 'shut', window: 'out', house: 'dead', roof: 'dead', scooter: 'play', drain: 'play' };
/** Streets to start from. */
export const STREETS = [RULES, { ...RULES, street: 'Terrace League', roof: 'six', house: 'six', gap: 'six', ball: 'rubber' }, { ...RULES, street: 'Strict Aunty', house: 'out', roof: 'out', lbw: true, drain: 'dead' }, { ...RULES, street: 'Everybody Plays', turns: true, scooter: 'two', drain: 'lost', window: 'dead' }];
const flags = ['tip', 'last', 'trial', 'lbw', 'super', 'turns'];
export const tidyRules = r => ({
  street: nick(r?.street, r?.street === '' ? '' : RULES.street, 18), overs: one(r?.overs, OVERS, RULES.overs), wickets: whole(r?.wickets, 0, MOST, 0), ...Object.fromEntries(flags.map(k => [k, typeof r?.[k] === 'boolean' ? r[k] : RULES[k]])),
  ball: one(r?.ball, ['tennis', 'rubber'], RULES.ball), ...Object.fromEntries(Object.entries(L.MARKS).map(([k, m]) => [k, one(r?.[k], Object.keys(m.options), RULES[k])])),
});
export const sameRules = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Everybody Plays: legal balls in a turn: three, or fewer in a short innings, so that all n batters get one. */
export const turnLength = (r, n) => Math.max(1, Math.min(3, Math.floor(r.overs * 6 / n)));
/** How many wickets end an innings, and whether the last batter goes on alone. n: how many bat. */
const ending = (r, n) => (n < 2 ? [1, false] : r.turns && !r.wickets ? [n - 1, true] : r.wickets && r.wickets < n ? [r.wickets, false] : [n - 1, r.last]);
/** What was agreed, in words. */
export const agreed = (r, size = 4, common = false) => { const n = size + (common ? 1 : 0), [w, last] = ending(r, n); return [
  `${r.street || 'Our street'}: ${r.overs} ${r.overs === 1 ? 'over' : 'overs'} a side, ${size} v ${size}${common ? ' and one common player' : ''}`, r.ball === 'rubber' ? 'Rubber ball' : 'Tennis ball', 'Gate on the bounce or on the full: 4', 'Clean over the gate: 6', r.gap === 'six' && 'Through the gap in the gate: 6', r.window === 'out' ? 'Window: out' : 'Window: dead ball',
  ...['house', 'roof'].map(k => `${{ house: 'Neighbour\u2019s house', roof: 'Terrace' }[k]}: ${{ dead: 'dead ball', six: '6', out: 'out' }[r[k]]}`), r.scooter === 'two' && 'Scooter: 2 runs', r.drain !== 'play' && `Drain: ${r.drain === 'dead' ? 'dead ball' : 'lost ball, 2 runs'}`, r.tip ? 'One tip, one hand: out' : 'Catches on the full only',
  n < 2 ? 'One wicket each' : r.turns ? `Everybody plays: ${turnLength(r, n)} legal ${turnLength(r, n) === 1 ? 'ball' : 'balls'} a turn, runs are run for you` : last ? 'Last batter carries on alone' : `All out at ${w} ${w === 1 ? 'wicket' : 'wickets'}`, r.trial ? 'Trial ball before each innings' : 'No trial ball', r.lbw ? 'Leg before counts' : 'No leg before', r.super && 'A tie goes to a super over',
].filter(Boolean); };

/* ---------- who plays ---------- */
export const PLAYS = ['solo', 'versus', 'together'];
/** One person per phone, or friends round one phone: against each other, or all on one side. one: whether the captain plays for the whole side. */
export function tidySetup(s) {
  const play = one(s?.play, PLAYS, 'solo'), size = whole(s?.size, 1, MOST, 4), common = play === 'versus' && s?.common === true && size < MOST, alone = play === 'solo';
  const team = (list, or, bot) => or.map((o, i) => { const p = tidyPerson(list?.[i], o); return bot === undefined ? p : { ...p, bot }; });
  return {
    play, size, common, one: play === 'versus' ? [0, 1].map(i => s?.one?.[i] === true) : [alone, false], turn: whole(s?.turn, 0, 1e6, 0),
    mine: team(s?.mine, MATES, alone ? false : undefined), foes: team(s?.foes, FOES, play === 'versus' ? undefined : true), extra: tidyPerson(s?.extra, COMMON),
    teams: [0, 1].map(i => ({ name: nick(s?.teams?.[i]?.name, '', 14), colour: one(s?.teams?.[i]?.colour, Object.keys(COLOURS), ['yellow', 'red'][i]) })),
    rules: tidyRules(s?.rules), level: one(s?.level, Object.keys(LEVELS), 'medium'), pro: s?.pro === true,
  };
}
/** What suits so many friends round one phone. */
export const SUGGEST = { 2: [1, false], 3: [1, true], 4: [2, false], 5: [2, true], 6: [3, false], 7: [3, true], 8: [4, false], 9: [4, true], 10: [5, false] };
const there = list => list.map((p, i) => ({ ...p, bot: false, ...(!i && p.name === 'You' && { name: 'Player 1' }) }));   // "give the phone to You" would mean nobody
export const suggest = (setup, friends, play) => (play === 'together'
  ? { ...setup, play, size: friends, common: false, mine: there(setup.mine) }
  : { ...setup, play: 'versus', size: SUGGEST[friends][0], common: SUGGEST[friends][1], one: [false, false], mine: there(setup.mine), foes: setup.foes.map(p => ({ ...p, bot: false })), extra: { ...setup.extra, bot: false } });
/** Two people with one name get a number, so that the phone goes to the right one. */
function distinct(s) {
  const seen = new Map(), name = p => { const k = p.name.toLowerCase(), n = (seen.get(k) ?? 0) + 1; seen.set(k, n); return n > 1 ? { ...p, name: `${nick(p.name, '', NAME - 2)} ${n}` } : p; };
  const mine = s.mine.slice(0, s.size).map(name), foes = s.foes.slice(0, s.size).map(name); return { ...s, mine: [...mine, ...s.mine.slice(s.size)], foes: [...foes, ...s.foes.slice(s.size)], ...(s.common && { extra: name(s.extra) }) };
}
/** The next game with the same people: somebody else is the common player. */
export function rotate(setup) {
  const s = tidySetup(setup); if (!s.common) return { ...s, turn: s.turn + 1 };
  const side = s.turn % 2 ? 'foes' : 'mine', k = Math.floor(s.turn / 2) % s.size, list = [...s[side]], next = list[k]; list[k] = s.extra; return { ...s, [side]: list, extra: next, turn: s.turn + 1 };
}
/** The rules as the match engine knows them. The lane decides about its landmarks itself. */
const engineRules = s => { const [wickets, last] = ending(s.rules, s.size + (s.common ? 1 : 0)); return { mode: 'gully', overs: s.rules.overs, wickets, house: { last, tip: s.rules.tip, noLbw: !s.rules.lbw } }; };
const TEAMS = ['csk', 'rr'];                                                    // the engine wants two teams; the lane only shows people's names
export const gang = (s, side) => s.teams[side].name || (s[side ? 'foes' : 'mine'][0].name === 'You' ? 'Your gang' : `${s[side ? 'foes' : 'mine'][0].name}\u2019s gang`);

/* ---------- one match ---------- */
const id = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), x => x.toString(16).padStart(2, '0')).join('');
/** A new match. The rules are copied in and do not change again. */
export function start(setup, seed = crypto.getRandomValues(new Uint32Array(1))[0] >>> 1) {
  const s = tidySetup(distinct(tidySetup(setup))), match = { v: 1, id: id(), seed, at: Date.now(), rulesVersion: L.RULES, setup: s, log: [], trialled: [false, false] };
  for (const m of [{ k: 'name', by: 0, name: s.mine[0].name, id: 'me' }, { k: 'name', by: 1, name: s.foes[0].name, id: '' }, { k: 'level', by: 0, pro: s.pro }, { k: 'team', by: 0, team: TEAMS[0] }, { k: 'team', by: 1, team: TEAMS[1] }]) match.log.push(m);
  return match;
}
/** One more over each after a tie. Whoever batted second bats first, and there is no toss. */
export function superOver(match, seed) {
  const next = start({ ...match.setup, rules: { ...match.setup.rules, overs: 1, wickets: Math.min(2, match.setup.size), turns: false, trial: false } }, seed), s = fold(next), second = fold(match).bat;
  next.of = match.of ?? match.id; next.log.push({ k: 'choose', by: s.tossWon, bat: s.tossWon === second }); return next;
}
export const begin = match => C.fresh(match.seed, engineRules(match.setup));
/** The state after everything in the match so far. Throws if something in it breaks the rules: then the record is damaged. */
export function fold(match, upTo = match.log.length) {
  let s = begin(match);
  for (const m of match.log.slice(0, upTo)) { const next = C.next(s, m); if (next === s && !['name', 'level'].includes(m.k)) throw new Error(`does not follow: ${m.k}`); s = next; }
  return s;
}
/** Everybody who bats for a side, in order. The common player comes last, for both. */
export const squad = (match, side) => { const s = match.setup, l = (side ? s.foes : s.mine).slice(0, s.size); return s.common ? [...l, s.extra] : l; };
/** Anybody on the field by number: 10 and up are the children of the street. */
export const whoIs = (match, side, k) => (k >= 10 ? KIDS[k - 10] : squad(match, side)[k]);
/** Who is batting now: [on strike, at the other end], -1 for nobody. */
export function pair(match, s) {
  const S = s.score[s.bat], n = squad(match, s.bat).length; if (n < 2) return [0, -1]; if (!match.setup.rules.turns) return [S.striker, S.partner];
  const line = Array.from({ length: n }, (_, i) => i), length = turnLength(match.setup.rules, n); let on = line.shift(), faced = 0;
  for (const b of S.log) { if (!b.x) faced++; if (b.w) { if (!line.length) return [on, -1]; on = line.shift(); faced = 0; } else if (faced >= length) { line.push(on); on = line.shift(); faced = 0; } }
  return [on, -1];
}
export const batterAt = (match, s, k = pair(match, s)[0]) => squad(match, s.bat)[k];
export const bowlerNo = (match, s) => { const id = s.score[s.bat].bowlers.at(-1); return id === undefined ? undefined : id % match.setup.size; };
export const bowlerAt = (match, s) => squad(match, 1 - s.bat)[bowlerNo(match, s)];
/** Who may bowl the next over, as the engine's numbers. Nobody bowls two in a row unless there is nobody else, and the common player never bowls. */
export const canBowl = (match, s) => { const { size } = match.setup, last = s.score[s.bat].bowlers.at(-1); return size === 1 ? [last === 0 ? 1 : 0] : Array.from({ length: size }, (_, i) => i).filter(i => i !== last); };
/** A player as the bowling engine wants one. */
export const arm = p => ({ kind: p.bowl, style: `${p.hand === 'L' ? 'Left' : 'Right'}-arm ${p.bowl === 'pace' ? 'medium' : 'spin'}`, bowl: [0, 0, 0] });
/** The fielding side in its places: [[x, z], number]. The bowler first; the common player when not batting; children of the street up to four in all. */
export function fielders(match, s) {
  const { size, common } = match.setup, now = bowlerNo(match, s) ?? 0, side = squad(match, 1 - s.bat), list = [now, ...Array.from({ length: size }, (_, i) => i).filter(i => i !== now)];
  if (common && !pair(match, s).includes(size)) list.push(size); for (let i = 0; list.length < 4; i++) list.push(10 + i);
  return L.SPOTS(side[now].hand === 'L' ? -1 : 1).slice(0, list.length).map((at, i) => ({ at, k: list[i] }));
}

/* ---------- whose hands the phone is in ---------- */
/** Who plays for somebody: null for the computer, or a name for the hands it must be in. */
export function hands(match, side, k) {
  const s = match.setup, p = squad(match, side)[k]; if (s.play === 'solo') return side ? null : 'me';
  if (s.common && k === s.size) return p.bot ? null : 'common'; if (s.one[side]) return squad(match, side)[0].bot ? null : `${side}-0`; return p.bot ? null : `${side}-${k}`;
}
export const handName = (match, key) => (key === 'me' ? squad(match, 0)[0].name : key === 'common' ? match.setup.extra.name : squad(match, +key[0])[+key.slice(2)].name);

/** The luck in a ball comes from the match and the ball's number, so the same ball always goes the same way. */
export const luck = (match, s) => { const n = s.innings * 500 + s.score[s.bat].log.length; return (Math.imul(match.seed ^ 0x9e3779b9, 31 + n * 2) ^ n) >>> 0; };
export const ballId = (match, s) => `${match.id}-${s.innings}-${s.score[s.bat].log.length}`;
export const bowl = (match, s, { ball, aim, tap }, ease, seed = luck(match, s)) => C.delivery(arm(bowlerAt(match, s)), ball, aim, tap, seed, ease);
export const bat = (match, s, d, shot) => L.strike(d, batterAt(match, s), shot, fielders(match, s).map(f => f.at), match.setup.rules);
/** The entry that ends a ball. It names the ball, so the same one cannot be counted twice. */
export function result(match, s, calls) {
  const f = fielders(match, s), r = L.verdict(s.ball, s.out, calls, s.freeHit);
  return { k: 'done', by: s.bat, r, ball: ballId(match, s), n: match.log.length, who: { bat: pair(match, s)[0], bowl: bowlerNo(match, s), ...(s.out.who !== undefined && { field: f[s.out.who].k }) }, rules: match.rulesVersion };
}
/** Adds one entry. Gives the new state, or the same one if the entry does not fit or came twice. */
export function add(match, s, m) {
  if (m.k === 'done' && (m.ball !== ballId(match, s) || match.log.some(x => x.ball === m.ball))) return s;
  const next = C.next(s, m); if (next === s) return s;
  if (m.k === 'done') { const hit = match.log.at(-1); if (hit?.k === 'hit') match.log[match.log.length - 1] = { ...hit, out: { how: hit.out.how, why: hit.out.why } }; }   // the path can be worked out again
  match.log.push(m); return next;
}
/** What happened to a ball that was struck, worked out again from what is kept. For replays and for checking a record. */
export function replay(match, i) {
  const s = fold(match, i), m = match.log[i]; return bat(match, s, s.ball, m.shot ?? null);
}
/** After a refresh: a ball that had met the bat counts, once, with the runs that were called. One that a person bowled to the computer goes on as it would have.
    Any other is bowled again: it is the same ball. */
export function settle(match) {
  let s = fold(match);
  if (s.phase === 'ball' && !hands(match, s.bat, pair(match, s)[0]) && hands(match, 1 - s.bat, bowlerNo(match, s))) { const r = C.dice(luck(match, s) ^ ANSWER), shot = pickShot(match, s, s.ball, r), o = bat(match, s, s.ball, shot); s = add(match, s, { k: 'hit', by: s.bat, shot, out: o, calls: pickRuns(o, r) }); }
  if (s.phase === 'live') { if (!s.out.path) s = { ...s, out: bat(match, s, s.ball, match.log.at(-1).shot ?? null) }; return add(match, s, result(match, s, match.log.at(-1).calls ?? [])); }
  if (s.phase === 'runup' || s.phase === 'ball') { while (['runup', 'ball'].includes(match.log.at(-1).k)) match.log.pop(); s = fold(match); }
  return s;
}

/* ---------- the computer ---------- */
/** Which dice the computer's batter throws, so that a refresh throws the same. */
export const ANSWER = 0x5e7;
const wobble = roll => (roll() + roll() + roll() - 1.5) / 1.5;
export const ease = match => LEVELS[match.setup.level];
/** A delivery from the computer. It knows only who is batting. */
export const pickDelivery = (match, s, roll) => pickBall(arm(bowlerAt(match, s)), batterAt(match, s).hand === 'L', roll, ease(match).off);
/** A shot from the computer, or null for a ball out of reach. The more it needs, the more it hits in the air. */
export function pickShot(match, s, d, roll) {
  const { hand } = batterAt(match, s); if (C.isWide(d, hand === 'L')) return null;
  const { off } = ease(match), S = s.score[s.bat], left = match.setup.rules.overs * 6 - S.balls, need = s.innings ? s.score[1 - s.bat].runs + 1 - S.runs : 0;
  const push = s.innings ? Math.min(.75, Math.max(.08, (need / left - .6) * .3)) : .2 + .25 * (S.balls / (match.setup.rules.overs * 6));
  const loft = roll() < push, err = wobble(roll) * (loft ? .2 : .3) * off * (d.pro ? .85 : 1);
  return { type: loft ? 'loft' : 'ground', angle: loft ? wobble(roll) * 22 : [-24, -5, 6, 26][Math.floor(roll() * 4)] + wobble(roll) * 5, err };
}
/** When it calls each run, in seconds after contact. Now and then it takes one too many. */
export function pickRuns(out, roll) {
  if (out.boundary || out.wicket || !out.path.length) return [];
  const spare = .2 + roll() * .5 - (roll() < .1 ? .9 : 0);
  return Array.from({ length: Math.max(0, Math.min(3, Math.floor((out.end - .25 - spare) / L.RUN))) }, (_, i) => .25 + i * L.RUN);
}

/* ---------- the card ---------- */
/** Who did what: batting and bowling figures and catches for both sides, counted from the entries. */
export function figures(match) {
  const sides = [0, 1].map(i => squad(match, i).map(p => ({ name: p.name, runs: 0, balls: 0, fours: 0, sixes: 0, out: '', by: '', bowler: '', in: false, bowled: 0, given: 0, took: 0, held: 0, windows: 0 })));
  let s = begin(match);
  for (const m of match.log) {
    const was = s; s = C.next(s, m); if (m.k !== 'done') continue;
    const { r, who } = m, b = sides[was.bat][who.bat], o = sides[1 - was.bat][who.bowl], f = who.field >= 10 ? { name: KIDS[who.field - 10].name } : sides[1 - was.bat][who.field];
    b.in = true; b.runs += r.runs; b.balls += r.extra === 'wide' ? 0 : 1; if (r.boundary && r.runs >= 4) b[r.runs === 6 ? 'sixes' : 'fours']++; if (r.why === 'window') b.windows++;
    o.bowled += r.extra ? 0 : 1; o.given += r.runs + (r.extra ? 1 : 0);
    if (r.wicket) { b.out = r.wicket; b.bowler = r.wicket === 'run out' ? '' : o.name; if (r.wicket !== 'run out') o.took++; if (f && r.wicket !== 'run out' && !r.why.startsWith('window') && !/^(house|roof)/.test(r.why)) { f.held++; b.by = f.name; } }
  }
  if (s.phase !== 'over') { for (const k of pair(match, s)) if (k >= 0 && sides[s.bat][k]) sides[s.bat][k].in = true; }
  return sides;
}
/** The best of the match: runs, and wickets and catches at eight and four. */
export function star(match) {
  const s = fold(match), all = figures(match).flatMap((l, side) => l.map((p, k) => ({ ...p, side, k, points: p.runs + p.sixes * 2 + p.took * 8 + p.held * 4 + (side === s.result?.winner ? 3 : 0) })));
  const p = all.reduce((a, b) => (b.points > a.points ? b : a)), said = [(p.runs > 0 || (!p.took && !p.held)) && `${p.runs} off ${p.balls}`, p.took > 0 && `${p.took} ${p.took === 1 ? 'wicket' : 'wickets'}`, p.held > 0 && `${p.held} ${p.held === 1 ? 'catch' : 'catches'}`].filter(Boolean);
  return { ...p, why: said.join(', ') };
}
/** The finished match for the player's own history, in the same shape as every other match. ground: tells it apart from classic gully cricket. */
export function card(match, at = Date.now()) {
  const c = cards({ solo: true, seed: match.seed, rules: engineRules(match.setup), level: match.setup.level, resumed: false }, match.log, at, (team, k) => { const l = squad(match, TEAMS.indexOf(team)); return l[k % l.length].name; }).at(-1); if (!c) return c;
  const best = figures(match).map(l => l.filter(p => p.in).reduce((a, p) => (!a || p.runs > a.runs ? p : a), null));   // the engine counts places, not people who take turns
  const { side, name, why } = star(match);
  return { ...c, star: { side, name, why }, id: `gully-${match.id}`, seat: 0, ground: 'hyderabad', agreed: agreed(match.setup.rules, match.setup.size, match.setup.common), sides: c.sides.map((x, i) => ({ ...x, best: best[i] && { name: best[i].name, runs: best[i].runs, balls: best[i].balls } })) };
}

/* ---------- kept in this browser ---------- */
const KEY = 'gully-days', PREFS = 'gully-days-prefs';
const fit = m => m?.v === 1 && typeof m.id === 'string' && Number.isInteger(m.seed) && Array.isArray(m.log) && m.log.length < 4000 && Array.isArray(m.trialled) && JSON.stringify(tidySetup(m.setup)) === JSON.stringify(m.setup);
/** {match}, or {match: null, damaged: true} when there is a record that cannot be played on. It is then kept as it was, under another name. */
export function load(box = () => localStorage) {
  const raw = attempt(() => box().getItem(KEY), null); if (!raw) return { match: null };
  const m = attempt(() => { const x = JSON.parse(raw); if (!fit(x) || x.rulesVersion > L.RULES) return null; fold(x); return x; }, null);
  if (m) return { match: m };
  const kept = putBy(KEY, raw, box); if (kept) attempt(() => box().removeItem(KEY)); return { match: null, damaged: true, kept };
}
/** False if the browser has no room. The match goes on, but a refresh would lose it, so the page says so. */
export const save = (match, box = () => localStorage) => attempt(() => { box().setItem(KEY, JSON.stringify(match)); return true; }, false);
export const forget = (box = () => localStorage) => attempt(() => box().removeItem(KEY));
/** Which page wrote the match that is kept now: another tab may have taken it over, or started one. */
export const keptBy = (box = () => localStorage) => attempt(() => JSON.parse(box().getItem(KEY))?.tab ?? null, null);
/** Whether somebody, here or in another tab, is in the middle of a match that this one would replace. */
export const waiting = (id, box = () => localStorage) => { const { match: m } = load(box); return m && m.id !== id && fold(m).phase !== 'over' ? m : null; };
const PREFER = { quality: 'auto' };
export const prefs = (box = () => localStorage) => {
  const p = attempt(() => JSON.parse(box().getItem(PREFS)), null) ?? {};
  return { sound: p.sound !== false, labels: p.labels !== false, quality: one(p.quality, ['auto', 'high', 'low'], PREFER.quality), known: Array.isArray(p.known) ? p.known.filter(x => typeof x === 'string').slice(0, 20) : [], setup: p.setup ? tidySetup({ ...p.setup, play: 'solo' }) : null, party: p.party ? tidySetup(p.party) : null,
    streets: Array.isArray(p.streets) ? p.streets.slice(0, 12).map(tidyRules).filter(r => r.street) : [] };
};
export const keepPrefs = (change, box = () => localStorage) => attempt(() => { box().setItem(PREFS, JSON.stringify({ ...prefs(box), ...change })); return true; }, false);
