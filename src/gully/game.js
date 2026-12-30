/* Runs a Gully Days match from ball to ball: who acts next, when the ball leaves the hand and meets the bat, and what the computer does.
   Everything is timed by the clock it is given, never by frames, so a slow phone and a fast one get the same ball. No page code, so tests run it in Node. */
import * as C from '../engine/sim.js';
import { grade, overdue } from '../game/release.js';
import * as L from './lane.js';
import * as M from './match.js';

export const ANGLE = 60, SETTLE = 1.9;                                          // how far round you can aim, and how long a result stays up
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/** match: from start() or load(). on: {change, ball, over, unsaved, taken}. save: false in a test. */
export function createGame(match, on = {}, { save = true, lucky } = {}) {
  let s = M.settle(match), act = null, said = null, told = !save, now = 0, off = false;
  const say = (k, ...x) => on[k]?.(...x), rolls = tag => (lucky ? lucky(tag) : C.dice(M.luck(cur().match, cur().s) ^ tag));
  const cur = () => (act?.trial ? act.trial : { match, s });
  const keep = () => {
    if (!save || off) return;
    const id = M.keptId(); if (id && id !== match.id && match.kept) { off = true; say('taken'); return; }      // another tab has started a match: that one is not written over
    if (M.save(match)) match.kept = true; else if (!told) { told = true; say('unsaved'); }
  };
  const put = m => {
    const c = cur(), next = M.add(c.match, c.s, m); if (next === c.s) return false;
    if (act?.trial) { act.trial.s = next; return true; }
    s = next; if (s.phase === 'over') match.ended ??= Date.now(); if (!['runup', 'ball'].includes(m.k)) keep(); return true;
  };
  const trialDue = () => s.phase === 'ready' && match.setup.rules.trial && !match.trialled[s.innings];
  const human = () => ({ bats: s.bat === 0 });
  keep();

  /* ---------- the computer's quiet decisions ---------- */
  function settleDown() {
    const { bats } = human();
    if (s.phase === 'bowler' && bats) { const last = s.score[s.bat].bowlers.at(-1), free = [0, 1, 2, 3].filter(k => k !== last), r = C.dice(M.luck(match, s) ^ 0xb0); put({ k: 'bowler', by: 1, id: free[Math.floor(r() * free.length)] }); }
  }
  /* ---------- a ball ---------- */
  /** Starts the run-up. trial: a ball that counts for nothing. */
  function begin(t, trial = false) {
    if (act || s.phase !== 'ready') return false;
    if (trial && !trialDue()) return false;
    act = { t0: t, calls: [], heard: 0 };
    if (trial) { const copy = { ...match, id: `trial-${s.innings}`, seed: match.seed ^ 0x7e1a1 ^ s.innings, log: [...match.log] }; act.trial = { match: copy, s }; }
    put({ k: 'runup', by: 1 - s.bat }); act.id = M.ballId(cur().match, cur().s);
    if (human().bats) act.plan = M.pickDelivery(cur().match, cur().s, rolls(0xba11));
    say('change'); return true;
  }
  function send(pick, t) {
    const c = cur(), d = M.bowl(c.match, c.s, pick, human().bats ? undefined : M.ease(match)); act.d = d;
    if (!put({ k: 'ball', by: 1 - c.s.bat, d })) return false;
    act.rel = Math.max(act.t0 + C.RELEASE, t < act.t0 + C.RELEASE + .1 ? 0 : t); act.f = C.flight(d); act.hit = act.rel + act.f.bat / L.slow(d);
    if (!human().bats) { const c2 = cur(), r = rolls(0x5e7); act.answer = M.pickShot(c2.match, c2.s, d, r); act.r = r; }
    say('change'); return true;
  }
  function meet(shot) {
    const c = cur(), out = M.bat(c.match, c.s, c.s.ball, shot); if (!put({ k: 'hit', by: c.s.bat, shot, out })) return false;
    act.shot = shot; act.out = out; if (!human().bats) act.due = M.pickRuns(out, act.r);
    say('change'); return true;
  }
  function finish() {
    const c = cur(), m = M.result(c.match, c.s, act.calls), before = c.s; act.done = now; act.result = m.r; act.said = L.ruling(m.r); act.figures = m.who;
    if (act.trial) { match.trialled[s.innings] = true; act.said = { word: act.said.word, why: `${act.said.why}. Trial ball, does not count` }; keep(); say('ball', { trial: true, r: m.r, said: act.said, before }); say('change'); return; }
    put(m); said = { ...act.said, r: m.r, who: m.who, bat: before.bat, id: act.id }; if (s.phase === 'over') say('over', s); say('ball', { r: m.r, said: act.said, before, after: s, who: m.who }); say('change');
  }
  /** Moves everything on to time t, in seconds. frames: how many were drawn since the last call, for slow phones. */
  function tick(t) {
    now = t; if (!act) return;
    const { bats } = human(), run = t - act.t0;
    if (!act.d) {
      if (bats) { const at = C.CUE + act.plan.tap; if (run >= at) send(act.plan, act.t0 + at); }
      else { const late = M.ease(match).late ?? C.LATE; if (run > C.CUE + late) act.waited = (act.waited ?? 0) + 1; if (overdue(run, act.waited ?? 0, late)) release(null, t); }
    }
    if (!act.d) return;
    if (!act.out) { if (bats) { if (t > act.hit + .02 && t > act.hit + (act.grace ?? .1)) meet(null); } else if (t >= act.hit - C.SWING) meet(act.answer); }
    if (act.out && !act.done) {
      const tl = t - act.hit; while (act.due?.length && tl >= act.due[0] && act.due[0] < act.out.end) act.calls.push(act.due.shift());
      if (tl > act.out.end + .1) finish();
    }
    if (act?.done && t > act.done + SETTLE) { act = null; settleDown(); say('change'); }
  }
  /** The bowler lets go. t: when the finger went down. */
  function release(pick, t) {
    if (!act || act.d || human().bats) return false;
    const tap = pick ? t - act.t0 - C.CUE : null; act.tap = tap; act.grade = grade(tap, M.ease(match).late); return send({ ...(pick ?? act.pick ?? { ball: Object.keys(C.BALLS[M.bowlerAt(match, s).bowl])[0], aim: { x: -.2, z: -4.8 } }), tap }, now);
  }
  settleDown();
  return {
    match, tick, begin, get s() { return s; }, get act() { return act; }, get said() { return said; }, get bats() { return human().bats; }, get trialDue() { return !act && trialDue(); }, get now() { return now; },
    /** Whether the computer, having won the toss, bats. */
    theyBat: C.dice(match.seed ^ 0x70551)() < .5,
    choose(bat) { if (s.phase !== 'toss') return false; const ok = put({ k: 'choose', by: s.tossWon, bat: s.tossWon ? this.theyBat : bat }); settleDown(); say('change'); return ok; },
    bowler: k => { const ok = s.phase === 'bowler' && s.bat === 1 && put({ k: 'bowler', by: 0, id: k }); if (ok) say('change'); return ok; },
    skipTrial: () => { if (act || !trialDue()) return; match.trialled[s.innings] = true; keep(); say('change'); },
    /** The player swings. t: when the finger or key went down. angle: degrees from straight, + to the leg side. */
    swing(type, angle, t) { if (!act?.d || act.out || !human().bats || t < act.rel - .05) return false; return meet({ type, angle: clamp(angle, -ANGLE, ANGLE), err: +(t + C.SWING - act.hit).toFixed(4) }); },
    release,
    /** Calls a run. Only while the ball is in play. */
    run(t) { if (!act?.out || act.done || !human().bats) return false; const tl = t - act.hit, { out } = act; if (!out.path.length || tl < 0 || tl >= (out.boundary || out.wicket ? out.at : out.end)) return false; if (act.calls.length >= 3 || (act.calls.length && tl - act.calls.at(-1) < .25)) return false; act.calls.push(tl); say('change'); return true; },
    /** Ends the wait after a result at once. */
    next() { if (act?.done) { act = null; settleDown(); say('change'); } },
    card: () => (s.phase === 'over' ? M.card(match, match.ended ?? match.at) : null),
  };
}
