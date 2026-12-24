/* Plays IPL matches that never happened, ball by ball, from what the players had done in the IPL up to that season. It knows records, not
   form, pitches or nerves. How well it does on seasons it has not seen: scripts/backtest_history.mjs and docs/details.md. No page code. */
import { dice } from '../engine/sim.js';

export const PHASES = ['Powerplay', 'Middle overs', 'Last five'], phaseOf = over => (over < 6 ? 0 : over < 15 ? 1 : 2);
const K = { out: 150, run: 90, bowl: 170 };                    // balls of average play mixed into every record, so ten good balls do not make a star
/* Players' records do not explain a whole match: some days everything comes off. day: how much a pitch and an evening move both sides, own: one side,
   chase: the help from knowing the target. Chosen on 2012 to 2020 so that the spread of totals and the share of chases won are right. */
export const LUCK = { day: .05, own: .09, chase: .035 };
const normal = roll => (roll() + roll() + roll() + roll() + roll() + roll() - 3) / .7071;
const TAIL = [1, 1, 1, 1, 1, 1.05, 1.2, 1.5, 1.8, 2.1, 2.4];     // how much easier someone is to get out, by place in the order, before their own record speaks
const zero = [[0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]], none = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];

/** A season file made easy to use. year: the averages to play by, which may come from another season. */
export function book(file, year = file) {
  const players = file.players.map(([id, overseas, keeper, bat, bowl, s]) => ({ id, overseas: !!overseas, keeper: !!keeper, bat, bowl, season: s, balls: bowl.reduce((n, p) => n + p[0], 0) }));
  return { season: file.season, players, by: new Map(players.map(p => [p.id, p])), year: year.year, extras: year.extras };
}
const ratio = (n, of, avg, k) => (n + k * avg) / (of + k) / avg;
/** Chances of a wicket, 0, 1, 2, 4 and 6 for one pair in one part of the innings, as a running total. */
function chances(B, batter, bowler, ph, place) {
  const [f, r, o, d, four, six, legal, gave, took] = B.year[ph], b = batter?.bat[ph] ?? zero[ph], w = bowler?.bowl[ph] ?? none[ph], tail = TAIL[Math.min(place, 10)], soft = 1 / Math.sqrt(tail);
  // Bowlers are measured against the same averages; a part-timer with no record is a little worse than average.
  const raw = bowler?.balls ?? 0, green = raw < 60 ? 1.08 : 1, wk = ratio(w[2], w[0], took / legal, K.bowl) / green, go = ratio(w[1], w[0], gave / legal, K.bowl) * green;
  const out = Math.min(.4, o / f * wk * (b[2] + K.out * o / f * tail) / (b[0] + K.out) / (o / f)), big = Math.max(.3, 1 + (go - 1) * 1.5);
  const p4 = four / f * big * (b[4] + K.run * four / f * soft) / (b[0] + K.run) / (four / f), p6 = six / f * big * (b[5] + K.run * six / f * soft) / (b[0] + K.run) / (six / f);
  const dry = (d - o) / f * (b[3] - b[2] + K.run * (d - o) / f * Math.sqrt(1 / soft)) / (b[0] + K.run) / ((d - o) / f) * (2 - Math.min(1.6, go)), dot = Math.min(.75, Math.max(.1, dry));
  const left = Math.max(.05, 1 - out - p4 - p6 - dot), twos = Math.min(.4, Math.max(.05, (r - 4 * four - 6 * six) / (f - d - four - six) - 1)), all = out + dot + left + p4 + p6;
  return [out, dot, left * (1 - twos), left * twos, p4, p6].reduce((l, x) => [...l, (l.at(-1) ?? 0) + x / all], []);
}

