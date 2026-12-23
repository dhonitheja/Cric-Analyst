import { useCallback, useEffect, useRef, useState } from 'react';
import { KIT } from '../engine/ground.js';
import { MODES, spotsFor } from '../engine/fields.js';
import * as C from '../engine/sim.js';
import { connect, joinMatch, newMatch } from '../engine/link.js';
import { playComputer, soloMatch } from '../engine/bot.js';
import { createGameController } from '../engine/gameController.js';
import { Pie } from '../shared/Pie.jsx';

const now = () => performance.now() / 1000;
const part = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const SHORT = { attack: 'Attack', standard: 'Balanced', defend: 'Defend' };
const WORDS = { 0: 'No run', 1: 'One run', 2: 'Two runs', 3: 'Three runs', 4: 'Four', 5: 'Five runs', 6: 'Six' };
const timing = e => (Math.abs(e) < 0.045 ? 'Timed perfectly' : `${Math.abs(e).toFixed(2)} s too ${e < 0 ? 'early' : 'late'}`);
const mark = b => (b.w ? 'W' : b.x === 'wide' ? (b.r ? `${b.r + 1}wd` : 'wd') : b.x ? (b.r ? `${b.r + 1}nb` : 'nb') : b.r || '0');
const zone = t => part(t, 0.3, C.CUE + 0.2) * 100;

const loadMatch = () => { try { return JSON.parse(sessionStorage.getItem('match') || 'null'); } catch { return null; } };
const saveMatch = m => { try { sessionStorage.setItem('match', JSON.stringify(m)); } catch {} };
const clearMatch = () => { try { sessionStorage.removeItem('match'); } catch {} };
const loadName = () => { try { return localStorage.getItem('name') ?? ''; } catch { return ''; } };
const saveName = v => { try { localStorage.setItem('name', v); } catch {} };

function svgPoint(svg, e) {
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  return [p.x, p.y];
}

