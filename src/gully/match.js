/* A Gully Days match: who plays, by which rules, what is kept in the browser, and how the computer plays its part. The score itself is kept by the
   same engine as every other match (sim.js); what the ball did in the lane comes from lane.js. No page code, so tests run it in Node. */
import * as C from '../engine/sim.js';
import { LEVELS, pickBall } from '../engine/bot.js';
import { cards } from '../shared/record.js';
import { attempt, putBy } from '../shared/safe.js';
import * as L from './lane.js';

export const SIZE = 4, NAME = 12;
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
const person = (name, number, hand, bowl, look) => ({ name, number, hand, bowl, look });
export const MATES = [person('You', 7, 'R', 'pace', 0), person('Ravi', 10, 'R', 'off', 3), person('Imran', 18, 'L', 'pace', 4), person('Chintu', 3, 'R', 'leg', 5)];
export const FOES = [person('Teja', 45, 'R', 'pace', 2), person('Bunny', 9, 'L', 'off', 1), person('Salman', 27, 'R', 'pace', 5), person('Kittu', 1, 'R', 'leg', 3)];
const one = (v, list, or) => (list.includes(v) ? v : or), whole = (v, a, b, or) => (Number.isInteger(v) && v >= a && v <= b ? v : or);
const tidyPerson = (p, or) => person(nick(p?.name, or.name), whole(p?.number, 0, 99, or.number), one(p?.hand, ['R', 'L'], or.hand), one(p?.bowl, Object.keys(BOWLS), or.bowl), whole(p?.look, 0, LOOKS.length - 1, or.look));

/* ---------- rules ---------- */
export const OVERS = [1, 2, 3, 5];
export const RULES = { overs: 2, tip: true, last: true, trial: true, lbw: false, window: 'out', over: 'dead' };
export const tidyRules = r => ({
  overs: one(r?.overs, OVERS, RULES.overs), ...Object.fromEntries(['tip', 'last', 'trial', 'lbw'].map(k => [k, typeof r?.[k] === 'boolean' ? r[k] : RULES[k]])),
  window: one(r?.window, Object.keys(L.WINDOW), RULES.window), over: one(r?.over, Object.keys(L.OVER), RULES.over),
});
/** What was agreed, in words. */
export const agreed = r => [
  `${r.overs} ${r.overs === 1 ? 'over' : 'overs'} a side`, 'Gate on the bounce or on the full: 4', 'Clean over the gate: 6', r.window === 'out' ? 'Window: out' : 'Window: dead ball',
  `Over a wall or a house: ${{ dead: 'dead ball', six: '6', out: 'out' }[r.over]}`, r.tip ? 'One tip, one hand: out' : 'Catches on the full only', r.last ? 'Last batter carries on alone' : 'All out at three wickets',
  r.trial ? 'Trial ball before each innings' : 'No trial ball', r.lbw ? 'Leg before counts' : 'No leg before',
];
export const tidySetup = s => ({
  mine: MATES.map((or, i) => tidyPerson(s?.mine?.[i], or)), foes: FOES.map((or, i) => tidyPerson(s?.foes?.[i], or)),
  rules: tidyRules(s?.rules), level: one(s?.level, Object.keys(LEVELS), 'medium'), pro: s?.pro === true,
});
/** The rules as the match engine knows them. The lane decides about the window and the walls itself. */
const engineRules = r => ({ mode: 'gully', overs: r.overs, wickets: SIZE - 1, house: { last: r.last, tip: r.tip, noLbw: !r.lbw } });
const TEAMS = ['csk', 'rr'];                                                    // the engine wants two teams; the lane only shows people's names

