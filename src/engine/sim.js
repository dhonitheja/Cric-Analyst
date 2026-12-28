/* The cricket behind game.html: ball flight, bat on ball, fielding and match rules. No page code, so tests run it in Node.
   Metres and seconds. The bowler runs towards -z; +x is the leg side of a right-hander. For a left-hander, leg is -x. */
export const ROPE = 66, STUMPS = -10.06, BAT_Z = -8.6, RELEASE = 1.62, RUN = 3.1, G = 9.81;
export const OVERS = 2, WICKETS = 3;
export const SLOW = .45;          // the ball travels to the bat at 45% of real speed: at full speed people cannot react through a screen
export const PRO = .7;            // the Pro level: 70% of real speed, less room for error and no timing ring
export const slow = d => (d?.pro ? PRO : SLOW);
export const SWING = .16;         // seconds from pressing to the bat meeting the ball
export const CUE = 1.35;          // the bowler's perfect release tap, in seconds after the run-up starts
export const PERFECT = .05;       // this close to it, either side, is a perfect release
export const LATE = .16;          // released later than this after it is a no-ball. The gentler computer levels allow more: see LEVELS in bot.js
export const METER = [.3, 1.75];  // the part of the run-up that the timing bar shows
const R = .036, DRAG = .007, clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/* ---------- kinds of match ---------- */
/** What each kind of match starts from. The player who opens a gully match may change its rules. */
export const GAMES = {
  quick: { name: 'Quick match', overs: 2, wickets: 3 },
  super: { name: 'Super over', overs: 1, wickets: 2 },
  gully: { name: 'Gully cricket', overs: 2, wickets: 3, house: { tip: true, building: true, window: true, last: true, noLbw: true } },
  series: { name: 'Best of three', overs: 2, wickets: 3, best: 3 },
  nets: { name: 'Practice nets', overs: 3, wickets: 10, nets: 'bat' },
};
const HOUSE = ['tip', 'building', 'window', 'last', 'noLbw'];
/** Rules fit to play by, from whatever another browser sent. */
export function tidyRules(r) {
  const mode = Object.hasOwn(GAMES, r?.mode ?? '') ? r.mode : 'quick', base = GAMES[mode];
  const whole = (v, a, b, or) => (Number.isInteger(v) ? clamp(v, a, b) : or);
  return {
    mode, overs: mode === 'gully' ? whole(r.overs, 1, 5, base.overs) : base.overs, wickets: mode === 'gully' ? whole(r.wickets, 1, 5, base.wickets) : base.wickets,
    best: base.best ?? 1, lobby: r?.lobby === true, nets: mode === 'nets' ? (r.nets === 'bowl' ? 'bowl' : 'bat') : '',
    house: Object.fromEntries(HOUSE.map(k => [k, mode === 'gully' && (r.house ? r.house[k] === true : true)])),
  };
}
/** Where the building and the window stand, as compass bearings round the ground: centre and half-width in radians. */
export const STREET = { building: [.95, .3], window: [-1.2, .28] };
export const FINE = 4;            // runs lost for a broken window
const over = (p, [at, half]) => Math.abs(Math.atan2(p[0], p[2]) - at) < half;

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

/** Release speed of a pace bowler in m/s, from the style on record: about 144, 135, 130 and 124 km/h. */
export const quick = style => (/fast[- ]*medium/i.test(style) ? 37.5 : /medium[- ]*fast/i.test(style) ? 36 : /medium/i.test(style) ? 34.5 : 40);
export const kph = d => Math.round(d.speed * 3.6);
const mean = r => (r[1] + r[2]) / 2;                           // middle and last overs of a rating, runs per 100 balls against average
const rating = (p, k) => clamp(mean((p.world ?? p)[k] ?? [0, 0, 0]) / 100, -.4, .4);

/** aim: {x, z}. tap: seconds from the perfect release, or null if the bowler never tapped.
    late: how long after it is still legal. stray: how much a mistimed release costs, 1 being the full price. */
