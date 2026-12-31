/* Everything the site says about finished matches: scorecards, badges, rivalries and tables. All of it is counted from the messages of
   real matches, never made up. These are games played on this site, not IPL statistics. No page code, so tests run it in Node. */
import * as C from '../engine/sim.js';

const DAY = 864e5;
export const stroke = ({ type, angle }) => (type === 'block' ? 'Dead bat'
  : (type === 'loft' ? 'Lofted ' : '') + (angle < -70 ? 'cut' : angle < -20 ? 'cover drive' : angle <= 20 ? 'straight drive' : angle <= 70 ? 'flick' : 'pull')).replace(/^./, c => c.toUpperCase());

/** Replays a match's messages into one card for each finished game. match: {room, seed, rules, solo, level, resumed}. name: (team, batting place) to a player's name. */
export function cards(match, log, at, name = (_, k) => `Batter ${k + 1}`) {
  let s = C.fresh(match.seed, match.rules), list = [], tally;
  const start = () => { tally = [0, 1].map(() => ({ shots: {}, yorkers: 0, worstOver: 0, over: 0 })); };
  start();
  for (const m of log) {
    const was = s; s = C.next(s, m);
    if (s === was) continue;
    if (m.k === 'again' && s.phase !== 'over') start();
    if (m.k === 'hit' && m.shot) { const k = stroke(m.shot), t = tally[was.bat].shots; t[k] = (t[k] ?? 0) + 1; }
    if (m.k === 'ball' && m.d.z < -7.1 && m.d.kind === 'pace') tally[1 - was.bat].yorkers++;
    if (m.k === 'done') {
      const t = tally[1 - was.bat], now = s.score[was.bat];
      if (was.score[was.bat].balls % 6 === 0 && was.score[was.bat].log.length && !was.score[was.bat].log.at(-1).x) t.over = 0;
      t.over += now.runs - was.score[was.bat].runs; t.worstOver = Math.max(t.worstOver, t.over);
    }
    if (m.k !== 'done' || s.phase !== 'over' || s.rules.nets) continue;
    const first = 1 - s.bat, rules = s.rules, chase = s.score[s.bat];
    const sides = s.score.map((S, i) => {
      const bats = Object.entries(S.cards).map(([k, c]) => ({ name: name(s.teams[i], +k), ...c })), best = bats.reduce((a, b) => (b.runs > (a?.runs ?? -1) ? b : a), null), their = s.score[1 - i];
      return {
        id: s.ids[i], name: s.names[i], team: s.teams[i], runs: S.runs, wickets: S.wickets, balls: S.balls, extras: S.extras,
        fours: S.log.filter(b => !b.w && b.r === 4).length, sixes: S.log.filter(b => !b.w && b.r === 6).length, dots: S.log.filter(b => !b.x && !b.r).length,
        ducks: bats.filter(b => b.out && !b.runs).length, golden: bats.filter(b => b.out && !b.runs && b.balls <= 1).length, best: best && { name: best.name, runs: best.runs, balls: best.balls },
        took: their.log.filter(b => b.w && b.w !== 'run out').length, lbw: their.log.filter(b => b.w === 'lbw').length, stray: their.log.filter(b => b.x).length,
        yorkers: tally[i].yorkers, worstOver: tally[i].worstOver, shots: tally[i].shots,
        balls_: S.log.map(b => (b.w ? 'W' : b.x === 'wide' ? 'wd' : b.x ? 'nb' : String(b.r))),
      };
    });
    list.push({
      id: `${match.solo ? 'solo' : match.room}-${match.seed}-${s.games}`, at, mode: rules.mode, overs: rules.overs, wickets: rules.wickets, computer: !!match.solo, level: match.solo ? match.level ?? 'medium' : '',
      first, winner: s.result.winner, text: s.result.text, sides, lastBall: chase.balls === rules.overs * 6, tight: s.tight, lastPair: chase.wickets === C.allOut(rules) - 1 && s.result.winner === s.bat,
      series: rules.best > 1 ? { wins: s.wins, champion: C.champion(s) } : null, resumed: !!match.resumed,
    });
  }
  return list;
}

