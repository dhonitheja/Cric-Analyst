/* Beat the Analyst: captain's calls built from the same model answers as the team sheets. Nothing here is guessed: each answer comes from
   data.json or from the field rules. No page code, so tests run it in Node. */
import { SHORT } from '../analyst/helpers.js';
import { MODES, fieldFor } from '../engine/fields.js';
import * as C from '../engine/sim.js';
import { pickBall, pickRuns, pickShot } from '../engine/bot.js';

const TEAMS = Object.keys(SHORT), MODE = { attack: 'Attack', standard: 'Balanced', defend: 'Defend' };
export const POINTS = 'The analyst\u2019s own choice scores 100. A close second scores 50. Anything else scores 0.';
const mix = (list, roll) => list.map(x => [roll(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
const take = (list, roll) => list[Math.floor(roll() * list.length)];
const phase = o => (o < 6 ? 'PP' : o < 15 ? 'MID' : 'DEATH'), IDX = { PP: 0, MID: 1, DEATH: 2 };

const KINDS = {
  /** Who bowls this over in the model's plan? */
  over(data, team, roll) {
    const toss = roll() < .5 ? 'BAT_FIRST' : 'BOWL_FIRST', T = data.teams[team], s = T.sheets[''][toss], o = Math.floor(roll() * 20), right = s.sequence[o], ph = phase(o);
    const used = Object.keys(s.overs).filter(b => b !== right), options = mix([right, ...mix(used, roll).slice(0, 3)], roll);
    return { title: `Over ${o + 1}: who bowls?`, story: `${T.name} ${toss === 'BAT_FIRST' ? 'are defending a total' : 'are bowling first'}. Over ${o + 1} is ${ph === 'PP' ? 'in the powerplay' : ph === 'MID' ? 'in the middle' : 'at the death'}.`, right, sim: { team, ph },
      options: options.map(b => ({ id: b, name: T.players[b].name, note: T.players[b].style, points: b === right ? 100 : s.overs[b][ph] ? 50 : 0 })),
      why: [`The model gives this over to ${T.players[right].name}, as part of the 20-over plan that saves the most runs in total.`, `Their rating in this part of the innings is ${T.players[right].bowl[IDX[ph]]} runs saved per 100 balls against an average bowler.`, 'A bowler the plan also uses in this part of the innings counts as a close second.'], link: `./?team=${team}&toss=${toss === 'BAT_FIRST' ? 'bat' : 'bowl'}#bowling` };
  },
  /** Which of these four makes the best twelve? */
  pick(data, team, roll) {
    const T = data.teams[team], toss = 'BAT_FIRST', s = T.sheets[''][toss], out = mix(Object.entries(T.whyNot[toss]).filter(([, v]) => v.cost >= .3), roll).slice(0, 3);
    if (out.length < 3) return null;
    const right = take([...s.xi, s.impact], roll);
    return { title: 'One place left. Who gets it?', story: `${T.name} bat first. Only one of these four is in the model\u2019s best twelve.`, right,
      options: mix([right, ...out.map(([p]) => p)], roll).map(p => { const cost = T.whyNot[toss][p]?.cost; return { id: p, name: T.players[p].name, note: T.players[p].overseas ? 'Overseas' : '', points: p === right ? 100 : cost < 1 ? 50 : 0 }; }),
      why: [`${T.players[right].name} is in the model\u2019s twelve for ${T.name}.`, ...out.map(([p, v]) => `Forcing ${T.players[p].name} in would cost about ${v.cost.toFixed(1)} runs a match.`), 'Costing less than one run counts as a close second.'], link: `./?team=${team}#sheet` };
  },
  /** Attack or defend? */
  field(data, team, roll) {
    const foe = take(TEAMS.filter(t => t !== team), roll), T = data.teams[team], F = data.teams[foe], bowler = take(T.bowlers.slice(0, 5), roll), batter = take(F.batters.slice(0, 6), roll);
    const over = 6 + Math.floor(roll() * 13), wickets = Math.floor(roll() * 7), target = 150 + Math.floor(roll() * 60), runs = Math.max(20, Math.round(target * over / 20 * (.7 + roll() * .5)));
    const f = fieldFor(data.fields, F.players[batter], T.players[bowler], { phase: phase(over), plan: '', match: { chase: true, over, runs, wickets, target, fresh: roll() < .3 } });
    return { title: 'Set the field', story: `${F.name} need ${target - runs} off ${120 - over * 6} balls with ${10 - wickets} wickets left. ${T.players[bowler].name} is bowling to ${F.players[batter].name}.`, right: f.mode,
      options: MODES.map(m => ({ id: m, name: MODE[m], note: { attack: 'Catchers in', standard: 'A bit of both', defend: 'Protect the rope' }[m], points: m === f.mode ? 100 : Math.abs(MODES.indexOf(m) - MODES.indexOf(f.mode)) === 1 ? 50 : 0 })),
      why: [`On ratings alone this match-up asks for: ${MODE[f.rated].toLowerCase()}.`, ...f.why, 'The field rules are written by hand, not learned from data. One step away counts as a close second.'], link: `./?team=${team}#duels` };
  },
  /** What is par from here? */
  par(data, team, roll) {
    const over = 4 + Math.floor(roll() * 13), down = Math.floor(roll() * Math.min(7, 1 + over / 2)), par = data.plan.runs[over][down], right = Math.round(par), gap = 14 + Math.floor(roll() * 8), k = Math.floor(roll() * 3), list = [0, 1, 2].map(i => right + (i - k) * gap);
    return { title: 'How many more?', story: `${data.teams[team].name} are ${down} down after ${over} overs, batting first. How many more would an average IPL side add from here?`, right: String(right),
      options: list.map(v => ({ id: String(Math.max(0, v)), name: `${Math.max(0, v)} more`, note: '', points: v === right ? 100 : 0 })),
      why: [`In the ball-by-ball record, sides in this position went on to add about ${par.toFixed(1)}.`], link: './#match-plan' };
  },
};
/** The same seed always gives the same call, so everyone gets the same one on the same day. */
export function call(data, seed, kind) {
  const roll = C.dice(seed), kinds = Object.keys(KINDS);
  for (let i = 0; i < 20; i++) { const k = kind ?? take(kinds, roll), c = KINDS[k](data, take(TEAMS, roll), roll); if (c && new Set(c.options.map(o => o.id)).size === c.options.length) return { ...c, kind: k, seed }; }
  return null;
}
export const today = (d = new Date()) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();

/** Runs an over many times on this site's own game engine: the two bowlers against the same average pair. Game results, not IPL statistics. */
export function simulate(data, { team, ph }, bowlers, n = 300) {
  const man = { hand: 'R', bat: [0, 0, 0] }, F = data.fields, P = data.teams[team].players;
  return bowlers.map(id => {
    const roll = C.dice(99), b = P[id], move = F.moves[`${b.kind}R`], field = [...F.plans[move][ph === 'PP' ? 'PP' : ph][ph === 'DEATH' ? 'defend' : 'standard'].map(k => [...F.spots[k], '']), [-.75, 6.6, 'bowler'], [-.5, b.kind === 'pace' ? -17.5 : -11.8, 'keeper']];
    let runs = 0, wickets = 0;
    for (let i = 0; i < n * 6; i++) {
      const c = pickBall(b, false, roll), d = C.delivery(b, c.ball, c.aim, c.tap, i), out = C.play(d, man, pickShot(d, man, field, roll), field), r = C.verdict(d, man, out, pickRuns(out, roll), false);
      runs += r.runs + (r.extra ? 1 : 0); wickets += r.wicket ? 1 : 0;
    }
    return { id, name: b.name, runs: +(runs / n).toFixed(1), wickets: +(wickets / n).toFixed(2) };
  });
}