export function delivery(bowler, ball, aim, tap, seed, { late = LATE, stray = 1 } = {}) {
  const roll = dice(seed), b = BALLS[bowler.kind][ball], miss = tap === null ? .25 : Math.abs(tap) * stray;
  const spread = (.05 + miss * 1.7) * (1 - rating(bowler, 'bowl') * .8), off = () => (roll() + roll() - 1) * spread;
  return { ball, seed, noBall: tap === null || tap > late, arm: /left/i.test(bowler.style) ? 1 : -1, kind: bowler.kind,
    x: clamp(aim.x, ...AIM.x) + off(), z: clamp(clamp(aim.z, ...AIM.z) + off() * 5, -8.4, 2.5),
    speed: b.speed * (bowler.kind === 'pace' ? quick(bowler.style) / 38 : 1) * (1 - miss * .25) * (.98 + roll() * .04), bend: b.bend, turn: b.turn };
}

/** The ball from hand to stumps: at(t) gives [x, y, z]; bat, stumps and bounce are times. */
export function flight(d) {
  // Air drag slows it by v' = -DRAG v^2, so distance s takes (e^(DRAG s) - 1) / (DRAG v) seconds.
  const took = (s, v0) => Math.expm1(DRAG * s) / (DRAG * v0), gone = (t, v0) => Math.log1p(DRAG * v0 * t) / DRAG;
  const from = [d.arm * .48, 2.12, 9.1], t1 = took(from[2] - d.z, d.speed);
  const vx = (d.x - from[0]) / t1 - d.bend * t1 / 2, vy = (R - from[1]) / t1 + G * t1 / 2;
  const after = d.speed * Math.exp(-DRAG * (from[2] - d.z)) * .87, up = -(vy - G * t1) * .6, side = (vx + d.bend * t1) * after / d.speed + d.turn;
  const at = t => t < t1 ? [from[0] + vx * t + d.bend * t * t / 2, from[1] + vy * t - G * t * t / 2, from[2] - gone(t, d.speed)]
    : [d.x + side * (t - t1), Math.max(R, R + up * (t - t1) - G * (t - t1) ** 2 / 2), d.z - gone(t - t1, after)];
  return { at, bounce: t1, bat: t1 + took(d.z - BAT_Z, after), stumps: t1 + took(d.z - STUMPS, after) };
}
export const hitsStumps = p => Math.abs(p[0]) < .114 + R && p[1] < .73 + R;
const leg = left => (left ? -1 : 1);
/** Limited-overs wide: out of reach outside off, or down the leg side. */
export function isWide(d, left) { const x = flight(d).at(flight(d).bat)[0] * leg(left); return x < -.95 || x > .6 || flight(d).at(flight(d).bat)[1] > 2.1; }

/* ---------- batting and fielding ---------- */
const PADS = .4;                  // how often a missed ball near the stumps meets a leg first
/** The three questions of an lbw, as ball tracking answers them. */
export function lbw(d, left, offered) {
  const f = flight(d), wide = .114 + R, place = x => (Math.abs(x) <= wide ? 'in line' : x * leg(left) > 0 ? 'outside leg' : 'outside off');
  const pitch = place(d.x), hit = place(f.at(f.bat)[0]), hits = hitsStumps(f.at(f.stumps));
  const out = hits && pitch !== 'outside leg' && (hit === 'in line' || (hit === 'outside off' && !offered));
  return { how: out ? 'lbw' : 'pads', wicket: out, track: `Pitched ${pitch}. Hit ${hit}. ${hits ? 'Hitting' : 'Missing'} the stumps.` };
}
/** shot: {type: 'ground' | 'loft' | 'block', angle: degrees from straight, + leg, err: seconds, + late} or null to leave it.
    field: eleven [x, z, role]. Returns what happens, as a path both screens replay. */
