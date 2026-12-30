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
  const tab = Math.random().toString(36).slice(2); let kept = false, ended = -9;
  let s = M.settle(match), act = null, said = null, told = !save, now = 0, off = false;
  const say = (k, ...x) => on[k]?.(...x), rolls = tag => (lucky ? lucky(tag) : C.dice(M.luck(cur().match, cur().s) ^ tag));
  const cur = () => (act?.trial ? act.trial : { match, s });
  const keep = () => {
    if (!save || off) return;
    if (kept && M.keptBy() !== tab) { off = true; say('taken'); return; }        // another tab plays on, or has started a match: what it keeps is not written over
    match.tab = tab; if (M.save(match)) kept = true; else if (!told) { told = true; say('unsaved'); }
  };
  const put = m => {
    const c = cur(), next = M.add(c.match, c.s, m); if (next === c.s) return false;
    if (act?.trial) { act.trial.s = next; return true; }
    s = next; if (s.phase === 'over') match.ended ??= Date.now(); if (m.k !== 'runup' && (m.k !== 'ball' || !act.role.bat)) keep(); return true;
  };
  const trialDue = () => s.phase === 'ready' && match.setup.rules.trial && !match.trialled[s.innings];
  /** Whose hands bat and bowl now: a key from M.hands, or null for the computer. */
  const roles = () => { const c = cur(); if (!['ready', 'runup', 'ball', 'live'].includes(c.s.phase)) return { bat: null, bowl: null }; return { bat: M.hands(c.match, c.s.bat, M.pair(c.match, c.s)[0]), bowl: M.hands(c.match, 1 - c.s.bat, M.bowlerNo(c.match, c.s)) }; };
  const people = side => M.squad(match, side).map((_, k) => M.hands(match, side, k)).find(Boolean) ?? null, auto = match.setup.rules.turns && match.setup.size > 1;
  /* With friends on both sides of one phone the ball is chosen in secret first: sealed, then the phone goes to the batter. */
  let sealed = null, sealing = null, holder = match.setup.play === 'solo' ? 'me' : null;
  const turn = () => {
    if (act || sealing) return null; if (s.phase === 'toss') { const key = M.hands(match, s.tossWon, 0); return key && { key, why: 'You won the toss.' }; } if (s.phase !== 'ready') return null;
    const r = roles(); if (r.bowl && !sealed) return { key: r.bowl, why: r.bat ? 'You bowl. Nobody else looks.' : 'You bowl.' }; return r.bat && { key: r.bat, why: sealed ? 'You bat. The ball is chosen and stays a secret.' : 'You bat.' };
  };
  keep();

  /* ---------- the computer's quiet decisions ---------- */
  function settleDown() {
    if (s.phase !== 'bowler') return; const free = M.canBowl(match, s), last = s.score[s.bat].bowlers.at(-1) ?? -1; if (free.length > 1 && !auto && people(1 - s.bat)) return;
    const id = auto ? (last + 1) % match.setup.size : free[Math.floor(C.dice(M.luck(match, s) ^ 0xb0)() * free.length)]; put({ k: 'bowler', by: 1 - s.bat, id });
  }
  /* ---------- a ball ---------- */
  /** Starts the run-up. trial: a ball that counts for nothing. */
  function begin(t, trial = false) {
    if (act || s.phase !== 'ready' || t - ended < .35) return false;             // the second half of a double tap starts nothing
    if (trial && !trialDue()) return false;
    const role = roles(); if (role.bat && role.bowl && !sealed) { if (!sealing) { sealing = { t0: t }; say('change'); } return true; }
    act = { t0: t, calls: [], heard: 0, role }; const secret = sealed; sealed = null;
    if (trial) { const copy = { ...match, id: `trial-${s.innings}`, seed: match.seed ^ 0x7e1a1 ^ s.innings, log: [...match.log] }; act.trial = { match: copy, s }; }
    put({ k: 'runup', by: 1 - s.bat }); act.id = M.ballId(cur().match, cur().s);
    act.plan = secret ?? (role.bowl ? null : M.pickDelivery(cur().match, cur().s, rolls(0xba11)));
    say('change'); return true;
  }
  function send(pick, t) {
    const c = cur(), d = M.bowl(c.match, c.s, pick, act.role.bowl ? M.ease(match) : undefined); act.d = d;
    if (!put({ k: 'ball', by: 1 - c.s.bat, d })) return false;
    act.rel = Math.max(act.t0 + C.RELEASE, t < act.t0 + C.RELEASE + .1 ? 0 : t); act.f = C.flight(d); act.hit = act.rel + act.f.bat / L.slow(d);
    if (!act.role.bat) { const c2 = cur(), r = rolls(M.ANSWER); act.answer = M.pickShot(c2.match, c2.s, d, r); act.r = r; }
    say('change'); return true;
  }
  function meet(shot) {
    const c = cur(), out = M.bat(c.match, c.s, c.s.ball, shot), due = !act.role.bat ? M.pickRuns(out, act.r) : auto ? M.pickRuns(out, () => .5) : null;
    if (!put({ k: 'hit', by: c.s.bat, shot, out, calls: due ? [...due] : [] })) return false; act.shot = shot; act.out = out; act.due = due; act.met = now;
    say('change'); return true;
  }
  function finish() {
    const c = cur(), m = M.result(c.match, c.s, act.calls), before = c.s; act.done = now; act.result = m.r; act.said = L.ruling(m.r); act.figures = m.who;
    if (act.trial) { match.trialled[s.innings] = true; act.said = { word: act.said.word, why: `${act.said.why}. Trial ball, does not count` }; keep(); say('ball', { trial: true, r: m.r, said: act.said, before }); say('change'); return; }
    put(m); said = { ...act.said, r: m.r, who: m.who, bat: before.bat, id: act.id }; if (s.phase === 'over') say('over', s); say('ball', { r: m.r, said: act.said, before, after: s, who: m.who }); say('change');
  }
  /** Moves everything on to time t, in seconds. frames: how many were drawn since the last call, for slow phones. */
  function tick(t) {
    now = t; const { late = C.LATE } = M.ease(match), slow = (o, run) => { if (run > C.CUE + late) o.waited = (o.waited ?? 0) + 1; return overdue(run, o.waited ?? 0, late); };
    if (sealing && slow(sealing, t - sealing.t0)) release(null, t); if (!act) return;
    const bats = !!act.role.bat, run = t - act.t0;
    if (!act.d) {
      if (act.plan) { const at = C.CUE + (act.role.bowl ? Math.max(-.2, act.plan.tap ?? late) : act.plan.tap); if (run >= at) send(act.plan, act.t0 + at); }
      else if (slow(act, run)) release(null, t);
    }
    if (!act.d) return;
    if (!act.out) { if (bats) { if (t > act.hit + .02 && t > act.hit + (act.grace ?? .1)) meet(null); } else if (t >= act.hit - C.SWING) meet(act.answer); }
    if (act.out && !act.done) {
      const tl = t - act.hit; while (act.due?.length && tl >= act.due[0] && act.due[0] < act.out.end) act.calls.push(act.due.shift());
      if (tl > act.out.end + .1) finish();
    }
    if (act?.done && t > act.done + SETTLE) { act = null; ended = t; settleDown(); say('change'); }
  }
  /** The bowler lets go. t: when the finger went down. */
  function release(pick, t) {
    const from = sealing ?? act; if (!from || from.d || (from === act && act.plan) || (pick && t - from.t0 < .5)) return false;
    const tap = pick ? t - from.t0 - C.CUE : null, ball = { ...(pick ?? { ball: Object.keys(C.BALLS[M.bowlerAt(match, s).bowl])[0], aim: { x: -.2, z: -4.8 } }), tap };
    if (sealing) { sealed = ball; sealing = null; say('change'); return true; }
    act.tap = tap; act.grade = grade(tap, M.ease(match).late); return send(ball, now);
  }
  settleDown();
  return {
    match, tick, begin, get s() { return s; }, get act() { return act; }, get said() { return said; }, /** What the person holding the phone does now. Neither: the computer plays both parts and the friends watch. */
    get bats() { const r = act?.role ?? roles(); return !!r.bat && (!r.bowl || !!act || !!sealed); }, get bowls() { const r = act?.role ?? roles(); return !!r.bowl && !(r.bat && (act || sealed)); }, get runs() { return !!act?.role.bat && !auto; },
    get sealing() { return sealing; }, get secret() { const r = roles(); return !act && !!r.bat && !!r.bowl && !sealed; },
    /** Who has to be given the phone before anything goes on: {name, why}, or null. */
    get pass() { const q = turn(); return q && q.key !== holder ? { name: M.handName(match, q.key), why: q.why } : null; }, take() { holder = turn()?.key ?? holder; say('change'); },
    /** Whether people, and not the computer, decide for a side. */
    people: side => !!people(side), get trialDue() { return !act && trialDue(); }, get now() { return now; },
    /** Whether the computer, having won the toss, bats. */
    theyBat: C.dice(match.seed ^ 0x70551)() < .5,
    choose(bat) { if (s.phase !== 'toss') return false; const ok = put({ k: 'choose', by: s.tossWon, bat: M.hands(match, s.tossWon, 0) ? bat : this.theyBat }); settleDown(); say('change'); return ok; },
    bowler: k => { const ok = s.phase === 'bowler' && !!people(1 - s.bat) && M.canBowl(match, s).includes(k) && put({ k: 'bowler', by: 1 - s.bat, id: k }); if (ok) say('change'); return ok; },
    skipTrial: () => { if (act || sealing || !trialDue()) return; match.trialled[s.innings] = true; keep(); say('change'); },
    /** The player swings. t: when the finger or key went down. angle: degrees from straight, + to the leg side. */
    swing(type, angle, t) { if (!act?.d || act.out || !act.role.bat || t < act.rel - .05 || t + C.SWING < act.hit - .5) return false; return meet({ type, angle: clamp(angle, -ANGLE, ANGLE), err: +(t + C.SWING - act.hit).toFixed(4) }); },
    release,
    /** Calls a run. Only while the ball is in play. */
    run(t) { if (!act?.out || act.done || !act.role.bat || auto) return false; const tl = t - act.hit, { out } = act; if (!out.path.length || tl < 0 || tl >= (out.boundary || out.wicket ? out.at : out.end)) return false; if (t - act.met < .35 || act.calls.length >= 3) return false;
      const from = act.calls.reduce((f, c) => Math.max(c, f) + L.RUN, 0); if (act.calls.length && tl < from - L.RUN / 2) return false;      // the next one can be called once this one is half run
      act.calls.push(tl); const e = cur().match.log.at(-1); if (e.k === 'hit') { e.calls = [...act.calls]; if (!act.trial) keep(); } say('change'); return true; },
    /** Ends the wait after a result at once. */
    next() { if (act?.done && now - act.done > .35) { act = null; ended = now; settleDown(); say('change'); } },
    card: () => (s.phase === 'over' ? M.card(match, match.ended ?? match.at) : null),
  };
}