const worth = (B, p, ph) => { const [legal, gave, took] = B.year[ph].slice(6), w = p.bowl[ph], green = p.balls < 60 ? 1.15 : 1, r = gave / legal, o = took / legal; return ratio(w[1], w[0], r, 60) * green * r - 6 * (ratio(w[2], w[0], o, 100) / green * o); };   // runs a ball, with a wicket worth six
/** Who bowls: no one twice running, four overs each at most, the best kept for where they are best. */
export function plan(B, names, overs = 20) {
  const all = names.map(n => B.by.get(n)).filter(Boolean).sort((a, b) => b.balls - a.balls), max = Math.ceil(overs / 5), list = Array(overs).fill(null), used = {};
  const real = all.filter(p => p.balls >= 60), men = (real.length >= 5 ? real : all).slice().sort((a, b) => worth(B, a, 1) - worth(B, b, 1)).slice(0, Math.max(5, Math.min(6, real.length)));
  const order = [...Array(overs).keys()].sort((a, b) => [1, 2, 0][phaseOf(a * 20 / overs)] - [1, 2, 0][phaseOf(b * 20 / overs)] || a - b).reverse();
  for (const o of order) {
    const ph = phaseOf(Math.floor(o * 20 / overs)), can = men.filter(p => (used[p.id] ?? 0) < max && list[o - 1] !== p.id && list[o + 1] !== p.id);
    const pick = (can.length ? can : men.filter(p => (used[p.id] ?? 0) < max)).sort((a, b) => worth(B, a, ph) - worth(B, b, ph) + ((used[a.id] ?? 0) - (used[b.id] ?? 0)) * .03)[0] ?? men[0];
    list[o] = pick.id; used[pick.id] = (used[pick.id] ?? 0) + 1;
  }
  return list;
}
/** The usual batting order: by balls faced early on, bowlers last. */
export function order(B, names) {
  const n = p => p.bat.reduce((a, x) => a + x[0], 0), early = p => (p.bat[0][0] + 20) / (n(p) + 60), skill = p => (p.bat.reduce((a, x) => a + x[1], 0) + 20 * .9) / (p.bat.reduce((a, x) => a + x[2], 0) + 1.6);
  const l = names.map(x => B.by.get(x)).filter(Boolean), top = [...l].sort((a, b) => skill(b) - skill(a)).slice(0, 7), rest = l.filter(p => !top.includes(p)).sort((a, b) => skill(b) - skill(a));
  return [...top.sort((a, b) => early(b) - early(a)), ...rest].map(p => p.id);
}

