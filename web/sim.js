/* The cricket behind game.html: ball flight, bat on ball, fielding and match rules. No page code, so tests run it in Node.
   Metres and seconds. The bowler runs towards -z; +x is the leg side of a right-hander. For a left-hander, leg is -x. */
export const ROPE = 66, STUMPS = -10.06, BAT_Z = -8.6, RELEASE = 1.62, RUN = 3.1, G = 9.81;
export const OVERS = 2, WICKETS = 3;
export const SLOW = .55;          // the ball travels to the bat at 55% of real speed: at full speed people cannot react through a screen
export const SWING = .16;         // seconds from pressing to the bat meeting the ball
export const CUE = 1.35;          // the bowler's perfect release tap, in seconds after the run-up starts
const R = .036, DRAG = .007, clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Repeatable random numbers from 0 to 1. */
export function dice(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
}

/* ---------- bowling ---------- */
// speed in m/s, bend: sideways pull in the air, turn: sideways speed added by the bounce. Positive moves in to a right-hander.
export const BALLS = {
  pace: { straight: { name: 'Straight', speed: 38, bend: 0, turn: 0 }, in: { name: 'Swing in', speed: 36, bend: 6, turn: .5 },
    away: { name: 'Swing away', speed: 36, bend: -6, turn: -.5 }, slower: { name: 'Slower ball', speed: 29, bend: 0, turn: 0 } },
  off: { stock: { name: 'Off break', speed: 24, bend: 0, turn: 1.7 }, big: { name: 'Big off break', speed: 21, bend: -1, turn: 2.8 }, arm: { name: 'Arm ball', speed: 26, bend: -1.5, turn: 0 } },
  leg: { stock: { name: 'Leg break', speed: 23, bend: 0, turn: -1.9 }, big: { name: 'Big leg break', speed: 21, bend: 1, turn: -2.9 }, arm: { name: 'Googly', speed: 23, bend: 0, turn: 1.7 } },
};
export const AIM = { x: [-1.1, .75], z: [-8.3, 1] };          // where the bowler may aim: yorker to bouncer

const mean = r => (r[1] + r[2]) / 2;                           // middle and last overs of a rating, runs per 100 balls against average
const rating = (p, k) => clamp(mean((p.world ?? p)[k] ?? [0, 0, 0]) / 100, -.4, .4);

/** aim: {x, z}. tap: seconds from the perfect release, or null if the bowler never tapped. */
export function delivery(bowler, ball, aim, tap, seed) {
  const roll = dice(seed), b = BALLS[bowler.kind][ball], miss = tap === null ? .25 : Math.abs(tap);
  const spread = (.05 + miss * 1.7) * (1 - rating(bowler, 'bowl') * .8), off = () => (roll() + roll() - 1) * spread;
  return { ball, seed, noBall: tap === null || tap > .16, arm: /left/i.test(bowler.style) ? 1 : -1, kind: bowler.kind,
    x: clamp(aim.x, ...AIM.x) + off(), z: clamp(clamp(aim.z, ...AIM.z) + off() * 5, -8.4, 2.5),
    speed: b.speed * (1 - miss * .25), bend: b.bend, turn: b.turn };
}

/** The ball from hand to stumps: at(t) gives [x, y, z]; bat, stumps and bounce are times. */
export function flight(d) {
  const from = [d.arm * .48, 2.12, 9.1], t1 = (from[2] - d.z) / d.speed;
  const vx = (d.x - from[0]) / t1 - d.bend * t1 / 2, vy = (R - from[1]) / t1 + G * t1 / 2;
  const after = d.speed * .88, up = -(vy - G * t1) * .6, side = vx + d.bend * t1 + d.turn;
  const at = t => t < t1 ? [from[0] + vx * t + d.bend * t * t / 2, from[1] + vy * t - G * t * t / 2, from[2] - d.speed * t]
    : [d.x + side * (t - t1), Math.max(R, R + up * (t - t1) - G * (t - t1) ** 2 / 2), d.z - after * (t - t1)];
  return { at, bounce: t1, bat: t1 + (d.z - BAT_Z) / after, stumps: t1 + (d.z - STUMPS) / after };
}
export const hitsStumps = p => Math.abs(p[0]) < .114 + R && p[1] < .73 + R;
const leg = left => (left ? -1 : 1);
/** Limited-overs wide: out of reach outside off, or down the leg side. */
export function isWide(d, left) { const x = flight(d).at(flight(d).bat)[0] * leg(left); return x < -.95 || x > .6 || flight(d).at(flight(d).bat)[1] > 2.1; }

