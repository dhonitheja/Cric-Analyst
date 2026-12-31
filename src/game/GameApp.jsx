import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { KIT } from '../engine/ground.js';
import { MODES } from '../engine/fields.js';
import * as C from '../engine/sim.js';
import { CHEERS, connect, joinMatch, newMatch, watchMatch } from '../engine/link.js';
import { cloudOn, connectCloud } from '../engine/cloud.js';
import { LEVELS, playComputer, soloMatch } from '../engine/bot.js';
import { batterAt, bowlerNow, bowlersOf, createJudge, fieldAt, orderOf } from '../engine/judge.js';
import { identity } from '../engine/clubLink.js';
import { createGameController } from '../engine/gameController.js';
import { Pie } from '../shared/Pie.jsx';
import { Chrome } from '../shared/Chrome.jsx';
import { addMatch, getMe, setMe as setPlayer, useMe } from '../shared/me.js';
import { badges, cards, rivalId, rivalries } from '../shared/record.js';
import { endOf, eventOf, line, slogan } from '../shared/lines.js';
import { CoinToss, Grounds, Levels, Lobby, Modes } from './Setup.jsx';
import { Finish } from './Finish.jsx';
import { PAUSED } from '../shared/paused.js';
import { SAFER, TIMEOUT } from '../shared/Timeout.jsx';
import { bands, grade, pressedAt } from './release.js';
import { clearMatch, loadMatch, saveMatch, setAside } from './slot.js';

const now = () => performance.now() / 1000;
const SHORT = { attack: 'Attack', standard: 'Balanced', defend: 'Defend' };
const WORDS = { 0: 'No run', 1: 'One run', 2: 'Two runs', 3: 'Three runs', 4: 'Four', 5: 'Five runs', 6: 'Six' };
const timing = e => (Math.abs(e) < 0.045 ? 'Timed perfectly' : `${Math.round(Math.abs(e) * 1000)} ms ${e < 0 ? 'early' : 'late'}`);
const struckAt = e => pressedAt(e.timeStamp, now()), releasedAt = e => pressedAt(e.timeStamp, now(), 5);   // a slow phone may take seconds to hand over a tap
/** How kindly this match treats the player's release. Only the computer's easier levels bend the standard rule. */
const easeOf = match => (match?.solo ? LEVELS[match.level] ?? LEVELS.medium : undefined);
const mark = b => (b.w ? 'W' : b.x === 'wide' ? (b.r ? `${b.r + 1}wd` : 'wd') : b.x ? (b.r ? `${b.r + 1}nb` : 'nb') : b.r || '0');

/* What a match link says travels after the #, which browsers never send to a web server. Links shared earlier had it after the ?: they still open, and are rewritten here. */
if (/[?&](room|host|watch)=/.test(location.search)) history.replaceState(history.state, '', `${location.pathname}#${location.search.slice(1)}`);
addEventListener('hashchange', () => { if (/(room|host|watch)=/.test(location.hash)) location.reload(); });
const query = new URLSearchParams(`${location.hash.includes('=') ? location.hash.slice(1) : ''}&${location.search.slice(1)}`), code = k => (/^[A-Za-z]{6}$/.test(query.get(k) ?? '') ? query.get(k).toUpperCase() : '');
/** An invitation to a friend's match. While those are paused it opens nothing. */
const CALLED = code('room') || code('host') || code('watch'), INVITED = !PAUSED && code('room');
/** A match played for a club says so, so its result can be told there. */
const tag = m => (PAUSED ? m : { ...m, ...(code('club') && { club: code('club') }), ...(/^[\w:-]{1,60}$/.test(query.get('fixture') ?? '') && { fixture: query.get('fixture') }) });
/** Classic gully cricket is offered where an old link asks for it; Gully Days has its own place. */
const GAMES = Object.keys(C.GAMES).filter(k => k !== 'gully' || query.get('mode') === 'gully');
const startRules = C.tidyRules({ mode: query.get('mode') ?? 'quick', nets: query.get('nets') ?? '' });

function svgPoint(svg, e) {
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  return [p.x, p.y];
}