export function play(d, batter, shot, field, house) {
  const f = flight(d), left = batter.hand === 'L', side = leg(left), roll = dice(d.seed ^ 0x5bd1e995), p = f.at(f.bat), wide = isWide(d, left);
  const bowled = () => ({ how: 'bowled', path: [], end: .5, runs: 0, wicket: true });
  const past = () => {
    const hits = hitsStumps(f.at(f.stumps));
    if (p[1] < .8 && Math.abs(p[0]) < .4 && roll() < PADS) return { ...lbw(d, left, !!shot), path: [], end: 1.7, runs: 0 };
    if (hits) return bowled();
    if (shot?.type === 'loft' && d.kind !== 'pace' && !wide && roll() < .3) return { how: 'stumped', path: [], end: .9, runs: 0, wicket: true };   // down the pitch and past it
    return { how: wide ? 'wide' : shot ? 'missed' : 'left', path: [], end: .7, runs: 0, wicket: false };
  };
  if (!shot) return past();
  const outside = -p[0] * side, short = p[1] > .85, want = clamp(outside * 110, -60, 90), off = -shot.angle;      // where this ball wants to go
  const awkward = shot.type === 'block' ? 0 : clamp(Math.abs(off - want) / 150 * (short && off < 0 ? .5 : 1), 0, 1);
  const window = (shot.type === 'block' ? .32 : shot.type === 'loft' ? .22 : .25) * (1 + rating(batter, 'bat') * .5) * (1 - awkward * .4) * (d.pro ? .8 : 1);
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
  else if (shot.type === 'ground') { how = 'ground'; speed = 12 + 20 * good; lift = u > .55 ? 4 + roll() * 12 : -2 + roll() * 6; }
  else { how = 'loft'; speed = 16.5 + 22 * good; lift = 28 + roll() * 9 + (1 - good) * 24; }
  if (how !== 'edge') speed *= 1 - awkward * .35;
  const a = angle * Math.PI / 180, l = lift * Math.PI / 180, v = [-Math.sin(a) * Math.cos(l) * speed * side, Math.sin(l) * speed, Math.cos(a) * Math.cos(l) * speed];
  return { how, ...chase(p, v, field, roll, house) };
}