/* ---------- one match ---------- */
const id = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), x => x.toString(16).padStart(2, '0')).join('');
/** A new match. The rules are copied in and do not change again. */
export function start(setup, seed = crypto.getRandomValues(new Uint32Array(1))[0] >>> 1) {
  const s = tidySetup(setup), match = { v: 1, id: id(), seed, at: Date.now(), rulesVersion: L.RULES, setup: s, log: [], trialled: [false, false] };
  for (const m of [{ k: 'name', by: 0, name: s.mine[0].name, id: 'me' }, { k: 'name', by: 1, name: s.foes[0].name, id: '' }, { k: 'level', by: 0, pro: s.pro }, { k: 'team', by: 0, team: TEAMS[0] }, { k: 'team', by: 1, team: TEAMS[1] }]) match.log.push(m);
  return match;
}
export const begin = match => C.fresh(match.seed, engineRules(match.setup.rules));
/** The state after everything in the match so far. Throws if something in it breaks the rules: then the record is damaged. */
export function fold(match, upTo = match.log.length) {
  let s = begin(match);
  for (const m of match.log.slice(0, upTo)) { const next = C.next(s, m); if (next === s && !['name', 'level'].includes(m.k)) throw new Error(`does not follow: ${m.k}`); s = next; }
  return s;
}
export const squad = (match, side) => (side ? match.setup.foes : match.setup.mine);
export const batterAt = (match, s, k = s.score[s.bat].striker) => squad(match, s.bat)[k];
export const bowlerAt = (match, s) => squad(match, 1 - s.bat)[s.score[s.bat].bowlers.at(-1)];
/** A player as the bowling engine wants one. */
export const arm = p => ({ kind: p.bowl, style: `${p.hand === 'L' ? 'Left' : 'Right'}-arm ${p.bowl === 'pace' ? 'medium' : 'spin'}`, bowl: [0, 0, 0] });
/** The fielding side's four in their places: [[x, z], index]. The bowler first. */
export function fielders(match, s) {
  const now = s.score[s.bat].bowlers.at(-1) ?? 0, side = squad(match, 1 - s.bat), rest = [0, 1, 2, 3].filter(i => i !== now);
  return L.SPOTS(side[now].hand === 'L' ? -1 : 1).map((at, i) => ({ at, k: i ? rest[i - 1] : now }));
}
/** The luck in a ball comes from the match and the ball's number, so the same ball always goes the same way. */
export const luck = (match, s) => { const n = s.innings * 500 + s.score[s.bat].log.length; return (Math.imul(match.seed ^ 0x9e3779b9, 31 + n * 2) ^ n) >>> 0; };
export const ballId = (match, s) => `${match.id}-${s.innings}-${s.score[s.bat].log.length}`;
export const bowl = (match, s, { ball, aim, tap }, ease, seed = luck(match, s)) => C.delivery(arm(bowlerAt(match, s)), ball, aim, tap, seed, ease);
export const bat = (match, s, d, shot) => L.strike(d, batterAt(match, s), shot, fielders(match, s).map(f => f.at), match.setup.rules);
/** The entry that ends a ball. It names the ball, so the same one cannot be counted twice. */
export function result(match, s, calls) {
  const f = fielders(match, s), r = L.verdict(s.ball, s.out, calls, s.freeHit), { bowlers, striker } = s.score[s.bat];
  return { k: 'done', by: s.bat, r, ball: ballId(match, s), n: match.log.length, who: { bat: striker, bowl: bowlers.at(-1), ...(s.out.who !== undefined && { field: f[s.out.who].k }) }, rules: match.rulesVersion };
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
/** After a refresh: a ball that had met the bat counts, once, without further running. One that had not is bowled again: it is the same ball. */
export function settle(match) {
  let s = fold(match);
  if (s.phase === 'live') { if (!s.out.path) s = { ...s, out: bat(match, s, s.ball, match.log.at(-1).shot ?? null) }; return add(match, s, result(match, s, [])); }
  if (s.phase === 'runup' || s.phase === 'ball') { while (['runup', 'ball'].includes(match.log.at(-1).k)) match.log.pop(); s = fold(match); }
  return s;
}

/* ---------- the computer ---------- */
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
    const { r, who } = m, b = sides[was.bat][who.bat], o = sides[1 - was.bat][who.bowl], f = sides[1 - was.bat][who.field];
    b.in = true; b.runs += r.runs; b.balls += r.extra === 'wide' ? 0 : 1; if (r.boundary) b[r.runs === 6 ? 'sixes' : 'fours']++; if (r.why === 'window') b.windows++;
    o.bowled += r.extra ? 0 : 1; o.given += r.runs + (r.extra ? 1 : 0);
    if (r.wicket) { b.out = r.wicket; b.bowler = r.wicket === 'run out' ? '' : o.name; if (r.wicket !== 'run out') o.took++; if (f && r.wicket !== 'run out' && r.why !== 'window') { f.held++; b.by = f.name; } }
  }
  if (s.phase !== 'over') { const S = s.score[s.bat]; for (const k of [S.striker, S.partner]) if (k >= 0 && sides[s.bat][k]) sides[s.bat][k].in = true; }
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
  const c = cards({ solo: true, seed: match.seed, rules: engineRules(match.setup.rules), level: match.setup.level, resumed: match.resumed }, match.log, at, (team, k) => squad(match, TEAMS.indexOf(team))[k].name).at(-1);
  return c && { ...c, id: `gully-${match.id}`, seat: 0, ground: 'hyderabad', agreed: agreed(match.setup.rules) };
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
/** The number of the match that is kept now: another tab may have started one. */
export const keptId = (box = () => localStorage) => attempt(() => JSON.parse(box().getItem(KEY))?.id ?? null, null);
const PREFER = { sound: true, labels: true, quality: 'auto', known: [] };
export const prefs = (box = () => localStorage) => {
  const p = attempt(() => JSON.parse(box().getItem(PREFS)), null) ?? {};
  return { sound: p.sound !== false, labels: p.labels !== false, quality: one(p.quality, ['auto', 'high', 'low'], PREFER.quality), known: Array.isArray(p.known) ? p.known.filter(x => typeof x === 'string').slice(0, 20) : [], setup: p.setup ? tidySetup(p.setup) : null };
};
export const keepPrefs = (change, box = () => localStorage) => attempt(() => { box().setItem(PREFS, JSON.stringify({ ...prefs(box), ...change })); return true; }, false);
