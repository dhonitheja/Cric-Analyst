/* Gully Days: the screens around the lane. The match itself runs in game.js and is drawn by view.js. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import './gully.css';
import * as C from '../engine/sim.js';
import { bands, pressedAt } from '../game/release.js';
import { Grounds, Levels } from '../game/Setup.jsx';
import { Friend } from '../shared/Art.jsx';
import { Chrome } from '../shared/Chrome.jsx';
import { addMatch, getMe, setMe } from '../shared/me.js';
import { ANGLE, createGame } from './game.js';
import * as L from './lane.js';
import * as M from './match.js';
import * as sound from './sound.js';
import { createView } from './view.js';

/* ---------- the match clock: it stands still while the match is paused ---------- */
const clock = { lost: 0, held: null };
const real = () => performance.now() / 1000, now = () => (clock.held ?? real()) - clock.lost;
const freeze = () => { clock.held ??= real(); }, thaw = () => { if (clock.held !== null) { clock.lost += real() - clock.held; clock.held = null; } };
const at = (e, old) => pressedAt(e.timeStamp, real(), old) - clock.lost;        // when the finger went down, on the match clock

const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), overs = n => `${Math.floor(n / 6)}.${n % 6}`, many = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;
const gang = p => (p.name === 'You' ? 'Your gang' : `${p.name}\u2019s gang`);
const mark = b => (b.w ? 'W' : b.x === 'wide' ? 'wd' : b.x ? 'nb' : b.r || '\u2022');
const OUT = { bowled: 'bowled', caught: 'caught', lbw: 'leg before', 'run out': 'run out' };
const out = p => (p.out === 'caught' && p.by ? `c ${p.by} b ${p.bowler}` : p.out === 'caught' ? `window, b ${p.bowler}` : p.out ? `${OUT[p.out] ?? p.out}${p.bowler ? ` b ${p.bowler}` : ''}` : p.in ? 'not out' : 'did not bat');

/* ---------- lessons: one control at a time, and only until it is known ---------- */
const LESSONS = {
  aim: ['Pick your spot', 'Tap the street to choose where to hit, or use the left and right arrows. The gate is dead straight.'],
  swing: ['Drive or loft', 'Drive keeps it down: gate on the bounce is four. Loft goes up: clean over the gate is six. Tap when the two rings meet.'],
  run: ['Run for it', 'If the ball does not reach the gate, tap RUN to change ends. Watch the throw.'],
  pitch: ['Where will it land?', 'Tap the pitch to choose line and length, or use the arrows. Then pick the kind of ball.'],
  release: ['Two taps to bowl', 'The first tap starts your run-up. Tap again when the bar reaches the bright mark. Far too late is a no-ball.'],
};
const lessonFor = (g, known) => (g.bats ? ['aim', 'swing', ...(g.s.score[g.s.bat].log.length ? ['run'] : [])] : ['pitch', 'release']).find(k => !known.includes(k));

