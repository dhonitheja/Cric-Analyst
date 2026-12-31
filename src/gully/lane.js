/* The Hyderabad lane: where everything stands, how the ball meets it, and what the street says about it. The 3D scene is drawn from the
   same numbers, so what you see is what the ball hits. No page code, so tests run it in Node.
   Metres and seconds. The bowler runs towards -z and the gate is behind the bowler. +x is the left of the picture when you bat. */
import { G, dice, flight, hitsStumps, isWide, lbw, slow } from '../engine/sim.js';

/** The match engine bowls on a full pitch. A lane is shorter, so along the lane every distance is this much of it. Heights and times are the same. */
export const K = .72;
export const LANE = {
  half: 4.2, gate: 14, back: -12.6, gateTop: 2.9, wallTop: 3.6, roofTop: 6.4, backTop: 2.6,
  window: { z: [.8, 4.8], y: [1.1, 2.9] }, balcony: { z: [-.6, 3.9], y: 3.15 },
};
export const BAT = -8.6 * K, WICKET = 10.06 * K, R = .036;
/** Things in the lane that turn a ball aside, as boxes: [from, to] along each axis. */
export const SOLIDS = {
  steps: { x: [3.15, 4.2], y: [0, .72], z: [-6.2, -3.6] },
  tree: { x: [3.05, 3.55], y: [0, 3.4], z: [-2.75, -2.25] },
  scooter: { x: [2.75, 3.55], y: [0, 1.02], z: [-1.15, .65] },
  cycle: { x: [3.65, 4.1], y: [0, .95], z: [2, 3.7] },
  tank: { x: [-4.2, -3.25], y: [0, 3.5], z: [9.4, 11.2] },
};
/** Where the other side stands: the bowler after the follow-through, one at the gate, one by the window wall and one by the houses. */
export const SPOTS = arm => [[-.5 * arm, 4.3], [1.5, 12.2], [-2.7, 7.6], [2.5, 7], [-2.4, 11.9]];

/** What the players may agree about each place. The first word is what a match starts from. */
export const MARKS = {
  gap: { name: 'Gap in the gate', options: { shut: 'Shut', six: '6' }, about: { shut: 'The gate is closed: four on the bounce, six over it', six: 'A straight one through the open half counts six' } },
  window: { name: 'Window', options: { out: 'Out', dead: 'Dead ball' }, about: { out: 'Break it and you are out', dead: 'Break it and the ball is dead, no run' } },
  house: { name: 'Neighbour\u2019s house', options: { dead: 'Dead ball', six: '6', out: 'Out' }, about: { dead: 'Over the right wall: no run', six: 'Over the right wall counts six', out: 'Over the right wall and you are out' } },
  roof: { name: 'Terrace', options: { dead: 'Dead ball', six: '6', out: 'Out' }, about: { dead: 'On to the terrace or the roof at the left: no run', six: 'On to the terrace or the roof at the left counts six', out: 'On to the terrace or the roof at the left and you are out' } },
  scooter: { name: 'Scooter', options: { play: 'Play on', two: '2 runs' }, about: { play: 'The ball comes off it and play goes on', two: 'Hit the scooter for two' } },
  drain: { name: 'Drain', options: { play: 'Covered', dead: 'Dead ball', lost: 'Lost ball: 2' }, about: { play: 'The ball rolls over it', dead: 'In the drain: no run', lost: 'Lost in the drain: two runs while they look for it' } },
};
export const GAP = { half: .6, top: 2.05 }, DRAIN = { x: -3.72, z: [-9, 9.3] };
export const RULES = 1;                                                        // goes up when the meaning of a rule changes, so an old match keeps its own

/* ---------- where the ball goes ---------- */
const STEP = 1 / 120, DRAG = .012, TOP = 5.6, GAIN = 6.5, REACH = 1.05, FRAMES = 30;
const covers = t => (t < TOP / GAIN ? GAIN * t * t / 2 : TOP * t - TOP * TOP / GAIN / 2), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/* When two things are met at the very same moment, the earlier in this list counts. A finished catch comes before all of them. */
const ORDER = ['gate', 'window', 'over', 'wall', 'solid', 'ground'];