const STEP = 1 / 60, TOP = 7.2, GAIN = 6.5, REACH = 1.3;   // a fielder's top speed and acceleration, and how far a dive stretches
const covers = t => (t < TOP / GAIN ? GAIN * t * t / 2 : TOP * t - TOP * TOP / GAIN / 2);
function chase(p, v, field, roll, house) {
  p = [p[0], Math.max(p[1], .1), BAT_Z + .2]; v = [...v];
  const path = [], beaten = new Set(); let bounced = false, tips = 0, t = 0, carry = null, dropped = false;
  const save = () => { if (path.length <= Math.round(t * 30)) path.push(p.map(n => +n.toFixed(2))); };
  for (; t < 14; t += STEP) {
    save();
    const s = Math.hypot(...v), rolling = p[1] <= R + .01 && Math.abs(v[1]) < .6;
    for (const i of [0, 1, 2]) v[i] -= DRAG * s * v[i] * STEP;
    if (rolling) { const h = Math.hypot(v[0], v[2]), k = Math.max(0, h - 2.8 * STEP) / (h || 1); v[0] *= k; v[2] *= k; v[1] = 0; p[1] = R; } else v[1] -= G * STEP;
    for (const i of [0, 1, 2]) p[i] += v[i] * STEP;
    if (p[1] < R) { p[1] = R; tips++; if (!bounced && t > .02) { bounced = true; carry = Math.hypot(p[0], p[2]); } const keep = 1 - Math.min(.25, -v[1] * .02); v[1] = -v[1] * .45; v[0] *= keep; v[2] *= keep; }
    if (Math.hypot(p[0], p[2]) >= ROPE) { save(); return { path, end: t + .6, runs: bounced ? 4 : 6, wicket: false, boundary: true, dropped, who: near(field, p), at: t }; }
    for (let i = 0; i < field.length; i++) {
      if (beaten.has(i) || p[1] > 2.5) continue;
      const [x, z, role] = field[i], gap = Math.hypot(p[0] - x, p[2] - z), wait = role === 'keeper' ? .12 : role === 'bowler' ? .6 : .32;
      const run = Math.max(0, gap - REACH), able = covers(Math.max(0, t - wait));
      if (run > able || (t < wait && gap > .5)) continue;                                                     // no time to react unless it is hit straight at them
      const pace = Math.hypot(...v), stretch = able > .5 ? run / able : run > 0 ? 1 : gap / REACH * .5;
      if (!bounced) {
        if (roll() < clamp(.93 - pace * .011 - stretch * .3, .15, .97)) { save(); return { path, end: t + .5, runs: 0, wicket: true, how: 'caught', who: i, at: t }; }
        beaten.add(i); dropped = true; bounced = true; v = v.map(n => n * .18); continue;
      }
      if (house?.tip && tips === 1 && !dropped && p[1] > .3 && roll() < clamp(.75 - pace * .015 - stretch * .3, .1, .75)) {
        save(); return { path, end: t + .5, runs: 0, wicket: true, how: 'one tip, one hand', who: i, at: t };
      }
      if (pace > 14 && roll() < (pace - 14) * .01 + stretch * .12) { beaten.add(i); continue; }                // through the hands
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
export function verdict(d, batter, out, calls, freeHit, house) {
  const { runs, runOut } = running(out, calls), wide = out.how === 'wide' && !d.noBall, safe = freeHit || d.noBall;
  const end = out.boundary && out.path.at(-1), built = house?.building && end && out.runs === 6 && over(end, STREET.building), broke = house?.window && end && over(end, STREET.window);
  if (built || broke) return { runs: 0, wicket: built && !safe ? 'hit the building' : '', how: out.how, extra: d.noBall ? 'no-ball' : '', dropped: !!out.dropped, boundary: false, ...(broke && { fine: FINE }) };
  const wicket = runOut ? 'run out' : out.wicket && !safe && !(house?.noLbw && out.how === 'lbw') ? out.how : '';
  return { runs, wicket, how: out.how, extra: d.noBall ? 'no-ball' : wide ? 'wide' : '', dropped: !!out.dropped, boundary: !!out.boundary, ...(out.track && { track: out.track }) };
}

/* ---------- the match ---------- */
/* Both screens fold the same list of messages, so they always agree. A message that breaks the rules changes nothing.
   Each has k (kind) and by (seat 0 or 1). phase: teams, toss, bowler, ready, runup, ball, live, over. */
export const fresh = (seed, rules) => ({ phase: 'teams', rules: tidyRules(rules), ready: [false, false], again: [false, false], wins: [0, 0], pro: false, seed, teams: [null, null], names: ['Player 1', 'Player 2'], ids: ['', ''], tossWon: dice(seed)() < .5 ? 0 : 1, innings: 0, bat: 0, score: [side(), side()], games: 0 });
const side = () => ({ runs: 0, wickets: 0, balls: 0, extras: 0, order: 2, striker: 0, partner: 1, log: [], cards: {}, bowlers: [] });
export const overText = n => `${Math.floor(n / 6)}.${n % 6}`;
const legal = r => r && Number.isInteger(r.runs) && r.runs >= 0 && r.runs <= 6 && ['', 'wide', 'no-ball'].includes(r.extra) && typeof r.wicket === 'string' && (r.fine === undefined || r.fine === FINE);
const NOBODY = [false, false], both = l => l.every(Boolean);

export function next(s, m) {
  const bowl = 1 - s.bat, S = s.score[s.bat];
  if (m.k === 'name' && typeof m.name === 'string') return { ...s, names: s.names.map((n, i) => (i === m.by ? m.name.trim().slice(0, 18) || n : n)), ids: s.ids.map((n, i) => (i === m.by && typeof m.id === 'string' ? m.id : n)) };
  if (m.k === 'team' && s.phase === 'teams' && m.team !== s.teams[1 - m.by]) {
    const teams = s.teams.map((t, i) => (i === m.by ? m.team : t));
    if (teams.every(Boolean) && s.rules.nets) return { ...s, teams, bat: s.rules.nets === 'bat' ? 0 : 1, phase: 'bowler' };
    return { ...s, teams, ready: NOBODY, phase: teams.every(Boolean) && !s.rules.lobby ? 'toss' : 'teams' };
  }
  if (m.k === 'rules' && s.phase === 'teams' && m.by === 0 && !s.games) return { ...s, rules: tidyRules(m.rules), ready: NOBODY };
  if (m.k === 'ready' && s.phase === 'teams' && s.rules.lobby && s.teams.every(Boolean)) {
    const ready = s.ready.map((r, i) => (i === m.by ? m.on !== false : r));
    return { ...s, ready, phase: both(ready) ? 'toss' : 'teams' };
  }
  if (m.k === 'level' && s.phase === 'teams' && m.by === 0 && typeof m.pro === 'boolean') return { ...s, pro: m.pro, ready: NOBODY };
  if (m.k === 'choose' && s.phase === 'toss' && m.by === s.tossWon) return { ...s, bat: m.bat ? m.by : 1 - m.by, phase: 'bowler' };
  if (m.k === 'bowler' && s.phase === 'bowler' && m.by === bowl && m.id !== S.bowlers.at(-1)) return change(s, { bowlers: [...S.bowlers, m.id] }, { phase: 'ready' });
  if (m.k === 'runup' && s.phase === 'ready' && m.by === bowl) return { ...s, phase: 'runup' };
  if (m.k === 'ball' && s.phase === 'runup' && m.by === bowl) return { ...s, phase: 'ball', ball: { ...m.d, pro: s.pro } };
  if (m.k === 'hit' && s.phase === 'ball' && m.by === s.bat) return { ...s, phase: 'live', out: m.out };
  if (m.k === 'done' && s.phase === 'live' && m.by === s.bat && legal(m.r)) return score(s, m.r);
  if (m.k === 'again' && s.phase === 'over') {
    const again = s.again.map((a, i) => a || i === m.by || !s.rules.lobby), g = s.games + 1, live = s.rules.best > 1 && !champion(s);
    if (!both(again)) return { ...s, again };                                                   // a friend has to say yes to the rematch
    return { ...fresh(s.seed + g, s.rules), names: s.names, ids: s.ids, pro: s.pro, games: g, ...(live && { wins: s.wins, teams: s.teams, phase: 'toss' }) };
  }
  return s;
}
const change = (s, part, rest) => ({ ...s, ...rest, score: s.score.map((x, i) => (i === s.bat ? { ...x, ...part } : x)) });
/** Who has won the series, or null while it is still alive. A single match is a series of one. */
export const champion = s => [0, 1].find(i => s.wins[i] > s.rules.best / 2) ?? null;
/** The wicket that ends an innings: with last man standing, the last batter carries on alone. */
export const allOut = rules => rules.wickets + (rules.house.last ? 1 : 0);
/** Whether the last ball is still to come and one hit can win or tie the match. */
export const tight = s => s.innings === 1 && s.score[s.bat].balls === s.rules.overs * 6 - 1 && s.score[1 - s.bat].runs - s.score[s.bat].runs <= 6;
function score(s, r) {
  const S = s.score[s.bat], counts = !r.extra, extra = r.extra ? 1 : 0, balls = S.balls + (counts ? 1 : 0);
  const cards = { ...S.cards }, c = cards[S.striker] ?? { runs: 0, balls: 0 };
  cards[S.striker] = { ...c, runs: c.runs + r.runs, balls: c.balls + (r.extra === 'wide' ? 0 : 1), ...(r.wicket ? { out: r.wicket } : {}) };
  let { striker, partner, order } = S;
  const alone = partner === -1, wickets = S.wickets + (r.wicket ? 1 : 0), leftAlone = s.rules.house.last && r.wicket && wickets === s.rules.wickets;
  if (r.runs % 2 && !alone) [striker, partner] = [partner, striker];
  if (leftAlone) { striker = r.runs % 2 ? striker : partner; partner = -1; }
  else if (r.wicket && !alone) { if (r.runs % 2) partner = order++; else striker = order++; }              // the new batter takes the place of whoever is out
  const overDone = counts && balls % 6 === 0;
  if (overDone && partner !== -1) [striker, partner] = [partner, striker];
  const t = { runs: Math.max(0, S.runs + r.runs + extra - (r.fine ?? 0)), wickets, balls, extras: S.extras + extra, striker, partner, order, cards,
    log: [...S.log, { r: r.runs, x: r.extra, w: r.wicket, ...(r.fine && { f: r.fine }) }] };
  const freeHit = r.extra === 'no-ball' || (!!s.freeHit && r.extra === 'wide'), n = change(s, t, { ball: null, out: null, last: r, freeHit });
  const target = s.innings ? s.score[1 - s.bat].runs + 1 : Infinity;
  if (t.runs >= target || t.wickets >= allOut(s.rules) || balls >= s.rules.overs * 6) {
    if (s.rules.nets) return { ...n, phase: 'over', result: { winner: null, text: 'Nets finished' } };
    if (s.innings) { const end = result(n); return { ...n, phase: 'over', result: end, tight: tight(s), wins: n.wins.map((w, i) => w + (i === end.winner ? 1 : 0)) }; }
    return { ...n, innings: 1, bat: 1 - s.bat, phase: 'bowler', freeHit: false };
  }
  return { ...n, phase: overDone ? 'bowler' : 'ready' };
}
function result(s) {
  const chase = s.score[s.bat], set = s.score[1 - s.bat];
  if (chase.runs === set.runs) return { winner: null, text: 'Match tied' };
  if (chase.runs < set.runs) { const by = set.runs - chase.runs; return { winner: 1 - s.bat, text: `by ${by} ${by === 1 ? 'run' : 'runs'}` }; }
  const by = Math.max(1, allOut(s.rules) - chase.wickets); return { winner: s.bat, text: `by ${by} ${by === 1 ? 'wicket' : 'wickets'}` };                    // the last one may be run out going for more after the winning run
}