/** Gets an innings ready to be played many times. */
function ready(B, batting, bowling, overs) {
  const table = new Map(); const men = batting.map(n => B.by.get(n)), at = (place, over) => { const key = place * 100 + over; let c = table.get(key); if (!c) { c = chances(B, men[place], B.by.get(bowling[over]), phaseOf(Math.floor(over * 20 / overs)), place); table.set(key, c); } return c; };
  const stray = B.extras.map(([bad, good]) => bad / good), bye = B.extras.map(([bad, good, runs]) => (runs - bad) / good), RUN = [0, 0, 1, 2, 4, 6];
  /** from: {over, runs, wickets} to begin part-way. tally: sums of what each player did. */
  return (roll, target = Infinity, from = { over: 0, runs: 0, wickets: 0 }, tally, day = 0) => {
    const tilt = Math.exp(-day - LUCK.own * normal(roll) - (target < Infinity ? LUCK.chase : 0));
    let runs = from.runs, wickets = from.wickets, on = Math.min(wickets, 9), off = Math.min(wickets + 1, 10), next = Math.min(wickets + 2, 11), balls = from.over * 6; const last = batting.length, by = [];
    for (let o = from.over; o < overs; o++) {
      const ph = phaseOf(Math.floor(o * 20 / overs));
      for (let b = 0; b < 6;) {
        if (roll() < stray[ph] / (1 + stray[ph])) { runs++; if (runs >= target) return { runs, wickets, balls, by: [...by, runs] }; continue; }
        const c = at(on, o), x = roll() ** tilt; let k = 0; while (k < 5 && x > c[k]) k++;
        b++; balls++;
        if (tally) { const t = tally[batting[on]] ??= [0, 0, 0, 0, 0, 0], w = tally[bowling[o]] ??= [0, 0, 0, 0, 0, 0]; t[0] += RUN[k]; t[1]++; t[2] += k === 0; w[3] += k === 0; w[4]++; w[5] += RUN[k]; }
        if (k === 0) { wickets++; if (next >= last) return { runs, wickets, balls, by: [...by, runs] }; on = next++; } else { runs += RUN[k]; if (k === 2) [on, off] = [off, on]; }
        if (roll() < bye[ph]) runs++;
        if (runs >= target) return { runs, wickets, balls, by: [...by, runs] };
      }
      [on, off] = [off, on]; by.push(runs);
    }
    return { runs, wickets, balls, by };
  };
}
/** first and second: {order, bowlers}. bowlers: a name for each over, or a list to plan from. from: a real position to start at. */
export function simulate(B, first, second, { n = 1000, seed = 1, overs = 20, from, target } = {}) {
  const roll = dice(seed), full = s => (s.bowlers.length === overs && s.bowlers.every(Boolean) ? s.bowlers : fill(B, s.bowlers, s.pool ?? s.order, overs));
  const one = ready(B, first.order, full(second), overs), two = ready(B, second.order, full(first), overs), a = [], b = []; let won = 0, tied = 0; const tally = {};
  for (let i = 0; i < n; i++) {
    const day = LUCK.day * normal(roll), x = target ? { runs: target - 1 } : one(roll, Infinity, from?.inn === 0 ? from : undefined, tally, day), y = two(roll, x.runs + 1, from?.inn === 1 ? from : undefined, tally, day);
    a.push(x.runs); b.push(y.runs); if (y.runs > x.runs) won++; else if (y.runs === x.runs) tied++;
  }
  const mean = l => l.reduce((s, x) => s + x, 0) / l.length, spread = l => { const s = [...l].sort((x, y) => x - y); return [.1, .5, .9].map(q => s[Math.floor(q * (s.length - 1))]); };
  return { n, win: [1 - (won + tied / 2) / n, (won + tied / 2) / n], first: { mean: mean(a), spread: spread(a), all: a }, second: { mean: mean(b), spread: spread(b), all: b }, tally };
}
/** Keeps the overs that are known and legal, and plans the rest. */
export function fill(B, bowlers, pool, overs = 20) {
  const max = Math.ceil(overs / 5), used = {}, list = Array.from({ length: overs }, (_, i) => { const p = bowlers[i]; if (!p || !pool.includes(p) || (used[p] ?? 0) >= max) return null; used[p] = (used[p] ?? 0) + 1; return p; });
  const wish = plan(B, pool, overs), men = [...new Set([...Object.keys(used), ...wish])];
  return list.map((p, o) => { if (p) return p; const ph = phaseOf(Math.floor(o * 20 / overs)), can = men.filter(m => (used[m] ?? 0) < max && list[o - 1] !== m && list[o + 1] !== m), q = (can.length ? can : men).sort((x, y) => worth(B, B.by.get(x), ph) - worth(B, B.by.get(y), ph))[0]; used[q] = (used[q] ?? 0) + 1; list[o] = q; return q; });
}
/** One finished match, for a made-up season: scores and who won. */
export function playOne(B, first, second, seed, overs = 20) {
  const roll = dice(seed), tally = {}, day = LUCK.day * normal(roll), x = ready(B, first.order, second.plan, overs)(roll, Infinity, undefined, tally, day), y = ready(B, second.order, first.plan, overs)(roll, x.runs + 1, undefined, tally, day);
  return { runs: [x.runs, y.runs], wickets: [x.wickets, y.wickets], balls: [x.balls, y.balls], win: y.runs > x.runs ? 1 : y.runs < x.runs ? 0 : roll() < .5 ? 0 : 1, tied: x.runs === y.runs, tally };
}

/** Runs a match a player is worth against an average one: the batter's and the bowler's share, from the same chances. */
export function rate(B, id) {
  const p = B.by.get(id); if (!p) return { bat: 0, bowl: 0 };
  const run = (c, i) => c[i] - (c[i - 1] ?? 0), value = c => run(c, 2) + 2 * run(c, 3) + 4 * run(c, 4) + 6 * run(c, 5) - 6 * c[0], faced = p.bat.reduce((n, x) => n + x[0], 0);
  const diff = ph => value(chances(B, p, null, ph, 3)) - value(chances(B, null, null, ph, 3)), bowl = ph => value(chances(B, null, { ...none, bowl: none, balls: 99 }, ph, 3)) - value(chances(B, null, p, ph, 3));
  const w = [.3, .45, .25], trust = faced < 60 ? .5 : 1;
  return { bat: +(20 * w.reduce((n, x, i) => n + x * diff(i), 0) * trust - (faced < 60 ? 3 : 0)).toFixed(1), bowl: p.balls < 60 ? null : +(24 * w.reduce((n, x, i) => n + x * bowl(i), 0)).toFixed(1) };
}
