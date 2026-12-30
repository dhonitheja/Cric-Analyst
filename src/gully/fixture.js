/* For development only: the last two balls of a chase, five to win, last batter in. It is never part of the built site and is never saved. */
import * as C from '../engine/sim.js';
import * as M from './match.js';

/** The match, with Sai alone at the wicket. */
export function lastOver() {
  const match = M.start({ mine: [{ name: 'Sai' }, { name: 'Ravi' }, { name: 'Imran' }, { name: 'Chintu' }], rules: { ...M.RULES, trial: false }, level: 'medium' }, 20031);
  let s = M.fold(match); const put = m => { const next = M.add(match, s, m); if (next === s) throw new Error(`fixture: ${m.k} in ${s.phase}`); s = next; };
  const ball = (runs, wicket = '') => {
    if (s.phase === 'bowler') put({ k: 'bowler', by: 1 - s.bat, id: s.score[s.bat].bowlers.at(-1) === 0 ? 1 : 0 });
    put({ k: 'runup', by: 1 - s.bat }); put({ k: 'ball', by: 1 - s.bat, d: M.bowl(match, s, { ball: Object.keys(C.BALLS[M.bowlerAt(match, s).bowl])[0], aim: { x: -.2, z: -4.8 }, tap: 0 }) }); const out = { how: wicket || 'ground', why: wicket || 'field', path: [], wicket: !!wicket, runs };
    put({ k: 'hit', by: s.bat, shot: null, out }); put({ ...M.result(match, s, []), r: { runs, wicket, how: out.how, extra: '', boundary: runs >= 4, dropped: false, why: runs === 4 ? 'gate-bounce' : runs === 6 ? 'gate-over' : out.why } });
  };
  put({ k: 'choose', by: s.tossWon, bat: s.tossWon === 1 });
  for (const r of [4, 1, 0, 2, 6, 1, 0, 4, 1, 1, 0, 1]) ball(r);                 // 21: twenty-two to win
  for (const [r, w] of [[4], [1], [0, 'bowled'], [0], [4], [1], [0, 'bowled'], [0, 'bowled'], [6], [1]]) ball(r, w);
  match.fixture = true; return match;
}
