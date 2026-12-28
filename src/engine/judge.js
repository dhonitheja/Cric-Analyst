/* Scores a match. The players send only what they did: a ball and a tap, a shot and its timing, when they called a run.
   Everything that counts (where the ball went, runs, wickets) is worked out here, in one place: the starter's browser in a match
   through the free relays, or the server function when Supabase is connected (see supabase/functions/referee). */
import * as C from './sim.js';
import { MODES, spotsFor } from './fields.js';

const num = (v, a, b) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : null);
const sheet = (data, team) => data.teams[team].sheets[''].BAT_FIRST;
export const orderOf = (data, team) => sheet(data, team).order;
export const bowlersOf = (data, team) => [...new Set(sheet(data, team).sequence)];
export const batterAt = (data, s, k) => data.teams[s.teams[s.bat]].players[orderOf(data, s.teams[s.bat])[k]];
export const bowlerNow = (data, s) => data.teams[s.teams[1 - s.bat]].players[s.score[s.bat].bowlers.at(-1)];
/** The eleven fielders for this ball: nine placed, then the bowler and the keeper. */
export function fieldAt(data, s, mode) {
  const S = s.score[s.bat], b = bowlerNow(data, s), hitter = batterAt(data, s, S.striker), side = hitter?.hand === 'L' ? -1 : 1;
  return [...spotsFor(data.fields, hitter, b, S.balls < 6 ? 'MID' : 'DEATH', mode).map(p => [p.x, p.z, '']),
    [(/left/i.test(b.style) ? 1 : -1) * .75, 6.6, 'bowler'], [-.5 * side, b.kind === 'pace' ? -17.5 : -11.8, 'keeper']];
}

/** judge(state, message) gives the message to play, or null if it is out of turn, a repeat, or not allowed.
    ease loosens the release of a player who bowls to an easier computer: see LEVELS in bot.js. Friends always play by the standard rule. */
export function createJudge(data) {
  let calls = [], ball = null;
  const KEEP = { name: ['name', 'id'], team: ['team'], rules: ['rules'], ready: ['on'], level: ['pro'], choose: ['bat'], bowler: ['id'], runup: [], again: [] };
  return (s, m, ease) => {
    const ok = x => (C.next(s, x) === s ? null : x), { by } = m;
    if (m.k === 'field') return by !== s.bat && s.phase === 'ready' && MODES.includes(m.mode) ? { k: 'field', by, mode: m.mode } : null;
    if (m.k === 'team' && !Object.hasOwn(data.teams, m.team)) return null;
    if (m.k === 'bowler' && !(s.teams[0] && bowlersOf(data, s.teams[1 - s.bat]).includes(m.id))) return null;
    if (m.k === 'ball') {
      if (s.phase !== 'runup' || by !== 1 - s.bat) return null;
      const b = bowlerNow(data, s), p = m.pick, x = num(p?.x, ...C.AIM.x), z = num(p?.z, ...C.AIM.z), tap = p?.tap === null ? null : num(p?.tap, -2, 2);
      if (!Object.hasOwn(C.BALLS[b.kind], p?.ball ?? '') || x === null || z === null || (tap === null && p.tap !== null)) return null;
      const turn = (s.games * 2 + s.innings) * 500 + s.score[s.bat].log.length;                       // the luck in a ball comes from the match, not from the bowler
      return ok({ k: 'ball', by, d: { ...C.delivery(b, p.ball, { x, z }, tap, (Math.imul(s.seed ^ 0x9e3779b9, 31 + turn * 2) ^ turn) >>> 0, ease), mode: MODES.includes(p.mode) ? p.mode : 'standard' } });
    }
    if (m.k === 'hit') {
      if (s.phase !== 'ball' || by !== s.bat) return null;
      const t = m.shot, shot = t && { type: ['ground', 'loft', 'block'].includes(t.type) ? t.type : 'ground', angle: num(t.angle, -180, 180), err: num(t.err, -1, 1) };
      if (shot && (shot.angle === null || shot.err === null)) return null;
      return ok({ k: 'hit', by, shot: shot ?? null, out: C.play(s.ball, batterAt(data, s, s.score[s.bat].striker), shot, fieldAt(data, s, s.ball.mode), s.rules.house), ...(shot && { angle: shot.angle }) });
    }
    if (m.k === 'run') {
      const t = num(m.t, 0, 14);
      if (s.phase !== 'live' || by !== s.bat || t === null) return null;
      if (ball !== s.ball) { ball = s.ball; calls = []; }
      if (calls.length > 3 || t < (calls.at(-1) ?? 0)) return null;
      calls.push(t);
      return { k: 'run', by, t };
    }
    if (m.k === 'done') {
      if (s.phase !== 'live' || by !== s.bat) return null;
      const r = C.verdict(s.ball, batterAt(data, s, s.score[s.bat].striker), s.out, ball === s.ball ? calls : [], s.freeHit, s.rules.house);
      calls = []; ball = null;
      return ok({ k: 'done', by, r });
    }
    if (!Object.hasOwn(KEEP, m.k)) return null;
    const x = { k: m.k, by, ...Object.fromEntries(KEEP[m.k].filter(k => k in m).map(k => [k, m[k]])) };
    return m.k === 'name' ? (typeof m.name === 'string' ? { ...x, name: m.name.trim().slice(0, 18), id: String(m.id ?? '').slice(0, 24) } : null) : ok(x);
  };
}