/** One line per result: Asha beat Dev by 8 runs. */
export const verdictLine = m => (m.winner === null ? `${m.sides[0].name} and ${m.sides[1].name} tied` : `${m.sides[m.winner].name} beat ${m.sides[1 - m.winner].name} ${m.text}`);
/** Player of the match: best batting for the winner, unless a bowling side did more. A plain points count, shown on the page. */
export function hero(m) {
  if (m.star) return m.star;                                                    // the lane knows who did what, and has said it already
  const side = m.winner ?? 0, s = m.sides[side], bat = (s.best?.runs ?? 0), bowl = s.took * 8;
  return bat >= bowl ? { side, name: s.best?.name ?? s.name, why: `${s.best?.runs ?? 0} off ${s.best?.balls ?? 0}` } : { side, name: `${s.name}'s bowlers`, why: `${s.took} ${s.took === 1 ? 'wicket' : 'wickets'}` };
}
/** Whether the match was still undecided before its last ball. Cards from before this was written down say so only where their numbers prove it. */
export function tense(m) {
  if (typeof m.tight === 'boolean') return m.tight;
  const chase = m.sides[1 - m.first], ball = chase.balls_.at(-1), most = ball === 'W' ? 3 : Number(ball);      // a run out may hide the runs before it
  return (m.lastBall ?? chase.balls === m.overs * 6) && m.sides[m.first].runs - chase.runs + most <= 6;
}
export function highlights(m) {
  const list = tense(m) && m.winner !== null ? ['It went to the last ball'] : [];
  [m.first, 1 - m.first].forEach(i => {
    const s = m.sides[i], run = s.balls_.join(' ');
    if (/6 6 6/.test(run)) list.push(`${s.name} hit three sixes in a row`); else if (s.sixes) list.push(`${s.name} hit ${s.sixes} ${s.sixes === 1 ? 'six' : 'sixes'}`);
    if (s.golden) list.push(`${s.golden === 1 ? 'A golden duck' : `${s.golden} golden ducks`} for ${s.name}`);
    if (/W W/.test(run)) list.push(`${m.sides[1 - i].name} took wickets with consecutive balls`);
  });
  return list;
}

/** My side of a card. who: this browser's id. seat: which side I sat on, kept with my own cards. */
export const mine = m => ({ me: m.sides[m.seat], them: m.sides[1 - m.seat], won: m.winner === null ? null : m.winner === m.seat });
const sum = (list, fn) => list.reduce((n, x) => n + fn(x), 0);
/** Longest and current run of wins, newest match last. */
export function streaks(results) {
  let best = 0, now = 0;
  for (const w of results) { now = w === true ? now + 1 : 0; best = Math.max(best, now); }
  return { best, now };
}
export function totals(list) {
  const L = list.map(mine), balls = sum(L, x => x.me.balls), theirs = sum(L, x => x.them.balls), shots = {};
  for (const { me } of L) for (const [k, n] of Object.entries(me.shots ?? {})) shots[k] = (shots[k] ?? 0) + n;
  const won = L.filter(x => x.won === true).length, high = L.reduce((a, x) => (x.me.runs > (a?.runs ?? -1) ? x.me : a), null);
  return {
    played: L.length, won, lost: L.filter(x => x.won === false).length, tied: L.filter(x => x.won === null).length, pct: L.length ? Math.round(100 * won / L.length) : 0,
    runs: sum(L, x => x.me.runs), rate: balls ? Math.round(100 * sum(L, x => x.me.runs) / balls) : 0, economy: theirs ? +(6 * sum(L, x => x.them.runs) / theirs).toFixed(1) : 0,
    high: high?.runs ?? 0, sixes: sum(L, x => x.me.sixes), fours: sum(L, x => x.me.fours), ducks: sum(L, x => x.me.ducks), took: sum(L, x => x.me.took),
    shots: Object.entries(shots).sort((a, b) => b[1] - a[1]), ...{ streak: streaks([...list].sort((a, b) => a.at - b.at).map(m => mine(m).won)) },
  };
}