/* ---------- batting and fielding ---------- */
/** shot: {type: 'ground' | 'loft' | 'block', angle: degrees from straight, + leg, err: seconds, + late} or null to leave it.
    field: eleven [x, z, role]. Returns what happens, as a path both screens replay. */
export function play(d, batter, shot, field) {
  const f = flight(d), left = batter.hand === 'L', side = leg(left), roll = dice(d.seed ^ 0x5bd1e995), p = f.at(f.bat), wide = isWide(d, left);
  const bowled = () => ({ how: 'bowled', path: [], end: .5, runs: 0, wicket: true });
  const past = () => (hitsStumps(f.at(f.stumps)) ? bowled() : { how: wide ? 'wide' : shot ? 'missed' : 'left', path: [], end: .7, runs: 0, wicket: false });
  if (!shot) return past();
  const outside = -p[0] * side, short = p[1] > .85, want = clamp(outside * 110, -60, 90), off = -shot.angle;      // where this ball wants to go
  const awkward = shot.type === 'block' ? 0 : clamp(Math.abs(off - want) / 150 * (short && off < 0 ? .5 : 1), 0, 1);
  const window = (shot.type === 'block' ? .24 : shot.type === 'loft' ? .165 : .185) * (1 + rating(batter, 'bat') * .5) * (1 - awkward * .4);
  const u = Math.abs(shot.err) / window, reach = outside > 1.05 || outside < -.75 || p[1] > 2;
  if (u > 1 || reach) return past();
  const good = 1 - u ** 1.6, late = Math.sign(shot.err) || 1;
  let angle = off + late * u * 24 + (roll() - .5) * 8, speed, lift, how;
  if (u > .78) {                                                                   // an edge
    how = 'edge';
    if (roll() < .3) { if (hitsStumps(f.at(f.stumps))) return { ...bowled(), how: 'played on' }; angle = -(140 + roll() * 25); }
    else angle = 150 + roll() * 26;
    speed = d.speed * (.45 + roll() * .25); lift = 2 + roll() * 14;
  } else if (shot.type === 'block') { how = 'block'; angle = off * .3; speed = 2 + roll() * 4; lift = -5; }
  else if (shot.type === 'ground') { how = 'ground'; speed = 13 + 25 * good; lift = u > .55 ? 4 + roll() * 12 : -2 + roll() * 6; }
  else { how = 'loft'; speed = 17 + 21 * good; lift = 28 + roll() * 9 + (1 - good) * 24; }
  if (how !== 'edge') speed *= 1 - awkward * .35;
  const a = angle * Math.PI / 180, l = lift * Math.PI / 180, v = [-Math.sin(a) * Math.cos(l) * speed * side, Math.sin(l) * speed, Math.cos(a) * Math.cos(l) * speed];
  return { how, ...chase(p, v, field, roll) };
}