/** The first thing met between p and q: {f: how far along, what, axis, id}. */
function meet(p, q) {
  let first = null;
  const at = f => p.map((n, i) => n + (q[i] - n) * f);
  const offer = (f, what, axis, id) => { if (f >= 0 && f <= 1 && (!first || f < first.f - 1e-9 || (Math.abs(f - first.f) <= 1e-9 && ORDER.indexOf(what) < ORDER.indexOf(first.what)))) first = { f, what, axis, id }; };
  const cross = (axis, plane) => (plane - p[axis]) / (q[axis] - p[axis]);
  if (q[1] < R && p[1] >= R) offer(cross(1, R), 'ground', 1);
  if (q[2] > LANE.gate - R) { const f = Math.max(0, cross(2, LANE.gate - R)); offer(f, at(f)[1] <= LANE.gateTop ? 'gate' : 'over', 2, 'gate'); }
  if (q[2] < LANE.back + R) { const f = Math.max(0, cross(2, LANE.back + R)); offer(f, at(f)[1] <= LANE.backTop ? 'wall' : 'over', 2, 'back'); }
  if (q[0] < R - LANE.half) {
    const f = Math.max(0, cross(0, R - LANE.half)), [, y, z] = at(f), { window: w } = LANE;
    offer(f, y > LANE.wallTop ? 'over' : z >= w.z[0] && z <= w.z[1] && y >= w.y[0] && y <= w.y[1] ? 'window' : 'wall', 0, 'right');
  }
  if (q[0] > LANE.half - R) { const f = Math.max(0, cross(0, LANE.half - R)); const [, y, z] = at(f), { balcony: b } = LANE; offer(f, y > LANE.roofTop || (y > b.y && z > b.z[0] && z < b.z[1]) ? 'over' : 'wall', 0, 'left'); }
  for (const [id, box] of Object.entries(SOLIDS)) {
    const sides = [box.x, box.y, box.z].map(([a, b]) => [a - R, b + R]);
    let near = 0, far = 1, axis = -1;
    for (const i of [0, 1, 2]) {
      const d = q[i] - p[i], [a, b] = sides[i];
      if (Math.abs(d) < 1e-12) { if (p[i] <= a || p[i] >= b) far = -1; continue; }
      const [u, v] = [(a - p[i]) / d, (b - p[i]) / d].sort((m, n) => m - n);
      if (u > near) { near = u; axis = i; }
      far = Math.min(far, v);
    }
    if (axis >= 0 && near <= far) offer(near, 'solid', axis, id);
  }
  return first;
}

/** Follows the ball from the bat until somebody has it or it is out of play. field: [x, z] of each fielder, the bowler first.
    Returns {path: 30 places a second, end, runs, wicket, boundary, why, who, at, throwTo, dropped, marks: [[time, what, x, y, z, fielder]]}. */