/* ---------- badges ---------- */
const all = fn => list => sum(list, m => fn(mine(m), m)), has = fn => list => list.filter(m => fn(mine(m), m)).length;
const mostInADay = list => Math.max(0, ...Object.values(list.filter(m => mine(m).won).reduce((d, m) => { const k = new Date(m.at).toDateString(); return { ...d, [k]: (d[k] ?? 0) + 1 }; }, {})));
/** [id, name, rarity, target, how to earn it, what we say about it, count(matches, extra)] */
export const BADGES = [
  ['duck', 'Duck Collector', 'Common', 10, 'Have 10 batters out for nothing.', 'The pond is getting crowded.', all(x => x.me.ducks)],
  ['golden', 'Golden Duck Specialist', 'Rare', 3, 'Have 3 batters out first ball for nothing.', 'Pads on, photo, pads off.', all(x => x.me.golden)],
  ['tuktuk', 'Tuk Tuk Academy', 'Common', 40, 'Play 40 dot balls.', 'Slow, noisy, and somehow still in the way.', all(x => x.me.dots)],
  ['six', 'Six Machine', 'Rare', 25, 'Hit 25 sixes.', 'The neighbours have stopped returning the ball.', all(x => x.me.sixes)],
  ['yorker', 'Yorker Baba', 'Rare', 20, 'Bowl 20 yorkers with a quick bowler.', 'Toes across the colony are in hiding.', all(x => x.me.yorkers)],
  ['gully', 'Gully Cricket Legend', 'Rare', 5, 'Win 5 gully matches.', 'Knows every window in the street by name.', has((x, m) => x.won && m.mode === 'gully')],
  ['choker', 'Professional Choker', 'Rare', 3, 'Lose 3 chases by 3 runs or fewer.', 'Had one job. Had three balls.', has((x, m) => x.won === false && m.first !== m.seat && x.them.runs - x.me.runs <= 3)],
  ['cool', 'Captain Cool', 'Epic', 1, 'Win a chase on the last ball.', 'Heart rate: that of a parked scooter.', has((x, m) => x.won && m.first !== m.seat && m.lastBall)],
  ['biryani', 'Biryani Champion', 'Epic', 3, 'Win 3 matches in one day.', 'Loser pays. Winner picks the leg piece.', mostInADay],
  ['boundary', 'Boundary Hunter', 'Common', 50, 'Hit 50 fours and sixes.', 'Has not run a single since Diwali.', all(x => x.me.fours + x.me.sixes)],
  ['comeback', 'Comeback King', 'Epic', 1, 'Win a chase with one wicket left.', 'The opposition had already ordered chai.', has((x, m) => x.won && m.lastPair)],
  ['lastball', 'Last Ball Merchant', 'Rare', 3, 'Play 3 matches that go to the last ball.', 'Sells suspense, wholesale and retail.', has((x, m) => m.lastBall)],
  ['wifi', 'Wi-Fi Warrior', 'Rare', 1, 'Finish a match after losing the connection.', 'One bar of signal, full bars of courage.', has((x, m) => m.resumed && !m.computer)],
  ['goat', 'Society GOAT', 'Legendary', 5, 'Beat 5 different friends.', 'The residents\u2019 association has been informed.', list => new Set(list.filter(m => !m.computer && mine(m).won).map(m => mine(m).them.id || mine(m).them.name)).size],
  ['drs', 'DRS Department', 'Rare', 5, 'Take 5 wickets leg before.', 'Appeals first. Asks questions never.', all(x => x.me.lbw)],
  ['stray', 'Full Toss Distributor', 'Common', 15, 'Bowl 15 wides and no-balls.', 'Free home delivery, all areas.', all(x => x.me.stray)],
  ['jobless', 'Unemployed Bowler', 'Rare', 1, 'Give away 20 runs in one over.', 'CV attached. References declined to comment.', has(x => x.me.worstOver >= 20)],
  ['expert', 'Certified Cricket Expert', 'Epic', 10, 'Agree with the analyst on 10 captain\u2019s calls.', 'Finally, a sofa opinion that holds up.', (_, extra) => extra.agreed ?? 0],
].map(([id, name, rarity, need, how, joke, count]) => ({ id, name, rarity, need, how, joke, count }));
export const badges = (list, extra = {}) => BADGES.map(b => { const n = b.count(list, extra); return { ...b, n: Math.min(n, b.need), done: n >= b.need }; });