export function GameApp() {
  const canvasRef = useRef(null);
  const cueRef = useRef(null);
  const meterBarRef = useRef(null);
  const pitchRef = useRef(null);
  const mapRef = useRef(null);

  const [data, setData] = useState(null);
  const [name, setName] = useState(loadName);
  const [codeInput, setCodeInput] = useState(() => {
    const invited = new URLSearchParams(location.search).get('room');
    return invited ? invited.slice(0, 6).toUpperCase() : '';
  });
  const [me, setMe] = useState(null);
  const [S, setS] = useState(null);
  const [who, setWho] = useState([0, false, false]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [webglError, setWebglError] = useState(false);
  const [copied, setCopied] = useState(false);
  const [callBanner, setCallBanner] = useState(null);
  const [mode, setMode] = useState('standard');
  const [kind, setKind] = useState('straight');
  const [aim, setAim] = useState({ x: -0.2, z: -4 });
  const [shot, setShot] = useState({ type: 'ground', angle: 0 });
  const [actTick, setActTick] = useState(0); // bumped only on discrete act phase changes

  // Mutable refs shared with the 60fps Three.js controller and link callbacks
  const refs = useRef({
    data: null,
    me: null,
    S: null,
    name: loadName(),
    mode: 'standard',
    kind: 'straight',
    aim: { x: -0.2, z: -4 },
    aimSide: 1,
    shot: { type: 'ground', angle: 0 },
    act: null,
    link: null,
    early: [],
    asked: 0,
    shown: 0,
    callTimer: 0,
    controller: null,
    held: new Set(),
  });

  useEffect(() => { refs.current.name = name; }, [name]);
  useEffect(() => { refs.current.mode = mode; }, [mode]);
  useEffect(() => { refs.current.kind = kind; }, [kind]);
  useEffect(() => { refs.current.aim = aim; }, [aim]);
  useEffect(() => { refs.current.shot = shot; }, [shot]);

  const bumpAct = useCallback(() => setActTick(n => n + 1), []);

  const helpers = useCallback(() => {
    const r = refs.current;
    const d = r.data;
    const st = r.S;
    const m = r.me;
    const batting = () => st && m && st.bat === m.seat;
    const club = i => d.teams[st.teams[i]];
    const inn = () => st.score[st.bat];
    const order = i => club(i).sheets[''].BAT_FIRST.order;
    const bowlersOf = i => [...new Set(club(i).sheets[''].BAT_FIRST.sequence)];
    const batter = k => club(st.bat).players[order(st.bat)[k]];
    const bowlerNow = () => club(1 - st.bat).players[inn().bowlers.at(-1)];
    const rightSide = () => (batter(inn().striker)?.hand === 'L' ? -1 : 1);
    const fieldNow = () => {
      const b = bowlerNow();
      const at = spotsFor(d.fields, batter(inn().striker), b, inn().balls < 6 ? 'MID' : 'DEATH', r.mode).map(p => [p.x, p.z, '']);
      return [...at, [(/left/i.test(b.style) ? 1 : -1) * 0.75, 6.6, 'bowler'], [-0.5 * rightSide(), b.kind === 'pace' ? -17.5 : -11.8, 'keeper']];
    };
    return { batting, club, inn, order, bowlersOf, batter, bowlerNow, rightSide, fieldNow };
  }, []);

  const sendMsg = useCallback(m => {
    if (refs.current.link) refs.current.link.send(m);
    else refs.current.early.push(m);
  }, []);

  const placeField = useCallback(() => {
    const r = refs.current;
    if (!r.S || !r.data) return;
    const h = helpers();
    if (!h.inn().bowlers.length) return;
    const rs = h.rightSide();
    if (rs !== r.aimSide) {
      r.aimSide = -r.aimSide;
      const nextAim = { ...r.aim, x: Math.max(C.AIM.x[0], Math.min(C.AIM.x[1], -r.aim.x)) };
      r.aim = nextAim;
      setAim(nextAim);
    }
    r.controller?.place();
  }, [helpers]);

  const bowlIt = useCallback(tap => {
    const r = refs.current;
    if (r.act) { if (r.act.sent) return; r.act.sent = true; }
    const h = helpers();
    const b = h.bowlerNow();
    const balls = C.BALLS[b.kind];
    const pickedKind = r.kind in balls ? r.kind : Object.keys(balls)[0];
    sendMsg({ k: 'ball', d: { ...C.delivery(b, pickedKind, r.aim, tap, Math.floor(Math.random() * 2 ** 31)), mode: r.mode } });
  }, [helpers, sendMsg]);

  const swing = useCallback(leave => {
    const r = refs.current;
    const h = helpers();
    if (!h.batting() || !r.act?.d || r.act.out || (!leave && !r.act.rel)) return;
    const f = r.act.f ??= C.flight(r.act.d);
    const contact = r.act.rel + f.bat / C.SLOW;
    const err = leave ? undefined : now() - (contact - C.SWING);
    if (err < -0.5) return;
    const out = C.play(r.act.d, h.batter(h.inn().striker), leave ? null : { ...r.shot, err }, r.act.field);
    Object.assign(r.act, { out, err, angle: leave ? undefined : r.shot.angle, pressed: now() });
    sendMsg({ k: 'hit', out, angle: r.act.angle });
    bumpAct();
  }, [bumpAct, helpers, sendMsg]);

  const callRun = useCallback(() => {
    const r = refs.current;
    const h = helpers();
    if (!h.batting() || !r.act?.out?.path.length || r.act.done) return;
    const f = r.act.f ??= C.flight(r.act.d);
    const contact = r.act.rel + f.bat / C.SLOW;
    const t = now() - contact;
    const made = C.running({ ...r.act.out, end: t, boundary: false, wicket: false }, r.act.calls);
    if (t < 0 || t > r.act.out.end || r.act.calls.length > made.runs + 1) return;
    r.act.calls.push(t);
    sendMsg({ k: 'run', t });
  }, [helpers, sendMsg]);

  const pressBowl = useCallback(() => {
    const r = refs.current;
    if (!r.S || !r.me) return;
    const h = helpers();
    if (h.batting()) return;
    if (r.S.phase === 'ready' && !r.act && now() - r.asked > 0.6) {
      r.asked = now();
      sendMsg({ k: 'runup' });
    } else if (r.S.phase === 'runup' && r.act && now() - r.act.t0 > 0.5) {
      bowlIt(now() - r.act.t0 - C.CUE);
    }
  }, [bowlIt, helpers, sendMsg]);

  const finishBall = useCallback(res => {
    const r = refs.current;
    const big = res.wicket ? `Out, ${res.wicket}`
      : res.extra === 'wide' ? 'Wide'
        : res.extra ? (res.runs ? `No-ball and ${res.runs}` : 'No-ball')
          : res.boundary ? WORDS[res.runs]
            : res.dropped ? `Dropped. ${WORDS[res.runs]}`
              : WORDS[res.runs];
    const sub = r.S?.freeHit ? 'Free hit next'
      : r.act?.err !== undefined && res.how !== 'left' ? timing(r.act.err) : '';
    setCallBanner({ big, sub });
    const mine = r.shown = Math.random();
    clearTimeout(r.callTimer);
    r.callTimer = setTimeout(() => {
      if (r.shown !== mine) return;
      setCallBanner(null);
      r.act = null;
      if (r.S && r.S.phase !== 'over' && r.S.phase !== 'bowler') placeField();
      bumpAct();
    }, 1900);
  }, [bumpAct, placeField]);

  const enterMatch = useCallback(match => {
    const r = refs.current;
    r.link?.close();
    r.link = null;
    r.early = [];
    r.act = null;
    r.me = match;
    r.S = null;
    clearTimeout(r.callTimer);
    setCallBanner(null);
    setMe(match);
    setS(null);
    setWho([0, false, false]);
    setReady(false);
    setCopied(false);
    setError('');
    bumpAct();

    let old = 0, seen = 0;
    const save = () => saveMatch(match);
    save();

    const resume = () => {
      const h = helpers();
      if (r.S.phase !== 'teams' && r.S.phase !== 'toss' && r.S.phase !== 'over' && h.inn().bowlers.length) placeField();
      if (r.S.phase === 'runup' && !h.batting()) bowlIt(null);
      if (r.S.phase === 'ball') {
        r.act = { t0: now() - C.RELEASE, d: r.S.ball, calls: [], mine: h.batting() };
        if (MODES.includes(r.S.ball.mode)) { r.mode = r.S.ball.mode; setMode(r.S.ball.mode); }
        r.act.field = h.fieldNow();
        bumpAct();
      }
      if (r.S.phase === 'live' && h.batting()) {
        sendMsg({ k: 'done', r: C.verdict(r.S.ball, h.batter(h.inn().striker), r.S.out, [], r.S.freeHit) });
      }
    };

    const take = (m, isOld) => {
      if (m.k === 'team' && !Object.hasOwn(r.data.teams, m.team)) return;
      if (m.k === 'bowler') {
        const h = helpers();
        if (!(r.S.teams[0] && h.bowlersOf(1 - r.S.bat).includes(m.id))) return;
      }
      const was = r.S;
      const nextS = C.next(r.S, m);
      r.S = nextS;
      setS(nextS);
      const h = helpers();
      if (m.k === 'field' && MODES.includes(m.mode) && m.by !== nextS.bat && nextS.phase === 'ready') {
        r.mode = m.mode;
        setMode(m.mode);
        if (!isOld) placeField();
        return;
      }
      if (m.k === 'run' && r.act?.out && m.by === nextS.bat && !h.batting()) {
        r.act.calls.push(m.t);
      }
      if (nextS === was || isOld) return;
      if (m.k === 'runup') { r.act = { t0: now(), calls: [], mine: h.batting() }; bumpAct(); }
      if (m.k === 'ball') {
        r.act ??= { t0: now() - C.RELEASE, calls: [], mine: h.batting() };
        r.act.d = m.d;
        if (MODES.includes(m.d.mode)) { r.mode = m.d.mode; setMode(m.d.mode); }
        r.act.field = h.fieldNow();
        bumpAct();
      }
      if (m.k === 'hit' && r.act && !r.act.out) { r.act.out = m.out; r.act.angle = m.angle; bumpAct(); }
      if (m.k === 'done') finishBall(m.r);
      else if (m.k === 'bowler') { r.act = null; placeField(); bumpAct(); }
    };

    const on = {
      start(seed, n) {
        r.S = C.fresh(seed);
        setS(r.S);
        old = n;
        sendMsg({ k: 'name', name: r.name });
      },
      say(m) {
        seen++;
        take(m, seen <= old);
        if (seen === old) resume();
      },
      who(w) { setWho(w); },
      ready() { setReady(true); },
      fail(text) {
        clearMatch();
        r.me = r.S = r.act = r.link = null;
        setMe(null);
        setS(null);
        setError(text);
        bumpAct();
      },
    };
    if (match.solo) {
      r.link = playComputer(match, on, save, () => {
        const h = helpers();
        const live = h.inn().bowlers.length > 0;
        return {
          teams: Object.keys(r.data.teams),
          batter: r.S.teams[1] && h.batter(h.inn().striker),
          bowler: live && h.bowlerNow(),
          field: live && (r.act?.field ?? h.fieldNow()),
          bowlers: r.S.teams[1] ? h.bowlersOf(1) : [],
        };
      });
    } else r.link = connect(match, on, save);
    r.early.splice(0).forEach(sendMsg);
  }, [bowlIt, bumpAct, finishBall, helpers, placeField, sendMsg]);

  // Mount Three.js ground controller and load data.json once
  useEffect(() => {
    let alive = true;
    const r = refs.current;
    document.body.dataset.team = 'mi';

    try {
      r.controller = createGameController(canvasRef.current, {
        getCueEl: () => cueRef.current,
        getMeterEl: () => meterBarRef.current,
        getState: () => {
          if (!r.S || !r.data) return { S: r.S, act: r.act, aim: r.aim, batting: () => false };
          const h = helpers();
          return { S: r.S, act: r.act, aim: r.aim, ...h };
        },
        onAutoBowl: () => bowlIt(null),
        onAutoLeave: () => swing(true),
        onBallDone: act => {
          const h = helpers();
          sendMsg({ k: 'done', r: C.verdict(act.d, h.batter(h.inn().striker), act.out, act.calls, r.S.freeHit) });
        },
      });
    } catch {
      setWebglError(true);
      setError('This browser cannot show 3D graphics, which the match needs. Try another browser.');
    }

    fetch('data.json')
      .then(res => res.json())
      .then(loaded => {
        if (!alive) return;
        r.data = loaded;
        setData(loaded);
        let saved = loadMatch();
        const invited = new URLSearchParams(location.search).get('room');
        const code = invited && /^[A-Za-z]{6}$/.test(invited) ? invited.toUpperCase() : '';
        if (code && saved && saved.room !== code && saved.seat === 0 && !saved.guest) {
          clearMatch();
          saved = null;
        }
        if (saved && r.controller) enterMatch(saved);
      })
      .catch(() => { if (alive) setError('Could not load team data. Please refresh.'); });

    return () => {
      alive = false;
      clearTimeout(r.callTimer);
      r.link?.close();
      r.link = null;
      r.controller?.dispose();
      r.controller = null;
    };
  }, [bowlIt, enterMatch, helpers, sendMsg, swing]);

  useEffect(() => {
    if (S && me) document.body.dataset.team = S.teams[me.seat] ?? 'mi';
  }, [S, me]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyUp = e => refs.current.held.delete(e.key);
    const onBlur = () => refs.current.held.clear();
    const onKeyDown = e => {
      const r = refs.current;
      if (!r.S || !r.me || !r.data || e.ctrlKey || e.metaKey || e.altKey) return;
      const stepNow = who[0] < 2 ? 'invite' : { teams: 'squads', toss: 'toss', bowler: 'attack', over: 'finish' }[r.S.phase];
      const holdNow = r.act && (r.S.phase === 'bowler' || r.S.phase === 'over');
      if (stepNow && !holdNow) return;
      const h = helpers();
      const arrow = e.key.startsWith('Arrow'), k = e.key.toLowerCase();
      if (h.batting()) {
        if (arrow) {
          r.held.add(e.key);
          const x = r.held.has('ArrowRight') - r.held.has('ArrowLeft');
          const y = r.held.has('ArrowUp') - r.held.has('ArrowDown');
          if ((x || y) && !r.act?.out) {
            const next = { type: r.shot.type === 'block' ? 'ground' : r.shot.type, angle: Math.atan2(-x * h.rightSide(), y) * 180 / Math.PI };
            r.shot = next;
            setShot(next);
          }
        } else if (e.repeat) {
          if (k === ' ') e.preventDefault();
          return;
        } else if (k === ' ') swing();
        else if (k === 'r') callRun();
        else if (k === 'l' && !r.act?.out) {
          const next = { ...r.shot, type: r.shot.type === 'loft' ? 'ground' : 'loft' };
          r.shot = next;
          setShot(next);
        } else if (k === 'b' && !r.act?.out) {
          const next = { type: 'block', angle: 0 };
          r.shot = next;
          setShot(next);
        } else return;
      } else if (arrow && r.S.phase === 'ready') {
        const next = {
          x: Math.max(C.AIM.x[0], Math.min(C.AIM.x[1], r.aim.x + 0.1 * ((e.key === 'ArrowRight') - (e.key === 'ArrowLeft')))),
          z: Math.max(C.AIM.z[0], Math.min(C.AIM.z[1], r.aim.z + 0.5 * ((e.key === 'ArrowDown') - (e.key === 'ArrowUp')))),
        };
        r.aim = next;
        setAim(next);
      } else if (k === ' ') {
        if (!e.repeat) pressBowl();
      } else if (/^[1-4]$/.test(k) && r.S.phase === 'ready') {
        const all = Object.keys(C.BALLS[h.bowlerNow().kind]);
        if (all[k - 1]) { r.kind = all[k - 1]; setKind(all[k - 1]); }
      } else return;
      e.preventDefault();
    };
    addEventListener('keyup', onKeyUp);
    addEventListener('blur', onBlur);
    addEventListener('keydown', onKeyDown);
    return () => {
      removeEventListener('keyup', onKeyUp);
      removeEventListener('blur', onBlur);
      removeEventListener('keydown', onKeyDown);
    };
  }, [callRun, helpers, pressBowl, swing, who]);

  const act = refs.current.act;
  const h = data && S ? helpers() : null;
  const batting = h ? h.batting() : false;
  const inn = h ? h.inn() : null;
  const step = !me ? 'start' : !S ? 'joining' : who[0] < 2 ? 'invite' : { teams: 'squads', toss: 'toss', bowler: 'attack', over: 'finish' }[S.phase];
  const hold = act && (S?.phase === 'bowler' || S?.phase === 'over');
  const playing = Boolean(S && data && !['teams', 'toss'].includes(S.phase) && who[0] === 2);
  const gone = Boolean(S && me && who[0] === 2 && !who[2 - me.seat]);
  const invitation = me ? `${location.origin}${location.pathname}?room=${me.room}` : '';

  const leave = () => {
    if (playing && S.phase !== 'over' && !confirm('Leave this match? It cannot be resumed.')) return;
    refs.current.link?.close();
    clearMatch();
    location.href = location.pathname;
  };

  const shareInvite = async () => {
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: 'Two-over match', url: invitation });
      } else {
        await navigator.clipboard.writeText(invitation);
        setCopied(true);
      }
    } catch { /* user dismissed or can copy manually */ }
  };

  const setAimAt = (x, z) => {
    const next = {
      x: Math.max(C.AIM.x[0], Math.min(C.AIM.x[1], x)),
      z: Math.max(C.AIM.z[0], Math.min(C.AIM.z[1], z)),
    };
    refs.current.aim = next;
    setAim(next);
  };

  const setShotAt = (x, y) => {
    if (!h) return;
    const s = h.rightSide();
    const dx = -x * s, dz = 8.75 - y;
    const far = Math.hypot(x, Math.max(0, Math.abs(y) - 10.06)) > 27.43;
    const next = Math.hypot(dx, dz) < 7 ? { type: 'block', angle: 0 } : { type: far ? 'loft' : 'ground', angle: Math.atan2(dx, dz) * 180 / Math.PI };
    refs.current.shot = next;
    setShot(next);
  };

  const exits = (
    <>
      <button type="button" onClick={leave}>Exit match</button>
      <a href="./">Home</a>
    </>
  );

  // Derived scoreboard values
  let board = null;
  if (playing && inn && h) {
    const left = C.OVERS * 6 - inn.balls;
    const target = S.innings ? S.score[1 - S.bat].runs + 1 : 0;
    let from = inn.log.length;
    const full = Math.max(0, Math.ceil(inn.balls / 6) - 1) * 6;
    for (let i = inn.log.length - 1, legal = inn.balls; i >= 0; i--) {
      if (!inn.log[i].x) legal--;
      if (legal < full) break;
      from = i;
    }
    const pairLabel = k => {
      const p = h.batter(k), c = inn.cards[k];
      if (!p) return ['', ''];
      return [`${p.name.split(' ').at(-1)} ${c?.runs ?? 0} (${c?.balls ?? 0})${k === inn.striker ? '*' : ''}`, p.hand === 'L' ? 'LHB' : 'RHB'];
    };
    const bowlerLabel = inn.bowlers.length
      ? [`v ${h.bowlerNow().name.split(' ').at(-1)}`, /left/i.test(h.bowlerNow().style) ? 'left-arm' : 'right-arm']
      : ['', ''];
    board = {
      team: h.club(S.bat).name,
      runs: `${inn.runs}/${inn.wickets}`,
      overs: `${C.overText(inn.balls)} of ${C.OVERS} overs`,
      need: S.phase === 'over' ? 'Match over' : target ? `Need ${Math.max(0, target - inn.runs)} off ${left}${S.freeHit ? '. Free hit' : ''}` : S.freeHit ? 'Free hit' : `${S.names[S.bat]} batting`,
      balls: inn.log.slice(from),
      pair: [pairLabel(inn.striker), pairLabel(inn.partner), bowlerLabel],
    };
  }

  // Derived bowling SVG data
  const showBowling = Boolean(playing && !batting && ['ready', 'runup'].includes(S.phase) && (!act || S.phase === 'runup') && inn?.bowlers.length);
  const showBatting = Boolean(playing && batting && ['ready', 'runup', 'ball', 'live'].includes(S.phase) && inn?.bowlers.length);

  let bowlingSvg = null;
  if (showBowling && h) {
    const bNow = h.bowlerNow();
    const balls = C.BALLS[bNow.kind];
    const activeKind = balls[kind] ? kind : Object.keys(balls)[0];
    const f = C.flight({ ...balls[activeKind], ...aim, arm: /left/i.test(bNow.style) ? 1 : -1 });
    const line = Array.from({ length: 21 }, (_, i) => f.at((f.stumps * i) / 20))
      .map(p => `${p[0].toFixed(2)} ${p[2].toFixed(2)}`)
      .join('L');
    bowlingSvg = { balls, activeKind, line, s: h.rightSide(), busy: S.phase !== 'ready' };
  }

  let battingSvg = null;
  if (showBatting && h) {
    const at = act?.field ?? h.fieldNow();
    const a = (shot.angle * Math.PI) / 180;
    const s = h.rightSide();
    const dist = shot.type === 'block' ? 5 : shot.type === 'loft' ? 58 : 24;
    const tx = -Math.sin(a) * dist * s;
    const ty = 8.75 - Math.cos(a) * dist;
    const aimed = act?.out ? (act.out.path.length ? 'Run?' : '') : `${{ ground: 'Along the ground', loft: 'In the air', block: 'Block' }[shot.type]}. Hit when the rings meet.`;
    battingSvg = { at, tx, ty, aimed };
  }

  const readyToStart = Boolean(data && !webglError);
  void actTick;

  return (
    <>
      <canvas
        id="ground"
        ref={canvasRef}
        aria-hidden="true"
        onPointerDown={e => { e.preventDefault(); if (S) swing(); }}
      />

      {board && (
        <header id="board">
          <div className="total">
            <b id="team">{board.team}</b>
            <strong id="runs">{board.runs}</strong>
            <span id="overs">{board.overs}</span>
          </div>
          <p id="need">{board.need}</p>
          <ol id="balls" aria-label="This over">
            {board.balls.map((b, i) => (
              <li key={i} className={b.w ? 'out' : b.r >= 4 ? 'big' : ''}>{mark(b)}</li>
            ))}
          </ol>
          <p id="pair">
            {board.pair.map(([a, b], i) => (
              <span key={i} className={i === 2 ? 'v' : undefined}>
                {a}{' '}
                <small>
                  {b === 'LHB' ? <abbr title="Left-hand bat">LHB</abbr>
                    : b === 'RHB' ? <abbr title="Right-hand bat">RHB</abbr> : b}
                </small>
              </span>
            ))}
          </p>
        </header>
      )}

      {playing && (!step || hold) && <div id="exits">{exits}</div>}

      {gone && (
        <p id="away" role="status">
          {S.names[1 - me.seat]} has lost the connection. The match waits for them.
        </p>
      )}

      <div id="cue" ref={cueRef} aria-hidden="true" hidden><i /></div>

      <p id="call" role="status" aria-live="polite">
        {callBanner && (
          <>
            {callBanner.big}
            {callBanner.sub && <small>{callBanner.sub}</small>}
          </>
        )}
      </p>

      {step && !hold && (
        <main id="card" className="sheet">
          {step === 'start' && (
            <section id="start">
              <h1>Two-over match</h1>
              <p>One bowls, one bats, then you swap. Two overs and three wickets each. Play the computer now, or a friend live, wherever they are.</p>
              <label htmlFor="name">Your name</label>
              <input
                id="name"
                maxLength={18}
                autoComplete="nickname"
                value={name}
                onChange={e => { setName(e.target.value); saveName(e.target.value); }}
              />
              <button
                id="solo"
                className="main"
                type="button"
                disabled={!readyToStart}
                onClick={() => enterMatch(soloMatch())}
              >
                {data ? 'Play the computer' : 'Loading'}
              </button>
              <button
                id="create"
                type="button"
                disabled={!readyToStart}
                onClick={() => enterMatch(newMatch())}
              >
                Play a friend
              </button>
              <form
                id="join"
                onSubmit={e => {
                  e.preventDefault();
                  enterMatch(joinMatch(codeInput.toUpperCase()));
                }}
              >
                <label htmlFor="code">Or enter your friend&apos;s code</label>
                <div className="row">
                  <input
                    id="code"
                    maxLength={6}
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    required
                    pattern="[A-Za-z]{6}"
                    title="Six letters"
                    value={codeInput}
                    onChange={e => setCodeInput(e.target.value)}
                  />
                  <button disabled={!readyToStart} type="submit">Join</button>
                </div>
              </form>
              <p id="error" role="alert">{error}</p>
              <p><a href="./">Back to the IPL AI Analyst</a></p>
              <p className="note">Against a friend, moves travel, encrypted, through two free public relay services: HiveMQ and EMQX.</p>
              <details>
                <summary>How to play</summary>
                <p><b>Bowling.</b> Pick a ball, tap the pitch where it should land, then press Bowl. Press Release when the bar reaches the bright mark. The closer you are, the straighter it goes. Too late is a no-ball.</p>
                <p><b>Batting.</b> The round map shows the field. Tap it to choose where to hit. Then press Hit, or tap the ground, when the closing ring meets the inner one. Inside the dashed circle is along the ground, outside is in the air, and next to the batter is a block.</p>
                <p><b>Running.</b> Press Run once for each run. If the throw arrives first, you are run out.</p>
                <p><b>Keys.</b> Bowling: arrows move the target, 1 to 4 pick the ball, Space bowls and releases. Batting: arrows aim, L switches between ground and air, B blocks, Space swings, R runs.</p>
              </details>
            </section>
          )}

          {step === 'joining' && (
            <section id="joining">
              <h2>Joining the match</h2>
              <p role="status">Looking for match <b>{me.room}</b>. Your friend needs the match page open on their screen, so ask them to go back to it.</p>
              <button id="cancel" type="button" onClick={leave}>Cancel</button>
            </section>
          )}

          {step === 'invite' && (
            <section id="invite">
              <h2>Ask your friend to join</h2>
              <p>Send them this link. They can be anywhere with internet.</p>
              <p id="link">{invitation}</p>
              <button id="share" className="main" type="button" disabled={!ready} onClick={shareInvite}>
                {copied ? 'Link copied' : 'Send link'}
              </button>
              <p>Match code <b id="room">{me.room}</b></p>
              <p id="waiting" className="note" role="status">
                {ready ? 'Waiting for them to join. Keep this page open.' : 'Getting the match ready.'}
              </p>
              <button id="leave" type="button" onClick={leave}>Cancel</button>
            </section>
          )}

          {step === 'squads' && data && S && (
            <section id="squads">
              <h2>Pick your team</h2>
              <p id="picked" role="status">
                {S.teams[1 - me.seat]
                  ? `${S.names[1 - me.seat]} picked ${data.teams[S.teams[1 - me.seat]].name}.`
                  : S.teams[me.seat] ? `Waiting for ${S.names[1 - me.seat]} to pick.` : ''}
              </p>
              <div id="sides">
                {Object.entries(data.teams).map(([k, t]) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={k === S.teams[me.seat]}
                    disabled={k === S.teams[1 - me.seat]}
                    onClick={() => sendMsg({ k: 'team', team: k })}
                  >
                    <i style={{ background: KIT[k].shirt }} />
                    {t.name}
                  </button>
                ))}
              </div>
            </section>
          )}

          {step === 'toss' && S && (
            <section id="toss">
              <h2 id="tosshead">
                {S.tossWon === me.seat ? 'You won the toss' : `${S.names[S.tossWon]} won the toss and is choosing`}
              </h2>
              {S.tossWon === me.seat && (
                <div className="row" id="choose">
                  <button className="main" type="button" onClick={() => sendMsg({ k: 'choose', bat: true })}>Bat first</button>
                  <button className="main" type="button" onClick={() => sendMsg({ k: 'choose', bat: false })}>Bowl first</button>
                </div>
              )}
            </section>
          )}

          {step === 'attack' && h && inn && (
            <section id="attack">
              <h2 id="attackhead">
                {batting ? `${S.names[1 - S.bat]} is choosing a bowler` : 'Who bowls this over?'}
              </h2>
              <p id="attacknote">
                {S.innings && !inn.balls
                  ? `Innings break. ${h.club(S.bat).name} need ${S.score[1 - S.bat].runs + 1} to win.`
                  : inn.bowlers.at(-1)
                    ? 'The same bowler cannot bowl twice in a row.'
                    : `${h.club(S.bat).name} are batting.`}
              </p>
              {!batting && (
                <div id="bowlers">
                  {h.bowlersOf(1 - S.bat)
                    .filter(p => p !== inn.bowlers.at(-1))
                    .map(p => {
                      const pl = h.club(1 - S.bat).players[p];
                      return (
                        <button key={p} type="button" onClick={() => sendMsg({ k: 'bowler', id: p })}>
                          {pl.name}
                          <small>{pl.style}</small>
                        </button>
                      );
                    })}
                </div>
              )}
              <div id="crease">
                {[inn.striker, inn.partner].map(h.batter).filter(Boolean).map(p => (
                  <div key={p.name}>
                    <h3>{p.name}</h3>
                    <Pie split={p.world?.split} faced={p.world?.faced} />
                  </div>
                ))}
              </div>
            </section>
          )}

          {step === 'finish' && h && S?.result && (
            <section id="finish">
              <h2 id="winner">
                {S.result.winner === null
                  ? S.result.text
                  : `${S.result.winner === me.seat ? 'You win' : `${S.names[S.result.winner]} wins`} ${S.result.text}`}
              </h2>
              <div id="cards">
                {[1 - S.bat, S.bat].map(i => {
                  const s = S.score[i];
                  return (
                    <table key={i}>
                      <caption>
                        {h.club(i).name} {s.runs}/{s.wickets} <small>({C.overText(s.balls)})</small>
                      </caption>
                      <tbody>
                        {Object.entries(s.cards).map(([k, c]) => (
                          <tr key={k}>
                            <td>
                              {h.club(i).players[h.order(i)[k]].name} <small>{c.out ?? 'not out'}</small>
                            </td>
                            <td>{c.runs} ({c.balls})</td>
                          </tr>
                        ))}
                        <tr>
                          <td>Extras</td>
                          <td>{s.extras}</td>
                        </tr>
                      </tbody>
                    </table>
                  );
                })}
              </div>
              <button id="again" className="main" type="button" onClick={() => sendMsg({ k: 'again' })}>
                Play again
              </button>
            </section>
          )}

          {['squads', 'toss', 'attack', 'finish'].includes(step) && <div className="exits">{exits}</div>}
        </main>
      )}

      {showBowling && bowlingSvg && (
        <section id="bowling" className="panel" aria-label="Bowling">
          <svg
            id="pitch"
            ref={pitchRef}
            viewBox="-1.5 -11 3 13.5"
            role="img"
            aria-label="Where the ball should land. Use the arrow keys to move the target."
            tabIndex={0}
            onPointerDown={e => { if (S.phase === 'ready') setAimAt(...svgPoint(pitchRef.current, e)); }}
            onPointerMove={e => { if (S.phase === 'ready' && e.buttons) setAimAt(...svgPoint(pitchRef.current, e)); }}
          >
            <rect x="-1.5" y="-11" width="3" height="13.5" fill="#c3a878" />
            <path d="M-1.32-8.84H1.32M-1.32-10.06H1.32" stroke="#fff" strokeWidth=".06" />
            <path d="M-.11-10.06V-10.5M0-10.06V-10.5M.11-10.06V-10.5" stroke="#5a3b1c" strokeWidth=".06" />
            <path d={`M${bowlingSvg.line}`} fill="none" stroke="#a3180f" strokeWidth=".07" strokeDasharray=".25 .2" />
            <ellipse cx={0.42 * bowlingSvg.s} cy="-8.9" rx=".2" ry=".34" fill={KIT[S.teams[S.bat]].shirt} />
            <g fill="none" stroke="#a3180f" strokeWidth=".09">
              <circle cx={aim.x} cy={aim.z} r=".3" />
              <path d={`M${aim.x - 0.5} ${aim.z}h1M${aim.x} ${aim.z - 0.5}v1`} />
            </g>
          </svg>
          <div className="ctl">
            <div id="kinds" className="opts" role="group" aria-label="Ball">
              {Object.entries(bowlingSvg.balls).map(([k, b]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={k === bowlingSvg.activeKind}
                  disabled={bowlingSvg.busy}
                  onClick={() => { refs.current.kind = k; setKind(k); }}
                >
                  {b.name}
                </button>
              ))}
            </div>
            <div id="modes" className="opts" role="group" aria-label="Field">
              {MODES.map(k => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={k === mode}
                  disabled={bowlingSvg.busy}
                  onClick={() => { if (S.phase === 'ready') sendMsg({ k: 'field', mode: k }); }}
                >
                  {SHORT[k]}
                </button>
              ))}
            </div>
            <div id="meter" aria-hidden="true">
              <i ref={meterBarRef} />
              <b style={{ left: `${zone(C.CUE - 0.05)}%`, width: `${zone(C.CUE + 0.05) - zone(C.CUE - 0.05)}%` }} />
            </div>
            <button
              id="bowl"
              className="main"
              type="button"
              onPointerDown={e => { e.preventDefault(); pressBowl(); }}
              onClick={e => { if (!e.detail) pressBowl(); }}
            >
              {bowlingSvg.busy ? 'Release' : 'Bowl'}
            </button>
          </div>
        </section>
      )}

      {showBatting && battingSvg && (
        <section id="batting" className="panel" aria-label="Batting">
          <div className="ctl">
            {battingSvg.aimed && <p id="aimed">{battingSvg.aimed}</p>}
            {!act?.out && (
              <button
                id="hit"
                className="main"
                type="button"
                onPointerDown={e => { e.preventDefault(); swing(); }}
                onClick={e => { if (!e.detail) swing(); }}
              >
                Hit
              </button>
            )}
            {Boolean(act?.out?.path.length && S.phase !== 'ready') && (
              <button
                id="run"
                className="main"
                type="button"
                onPointerDown={e => { e.preventDefault(); callRun(); }}
                onClick={e => { if (!e.detail) callRun(); }}
              >
                Run
              </button>
            )}
          </div>
          <svg
            id="map"
            ref={mapRef}
            viewBox="-70 -70 140 140"
            role="img"
            aria-label="Where to hit. Use the arrow keys to aim and Space to swing."
            tabIndex={0}
            onPointerDown={e => { e.preventDefault(); if (!act?.out) setShotAt(...svgPoint(mapRef.current, e)); }}
            onPointerMove={e => { e.preventDefault(); if (!act?.out && e.buttons) setShotAt(...svgPoint(mapRef.current, e)); }}
          >
            <circle r="69" fill="#1f5a26" />
            <circle r="66" fill="#2f7a34" stroke="#fff" strokeWidth=".8" />
            <path d="M-27.43-10.06A27.43 27.43 0 0 1 27.43-10.06V10.06A27.43 27.43 0 0 1-27.43 10.06Z" fill="rgb(255 255 255/.07)" stroke="#fff" strokeWidth=".6" strokeDasharray="2.5 2.5" />
            <path d="M-1.5-11h3v22h-3z" fill="#c3a878" />
            {battingSvg.at.map(([x, z], i) => (
              <circle key={i} cx={-x} cy={-z} r="2.6" fill="#fff" stroke="#12240f" strokeWidth=".8" />
            ))}
            <circle cx="0" cy="8.75" r="7" fill="none" stroke="#ffd23f" strokeWidth=".6" />
            <path d={`M0 8.75L${battingSvg.tx.toFixed(1)} ${battingSvg.ty.toFixed(1)}`} stroke="#ffd23f" strokeWidth="2" strokeDasharray={shot.type === 'loft' ? '4 3' : 'none'} />
            <circle cx={battingSvg.tx.toFixed(1)} cy={battingSvg.ty.toFixed(1)} r="3" fill="#ffd23f" />
          </svg>
        </section>
      )}
    </>
  );
}