export function GullyApp() {
  const canvas = useRef(null), names = useRef(null), cue = useRef(null), meter = useRef(null), top = useRef(null), go = useRef(null), pauseButton = useRef(null);
  const view = useRef(null), game = useRef(null), live = useRef({});
  const [, change] = useReducer(n => n + 1, 0);
  const [prefs, setPrefs] = useState(M.prefs), [step, setStep] = useState('street'), [broken, setBroken] = useState(''), [ready, setReady] = useState(false);
  const [held, setHeld] = useState(() => ({ ...M.load() })), [paused, setPaused] = useState(false), [count, setCount] = useState(0), [note, setNote] = useState(''), [banner, setBanner] = useState(null), [begun, setBegun] = useState('');
  const [aim, setAim] = useState(0), [spot, setSpot] = useState({ x: -.2, z: -4.8 }), [kind, setKind] = useState('');
  const keep = part => setPrefs(p => { const next = { ...p, ...part }; M.keepPrefs(part); return next; });

  const [setup, setSetup] = useState(() => { const s = M.tidySetup(M.prefs().setup), me = getMe(); if (!M.prefs().setup) { s.mine[0].name = M.nick(me.name, 'You'); if (Number.isInteger(me.number)) s.mine[0].number = clamp(me.number, 0, 99); } return s; });

  /* ---------- the picture ---------- */
  useEffect(() => {
    let v; thaw(); setReady(false);
    try {
      v = createView(canvas.current, { quality: M.prefs().quality, clock: now, hud: { names: names.current, cue: cue.current, get meter() { return meter.current; } }, on: { sound: sound.play, ready: () => setReady(true), lost: () => { freeze(); setPaused(true); setBroken('lost'); } } });
    } catch (e) { console.error(e); setBroken('none'); return; }
    view.current = v; if (import.meta.env.DEV) window.gully = { view: v, game, now }; v.set({ labels: M.prefs().labels });
    if (game.current) { v.play(game.current); v.set({ idle: false }); }
    return () => { v.dispose(); view.current = null; };
  }, [prefs.quality]);
  useEffect(() => () => { sound.quit(); thaw(); }, []);
  useEffect(() => { sound.setSound(prefs.sound); view.current?.set({ labels: prefs.labels }); }, [prefs.sound, prefs.labels]);
  useEffect(() => { view.current?.set({ aim, spot }); }, [aim, spot, step]);
  useEffect(() => { if (step === 'street') view.current?.rules(setup.rules); }, [setup.rules, step, ready]);
  useLayoutEffect(() => { const el = top.current; if (!el) return; const o = new ResizeObserver(() => view.current?.set({ top: el.offsetTop + el.offsetHeight })); o.observe(el); return () => o.disconnect(); }, [step]);

  /* ---------- a match ---------- */
  const open = useCallback((match, save = true) => {
    let g; const bat = g => g.s.score[g.s.bat];
    g = createGame(match, {
      change: () => { change(); },
      ball: e => {
        setBanner({ ...e.said, trial: e.trial, id: `${match.id}${bat(g).log.length}${g.s.innings}${Date.now()}`, kind: e.r.wicket ? 'out' : e.r.runs === 6 ? 'six' : e.r.boundary ? 'four' : '' });
        const mine = (e.before.bat === 0) === !e.r.wicket; if (e.r.wicket) sound.play(mine ? 'groan' : 'out'); else if (e.r.runs >= 4) sound.play(e.before.bat === 0 ? 'cheer' : 'groan'); else if (e.r.runs) sound.play('whistle');
      },
      over: () => { if (!match.fixture) { const card = M.card(match, match.ended); if (card) addMatch(card); } },
      unsaved: () => setNote('This browser would not save the match. You can play on, but a refresh will lose it.'),
      taken: () => setNote('Another tab has started its own match, so this one is no longer being saved.'),
    }, { save });
    game.current = g; setNote(''); setBanner(null); setAim(0); setSpot({ x: -.2 * (g.s.score[0] && M.squad(match, 0)[0].hand === 'L' ? -1 : 1), z: -4.8 }); setBegun(''); setStep('match'); setPaused(false); thaw();
    view.current?.play(g); view.current?.set({ idle: false }); if (g.s.phase === 'over') view.current?.end(g.s.result.winner); scrollTo(0, 0); return g;
  }, []);
  const play = () => { sound.wake(); const s = M.tidySetup(setup); keep({ setup: s }); if (!getMe().name && s.mine[0].name !== 'You') setMe({ name: s.mine[0].name }); setSetup(s); open(M.start(s)); };
  const again = () => { sound.wake(); open(M.start(game.current.match.setup)); };
  const leave = () => { game.current = null; view.current?.play(null); view.current?.set({ idle: true }); thaw(); setPaused(false); setBanner(null); setHeld(M.load()); setStep('street'); };
  /* development only: `?fixture=last-over`. The built site has neither the file nor this line */
  useEffect(() => { if (import.meta.env.DEV && ready && !game.current && new URLSearchParams(location.search).get('fixture') === 'last-over') import('./fixture.js').then(f => open(f.lastOver(), false)); }, [ready, open]);

  /* ---------- pause ---------- */
  const pause = useCallback(() => { if (!game.current || game.current.s.phase === 'over') return; freeze(); sound.hush(true); setCount(0); setPaused(true); }, []);
  const carryOn = () => { sound.wake(); setPaused(false); const a = game.current?.act; if (a && !a.done) setCount(3); else thaw(); };
  useEffect(() => { if (!count) return; const t = setTimeout(() => { if (count === 1) thaw(); setCount(count - 1); }, 550); return () => clearTimeout(t); }, [count]);
  useEffect(() => { const hidden = () => { if (document.hidden) pause(); }; document.addEventListener('visibilitychange', hidden); addEventListener('blur', hidden); return () => { document.removeEventListener('visibilitychange', hidden); removeEventListener('blur', hidden); }; }, [pause]);

  /* ---------- what is on the screen now ---------- */
  const g = game.current, s = g?.s, act = g?.act, S = s?.score[s.bat], bats = g?.bats, stopped = paused || count > 0;
  const show = step !== 'match' ? 'street' : s.phase === 'toss' ? 'toss' : s.phase === 'over' && !act ? 'result' : !act && s.innings === 1 && !S.log.length && begun !== 'second' ? 'break' : s.phase === 'bowler' && !act && !bats ? 'bowler' : 'play';
  const who = g && s.phase !== 'toss' ? M.bowlerAt(g.match, s) : null, kinds = who ? C.BALLS[who.bowl] : {}, ball = kinds[kind] ? kind : Object.keys(kinds)[0];
  const lesson = show === 'play' && !act && g.s.phase === 'ready' && !stopped ? lessonFor(g, prefs.known) : null;
  const lefty = g && s.phase !== 'toss' && M.batterAt(g.match, s)?.hand === 'L';
  useEffect(() => { if (show === 'result') view.current?.end(s.result.winner); else if (show === 'break') view.current?.again(); }, [show]);
  useEffect(() => { if (banner) { const t = setTimeout(() => setBanner(null), 2600); return () => clearTimeout(t); } }, [banner]);
  useEffect(() => { if (show === 'play') go.current?.focus({ preventScroll: true }); }, [show, lesson, act?.done, !act, paused]);

  /* ---------- playing ---------- */
  const press = (e, type) => {
    const G = game.current; if (!G || live.current.stopped) return; sound.wake(); const t = at(e, G.bats ? .25 : 5), a = G.act;
    if (!a) { if (live.current.show === 'play') { setBanner(null); G.begin(now(), G.trialDue); } return; }
    if (a.done) { G.next(); return; }
    if (G.bats) { if (a.out) G.run(t); else if (type) G.swing(type, live.current.aim, t); }
    else if (!a.d) G.release({ ball: live.current.ball, aim: live.current.spot }, t);
  };
  live.current = { stopped, show, aim, spot, ball, press, lefty, paused, bats };
  const point = e => {
    if (!game.current || stopped || show !== 'play' || (e.type === 'pointermove' && !e.buttons)) return; const p = view.current?.point(e); if (!p) return; e.preventDefault();
    if (game.current.bats) { if (!act?.out) setAim(Math.round(clamp(Math.atan2(p[0], Math.max(.3, p[1] - L.BAT)) * 180 / Math.PI * (lefty ? -1 : 1), -ANGLE, ANGLE))); }
    else if (!act?.d) setSpot({ x: +clamp(p[0], ...C.AIM.x).toFixed(2), z: +clamp(p[1] / L.K, ...C.AIM.z).toFixed(2) });
  };
  const nudge = (dx, dz) => { const l = live.current; if (l.bats) setAim(a => clamp(a + dx * (l.lefty ? 5 : -5), -ANGLE, ANGLE)); else setSpot(q => ({ x: +clamp(q.x + dx * .1, ...C.AIM.x).toFixed(2), z: +clamp(q.z + dz * .4, ...C.AIM.z).toFixed(2) })); };
  useEffect(() => {
    const ours = e => e.target.closest?.('[data-act]') || !e.target.closest?.('button, a, input, select, textarea, summary, [role=dialog]');
    const down = e => {
      const l = live.current; if (l.show !== 'play' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape' || e.key.toLowerCase() === 'p') { if (!l.paused) { e.preventDefault(); pause(); } return; } if (l.stopped || !ours(e)) return;
      const k = e.key.toLowerCase(), step = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, 1], arrowdown: [0, -1] }[k];
      if (step) { e.preventDefault(); nudge(...step); return; }
      const type = k === 'l' ? 'loft' : k === 'd' ? 'ground' : [' ', 'enter'].includes(k) ? e.target.closest?.('[data-act]')?.dataset.act === 'loft' ? 'loft' : 'ground' : k === 'r' ? 'run' : null; if (!type) return; e.preventDefault(); if (e.repeat) return; if (type === 'run' && !game.current?.act?.out) return; l.press(e, type);
    };
    const up = e => { if (live.current.show === 'play' && [' ', 'Enter'].includes(e.key) && e.target.closest?.('[data-act]')) e.preventDefault(); };
    addEventListener('keydown', down); addEventListener('keyup', up); return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); };
  }, [pause]);
  const button = (type, className, label, small, extra = {}) => <button key={type} type="button" data-act={type} className={`act ${className}`} onPointerDown={e => { if (e.button || e.ctrlKey) return; press(e, type); }} onClick={e => { if (!e.detail) press(e, type); }} {...extra}><span>{label}{small && <small>{small}</small>}</span></button>;

  /* ---------- words ---------- */
  const need = g && s.innings ? s.score[1 - s.bat].runs + 1 - S.runs : 0, left = g ? g.match.setup.rules.overs * 6 - (S?.balls ?? 0) : 0, side = i => gang(M.squad(g.match, i)[0]);
  const plate = !g || ['toss', 'result'].includes(show) ? null : s.innings ? (need > 0 ? [`${need} to win`, many(left, 'ball')] : [`${S.runs}/${S.wickets}`, 'Won']) : [`${S.runs}/${S.wickets}`, `${overs(S.balls)} of ${g.match.setup.rules.overs} ov`];
  const line = spot.x < -.45 ? 'wide of off' : spot.x < -.1 ? 'outside off' : spot.x < .16 ? 'at the bricks' : 'down leg', length = spot.z < -6.6 ? 'Yorker' : spot.z < -5.4 ? 'Full' : spot.z < -3 ? 'Good length' : spot.z < -1.2 ? 'Short' : 'Bouncer';
  const where = Math.abs(aim) < 4 ? 'Straight at the gate' : `${Math.abs(aim)}\u00b0 to the ${aim > 0 ? 'leg' : 'off'} side`;
  const heads = act && act.grade && !act.out ? act.grade : null;

  if (broken) return (
    <>
      <canvas id="ground" ref={canvas} hidden /><Chrome page="play" skip="#card" />
      <main id="card" className="sheet gd-sheet" tabIndex={-1}><h1>{broken === 'lost' ? 'The picture was lost' : 'This browser cannot draw the lane'}</h1><p>{broken === 'lost' ? 'The device took the graphics away, often because another app needed them. Your match is saved up to the last ball.' : 'Gully Days needs 3D graphics, and this browser has them turned off or does not have them. Nothing you saved has changed.'}</p>
        <button className="main" type="button" onClick={() => { M.keepPrefs({ quality: broken === 'lost' ? 'low' : prefs.quality }); location.reload(); }}>{broken === 'lost' ? 'Draw it again, with simpler pictures' : 'Try again'}</button><p className="note"><a href="./">Go to the home page</a></p></main>
    </>
  );
  return (
    <div className={`gd ${step === 'match' ? 'on' : ''} ${ready ? '' : 'wait'}`}>
      <canvas id="ground" ref={canvas} aria-label={step === 'match' ? 'The lane. The score, the controls and what happened are written around it.' : 'A lane in Hyderabad in the evening'} role="img" onPointerDown={e => { if (e.button || e.ctrlKey) return; sound.wake(); point(e); }} onPointerMove={point} onContextMenu={e => e.preventDefault()} />
      <div ref={names} className="names" aria-hidden="true" /><div ref={cue} className="gd-cue" aria-hidden="true" hidden><i /></div>
      {!ready && <p className="gd-load" role="status">Chalking the crease</p>}

      {step === 'street' && <><Chrome page="play" skip="#card" /><Street {...{ setup, setSetup, held, prefs, keep, play }} carry={() => { sound.wake(); open(held.match); }} start={() => { M.forget(); setHeld({ match: null }); }} /></>}

      {step === 'match' && <>
        <header ref={top} className="gd-top" inert={paused || undefined}>
          <p className="plate brand"><b>Gully Cric</b><span>Gully Days</span></p>
          {plate && <p className="plate score"><b>{plate[0]}</b><i aria-hidden="true" /><b>{plate[1]}</b></p>}
          {['play', 'bowler'].includes(show) && <div className="strip">
            <button ref={pauseButton} type="button" className="gd-pause" onClick={pause} aria-label="Pause"><i aria-hidden="true" /></button>
            <p>{s.innings ? <b>{S.runs}/{S.wickets}</b> : null}<span><b>{M.batterAt(g.match, s)?.name}</b> {S.cards[S.striker]?.runs ?? 0} ({S.cards[S.striker]?.balls ?? 0})</span>{who && <span>{who.name} bowling</span>}</p>
            <ol aria-label="This over">{over(S).map((b, i) => <li key={i} className={b.w ? 'w' : b.r >= 4 ? 'big' : ''}>{mark(b)}</li>)}</ol>
          </div>}
        </header>

        <div className="gd-call" role="status" aria-live="assertive">{banner && <p key={banner.id} className={banner.kind}><b>{banner.word}</b><span>{banner.why}</span></p>}</div>
        {note && <p className="gd-note" role="alert">{note} <button type="button" onClick={() => setNote('')}>Close</button></p>}
        {count > 0 && <p className="gd-count" role="status">{count}</p>}

        {show === 'play' && <div className={`gd-play ${bats ? 'bat' : 'bowl'}`} inert={paused || undefined}>
          {lesson ? <section key={lesson} className="lesson" aria-labelledby="tip"><h2 id="tip">{LESSONS[lesson][0]}</h2><p>{LESSONS[lesson][1]}</p><button type="button" onClick={() => keep({ known: [...prefs.known, lesson] })}>Got it</button></section>
            : !act && g.trialDue ? <section className="lesson"><h2>Trial ball first</h2><p>A free look for {bats ? 'your batter' : 'your bowler'}. It does not count.</p><button type="button" onClick={g.skipTrial}>Skip the trial ball</button></section>
            : !act && s.freeHit ? <p className="tip">Free hit: only a run out counts</p>
            : !act && S.log.at(-1)?.w && S.partner >= 0 ? <p className="tip">{M.batterAt(g.match, s, S.order - 1).name} is in next</p> : !act && S.log.at(-1)?.w ? <p className="tip">Last one in: {M.batterAt(g.match, s).name}, all alone</p> : null}
          <div className="tools">
            {!act?.out && (bats
              ? <div className="aim" role="group" aria-label="Where to hit"><button type="button" onClick={() => nudge(-1)} aria-label="Aim further left"><i className="tri l" /></button><p aria-live="polite">{where}</p><button type="button" onClick={() => nudge(1)} aria-label="Aim further right"><i className="tri r" /></button></div>
              : !act?.d && <div className="aim pick"><div className="chips" hidden={!!act} role="group" aria-label="Kind of ball">{Object.entries(kinds).map(([k, b]) => <button key={k} type="button" aria-pressed={ball === k} onClick={() => setKind(k)}>{b.name}</button>)}</div>
                <p aria-live="polite">{length}, {line}</p></div>)}
            {heads && <p className="grade" role="status"><b>{heads[0]}</b> {heads[1]}</p>}
            {!bats && act && !act.d && <div className="meter" style={{ background: bands(M.ease(g.match).late) }} aria-hidden="true"><i ref={meter} /></div>}
          </div>
          <div className="acts">
            {!act ? <button ref={go} type="button" data-act="go" className="act go" onPointerDown={e => { if (e.button || e.ctrlKey) return; press(e); }} onClick={e => { if (!e.detail) press(e); }}><span>{g.trialDue ? 'Trial ball' : bats ? 'Ready' : 'Run in'}<small>{bats ? 'call the bowler in' : 'then tap again to let go'}</small></span></button>
              : act.done ? button('next', 'go', 'Next', '', { ref: go })
              : act.out ? (bats && act.out.path.length ? button('run', 'run', 'Run', act.calls.length ? `${act.calls.length} called` : 'change ends', { ref: go }) : null)
              : bats ? <>{button('ground', 'drive', 'Drive', 'along the ground', { ref: go })}{button('loft', 'loft', 'Loft', 'in the air')}</>
              : !act.d ? button('release', 'loft', 'Release', 'at the bright mark', { ref: go }) : null}
          </div>
        </div>}

        {show === 'toss' && <main id="card" className="sheet gd-sheet"><h1>The toss</h1><Coin won={s.tossWon === 0} />{s.tossWon === 0 && <><p>{M.squad(g.match, 0)[0].name}, your call.</p><div className="two"><button type="button" className="main" onClick={() => { sound.wake(); g.choose(true); }}>Bat first</button><button type="button" className="main alt" onClick={() => { sound.wake(); g.choose(false); }}>Bowl first</button></div></>}{s.tossWon === 1 && <><p>{M.squad(g.match, 1)[0].name} will {g.theyBat ? 'bat' : 'bowl'} first, so you {g.theyBat ? 'bowl' : 'bat'}.</p><button type="button" className="main" onClick={() => { sound.wake(); g.choose(); }}>{g.theyBat ? 'Set the field' : 'Pad up'}</button></>}</main>}
        {show === 'bowler' && <main id="card" className="sheet gd-sheet"><h2>Who bowls this over?</h2><div className="bowlers">{M.squad(g.match, 0).map((p, k) => { const f = M.figures(g.match)[0][k], last = S.bowlers.at(-1) === k; return <button key={k} type="button" disabled={last} onClick={() => { sound.wake(); g.bowler(k); }}><b>{p.name}</b><span>{M.BOWLS[p.bowl]}{p.hand === 'L' ? ', left arm' : ''}</span><small>{last ? 'Bowled the last over' : f.bowled ? `${f.took} for ${f.given}, ${many(f.bowled, 'ball')}` : 'Fresh'}</small></button>; })}</div></main>}
        {show === 'break' && <main id="card" className="sheet gd-sheet"><h1>{many(need, 'run')} to win</h1><p>{side(1 - s.bat)} made {s.score[1 - s.bat].runs}. {side(s.bat)} has {many(left, 'ball')} to get there.</p><Table g={g} side={1 - s.bat} title={side(1 - s.bat)} /><button type="button" className="main" onClick={() => { sound.wake(); setBegun('second'); }}>{bats ? 'Start the chase' : 'Defend it'}</button><p className="note">Saved. You can close the page and carry on later.</p></main>}
        {show === 'result' && <Result {...{ g, side, again, leave }} />}

        {paused && <Pause {...{ prefs, keep, carryOn, leave }} rules={g.match.setup.rules} />}
      </>}
    </div>
  );
}
/** The balls of the over in progress, or of the one just finished. */
function over(S) { let n = 0; const start = [0]; S.log.forEach((b, i) => { if (!b.x) { n++; if (n % 6 === 0 && i < S.log.length - 1) start.push(i + 1); } }); return S.log.slice(start.at(-1)); }