export function chase(p, v, field, roll, rules) {
  p = [...p]; v = [...v];
  const path = [], marks = [], beaten = new Map();
  const rubber = rules.ball === 'rubber', up = rubber ? .7 : .56, back = rubber ? -.62 : -.5;
  let t = 0, tips = 0, off = false, dropped = false;
  const spot = q => q.map(n => +n.toFixed(3)), note = (what, ...by) => marks.push([+t.toFixed(3), what, ...spot(p), ...by]);
  const done = (more, hold = .6) => { path.push(spot(p)); return { path, marks, end: t + hold, at: t, runs: 0, wicket: false, dropped, ...more }; };
  const dead = (why, more) => done({ boundary: true, why, ...more }, 1);
  for (let n = 0; n < 9 / STEP; n++, t = n * STEP) {
    if (path.length <= t * FRAMES + 1e-9) path.push(spot(p));
    /* fielders first: a catch that is complete counts, whatever the ball would have met next */
    for (let i = 0; i < field.length; i++) {
      if (t - (beaten.get(i) ?? -9) < 1 || p[1] > 2.35) continue;                 // whoever let it past needs a moment to turn round
      const [x, z] = field[i], gap = Math.hypot(p[0] - x, p[2] - z), wait = i ? .3 : .5, run = Math.max(0, gap - REACH), able = covers(Math.max(0, t - wait));
      if (run > able || (t < wait && gap > .5) || t < .12) continue;
      const pace = Math.hypot(...v), stretch = able > .5 ? run / able : run > 0 ? 1 : gap / REACH * .5;
      if (!tips) {
        if (roll() < clamp((rubber ? .84 : .9) - pace * .016 - stretch * .32, .12, .95)) return done({ wicket: true, how: 'caught', why: off ? 'caught-wall' : 'caught', who: i });
        note('drop', i); beaten.set(i, t); dropped = true; v = v.map(m => m * .22); continue;
      }
      if (rules.tip && tips === 1 && !dropped && p[1] > .3 && roll() < clamp(.72 - pace * .018 - stretch * .32, .06, .7)) return done({ wicket: true, how: 'one tip, one hand', why: 'tip', who: i });
      if (roll() < clamp((pace - 5) * .05 + stretch * .16, 0, .82)) { note('past', i); beaten.set(i, t); continue; }
      const far = Math.min(Math.hypot(p[0], p[2] - WICKET), Math.hypot(p[0], p[2] + WICKET));
      return { ...done({ who: i, why: 'field' }), end: t + (dropped ? 1.25 : .8) + far / 17, throwTo: p[2] > 0 ? WICKET : -WICKET };
    }
    const s = Math.hypot(...v), rolling = p[1] <= R + .004 && Math.abs(v[1]) < .5;
    for (const i of [0, 1, 2]) v[i] -= DRAG * s * v[i] * STEP;
    if (rolling) { const h = Math.hypot(v[0], v[2]), k = Math.max(0, h - 1.7 * STEP) / (h || 1); v[0] *= k; v[2] *= k; v[1] = 0; p[1] = R; } else v[1] -= G * STEP;
    let left = 1;
    for (let tries = 0; left > 1e-6 && tries < 6; tries++) {
      const q = p.map((m, i) => m + v[i] * STEP * left), hit = meet(p, q);
      if (!hit) { p = q; break; }
      p = p.map((m, i) => m + (q[i] - m) * hit.f); left *= 1 - hit.f;
      if (hit.what === 'ground') {
        p[1] = R; tips++; if (Math.abs(v[1]) > .8) note('ground');
        v[1] = Math.abs(v[1]) < .5 ? 0 : -v[1] * up; v[0] *= .93; v[2] *= .93; if (!v[1]) break; continue;
      }
      if (hit.what === 'gate' && rules.gap === 'six' && Math.abs(p[0]) < GAP.half && p[1] < GAP.top) return dead('gap', { runs: 6, mark: 'gap' });
      if (hit.what === 'gate') { note('gate'); return dead(tips ? 'gate-bounce' : 'gate-full', { runs: 4, mark: 'gate' }); }
      if (hit.what === 'window') { note('window'); return dead('window', { wicket: rules.window !== 'dead', how: 'window', mark: 'window' }); }
      if (hit.what === 'over') {
        if (hit.id === 'gate') return dead(tips ? 'gate-hop' : 'gate-over', { runs: tips ? 4 : 6, mark: 'gate' });
        if (hit.id === 'back') return dead('behind', { mark: 'back' });
        const place = hit.id === 'right' ? 'house' : 'roof', worth = rules[place]; return dead(`${place}-${worth}`, { runs: worth === 'six' ? 6 : 0, wicket: worth === 'out', how: place === 'house' ? 'into the house' : 'on the roof', mark: place });
      }
      if (hit.id === 'scooter' && rules.scooter === 'two') { note('scooter'); return dead('scooter', { runs: 2, mark: 'scooter' }); }
      note(hit.what === 'wall' ? 'wall' : hit.id); off ||= hit.what === 'wall' || hit.id !== 'steps';
      v[hit.axis] *= hit.what === 'wall' ? back : -.36;
      for (const i of [0, 1, 2]) if (i !== hit.axis) v[i] *= .86;
      p[hit.axis] += Math.sign(v[hit.axis]) * 1e-4;
    }
    if (rules.drain !== 'play' && rules.drain && p[1] <= R + .01 && p[0] < DRAIN.x && p[2] > DRAIN.z[0] && p[2] < DRAIN.z[1]) { note('drain'); return dead(`drain-${rules.drain}`, { runs: rules.drain === 'lost' ? 2 : 0, mark: 'drain' }); }
  }
  return done({ why: 'field' }, .2);
}