export function GameApp() {
  const canvasRef = useRef(null);
  const cueRef = useRef(null);
  const meterBarRef = useRef(null);
  const pitchRef = useRef(null);
  const bowlRef = useRef(null);
  /** On a phone the exit buttons sit right below the scoreboard, whose height follows the names on it. */
  const boardRef = useCallback(el => { if (!el) return; const o = new ResizeObserver(() => document.body.style.setProperty('--board', `${el.offsetTop + el.offsetHeight}px`)); o.observe(el); return () => o.disconnect(); }, []);
  const mapRef = useRef(null);

  const [data, setData] = useState(null);
  const player = useMe(), { name } = player;
  const [codeInput, setCodeInput] = useState(() => (query.get('room') ?? '').slice(0, 6).toUpperCase());
  const [rules, setRules] = useState(startRules);
  const [level, setLevel] = useState(Object.hasOwn(LEVELS, query.get('level') ?? '') ? query.get('level') : 'medium');
  const [said, setSaid] = useState(null);               // the commentator's last line
  const [cheers, setCheers] = useState([]);
  const [end, setEnd] = useState({ card: null, earned: [] });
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
    judge: null,
    log: [],
    used: [],
    stopKeys: false,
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
    const bowling = () => st && m && st.bat === 1 - m.seat;              // someone watching does neither
    const club = i => d.teams[st.teams[i]];
    const inn = () => st.score[st.bat];
    const order = i => orderOf(d, st.teams[i]);
    const batter = k => batterAt(d, st, k);
    const rightSide = () => (batter(inn().striker)?.hand === 'L' ? -1 : 1);
    const fieldNow = () => fieldAt(d, st, r.mode);
    return { batting, bowling, club, inn, order, bowlersOf: i => bowlersOf(d, st.teams[i]), batter, bowlerNow: () => bowlerNow(d, st), rightSide, fieldNow };
  }, []);

  const sendMsg = useCallback(m => {
    if (refs.current.link) refs.current.link.send(m);
    else refs.current.early.push(m);
  }, []);

  /** Says something about what just happened, in the voice the player picked. */
  const comment = useCallback((event, S, extra) => {
    const r = refs.current, l = line(event, getMe(), { me: S.names[S.bat], them: S.names[1 - S.bat], ...extra }, r.used);
    if (!l) return;
    r.used = [...r.used, l.raw].slice(-8);
    setSaid({ text: l.text, id: Math.random() });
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
    const h = helpers();
    if (!h.bowling()) return;
    if (r.act) { if (r.act.sent) return; r.act.sent = true; r.act.tap = tap; }
    const b = h.bowlerNow();
    const balls = C.BALLS[b.kind];
    const pickedKind = r.kind in balls ? r.kind : Object.keys(balls)[0];
    sendMsg({ k: 'ball', pick: { ball: pickedKind, x: r.aim.x, z: r.aim.z, tap, mode: r.mode } });
  }, [helpers, sendMsg]);

  const swing = useCallback((leave, at = now()) => {
    const r = refs.current;
    const h = helpers();
    if (!h.batting() || !r.act?.d || r.act.out || (!leave && !r.act.rel)) return;
    const f = r.act.f ??= C.flight(r.act.d);
    const contact = r.act.rel + f.bat / C.slow(r.act.d);
    const err = leave ? undefined : at - (contact - C.SWING);
    if (err < -0.5) return;
    // Only the shot is sent. The judge works out the same result; this one is for this screen, so there is no wait for the network.
    const shot = leave ? null : { ...r.shot, err }, out = C.play(r.act.d, h.batter(h.inn().striker), shot, r.act.field, r.S.rules.house);
    Object.assign(r.act, { out, err, angle: leave ? undefined : r.shot.angle, pressed: now() });
    sendMsg({ k: 'hit', shot });
    bumpAct();
  }, [bumpAct, helpers, sendMsg]);

  const callRun = useCallback(() => {
    const r = refs.current;
    const h = helpers();
    if (!h.batting() || !r.act?.out?.path.length || r.act.done) return;
    const f = r.act.f ??= C.flight(r.act.d);
    const contact = r.act.rel + f.bat / C.slow(r.act.d);
    const t = now() - contact;
    const made = C.running({ ...r.act.out, end: t, boundary: false, wicket: false }, r.act.calls);
    if (t < 0 || t > r.act.out.end || r.act.calls.length > made.runs + 1) return;
    r.act.calls.push(t);
    sendMsg({ k: 'run', t });
  }, [helpers, sendMsg]);

  const pressBowl = useCallback((at = now()) => {
    const r = refs.current;
    if (!r.S || !r.me) return;
    const h = helpers();
    if (!h.bowling()) return;
    if (r.S.phase === 'ready' && !getMe().bowled) { setPlayer({ bowled: true }); return; }   // the first press only closes the lesson that covers the controls
    if (r.S.phase === 'ready' && !r.act && now() - r.asked > 0.6) {
      r.asked = now();
      sendMsg({ k: 'runup' });
    } else if (r.S.phase === 'runup' && r.act && at - r.act.t0 > 0.5) {
      bowlIt(at - r.act.t0 - C.CUE);
    }
  }, [bowlIt, helpers, sendMsg]);

  const finishBall = useCallback(res => {
    const r = refs.current;
    const big = res.fine ? `That was a window. Lose ${res.fine}` : res.wicket ? `Out, ${res.wicket}`
      : res.extra === 'wide' ? 'Wide'
        : res.extra ? (res.runs ? `No-ball and ${res.runs}` : 'No-ball')
          : res.boundary ? WORDS[res.runs]
            : res.dropped ? `Dropped. ${WORDS[res.runs]}`
              : WORDS[res.runs];
    const sub = [
      r.S?.freeHit && 'Free hit next',
      res.track,
      r.act?.err !== undefined && res.how !== 'left' && timing(r.act.err),
      r.act?.d && `${C.kph(r.act.d)} km/h`,
    ].filter(Boolean).join(res.track ? ' ' : ', ');
    setCallBanner({ big, sub, kind: res.wicket ? 'out' : res.runs === 6 ? 'six' : res.runs === 4 && res.boundary ? 'four' : '' });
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
    if (PAUSED && !match.solo) return;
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
    setSaid(null);
    setEnd({ card: null, earned: [] });
    r.log = [];
    bumpAct();

    let old = 0, seen = 0;
    const save = () => saveMatch(match);
    save();

    const resume = () => {
      const h = helpers();
      if (r.S.phase !== 'teams' && r.S.phase !== 'toss' && r.S.phase !== 'over' && h.inn().bowlers.length) placeField();
      if (r.S.phase === 'runup' && h.bowling()) bowlIt(null);
      if (r.S.phase === 'ball') {
        r.act = { t0: now() - C.RELEASE, d: r.S.ball, calls: [], mine: h.batting() };
        if (MODES.includes(r.S.ball.mode)) { r.mode = r.S.ball.mode; setMode(r.S.ball.mode); }
        r.act.field = h.fieldNow();
        bumpAct();
      }
      if (r.S.phase === 'live' && h.batting()) {
        sendMsg({ k: 'done' });
      }
    };

    /** Writes every finished game of this match into the player's own record. A refresh writes nothing twice. */
    const record = () => {
      if (match.seat > 1) return;
      const list = cards(match, r.log, Date.now(), (t, k) => r.data.teams[t].players[orderOf(r.data, t)[k]].name), card = list.at(-1);
      if (!card) return;
      const had = badges(getMe().matches, getMe()).filter(b => b.done).map(b => b.id);
      const mine = { ...card, seat: match.seat, ...(match.club && { club: match.club }), ...(match.fixture && { fixture: match.fixture }) };
      addMatch(mine);
      setEnd({ card: mine, earned: badges(getMe().matches, getMe()).filter(b => b.done && !had.includes(b.id)) });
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
      if (nextS !== was && m.k === 'done' && nextS.phase === 'over') record();
      if (nextS !== was && m.k === 'again' && nextS.phase !== 'over') { setEnd({ card: null, earned: [] }); r.act = null; }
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
      const inns = nextS.score[was.bat];
      if (m.k === 'choose' || (was.phase === 'teams' && nextS.phase === 'bowler')) comment('start', nextS);
      if (m.k === 'runup' && C.tight(nextS)) comment('last', nextS);
      if (m.k === 'done') {
        const { result } = nextS, names = { winner: nextS.names[result?.winner], loser: nextS.names[1 - result?.winner] };
        if (nextS.phase === 'over' && !nextS.rules.nets) comment(endOf({ ...result, tight: nextS.tight }, nextS.rules.overs), was, names);
        else comment(eventOf(m.r, inns.log, inns.cards[was.score[was.bat].striker]?.balls), was);
      }
      if (m.k === 'runup') { r.act = { t0: now(), calls: [], mine: h.batting(), late: easeOf(r.me)?.late }; bumpAct(); }
      if (m.k === 'ball') {
        r.act ??= { t0: now() - C.RELEASE, calls: [], mine: h.batting() };
        r.act.d = nextS.ball;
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
        r.S = C.fresh(seed, match.solo ? match.rules : undefined);
        match.seed = seed;
        setS(r.S);
        old = n;
        if (match.seat > 1) return;
        if (!match.solo && match.seat === 0 && !n) sendMsg({ k: 'rules', rules: match.rules });
        identity().then(i => i.id, () => '').then(id => { if (r.me === match) sendMsg({ k: 'name', name: getMe().name, id }); });
      },
      say(m) {
        seen++;
        r.log.push(m);
        take(m, seen <= old);
        if (seen === old) resume();
      },
      who(w) {
        if (r.lastWho?.every(Boolean) && !w.every(Boolean)) match.resumed = true;
        r.lastWho = w;
        setWho(w);
      },
      cheer(e, by) {
        const id = Math.random();
        setCheers(l => [...l.slice(-9), { e, by, id, x: 12 + Math.random() * 70 }]);
        setTimeout(() => setCheers(l => l.filter(c => c.id !== id)), 2600);
      },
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
    const judge = m => r.judge(r.S, m, easeOf(match));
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
      }, { judge });
    } else r.link = cloudOn ? connectCloud(match, on, save) : connect(match, on, save, { judge });
    r.early.splice(0).forEach(sendMsg);
  }, [bowlIt, bumpAct, comment, finishBall, helpers, placeField, sendMsg]);

  // Mount Three.js ground controller and load data.json once
  useEffect(() => {
    let alive = true;
    const r = refs.current;
    document.body.dataset.team = getMe().team || 'mi';

    try {
      r.controller = createGameController(canvasRef.current, {
        getCueEl: () => cueRef.current,
        getMeterEl: () => meterBarRef.current,
        getState: () => {
          if (!r.S || !r.data) return { S: r.S, act: r.act, aim: r.aim, batting: () => false, bowling: () => false };
          const h = helpers();
          return { S: r.S, act: r.act, aim: r.aim, ...h };
        },
        onAutoBowl: () => bowlIt(null),
        onAutoLeave: () => swing(true),
        onBallDone: () => sendMsg({ k: 'done' }),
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
        r.judge = createJudge(loaded);
        setData(loaded);
        let saved = loadMatch();
        const [invited, hosting, seeing] = PAUSED ? ['', '', ''] : ['room', 'host', 'watch'].map(code), asked = invited || hosting || seeing;
        // A new invitation wins over a match against the computer, or one that nobody joined.
        if (asked && saved && saved.room !== asked && (saved.solo || (saved.seat === 0 && !saved.guest))) { clearMatch(); saved = null; }
        // A challenge from the Dugout: the challenger opens the match under the code the club has already seen.
        if (!saved && hosting) saved = tag({ ...newMatch(), room: hosting, rules: { ...startRules, ...(startRules.mode === 'nets' && { mode: 'quick' }), lobby: true } });
        if (!saved && seeing) saved = watchMatch(seeing);
        if (!saved && invited && code('club') && getMe().name.trim()) saved = tag(joinMatch(invited));   // accepted in the club: no second question
        try { if (saved && r.controller) enterMatch(saved); } catch {
          setAside();
          r.link?.close();
          r.me = r.S = r.act = r.link = null;
          setMe(null);
          setS(null);
          setError('The match you left could not be opened again. It has been put aside. Start a new one.');
        }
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
    if (S && me) document.body.dataset.team = S.teams[me.seat] ?? (getMe().team || 'mi');
  }, [S, me]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyUp = e => refs.current.held.delete(e.key);
    const onBlur = () => refs.current.held.clear();
    const onKeyDown = e => {
      const r = refs.current;
      if (!r.S || !r.me || !r.data || e.ctrlKey || e.metaKey || e.altKey) return;
      if (r.stopKeys || r.me.seat > 1 || !r.S.teams[1]) return;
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
        } else if (k === ' ') swing(false, struckAt(e));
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
        if (!e.repeat) pressBowl(releasedAt(e));
      } else if (/^[1-4]$/.test(k) && r.S.phase === 'ready') {
        const all = Object.keys(C.BALLS[h.bowlerNow().kind]);
        if (all[k - 1]) { r.kind = all[k - 1]; setKind(all[k - 1]); }
      } else return;
      e.preventDefault();
    };
    const onOther = e => { if (e.button || e.ctrlKey) e.stopPropagation(); };                  // a right click, or Ctrl and click on a Mac, opens a menu. It is never a move in the game
    addEventListener('pointerdown', onOther, true);
    addEventListener('keyup', onKeyUp);
    addEventListener('blur', onBlur);
    addEventListener('keydown', onKeyDown);
    return () => {
      removeEventListener('pointerdown', onOther, true);
      removeEventListener('keyup', onKeyUp);
      removeEventListener('blur', onBlur);
      removeEventListener('keydown', onKeyDown);
    };
  }, [callRun, helpers, pressBowl, swing]);

  const act = refs.current.act;
  const h = data && S ? helpers() : null;
  const batting = h ? h.batting() : false, bowling = h ? h.bowling() : false, watching = me?.seat === 2;
  const inn = h ? h.inn() : null;
  const step = !me ? 'start' : !S ? 'joining' : who[0] < 2 ? 'invite' : { teams: 'squads', toss: 'toss', bowler: 'attack', over: 'finish' }[S.phase];
  const hold = act && (S?.phase === 'bowler' || S?.phase === 'over');
  useLayoutEffect(() => { refs.current.stopKeys = Boolean(step && !hold); });                      // before the page is drawn, or the first key after a refresh could be missed
  const playing = Boolean(S && data && !['teams', 'toss'].includes(S.phase) && who[0] === 2);
  const gone = Boolean(S && me && who[0] === 2 && !who[watching ? 1 : 2 - me.seat]);
  const invitation = me ? `${location.origin}${location.pathname}#room=${me.room}` : '', friends = Boolean(me && !me.solo);
  const past = S && me && !watching ? rivalries(player.matches).find(x => (end.card ? x.id === rivalId(end.card) : x.id === (S.ids[1 - me.seat] || S.names[1 - me.seat]))) : null;
  const final = Boolean(playing && C.tight(S) && ['ready', 'runup', 'ball', 'live'].includes(S.phase));
  const tally = end.card && past ? (me.seat ? [past.lost, past.won] : [past.won, past.lost]).join() : '';
  const card = useMemo(() => (tally ? { ...end.card, tally: tally.split(',').map(Number) } : end.card), [end.card, tally]);   // the same card stays the same, or its picture would be drawn again and again

  const leave = () => {
    if (playing && !watching && S.phase !== 'over' && !confirm('Leave this match? It cannot be resumed.')) return;
    refs.current.link?.close();
    clearMatch();
    location.href = me?.club ? 'community.html#pavilion' : location.pathname;
  };

  const shareInvite = async () => {
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: slogan(S?.rules.overs), url: invitation });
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
      <button type="button" onClick={leave}>{watching ? 'Stop watching' : 'Exit match'}</button>
      <a href="./" onClick={() => { if (S?.phase === 'over') clearMatch(); }}>Home</a>
    </>
  );

  // Derived scoreboard values
  let board = null;
  if (playing && inn && h) {
    const left = S.rules.overs * 6 - inn.balls;
    const target = S.innings ? S.score[1 - S.bat].runs + 1 : 0;
    let from = inn.log.length;
    const full = Math.max(0, Math.ceil(inn.balls / 6) - 1) * 6;
    for (let i = inn.log.length - 1, legal = inn.balls; i >= 0; i--) {
      if (!inn.log[i].x) legal--;
      if (legal < full) break;
      from = i;
    }
    const pairLabel = k => {
      const p = k < 0 ? null : h.batter(k), c = inn.cards[k];
      if (!p) return ['', ''];
      return [`${p.name.split(' ').at(-1)} ${c?.runs ?? 0} (${c?.balls ?? 0})${k === inn.striker ? '*' : ''}`, p.hand === 'L' ? 'LHB' : 'RHB'];
    };
    const bowlerLabel = inn.bowlers.length
      ? [`v ${h.bowlerNow().name.split(' ').at(-1)}`, /left/i.test(h.bowlerNow().style) ? 'left-arm' : 'right-arm']
      : ['', ''];
    board = {
      team: h.club(S.bat).name,
      runs: `${inn.runs}/${inn.wickets}`,
      overs: `${C.overText(inn.balls)} of ${S.rules.overs} ${S.rules.overs === 1 ? 'over' : 'overs'}`,
      need: S.phase === 'over' ? 'Match over' : target ? `Need ${Math.max(0, target - inn.runs)} off ${left}${S.freeHit ? '. Free hit' : ''}` : S.freeHit ? 'Free hit' : `${S.names[S.bat]} batting`,
      balls: inn.log.slice(from),
      pair: [pairLabel(inn.striker), pairLabel(inn.partner), bowlerLabel].filter(([a]) => a),
    };
  }

  // Derived bowling SVG data
  const showBowling = Boolean(playing && bowling && ['ready', 'runup'].includes(S.phase) && (!act || S.phase === 'runup') && inn?.bowlers.length);
  // The lesson and the panel leave the page when they are done with, and keyboard focus with them. Give it to Bowl, unless the player has moved it elsewhere.
  useEffect(() => {
    if (showBowling && player.bowled && document.activeElement === document.body) bowlRef.current?.focus({ preventScroll: true });
  }, [showBowling, player.bowled]);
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
    const aimed = act?.out ? (act.out.path.length ? 'Run?' : '') : `${{ ground: 'Along the ground', loft: 'In the air', block: 'Block' }[shot.type]}. ${S.pro ? 'Watch the ball: no rings.' : 'Hit when the rings meet.'}`;
    battingSvg = { at, tx, ty, aimed };
  }

  const released = playing && bowling && act?.tap !== undefined ? grade(act.tap, act.late) : null;
  const readyToStart = Boolean(data && !webglError);
  void actTick;

  return (
    <>
      <canvas
        id="ground"
        ref={canvasRef}
        aria-hidden="true"
        onPointerDown={e => { e.preventDefault(); if (refs.current.S?.phase === 'runup') pressBowl(releasedAt(e)); else if (S) swing(false, struckAt(e)); }}
      />

      {board && (
        <header id="board" ref={boardRef}>
          <div className="total">
            <b id="team">{board.team}</b>
            <strong id="runs" key={board.runs}>{board.runs}</strong>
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
              <span key={i} className={a.startsWith('v ') ? 'v' : undefined}>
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

      {final && <div className="bars" aria-hidden="true" />}
      {S && S.rules.best > 1 && playing && step !== 'finish' && <p className="series-bar">{S.names[0]} {S.wins[0]} &ndash; {S.wins[1]} {S.names[1]}</p>}
      {playing && !step && said && <p key={said.id} className="booth" role="status">{said.text}</p>}
      {cheers.map(c => <i key={c.id} className="cheer" style={{ left: `${c.x}%` }} aria-hidden="true">{c.e}</i>)}
      {friends && playing && <div className={`cheers ${batting ? 'up' : ''}`} role="group" aria-label="React">{CHEERS.map(e => <button key={e} type="button" onClick={() => sendMsg({ k: 'cheer', e })}>{e}</button>)}</div>}

      <p id="call" className={callBanner?.kind} role="status" aria-live="polite">
        {callBanner && (
          <>
            {callBanner.big}
            {callBanner.sub && <small>{callBanner.sub}</small>}
          </>
        )}
      </p>

      {step === 'start' && <Chrome page="play" skip="#card" />}
      {step && !hold && (
        <main id="card" className={`sheet ${step}`}>
          {step === 'start' && (
            <section id="start">
              {!CALLED && !INVITED && <Grounds here="stadium" />}
              <h1>{PAUSED && CALLED ? TIMEOUT : INVITED ? 'You have been challenged' : 'What are we playing?'}</h1>
              {PAUSED && CALLED && <p>{SAFER} Your invitation is fine, but matches against friends are paused. The computer has padded up instead.</p>}
              <label htmlFor="name">Your name</label>
              <input id="name" maxLength={18} autoComplete="nickname" value={name} onChange={e => setPlayer({ name: e.target.value })} />
              {!INVITED && (
                <>
                  <Modes rules={rules} onChange={setRules} only={GAMES} />
                  <p className="note">How good is the computer?</p>
                  <Levels level={level} onChange={setLevel} />
                  <button id="solo" className="main" type="button" disabled={!readyToStart} onClick={() => enterMatch(tag({ ...soloMatch(), rules, level }))}>{!data ? 'Loading' : rules.mode === 'nets' ? 'Go to the nets' : 'Play the computer'}</button>
                  {!PAUSED && rules.mode !== 'nets' && <button id="create" type="button" disabled={!readyToStart} onClick={() => enterMatch(tag({ ...newMatch(), rules: { ...rules, lobby: true } }))}>Challenge a friend</button>}
                </>
              )}
              {!PAUSED && <form
                id="join"
                onSubmit={e => {
                  e.preventDefault();
                  enterMatch(tag(joinMatch(codeInput.toUpperCase())));
                }}
              >
                <label htmlFor="code">{INVITED ? 'The match code' : 'Or enter your friend\u2019s code'}</label>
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
                  <button className={INVITED ? 'main' : undefined} disabled={!readyToStart} type="submit">Join</button>
                </div>
                <button type="button" disabled={!readyToStart || !/^[A-Za-z]{6}$/.test(codeInput)} onClick={() => enterMatch(watchMatch(codeInput.toUpperCase()))}>Just watch</button>
              </form>}
              <p id="error" role="alert">{error}</p>
              <p className="note">{PAUSED ? <>{!CALLED && <><b>{TIMEOUT}</b> {SAFER} </>}Matches against friends are paused, and nothing you play here is sent to anyone.</> : cloudOn ? 'Against a friend, the match server scores every ball.' : 'Against a friend, moves travel, encrypted, through free public relay services: HiveMQ, EMQX and shiftr.io.'} <a href="privacy.html">Privacy</a></p>
              <details>
                <summary>How to play</summary>
                <p><b>Bowling.</b> Pick a ball, tap the pitch where it should land, then press Bowl. Press Release, or tap the ground, when the marker reaches the gold band. The closer you are, the straighter it goes. In the red it is a no-ball, and the next ball is a free hit. Easy and Medium give you longer than Hard and Expert.</p>
                <p><b>Batting.</b> The round map shows the field. Tap it to choose where to hit. Then press Hit, or tap the ground, when the closing ring meets the inner one. Inside the dashed circle is along the ground, outside is in the air, and next to the batter is a block. Miss a straight one and you can be bowled or lbw. Miss a big hit off a spinner and you can be stumped.</p>
                <p><b>Level.</b> Standard slows the ball to 45% of real speed and shows a ring for timing. Pro runs at 70%, asks for tighter timing and has no ring. Whoever starts the match picks it.</p>
                <p><b>Running.</b> Press Run once for each run. If the throw arrives first, you are run out.</p>
                <p><b>Keys.</b> Bowling: arrows move the target, 1 to 4 pick the ball, Space bowls and releases. Batting: arrows aim, L switches between ground and air, B blocks, Space swings, R runs.</p>
              </details>
            </section>
          )}

          {step === 'joining' && (
            <section id="joining">
              <h2>{watching ? 'Finding a seat' : 'Joining the match'}</h2>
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
              <a className="wa" href={`https://wa.me/?text=${encodeURIComponent(`${slogan(S?.rules.overs)} You and me on Gully Cric: ${invitation}`)}`} target="_blank" rel="noopener noreferrer">Send on WhatsApp</a>
              <p>Match code <b id="room">{me.room}</b></p>
              <p id="waiting" className="note" role="status">
                {ready ? 'Waiting for them to join. Keep this page open.' : 'Getting the match ready.'}
              </p>
              <button id="leave" type="button" onClick={leave}>Cancel</button>
            </section>
          )}

          {step === 'squads' && data && S && (
            <Lobby S={S} seat={me.seat} look={player} rival={past} online={[who[1], who[2]]} send={sendMsg} teams={Object.entries(data.teams).map(([k, t]) => [k, t.name, KIT[k].shirt])} />
          )}

          {step === 'toss' && S && <CoinToss key={S.games} S={S} seat={me.seat} send={sendMsg} />}

          {step === 'attack' && h && inn && (
            <section id="attack">
              <h2 id="attackhead">
                {bowling ? 'Who bowls this over?' : `${S.names[1 - S.bat]} is choosing a bowler`}
              </h2>
              <p id="attacknote">
                {S.innings && !inn.balls
                  ? `Innings break. ${h.club(S.bat).name} need ${S.score[1 - S.bat].runs + 1} to win.`
                  : inn.bowlers.at(-1)
                    ? 'The same bowler cannot bowl twice in a row.'
                    : `${h.club(S.bat).name} are batting.`}
              </p>
              {bowling && (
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
                {[inn.striker, inn.partner].filter(k => k >= 0).map(h.batter).filter(Boolean).map(p => (
                  <div key={p.name}>
                    <h3>{p.name}</h3>
                    <Pie split={p.world?.split} faced={p.world?.faced} />
                  </div>
                ))}
              </div>
            </section>
          )}

          {step === 'finish' && h && S?.result && (
            <Finish S={S} seat={me.seat} card={card} earned={end.earned} rival={past} line={said?.text} look={player} watching={watching} send={sendMsg} club={me.club} />
          )}

          {['squads', 'toss', 'attack', 'finish'].includes(step) && <div className="exits">{exits}</div>}
        </main>
      )}

      {showBowling && !player.bowled && S.phase === 'ready' && (
        <section id="lesson" className="panel" aria-label="How to bowl">
          <h2>How to bowl</h2>
          <ol>
            <li>Tap the pitch where the ball should land.</li>
            <li>Press Bowl. The marker starts moving along the bar.</li>
            <li>Press Release when it reaches the gold band. In the red it is a no-ball, and the next ball is a free hit.</li>
          </ol>
          <p className="keys">With a keyboard: Space closes this. After that the arrow keys aim, Space bowls and Space again releases.</p>
          <button type="button" className="main" onClick={() => setPlayer({ bowled: true })}>Got it</button>
        </section>
      )}

      {playing && bowling && <p id="release" className={released?.[0].toLowerCase()} role="status">{released && <>{released[0]}<small>{released[1]}</small></>}</p>}

      {showBowling && bowlingSvg && (player.bowled || S.phase !== 'ready') && (
        <section
          id="bowling"
          className="panel"
          aria-label="Bowling"
          onPointerDown={e => { if (refs.current.S?.phase === 'runup') { e.preventDefault(); pressBowl(releasedAt(e)); } }}   // anywhere on the panel lets the ball go; a slow phone may not have drawn the run-up yet
        >
          <svg
            id="pitch"
            ref={pitchRef}
            viewBox="-1.5 -11 3 13.5"
            role="img"
            aria-label="Where the ball should land. Use the arrow keys to move the target."
            tabIndex={0}
            onPointerDown={e => { if (refs.current.S?.phase === 'ready') setAimAt(...svgPoint(pitchRef.current, e)); }}
            onPointerMove={e => { if (S.phase === 'ready' && e.buttons & 1) setAimAt(...svgPoint(pitchRef.current, e)); }}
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
            <p id="timing">Release on gold. Red is a no-ball.</p>
            <div id="meter" aria-hidden="true" style={{ backgroundImage: bands(easeOf(me)?.late) }}>
              <i ref={meterBarRef} />
            </div>
            <button
              id="bowl"
              ref={bowlRef}
              className="main"
              type="button"
              onPointerDown={e => { e.preventDefault(); e.stopPropagation(); pressBowl(releasedAt(e)); }}
              onClick={e => { if (!e.detail) pressBowl(releasedAt(e)); }}
              onKeyDown={e => { if (e.repeat) e.preventDefault(); }}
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
                onPointerDown={e => { e.preventDefault(); swing(false, struckAt(e)); }}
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
            onPointerMove={e => { e.preventDefault(); if (!act?.out && e.buttons & 1) setShotAt(...svgPoint(mapRef.current, e)); }}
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