const Face = ({ p, pose = 'field' }) => { const l = M.LOOKS[p.look]; return <svg viewBox="-52 -148 104 156" aria-hidden="true"><Friend pose={pose} shirt={l.top} shorts={l.legs} skin={l.skin} hair={l.hair} cap={l.cut === 'cap' ? l.trim : undefined} flip={p.hand === 'L'} /></svg>; };

/* ---------- before a match ---------- */
function Player({ p, onChange, or, label, full }) {
  const [text, setText] = useState(p.name), set = part => onChange({ ...p, ...part }); useEffect(() => { if (M.nick(text, or) !== p.name) setText(p.name); }, [p.name]);
  const fields = <div className="row two"><label>Number<input inputMode="numeric" value={p.number} maxLength={2} onChange={e => { const n = +e.target.value.replace(/\D/g, ''); set({ number: clamp(n, 0, 99) }); }} /></label>
    <label>Hand<select value={p.hand} onChange={e => set({ hand: e.target.value })}><option value="R">Right</option><option value="L">Left</option></select></label><label>Bowls<select value={p.bowl} onChange={e => set({ bowl: e.target.value })}>{Object.entries(M.BOWLS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label></div>;
  const looks = <div className="looks" role="radiogroup" aria-label={`How ${p.name} looks`}>{M.LOOKS.map((l, i) => <button key={i} type="button" role="radio" aria-checked={p.look === i} aria-label={l.name} onClick={() => set({ look: i })}><Face p={{ ...p, look: i }} pose={p.look === i ? 'cheer' : 'field'} /></button>)}</div>;
  const name = <label className="grow">{label}<input value={text} maxLength={24} autoComplete={full ? 'nickname' : 'off'} spellCheck={false} onChange={e => { setText(e.target.value); set({ name: M.nick(e.target.value, or) }); }} onBlur={() => setText(p.name)} /></label>;
  if (full) return <>{name}<details><summary>Number, hand, bowling and look</summary>{fields}{looks}</details></>;
  return <div className="mate"><span className="face"><Face p={p} /></span>{name}<details><summary>Change {p.name}</summary>{fields}{looks}</details></div>;
}
const CHOICE = { window: ['The neighbour\u2019s window', { out: 'Out', dead: 'Dead ball' }], over: ['Over a wall or a house', { dead: 'Dead ball', six: 'Six', out: 'Out' }] };
const YES = { tip: 'One tip, one hand is out', last: 'Last batter carries on alone', trial: 'Trial ball before each innings', lbw: 'Leg before counts' };
function Rules({ r, onChange }) {
  const set = part => onChange({ ...r, ...part });
  return <div className="rules"><div className="row two"><label>Overs each<select value={r.overs} onChange={e => set({ overs: +e.target.value })}>{M.OVERS.map(n => <option key={n} value={n}>{n}</option>)}</select></label>
    {Object.entries(CHOICE).map(([k, [label, list]]) => <label key={k}>{label}<select value={r[k]} onChange={e => set({ [k]: e.target.value })}>{Object.entries(list).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>)}</div>
    {Object.entries(YES).map(([k, label]) => <label key={k} className="check"><input type="checkbox" checked={r[k]} onChange={e => set({ [k]: e.target.checked })} /> {label}</label>)}</div>;
}
const LATER = [['Play on one phone', 'Friends round one screen, taking turns. Being built now.'], ['Create a match', 'Matches between phones are paused while we make them safe.'], ['Join friends', 'Paused with it. Play the computer tonight.']];
function Street({ setup, setSetup, held, prefs, keep, play, carry, start }) {
  const put = (team, i, p) => setSetup(x => ({ ...x, [team]: x[team].map((q, k) => (k === i ? p : q)) })), m = held.match, s = useMemo(() => (m ? M.fold(m) : null), [m]), S = s && s.phase !== 'toss' ? s.score[s.bat] : null, done = s?.phase === 'over';
  return (
    <main id="card" className="sheet gd-sheet street" tabIndex={-1}>
      <Grounds here="gully" />
      <h1>Gully Days</h1><p className="line">We grew up. The game didn&rsquo;t.</p>
      {held.damaged && <p className="history" role="alert">{held.kept ? 'Your last lane match could not be read, so it was put aside, not deleted. Your other matches are as they were.' : 'Your last lane match cannot be read, and there was no room to put a copy aside, so it was left where it is until you start a new one.'}</p>}
      {m && <section className="carry"><h2>{done ? 'Your last match' : 'A match is waiting'}</h2><p>{m.setup.mine[0].name} v {m.setup.foes[0].name}: {done ? s.result.winner === null ? 'match tied' : `${m.setup[s.result.winner ? 'foes' : 'mine'][0].name} won ${s.result.text}` : S ? `${gang(M.squad(m, s.bat)[0])} ${S.runs}/${S.wickets} after ${overs(S.balls)}${s.innings ? `, ${s.score[1 - s.bat].runs + 1 - S.runs} to win` : ''}` : 'at the toss'}.</p><div className="two"><button type="button" className="main" onClick={carry}>{done ? 'See the scorecard' : 'Carry on'}</button><button type="button" onClick={start}>{done ? 'New match' : 'Drop it and start new'}</button></div></section>}
      {!m && <>
        <Player full p={setup.mine[0]} or="You" label="Your name" onChange={p => put('mine', 0, p)} />
        <button id="gully-play" type="button" className="main" onClick={play}>Play solo<small>{many(setup.rules.overs, 'over')} each, four a side, against the computer</small></button>
        <p className="note">How good is the other gang?</p><Levels level={setup.level} onChange={level => setSetup(x => ({ ...x, level }))} />
        <details><summary>Your gang and theirs</summary><h3>With you</h3>{setup.mine.slice(1).map((p, i) => <Player key={i} p={p} or={M.MATES[i + 1].name} label={`Friend ${i + 1}`} onChange={q => put('mine', i + 1, q)} />)}<h3>Against you</h3>{setup.foes.map((p, i) => <Player key={i} p={p} or={M.FOES[i].name} label={`Rival ${i + 1}`} onChange={q => put('foes', i, q)} />)}</details>
        <details><summary>House rules</summary><Rules r={setup.rules} onChange={rules => setSetup(x => ({ ...x, rules }))} /></details>
        <details><summary>Picture and sound</summary><Knobs {...{ prefs, keep }} /></details>
      </>}
      <ul className="later" aria-label="With friends">{LATER.map(([b, why]) => <li key={b}><button type="button" disabled>{b}</button><small>{why}</small></li>)}</ul>
      <p className="note"><a href="game.html?mode=gully">The old gully rules, on the big ground</a></p>
    </main>
  );
}
const Knobs = ({ prefs, keep }) => <div className="rules"><label className="check"><input type="checkbox" checked={prefs.sound} onChange={e => keep({ sound: e.target.checked })} /> Sound</label><label className="check"><input type="checkbox" checked={prefs.labels} onChange={e => keep({ labels: e.target.checked })} /> 4, 6 and OUT signs on the walls</label>
  <label>Picture<select value={prefs.quality} onChange={e => keep({ quality: e.target.value })}><option value="auto">Suit this device</option><option value="high">Best</option><option value="low">Simplest, saves battery</option></select></label></div>;

/* ---------- during a match ---------- */
const Coin = ({ won }) => <p className="coin"><i aria-hidden="true">{won ? 'H' : 'T'}</i> {won ? 'Heads. You won it.' : 'Tails. They won it.'}</p>;
function Pause({ prefs, keep, carryOn, leave, rules }) {
  const box = useRef(null); useEffect(() => { const d = box.current; d.showModal(); return () => d.close(); }, []);
  return <dialog ref={box} className="sheet gd-sheet gd-dialog" aria-labelledby="held" onCancel={e => { e.preventDefault(); carryOn(); }}><h2 id="held">Match stopped</h2><button type="button" className="main" autoFocus onClick={carryOn}>Carry on</button><Knobs {...{ prefs, keep }} /><details><summary>What was agreed</summary><ul className="agreed">{M.agreed(rules).map(x => <li key={x}>{x}</li>)}</ul></details><button type="button" onClick={leave}>Leave, and finish it later</button></dialog>;
}
function Table({ g, side, title }) {
  const f = M.figures(g.match), S = g.s.score[side], b = f[side].filter(p => p.in), o = f[1 - side].filter(p => p.bowled || p.given);
  return <div className="figs"><table><caption>{title} <b>{S.runs}/{S.wickets}</b> <small>{overs(S.balls)} ov</small></caption><thead className="sr"><tr><th>Batter</th><th>Runs</th><th>Balls</th></tr></thead><tbody>{b.map((p, i) => <tr key={i}><th scope="row">{p.name}<small>{out(p)}</small></th><td><b>{p.runs}</b></td><td>({p.balls})</td></tr>)}</tbody></table><p className="note">{o.map(p => `${p.name} ${p.took}/${p.given}`).join(', ')}{S.extras ? `. Extras ${S.extras}` : ''}</p></div>;
}
function Result({ g, side, again, leave }) {
  const { s, match } = g, w = s.result.winner, star = useMemo(() => M.star(match), [match]), [open, setOpen] = useState(false);
  return <main id="card" className="sheet gd-sheet done"><h1>{w === null ? 'Match tied' : w === 0 ? 'Your gang wins' : `${side(1)} wins`}</h1><p className="line">{w === null ? 'Same score. Both captains will claim it for years.' : s.result.text}</p>
    <p className="star"><span className="face"><Face p={M.squad(match, star.side)[star.k]} pose="cheer" /></span><span><small>Player of the match</small><b>{star.name}</b>{star.why}</span></p>
    <div className="two"><button type="button" className="main" onClick={again}>Rematch</button><button type="button" onClick={leave}>Back to the lane</button></div>
    <div className="cards"><Table g={g} side={s.innings ? 1 - s.bat : 0} title={side(1 - s.bat)} /><Table g={g} side={s.bat} title={side(s.bat)} /></div>
    <details open={open} onToggle={e => setOpen(e.target.open)}><summary>What was agreed</summary><ul className="agreed">{M.agreed(match.setup.rules).map(x => <li key={x}>{x}</li>)}</ul></details><p className="note"><a href="profile.html">Your scorebook</a></p></main>;
}