/* ---------- bat on ball ---------- */
/** Where a delivery is, t seconds after it leaves the hand, in the lane. */
export const place = ([x, y, z]) => [x, y, z * K];
/** shot: {type: 'ground' | 'loft', angle: degrees from straight, + to the leg side, err: seconds, + late}, or null to leave the ball. */
export function strike(d, batter, shot, field, rules) {
  const f = flight(d), left = batter.hand === 'L', side = left ? -1 : 1, roll = dice(d.seed ^ 0x5bd1e995), p = f.at(f.bat), wide = isWide(d, left);
  const still = more => ({ path: [], marks: [], runs: 0, wicket: false, boundary: false, dropped: false, at: 0, ...more }), bowled = how => still({ how, why: how, end: .5, wicket: true });
  const past = () => {
    if (p[1] < .8 && Math.abs(p[0]) < .4 && roll() < .4) { const leg = lbw(d, left, !!shot), out = rules.lbw && leg.wicket; return still({ how: out ? 'lbw' : 'pads', why: out ? 'lbw' : 'pads', wicket: out, end: 1.2, ...(rules.lbw && { track: leg.track }) }); }
    if (hitsStumps(f.at(f.stumps))) return bowled('bowled');
    return still({ how: wide ? 'wide' : shot ? 'missed' : 'left', why: wide ? 'wide' : shot ? 'missed' : 'left', end: .8 });
  };
  if (!shot) return past();
  const outside = -p[0] * side, want = clamp(outside * 60, -30, 40), off = -shot.angle, loft = shot.type === 'loft';
  const awkward = clamp(Math.abs(off - want) / 160, 0, 1), room = (loft ? .22 : .25) * (1 - awkward * .4) * (d.pro ? .8 : 1), u = Math.abs(shot.err) / room;
  if (u > 1 || outside > 1.05 || outside < -.75 || p[1] > 2) return past();
  const good = loft ? clamp(1.12 - 1.15 * u, 0, 1) : 1 - u ** 1.6, late = shot.err > 0;
  let angle = off + (late ? 1 : -1) * u * (loft ? 28 : 21) + (roll() - .5) * 7, speed, lift, how = shot.type;
  if (u > .8) {                                                                // an edge
    if (roll() < .3) { if (hitsStumps(f.at(f.stumps))) return bowled('played on'); angle = -(140 + roll() * 25); } else angle = 25 + roll() * 125;
    how = 'edge'; speed = 5 + roll() * 6; lift = 4 + roll() * 34;
  } else if (loft) {                                                           // too soon and it goes straight up, too late and it is sliced flat to the off side
    speed = 6.5 + 12.5 * good; lift = 32 + roll() * 6 + (1 - good) * (late ? -14 : 26); if (late) speed += (1 - good) * 3.5;
    if (p[1] < .25) speed *= .86;                                              // it is hard to get under one that is full
  } else { speed = 9 + 15 * good; lift = u > .5 ? 3 + roll() * 11 : roll() * 5 - 3; }
  if (how !== 'edge') speed *= 1 - awkward * .3;
  const a = angle * Math.PI / 180, l = lift * Math.PI / 180;
  return { how, ...chase([p[0], Math.max(p[1], .12), BAT + .15], [-Math.sin(a) * Math.cos(l) * speed * side, Math.sin(l) * speed, Math.cos(a) * Math.cos(l) * speed], field, roll, rules) };
}
/** The pace shown to the players, in km/h. */
export const pace = d => Math.round(d.speed * K * 3.6);
export { slow };