const STEP = 1 / 60, PACE = 6.6;
function chase(p, v, field, roll) {
  p = [p[0], Math.max(p[1], .1), BAT_Z + .2]; v = [...v];
  const path = [], beaten = new Set(); let bounced = false, t = 0, carry = null, dropped = false;
  const save = () => { if (path.length <= Math.round(t * 30)) path.push(p.map(n => +n.toFixed(2))); };
  for (; t < 14; t += STEP) {
    save();
    const s = Math.hypot(...v), rolling = p[1] <= R + .01 && Math.abs(v[1]) < .6;
    for (const i of [0, 1, 2]) v[i] -= DRAG * s * v[i] * STEP;
    if (rolling) { const h = Math.hypot(v[0], v[2]), k = Math.max(0, h - 2.6 * STEP) / (h || 1); v[0] *= k; v[2] *= k; v[1] = 0; p[1] = R; } else v[1] -= G * STEP;
    for (const i of [0, 1, 2]) p[i] += v[i] * STEP;
    if (p[1] < R) { p[1] = R; if (!bounced && t > .02) { bounced = true; carry = Math.hypot(p[0], p[2]); } const keep = 1 - Math.min(.25, -v[1] * .02); v[1] = -v[1] * .45; v[0] *= keep; v[2] *= keep; }
    if (Math.hypot(p[0], p[2]) >= ROPE) { save(); return { path, end: t + .6, runs: bounced ? 4 : 6, wicket: false, boundary: true, dropped, who: near(field, p), at: t }; }
    for (let i = 0; i < field.length; i++) {
      if (beaten.has(i) || p[1] > 2.5) continue;
      const [x, z, role] = field[i], gap = Math.hypot(p[0] - x, p[2] - z), wait = role === 'keeper' ? .12 : role === 'bowler' ? .45 : .32;
      const run = Math.max(0, gap - 1.1), able = Math.max(0, t - wait) * PACE;
      if (run > able) continue;
      const pace = Math.hypot(...v), stretch = able > .5 ? run / able : run > 0 ? 1 : gap / 1.1 * .5;
      if (!bounced) {
        if (roll() < clamp(1.08 - pace * .011 - stretch * .3, .15, .97)) { save(); return { path, end: t + .5, runs: 0, wicket: true, how: 'caught', who: i, at: t }; }
        beaten.add(i); dropped = true; bounced = true; v = v.map(n => n * .18); continue;
      }
      if (pace > 14 && roll() < (pace - 14) * .016 + stretch * .22) { beaten.add(i); continue; }                // through the hands
      const back = Math.min(Math.hypot(p[0], p[2] - 10.06), Math.hypot(p[0], p[2] + 10.06));                 // the throw goes to the nearer end
      save(); return { path, end: t + (dropped ? 1.1 : .65) + back / 27, runs: 0, wicket: false, who: i, at: t, dropped, throwTo: p[2] > 0 ? 10.06 : -10.06 };
    }
  }
  return { path, end: t, runs: 0, wicket: false, dropped };
}
const near = (field, p) => field.reduce((b, f, i) => (Math.hypot(f[0] - p[0], f[1] - p[2]) < Math.hypot(field[b][0] - p[0], field[b][1] - p[2]) ? i : b), 0);

/** Runs from the moments the batter called, in seconds after contact, and whether the throw beat the last one. */
export function running(out, calls) {
  if (out.boundary || out.wicket || !out.path.length) return { runs: out.runs, runOut: false };
  let free = 0, runs = 0;
  for (const c of calls) {
    const start = Math.max(c, free);
    if (start >= out.end) break;
    if (start + RUN > out.end) return { runs, runOut: true };
    free = start + RUN; runs++;
  }
  return { runs, runOut: false };
}
/** What goes on the scoreboard. A free hit saves the batter from everything but a run out; so does a no-ball. */
export function verdict(d, batter, out, calls, freeHit) {
  const { runs, runOut } = running(out, calls), wide = out.how === 'wide' && !d.noBall, safe = freeHit || d.noBall;
  const wicket = runOut ? 'run out' : out.wicket && !safe ? out.how : '';
  return { runs, wicket, how: out.how, extra: d.noBall ? 'no-ball' : wide ? 'wide' : '', dropped: !!out.dropped, boundary: !!out.boundary };
}

/* ---------- the match ---------- */
/* Both screens fold the same list of messages, so they always agree. A message that breaks the rules changes nothing.
   Each has k (kind) and by (seat 0 or 1). phase: teams, toss, bowler, ready, runup, ball, live, over. */
export const fresh = seed => ({ phase: 'teams', seed, teams: [null, null], names: ['Player 1', 'Player 2'], tossWon: dice(seed)() < .5 ? 0 : 1, innings: 0, bat: 0, score: [side(), side()], games: 0 });
const side = () => ({ runs: 0, wickets: 0, balls: 0, extras: 0, order: 2, striker: 0, partner: 1, log: [], cards: {}, bowlers: [] });
export const overText = n => `${Math.floor(n / 6)}.${n % 6}`;
const legal = r => r && Number.isInteger(r.runs) && r.runs >= 0 && r.runs <= 6 && ['', 'wide', 'no-ball'].includes(r.extra) && typeof r.wicket === 'string';

