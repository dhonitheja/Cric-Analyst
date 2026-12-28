/* The computer opponent. It sends the same messages as a second browser would, so the rules, physics and screens are shared.
   It sits in seat 1 and only looks at what a human player could see. No page code, so tests run it in Node. */
import * as C from './sim.js';
import { Host } from './link.js';

export const soloMatch = () => ({ solo: true, room: '', seat: 0, seed: Math.floor(Math.random() * 2 ** 31), guest: 'computer', log: [] });
const pick = (list, roll) => list[Math.floor(roll() * list.length)];
/** How well the computer plays: a multiplier on how far off its timing is. 1 is the level tuned to real IPL results.
    late and stray make the player's own release kinder: see delivery in sim.js. Hard and Expert keep the standard rule. */
export const LEVELS = { easy: { name: 'Easy', off: 1.7, late: .3, stray: .6 }, medium: { name: 'Medium', off: 1, late: .3, stray: .8 }, hard: { name: 'Hard', off: .72 }, expert: { name: 'Expert', off: .5 } };
const wobble = roll => (roll() + roll() + roll() - 1.5) / 1.5;                 // -1 to 1, mostly near 0

/** A delivery: usually good length or fuller, around off stump, released a little off the perfect moment. */
export function pickBall(bowler, left, roll, off = 1) {
  const side = left ? -1 : 1, z = roll() < .25 ? -7.4 : roll() < .15 ? -1 : -4.8 + wobble(roll) * 1.4;
  return { ball: pick(Object.keys(C.BALLS[bowler.kind]), roll), aim: { x: (-.18 + wobble(roll) * .3) * side, z }, tap: wobble(roll) * .14 * off };
}

/* How often it lofts, mistimes and runs too far is tuned so that its results match overs 19 and 20 of IPL 2024 to 2026: see test_outcomes_match_the_ipl. */
/** A shot, or null to leave a wide. It plays where the ball wants to go, looks for the bigger gap, and mistimes some. */
export function pickShot(d, batter, field, roll, off = 1) {
  const left = batter.hand === 'L', side = left ? -1 : 1, f = C.flight(d), p = f.at(f.bat);
  if (C.isWide(d, left)) return null;
  const err = wobble(roll) * (d.pro ? .32 : .38) * off, natural = Math.max(-90, Math.min(60, p[0] * side * 110));
  if ((d.z < -7.6 && roll() < .4) || roll() < .05) return { type: 'block', angle: 0, err };
  const gap = angle => {
    const a = angle * Math.PI / 180, x = Math.sin(a) * side, z = Math.cos(a);
    return Math.min(...field.map(([fx, fz]) => {
      const along = fx * x + (fz + 8.6) * z;
      return along > 0 ? Math.abs(fx * z - (fz + 8.6) * x) / Math.sqrt(along) : 9;
    }));
  };
  const angle = [-40, -20, 0, 20, 40].map(o => natural + o + wobble(roll) * 8).reduce((a, b) => (gap(b) > gap(a) ? b : a));
  return { type: roll() < .42 ? 'loft' : 'ground', angle, err };
}

/** When to call each run, in seconds after contact. Now and then it takes one too many. */
export function pickRuns(out, roll) {
  if (out.boundary || out.wicket || !out.path.length) return [];
  const spare = .15 + roll() * .7 - (roll() < .15 ? 1 : 0);
  return Array.from({ length: Math.max(0, Math.min(3, Math.floor((out.end - .3 - spare) / C.RUN))) }, (_, i) => .3 + i * C.RUN);
}

/** Same shape as connect() in link.js. view() gives {teams, batter, bowler, field, bowlers} from the page's copy of the match. */
export function playComputer(match, on, save, view, { roll = Math.random, wait = 1, judge } = {}) {
  const { off } = LEVELS[match.level] ?? LEVELS.medium;
  let S = C.fresh(match.seed, match.rules), timers = [], begun = 0, busy = false, stopped = false, mode = 'standard';
  const hidden = () => typeof document !== 'undefined' && document.hidden;
  const later = (seconds, run, patient) => timers.push(setTimeout(function go() {
    if (stopped) return;
    if (patient && hidden()) { timers.push(setTimeout(go, 500)); return; }                // wait for the player to come back
    run();
  }, seconds * 1000 * wait));
  const host = new Host(match, { judge: judge && ((m) => (m.by ? m : judge(m))), save, who() {}, say: m => { on.say(m); hear(m); } });
  const say = m => host.add(m, 1);
  function hear(m) {
    const was = S;
    S = C.next(S, m);
    if (m.k === 'runup' && S !== was) begun = Date.now();
    if (S !== was && !busy) turn();
  }
  /** Does whatever the match is waiting for, if it is the computer's turn. */
  function turn() {
    timers.forEach(clearTimeout); timers = [];
    const bats = S.bat === 1, phase = S.phase;
    if (phase === 'teams' && S.teams[0] && !S.teams[1]) later(.7, () => say({ k: 'team', team: pick(view().teams.filter(t => t !== S.teams[0]), roll) }));
    if (phase === 'toss' && S.tossWon === 1) later(3, () => say({ k: 'choose', bat: roll() < .5 }));
    if (phase === 'bowler' && !bats) later(2.6, () => say({ k: 'bowler', id: pick(view().bowlers.filter(p => p !== S.score[S.bat].bowlers.at(-1)), roll) }));
    if (phase === 'ready' && !bats) {
      later(2.2, () => { mode = pick(['attack', 'standard', 'defend'], roll); say({ k: 'field', mode }); });
      later(3.4, () => say({ k: 'runup' }), true);
    }
    if (phase === 'runup' && !bats) {
      const { bowler, batter } = view(), b = pickBall(bowler, batter.hand === 'L', roll, off);
      later(C.CUE + b.tap, () => say({ k: 'ball', d: { ...C.delivery(bowler, b.ball, b.aim, b.tap, Math.floor(roll() * 2 ** 31)), mode } }));
    }
    if (phase === 'ball' && bats) {
      // The ball leaves the hand RELEASE seconds into the run-up, on every screen.
      const contact = Math.max(0, C.RELEASE - (Date.now() - begun) / 1000) + C.flight(S.ball).bat / C.slow(S.ball);
      const { batter, field } = view(), shot = pickShot(S.ball, batter, field, roll, off), { house } = S.rules, out = C.play(S.ball, batter, shot, field, house), calls = pickRuns(out, roll);
      later(contact - C.SWING, () => {
        busy = true; say({ k: 'hit', out, ...(shot && { angle: shot.angle }) }); busy = false;   // the rest of this ball is already planned
      });
      calls.forEach(t => later(contact + t, () => say({ k: 'run', t })));
      later(contact + out.end + .1, () => say({ k: 'done', r: C.verdict(S.ball, batter, out, calls, S.freeHit, house) }));
    }
    if (phase === 'live' && bats) later(.5, () => say({ k: 'done', r: C.verdict(S.ball, view().batter, S.out, [], S.freeHit, S.rules.house) }));   // after a refresh
  }
  on.start(match.seed, match.log.length);
  busy = true;
  match.log.slice().forEach(m => { on.say(m); hear(m); });
  busy = false;
  if (!match.log.length) say({ k: 'name', name: 'Computer' });
  on.who([2, true, true]);
  on.ready();
  turn();
  return { send: m => host.add(m, 0), close() { stopped = true; timers.forEach(clearTimeout); } };
}