/* ---------- rivalries and tables ---------- */
export const rivalId = m => (m.computer ? `computer-${m.level}` : mine(m).them.id || mine(m).them.name);
export function rivalries(list) {
  const by = Map.groupBy ? Map.groupBy(list, rivalId) : list.reduce((g, m) => g.set(rivalId(m), [...(g.get(rivalId(m)) ?? []), m]), new Map());
  return [...by].map(([id, games]) => {
    const sorted = [...games].sort((a, b) => b.at - a.at), L = sorted.map(m => ({ m, ...mine(m) })), gap = x => Math.abs(x.me.runs - x.them.runs);
    const won = L.filter(x => x.won === true), lost = L.filter(x => x.won === false), top = l => l.reduce((a, x) => (!a || gap(x) > gap(a) ? x : a), null);
    const run = L.findIndex(x => x.won !== L[0].won), last = L[0];
    return {
      id, name: last.m.computer ? `Computer (${last.m.level})` : last.them.name, me: last.me.name, team: last.them.team, computer: last.m.computer, games: sorted, played: L.length, won: won.length, lost: lost.length, tied: L.length - won.length - lost.length,
      streak: { won: last.won, n: run < 0 ? L.length : run }, high: [Math.max(...L.map(x => x.me.runs)), Math.max(...L.map(x => x.them.runs))], ducks: [sum(L, x => x.me.ducks), sum(L, x => x.them.ducks)],
      best: top(won)?.m ?? null, worst: top(lost)?.m ?? null, shots: totals(sorted).shots.slice(0, 3),
    };
  }).sort((a, b) => b.played - a.played);
}
export const METRICS = {
  wins: ['Wins', r => r.won, r => `${r.won} of ${r.played}`], sixes: ['Most sixes', r => r.sixes], wickets: ['Most wickets', r => r.took], streak: ['Longest winning streak', r => r.streak],
  ducks: ['Most ducks', r => r.ducks], defeat: ['Funniest defeats', r => r.defeat?.gap ?? 0, r => r.defeat?.text ?? ''],
};
export const SPANS = { all: ['All time', Infinity], month: ['This month', 30 * DAY], week: ['This week', 7 * DAY] };
/** A table from finished matches between people. Matches against the computer do not count. */
export function table(results, { metric = 'wins', span = 'all', now = Date.now() } = {}) {
  const rows = new Map(), seen = new Set();
  for (const m of [...results].sort((a, b) => a.at - b.at)) {
    if (m.computer || seen.has(m.id) || now - m.at > SPANS[span][1]) continue;
    seen.add(m.id);
    m.sides.forEach((s, i) => {
      const id = s.id || s.name, r = rows.get(id) ?? { id, played: 0, won: 0, sixes: 0, took: 0, ducks: 0, run: 0, streak: 0, defeat: null }, won = m.winner === i, gap = m.sides[1 - i].runs - s.runs;
      r.name = s.name; r.team = s.team; r.played++; r.won += won; r.sixes += s.sixes; r.took += s.took; r.ducks += s.ducks;
      r.run = won ? r.run + 1 : 0; r.streak = Math.max(r.streak, r.run);
      if (m.winner === 1 - i && gap > (r.defeat?.gap ?? 0)) r.defeat = { gap, text: `All that for ${s.runs}. Lost to ${m.sides[m.winner].name} ${m.text}` };
      rows.set(id, r);
    });
  }
  const value = METRICS[metric][1];
  return [...rows.values()].map(r => ({ ...r, value: value(r), shown: (METRICS[metric][2] ?? value)(r) })).filter(r => metric === 'wins' || r.value > 0)
    .sort((a, b) => b.value - a.value || b.won / b.played - a.won / a.played || a.played - b.played || a.name.localeCompare(b.name));
}

/* ---------- a result in a link ---------- */
/** The few numbers a shared result needs. The page that opens it says it is what the sender's browser reported. */
export const pack = m => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify([m.mode, m.at, m.winner, m.text, m.first, m.sides.map(s => [s.name, s.team, s.runs, s.wickets, s.balls, s.sixes, s.fours, s.ducks, s.golden, s.took, s.best && [s.best.name, s.best.runs, s.best.balls], s.balls_.join(' ')]), m.tally ?? null, m.overs ?? null, m.wickets ?? null, tense(m)])))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function unpack(text, teams) {
  try {
    const [mode, at, winner, result, first, sides, tally, overs, wickets, tight] = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));
    const n = v => { if (!Number.isInteger(v) || v < 0 || v > 999) throw new Error('number'); return v; }, t = (v, max) => { if (typeof v !== 'string') throw new Error('text'); return v.slice(0, max); };
    if (!Object.hasOwn(C.GAMES, mode) || ![0, 1, null].includes(winner) || ![0, 1].includes(first) || sides.length !== 2 || !sides.every(s => teams.includes(s[1])) || !Number.isFinite(at) || ![overs, wickets].every(v => v == null || (Number.isInteger(v) && v >= 1 && v <= 5))) return null;
    const fixed = mode === 'gully' ? {} : C.GAMES[mode];                         // links from before these were sent: only a gully match can have other rules
    return { mode, at, winner, overs: overs ?? fixed.overs, wickets: wickets ?? fixed.wickets, ...(typeof tight === 'boolean' && { tight }), text: t(result, 40), first, computer: false, tally: Array.isArray(tally) ? tally.slice(0, 2).map(n) : null, sides: sides.map(s => ({ name: t(s[0], 18), team: s[1], runs: n(s[2]), wickets: n(s[3]), balls: n(s[4]), sixes: n(s[5]), fours: n(s[6]), ducks: n(s[7]), golden: n(s[8]), took: n(s[9]), best: s[10] && { name: t(s[10][0], 40), runs: n(s[10][1]), balls: n(s[10][2]) }, balls_: t(s[11], 300).split(' ').filter(b => /^(W|wd|nb|\d)$/.test(b)) })) };
  } catch { return null; }
}