export function next(s, m) {
  const bowl = 1 - s.bat, S = s.score[s.bat];
  if (m.k === 'name' && typeof m.name === 'string') return { ...s, names: s.names.map((n, i) => (i === m.by ? m.name.trim().slice(0, 18) || n : n)) };
  if (m.k === 'team' && s.phase === 'teams' && m.team !== s.teams[1 - m.by]) {
    const teams = s.teams.map((t, i) => (i === m.by ? m.team : t));
    return { ...s, teams, phase: teams.every(Boolean) ? 'toss' : 'teams' };
  }
  if (m.k === 'choose' && s.phase === 'toss' && m.by === s.tossWon) return { ...s, bat: m.bat ? m.by : 1 - m.by, phase: 'bowler' };
  if (m.k === 'bowler' && s.phase === 'bowler' && m.by === bowl && m.id !== S.bowlers.at(-1)) return change(s, { bowlers: [...S.bowlers, m.id] }, { phase: 'ready' });
  if (m.k === 'runup' && s.phase === 'ready' && m.by === bowl) return { ...s, phase: 'runup' };
  if (m.k === 'ball' && s.phase === 'runup' && m.by === bowl) return { ...s, phase: 'ball', ball: m.d };
  if (m.k === 'hit' && s.phase === 'ball' && m.by === s.bat) return { ...s, phase: 'live', out: m.out };
  if (m.k === 'done' && s.phase === 'live' && m.by === s.bat && legal(m.r)) return score(s, m.r);
  if (m.k === 'again' && s.phase === 'over') { const g = s.games + 1; return { ...fresh(s.seed + g), names: s.names, games: g }; }
  return s;
}
const change = (s, part, rest) => ({ ...s, ...rest, score: s.score.map((x, i) => (i === s.bat ? { ...x, ...part } : x)) });
function score(s, r) {
  const S = s.score[s.bat], counts = !r.extra, extra = r.extra ? 1 : 0, balls = S.balls + (counts ? 1 : 0);
  const cards = { ...S.cards }, c = cards[S.striker] ?? { runs: 0, balls: 0 };
  cards[S.striker] = { ...c, runs: c.runs + r.runs, balls: c.balls + (r.extra === 'wide' ? 0 : 1), ...(r.wicket ? { out: r.wicket } : {}) };
  let { striker, partner, order } = S;
  if (r.runs % 2) [striker, partner] = [partner, striker];
  if (r.wicket) { if (r.runs % 2) partner = order++; else striker = order++; }              // the new batter takes the place of whoever is out
  const overDone = counts && balls % 6 === 0;
  if (overDone) [striker, partner] = [partner, striker];
  const t = { runs: S.runs + r.runs + extra, wickets: S.wickets + (r.wicket ? 1 : 0), balls, extras: S.extras + extra, striker, partner, order, cards,
    log: [...S.log, { r: r.runs, x: r.extra, w: r.wicket }] };
  const freeHit = r.extra === 'no-ball' || (!!s.freeHit && r.extra === 'wide'), n = change(s, t, { ball: null, out: null, last: r, freeHit });
  const target = s.innings ? s.score[1 - s.bat].runs + 1 : Infinity;
  if (t.runs >= target || t.wickets >= WICKETS || balls >= OVERS * 6) {
    return s.innings ? { ...n, phase: 'over', result: result(n) } : { ...n, innings: 1, bat: 1 - s.bat, phase: 'bowler', freeHit: false };
  }
  return { ...n, phase: overDone ? 'bowler' : 'ready' };
}
function result(s) {
  const chase = s.score[s.bat], set = s.score[1 - s.bat];
  if (chase.runs === set.runs) return { winner: null, text: 'Match tied' };
  if (chase.runs < set.runs) { const by = set.runs - chase.runs; return { winner: 1 - s.bat, text: `by ${by} ${by === 1 ? 'run' : 'runs'}` }; }
  const by = WICKETS - chase.wickets; return { winner: s.bat, text: `by ${by} ${by === 1 ? 'wicket' : 'wickets'}` };
}