/* ---------- what it counts for ---------- */
export const RUN = 2.05;                                                       // seconds from one wicket to the other
/** calls: seconds after contact at which the batter called a run. */
export function running(out, calls) {
  if (out.boundary || out.wicket || !out.path.length) return { runs: 0, runOut: false };
  let free = 0, runs = 0;
  for (const c of calls) { const start = Math.max(c, free); if (start >= out.end) break; if (start + RUN > out.end) return { runs, runOut: true }; free = start + RUN; runs++; }
  return { runs, runOut: false };
}
/** What goes on the scoreboard. After a no-ball, and on a free hit, only a run out counts: a broken window then only ends the ball. */
export function verdict(d, out, calls, freeHit) {
  const { runs, runOut } = running(out, calls), safe = !!freeHit || !!d.noBall, spared = out.wicket && safe && !runOut;
  return {
    runs: out.boundary ? out.runs : runs, wicket: runOut ? 'run out' : out.wicket && !safe ? out.how : '', how: out.how, extra: d.noBall ? 'no-ball' : out.how === 'wide' ? 'wide' : '',
    boundary: !!out.boundary && out.runs > 0, dropped: !!out.dropped, why: runOut ? 'run-out' : out.why, spared, ...(out.track && { track: out.track }),
  };
}
const WHY = {
  'gate-bounce': 'Gate on the bounce', 'gate-full': 'Straight into the gate', 'gate-over': 'Clean over the gate', 'gate-hop': 'Bounced over the gate',
  gap: 'Through the gap in the gate', scooter: 'Hit the scooter', 'drain-dead': 'Down the drain. Dead ball', 'drain-lost': 'Lost in the drain', window: 'Broke the window',
  'house-six': 'Into the neighbour\u2019s house', 'house-out': 'Into the neighbour\u2019s house', 'house-dead': 'Into the neighbour\u2019s house. Dead ball', 'roof-six': 'On to the terrace', 'roof-out': 'On to the terrace', 'roof-dead': 'On to the terrace. Dead ball', behind: 'Over the back wall. Dead ball',
  caught: 'Caught before it bounced', 'caught-wall': 'Caught off the wall, no bounce', tip: 'One tip, one hand', bowled: 'Hit the bricks', 'played on': 'Off the bat, on to the bricks',
  lbw: 'Leg before', pads: 'Off the leg', 'run-out': 'The throw got there first', missed: 'Swing and a miss', left: 'Left alone', wide: 'Too wide to reach',
};
/** What to put up after a ball: a word, and the reason for it. */
export function ruling(r) {
  const word = r.wicket ? 'OUT' : r.runs === 6 ? 'SIX' : r.boundary && r.runs === 4 ? 'FOUR' : r.runs ? ['', '1 RUN', '2 RUNS', '3 RUNS', '4 RUNS'][r.runs] ?? `${r.runs} RUNS` : r.extra === 'wide' ? 'WIDE' : r.extra ? 'NO-BALL' : 'NO RUN';
  const why = WHY[r.why] ?? (r.dropped ? 'Dropped' : r.runs ? 'Good running' : 'Fielded');
  const tail = r.wicket ? 'out' : r.boundary || r.why === 'window' || /^(house|roof|drain)/.test(r.why) ? r.runs : null;
  return { word, why: [r.extra === 'no-ball' && word !== 'NO-BALL' && 'No-ball', why, r.spared && 'not out: free hit or no-ball'].filter(Boolean).join(', ') + (tail === null ? '' : ` \u00b7 ${tail}`) };
}
