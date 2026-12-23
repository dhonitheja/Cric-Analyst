import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Avatar } from '../shared/Avatar.jsx';
import { PlayerCard } from './PlayerCard.jsx';
import { FieldExplorer } from './FieldExplorer.jsx';
import { RecordsSection } from './RecordsSection.jsx';
import {
  CALLED, KINDS, PHASES, PLAN, SHORT, THIN, TOSS,
  computeInnings, fmtSigned, leagueAvg, lineupFor, ordinal, rankOf, roleOf, signed, surname, whyNot,
} from './helpers.js';
import { Credit } from './ui.jsx';

const NAV = [
  ['#sheet', 'Team sheet'],
  ['#moves', 'Squad changes'],
  ['#bowling', 'Bowling'],
  ['#venue', 'Grounds'],
  ['#match-plan', 'Match plan'],
  ['#duels', 'Fields'],
  ['#records', 'Records'],
  ['#proof', 'Does it work?'],
  ['#how', 'How it works'],
];

// The team, toss and ruled-out player live in the address, so a link opens the same sheet.
const TOSS_PARAM = { BAT_FIRST: 'bat', BOWL_FIRST: 'bowl' };
function readAddress() {
  const q = new URLSearchParams(location.search), team = q.get('team');
  return {
    team: Object.hasOwn(SHORT, team ?? '') ? team : 'mi',
    toss: q.get('toss') === 'bowl' ? 'BOWL_FIRST' : 'BAT_FIRST',
    out: q.get('out') ?? '',
  };
}

export function AnalystApp() {
  const [data, setData] = useState(null);
  const [photos, setPhotos] = useState({});
  const [stats, setStats] = useState(null);
  const [loadError, setLoadError] = useState('');

  const [opened] = useState(readAddress);
  const [team, setTeam] = useState(opened.team);
  const [toss, setToss] = useState(opened.toss);
  const [out, setOut] = useState('');
  const [swapped, setSwapped] = useState(false);
  const [picked, setPicked] = useState(null);
  const [foe, setFoe] = useState(opened.team === 'csk' ? 'mi' : 'csk');
  const [side, setSide] = useState(opened.team);
  const [phase, setPhase] = useState('PP');
  const [plan, setPlan] = useState('');
  const [match, setMatch] = useState('');
  const [score, setScore] = useState({ over: 0, runs: 0, wickets: 0, target: 180, fresh: false });
  const [venue, setVenue] = useState('');
  const [pieAt, setPieAt] = useState('');
  const [customSpots, setCustomSpots] = useState(null);
  const [slowOverRate, setSlowOverRate] = useState(false);
  const [lastDuel, setLastDuel] = useState({});
  const [day, setDay] = useState(false);
  const [aerial, setAerial] = useState(false);
  const [has3d, setHas3d] = useState(true);
  const [stageReady, setStageReady] = useState(false);
  const [over, setOver] = useState(0);
  const [playingClock, setPlayingClock] = useState(false);
  const [acting, setActing] = useState(false);
  const [whole, setWhole] = useState(true);
  const [faceoffText, setFaceoffText] = useState(null);
  const [mpOver, setMpOver] = useState(6);
  const [mpDown, setMpDown] = useState(1);
  const [activeNav, setActiveNav] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [asked, setAsked] = useState('');

  const canvasRef = useRef(null);
  const labelsRef = useRef(null);
  const stageRef = useRef(null);
  const clockRef = useRef(0);
  const beforeSwapRef = useRef(false);
  const groundRef = useRef(null);
  const duelsAnchorRef = useRef(null);
  const sheetRef = useRef(null);
  const swapBtnRef = useRef(null);
  const playBtnRef = useRef(null);
  const pauseBtnRef = useRef(null);
  const againBtnRef = useRef(null);
  const overRef = useRef(0);
  const pickedRef = useRef(null);
  const actingRef = useRef(false);
  overRef.current = over;
  pickedRef.current = picked;
  actingRef.current = acting;

  // Load JSON assets once
  useEffect(() => {
    let alive = true;
    Promise.all([
      fetch('data.json').then(r => { if (!r.ok) throw new Error(`data.json: ${r.status}`); return r.json(); }),
      fetch('photos.json').then(r => (r.ok ? r.json() : {})).catch(() => ({})),
      fetch('stats.json').then(r => (r.ok ? r.json() : null)).catch(() => null),
    ]).then(([d, ph, st]) => {
      if (!alive) return;
      setData(d);
      setPhotos(ph);
      setStats(st);
      setVenue(d.venues.most[opened.team]);
      if (Object.hasOwn(d.teams[opened.team].sheets, opened.out)) setOut(opened.out);
    }).catch(err => {
      if (alive) setLoadError(err.message);
    });
    return () => { alive = false; };
  }, [opened]);

  // The sections do not exist until the data is in, so the browser's own jump to #records has already failed.
  useEffect(() => {
    if (data && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' });
  }, [data]);

  useEffect(() => {
    if (!data) return;
    const url = new URL(location.href), q = url.searchParams, plain = team === 'mi' && toss === 'BAT_FIRST' && !out;
    for (const [k, v] of [['team', plain ? '' : team], ['toss', plain ? '' : TOSS_PARAM[toss]], ['out', out]]) {
      if (v) q.set(k, v); else q.delete(k);
    }
    if (url.href !== location.href) history.replaceState(history.state, '', url);
  }, [data, team, toss, out]);

  // Theme & document attributes
  useEffect(() => {
    document.documentElement.dataset.team = team;
    document.documentElement.dataset.theme = day ? 'day' : 'night';
    stageRef.current?.setTheme(day);
  }, [team, day]);

  useEffect(() => {
    document.body.classList.toggle('reading', Boolean(picked));
    document.body.classList.toggle('aerial', aerial);
    document.body.classList.toggle('playing', Boolean(over || acting));
    document.body.classList.toggle('flat', !has3d);
  }, [picked, aerial, over, acting, has3d]);

  const stopClock = useCallback(() => {
    clearInterval(clockRef.current);
    clockRef.current = 0;
    setPlayingClock(false);
  }, []);

  const stopDuel = useCallback(() => {
    if (!actingRef.current) return;
    setActing(false);
    setFaceoffText(null);
    stageRef.current?.endDuel();
  }, []);

  const stopInnings = useCallback(() => {
    if (!overRef.current) return;
    stopClock();
    setOver(0);
    setSwapped(beforeSwapRef.current);
    stageRef.current?.bowl(null);
  }, [stopClock]);

  const pickPlayer = useCallback(p => {
    stopInnings();
    stopDuel();
    setPicked(prev => (p === prev && p ? null : p));
    setAerial(false);
    const next = p === pickedRef.current && p ? null : p;
    stageRef.current?.focus(next);
    if (!next && pickedRef.current) swapBtnRef.current?.focus({ preventScroll: true });
  }, [stopDuel, stopInnings]);

  const syncStage = useCallback((st) => {
    if (!data || !st) return;
    const P = data.teams[team].players;
    const s = data.teams[team].sheets[out][toss];
    const l = lineupFor(s, toss, swapped);
    st.versus(foe);
    const keeper = l.eleven.find(p => P[p].keeper);
    const pose = p => (p === keeper ? 'keep' : roleOf(P[p]).startsWith('Bowler') ? 'bowl' : P[p].bowls ? 'field' : 'bat');
    st.setTeam(team, [...l.eleven, l.off].map((p, i) => {
      const off = i === 11, n = off ? '' : l.number(i);
      const tail = off ? (swapped ? 'Replaced' : 'Impact Player') : '';
      return {
        id: p,
        pose: pose(p),
        dim: off,
        title: `${P[p].name}, ${off ? tail : n ? `bats ${n}` : 'in the eleven'}`,
        label: `${n ? `<b>${n}</b>` : ''}<span>${surname(p, P)}${P[p].captain ? ' (c)' : ''}</span>${tail ? `<i>${tail}</i>` : ''}`,
      };
    }));
  }, [data, team, toss, out, swapped, foe]);

  // Mount Three.js stage controller once data loads
  useEffect(() => {
    if (!data || !canvasRef.current || !labelsRef.current) return;
    let alive = true;
    import('../engine/stageController.js')
      .then(({ createStage }) => {
        if (!alive || !canvasRef.current || !labelsRef.current) return;
        const st = createStage(canvasRef.current, labelsRef.current, {
          onPick: p => { if (p || pickedRef.current) pickPlayer(p); },
        });
        stageRef.current = st;
        st.setTheme(day);
        syncStage(st);
        st.enter();
        setHas3d(true);
        setStageReady(true);
      })
      .catch(err => {
        console.warn('3D ground unavailable:', err);
        if (alive) { stageRef.current = null; setHas3d(false); setStageReady(false); }
      });

    return () => {
      alive = false;
      stopClock();
      stageRef.current?.dispose();
      stageRef.current = null;
      setStageReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // Sync team lineup to 3D stage
  useEffect(() => {
    if (!stageReady || !stageRef.current || !has3d) return;
    syncStage(stageRef.current);
  }, [stageReady, has3d, syncStage]);

  // Scroll, dock, and nav observers
  useEffect(() => {
    const onScroll = () => document.body.classList.toggle('scrolled', scrollY > 24);
    onScroll();
    addEventListener('scroll', onScroll, { passive: true });
    return () => removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!data || !groundRef.current) return;
    const go = new IntersectionObserver(([e]) => {
      document.body.classList.toggle('over-ground', e.isIntersecting);
      if (e.isIntersecting) setActiveNav('');
      if (!e.isIntersecting && clockRef.current) stopClock();
    }, { rootMargin: '-70px 0px 0px' });
    go.observe(groundRef.current);

    const duelsEl = document.getElementById('duels');
    const dockObs = duelsEl
      ? new IntersectionObserver(([e]) => {
          document.body.classList.toggle('no-dock', e.boundingClientRect.top < innerHeight * 0.6);
        }, { rootMargin: '0px 0px -40% 0px' })
      : null;
    if (duelsEl && dockObs) dockObs.observe(duelsEl);

    const secObs = new IntersectionObserver(entries => {
      if (document.body.classList.contains('over-ground') && scrollY < 200) return;
      const hit = entries.filter(e => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (hit) setActiveNav(`#${hit.target.id}`);
    }, { rootMargin: '-30% 0px -55% 0px', threshold: [0, 0.1, 0.5] });
    NAV.forEach(([href]) => {
      const el = document.querySelector(href);
      if (el) secObs.observe(el);
    });

    return () => {
      go.disconnect();
      dockObs?.disconnect();
      secObs.disconnect();
    };
  }, [data, stopClock]);

  // Escape key handler
  useEffect(() => {
    const onKey = e => {
      if (e.key !== 'Escape') return;
      setMenuOpen(false);
      if (overRef.current) { stopInnings(); playBtnRef.current?.focus({ preventScroll: true }); }
      else if (actingRef.current) { stopDuel(); duelsAnchorRef.current?.scrollIntoView(); }
      else if (pickedRef.current) pickPlayer(null);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [pickPlayer, stopDuel, stopInnings]);

  const showOver = useCallback(n => {
    if (!data) return;
    const seq = data.teams[team].sheets[out][toss].sequence;
    setOver(n);
    stageRef.current?.bowl(seq[n - 1], n);
  }, [data, team, out, toss]);

  const runClock = useCallback(on => {
    clearInterval(clockRef.current);
    clockRef.current = 0;
    setPlayingClock(on);
    if (on) {
      clockRef.current = setInterval(() => {
        if (overRef.current < 20) showOver(overRef.current + 1);
        else { clearInterval(clockRef.current); clockRef.current = 0; setPlayingClock(false); }
      }, 3900);
    }
  }, [showOver]);

  const startInnings = useCallback(() => {
    stopDuel();
    beforeSwapRef.current = swapped;
    setPicked(null);
    setAerial(false);
    setSwapped(toss === 'BAT_FIRST');
    stageRef.current?.focus(null);
    showOver(1);
    runClock(!matchMedia('(prefers-reduced-motion: reduce)').matches);
    pauseBtnRef.current?.focus({ preventScroll: true });
  }, [runClock, showOver, stopDuel, swapped, toss]);

  const startDuel = useCallback((bId, wId, spots, baseSet) => {
    if (!data || !stageRef.current) return;
    const bats = side, bowls = side === team ? foe : team;
    stopInnings();
    setPicked(null);
    setAerial(false);
    setActing(true);
    setWhole(true);
    const A = data.teams[bats].players, B = data.teams[bowls].players;
    const detail = [
      match ? `${score.runs}/${score.wickets} after ${score.over}${match === 'chase' ? `, chasing ${score.target}` : ''}` : PHASES.find(p => p[0] === phase)[1],
      plan && PLAN[plan].toLowerCase(),
      customSpots ? 'custom field' : '',
    ].filter(Boolean).join(', ');
    setFaceoffText({ title: `${A[bId].name} against ${B[wId].name}`, detail });
    groundRef.current?.scrollIntoView();
    stageRef.current.duel(bats, surname(bId, A), surname(wId, B), {
      ...baseSet,
      spots,
      leftBat: A[bId].hand === 'L',
      leftArm: /left/i.test(B[wId].style),
      spin: B[wId].kind !== 'pace',
    });
    againBtnRef.current?.focus({ preventScroll: true });
  }, [customSpots, data, foe, match, phase, plan, score, side, stopInnings, team]);

  const chooseTeam = k => {
    if (!data || k === team) return;
    stopInnings();
    stopDuel();
    if (k === foe) setFoe(team);
    setTeam(k);
    setSide(k);
    setVenue(data.venues.most[k]);
    setOut('');
    setAsked('');
    setSwapped(false);
    setPicked(null);
    setCustomSpots(null);
    stageRef.current?.focus(null);
  };

  const ruleOut = p => {
    setOut(prev => (prev === p ? '' : p));
    setPicked(null);
    setSwapped(false);
    stageRef.current?.focus(null);
  };

  const namedPlayers = useMemo(() => {
    if (!data) return {};
    return Object.fromEntries(
      Object.values(data.teams).flatMap(t => Object.entries(t.players)).map(([p, q]) => [p, q.name])
    );
  }, [data]);

  if (loadError) {
    return <main className="wrap" style={{ padding: '4rem 1rem' }}><h1>Could not load data</h1><p>{loadError}</p></main>;
  }
  if (!data) {
    return <main className="wrap" style={{ padding: '4rem 1rem' }}><p>Loading IPL AI Analyst…</p></main>;
  }

  const teamData = data.teams[team];
  const P = teamData.players;
  const s = teamData.sheets[out][toss];
  const base = teamData.sheets[''][toss];
  const osCount = [...new Set([...s.xi, s.impact])].filter(p => P[p].overseas).length;
  const avg = leagueAvg(data, toss);
  const rel = s.score - avg;
  const rank = `${ordinal(rankOf(data, toss, team, s.score))} of ${Object.keys(data.teams).length}`;
  const batsAsImpact = toss === 'BOWL_FIRST';
  const elevenSheet = [...s.order];
  if (batsAsImpact) elevenSheet[elevenSheet.indexOf(s.impact)] = s.replaced;
  const usualSet = new Set([...base.xi, base.impact]);
  const thinPicks = [...new Set([...s.xi, s.impact])].filter(p => P[p].batN < THIN && P[p].bowlN < THIN);
  const unrated = Object.values(P).filter(q => !q.rated).map(q => q.name);
  const listFmt = new Intl.ListFormat('en-GB');
  const nowSet = new Set([...s.xi, s.impact]);
  const diffIn = [...nowSet].filter(p => !usualSet.has(p)).map(p => P[p].name);
  const diffLost = [...usualSet].filter(p => !nowSet.has(p) && p !== out).map(p => P[p].name);
  const diffCost = Math.round((base.score - s.score) * 10) / 10;

  const benched = Object.keys(P).filter(p => P[p].rated && !usualSet.has(p));
  const askWhy = p => { setAsked(p); document.getElementById('why-not')?.scrollIntoView(); };

  // Squad moves
  const allP = Object.values(P);
  const howMap = { auction: 'bought at the auction', trade: 'came in a trade', 'bought back': 'released, then bought back' };
  const joined = Object.entries(P).filter(([, q]) => q.joined);
  const leftList = Object.entries(teamData.left);
  const freshIds = Object.keys(P).filter(p => P[p].joined && P[p].joined !== 'bought back');
  const freshPicked = freshIds.filter(p => usualSet.has(p)).map(p => P[p].name);

  // Bowling plan
  const seqWho = [...new Set(s.sequence)];
  const topDeath = Object.entries(s.overs).sort((a, b) => b[1].DEATH - a[1].DEATH)[0];

  // Venue
  const groundsMap = data.venues.grounds;
  const activeVenue = groundsMap[venue] ? venue : data.venues.most[team];
  const vg = groundsMap[activeVenue];
  const vSize = Math.abs(vg.edge);
  const vChange = vg.change[team][toss];
  const [vWas, vNow] = vChange.spin;
  const vHelps = vSize < 0.1 ? 'No clear lean to spin or pace' : `Helps ${vg.edge > 0 ? 'spin' : 'pace'}${vSize < 0.3 ? ' a little' : ''}`;

  // Match plan
  const teams = Object.keys(data.teams);
  const mp = computeInnings(data, team, foe, out, toss, side);
  const mpKnown = mp.rows.filter(r => !r.thin);
  const mpTop = Math.max(...mp.rows.map(r => Math.abs(r.edge)), 0.1);
  const overList = r => listFmt.format(r.overs.map(o => `${o + 1}`));
  const wicketNow = data.plan.runs[mpOver][mpDown];
  const wicketCost = mpDown < 9 ? wicketNow - data.plan.runs[mpOver][mpDown + 1] : wicketNow;

  // Backtest
  const histRows = Object.entries(data.backtest);
  const histMax = Math.max(...histRows.map(r => r[1]));
  const metaDay = new Date(data.meta.last).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

  const overBowler = over > 0 ? s.sequence[over - 1] : null;
  const overNth = overBowler ? s.sequence.slice(0, over).filter(b => b === overBowler).length : 0;
  const overTotal = overBowler ? s.sequence.filter(b => b === overBowler).length : 0;
  const pairKey = `${side}|${side === team ? foe : team}`;

  return (
    <>
      <a className="skip" href="#sheet">Skip to the team sheet</a>

      <header className="top">
        <a className="brand" href="#ground">
          <svg className="brand-mark" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="10.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
            <path d="M8.6 2.1q4.6 9.9 0 19.8M15.4 2.1q-4.6 9.9 0 19.8" fill="none" stroke="var(--accent)" strokeWidth="1.6" strokeDasharray="2.1 1.9" />
          </svg>
          <span>IPL AI Analyst</span>
        </a>
        <a className="nav-play" href="game.html">Play a match</a>
        <button id="menu-button" className="quiet" type="button" aria-expanded={menuOpen} aria-controls="menu" onClick={() => setMenuOpen(o => !o)}>
          Menu
        </button>
        <nav id="menu" className={menuOpen ? 'open' : undefined} aria-label="Sections" onClick={() => setMenuOpen(false)}>
          {NAV.map(([href, label]) => (
            <a key={href} href={href} className={activeNav === href ? 'active' : undefined}>{label}</a>
          ))}
        </nav>
        <button id="theme" className="quiet" type="button" onClick={() => setDay(d => !d)}>
          {day ? 'Night' : 'Day'}<span className="wide">match</span>
        </button>
      </header>

      <main>
        <section id="ground" className="ground" aria-label="The team on the field" ref={groundRef}>
          <canvas id="stage" ref={canvasRef} aria-hidden="true" />
          <div id="labels" className="labels" ref={labelsRef} />
          <div className="intro">
            <p className="eyebrow light">IPL 2027 · Ball-by-ball optimizer</p>
            <h1>The eleven the numbers would pick</h1>
            <p id="lede">
              {teamData.name}, IPL {teamData.season}, if they {toss === 'BAT_FIRST' ? 'bat' : 'bowl'} first.
              {has3d ? ' Tap a player to see why they are in, or drag to look around.' : ''}
            </p>
            <div className="hero-kpis" id="hero-kpis" aria-label="Team summary">
              {[
                ['Team', team.toUpperCase(), teamData.name],
                ['Model rank', rank, 'Where the model ranks this twelve among the ten teams, for this toss'],
                ['Overseas', `${osCount} / 4`, 'Overseas players across XI + Impact Player'],
                ['Bowlers', `${Object.keys(s.overs).length}`, 'Bowlers used across 20 overs'],
              ].map(([k, v, title]) => (
                <span key={k} className="hero-kpi" title={title}><small>{k}</small><b>{v}</b></span>
              ))}
            </div>
          </div>

          <div className="moves">
            <button
              id="swap"
              ref={swapBtnRef}
              className="solid"
              type="button"
              onClick={() => {
                setSwapped(v => !v);
                setPicked(null);
                setAerial(false);
                stageRef.current?.focus(null);
              }}
            >
              {swapped ? 'Undo swap' : `Send on ${CALLED[s.impact] ?? P[s.impact].name.split(' ').at(-1)}`}
            </button>
            <button id="play" ref={playBtnRef} className="quiet" type="button" onClick={startInnings}>
              Play 20 overs
            </button>
            <button
              id="fly"
              className="quiet"
              type="button"
              aria-pressed={aerial}
              onClick={() => {
                const next = !aerial;
                setAerial(next);
                setPicked(null);
                stageRef.current?.aerial(next);
              }}
            >
              {aerial ? 'Back to the team' : 'Whole ground'}
            </button>
          </div>

          {over > 0 && overBowler && (
            <div id="innings" className="innings">
              <p id="over-text" role="status">
                <b>Over {over}: {P[overBowler].name}</b>{' '}
                {overNth === overTotal ? (overTotal === 1 ? 'Their only over' : 'Their last over') : `Over ${overNth} of their ${overTotal}`}
              </p>
              <input
                id="over"
                type="range"
                min={1}
                max={20}
                value={over}
                aria-label="Over"
                aria-valuetext={`Over ${over}, ${P[overBowler].name}`}
                onChange={e => { runClock(false); showOver(+e.target.value); }}
              />
              <div className="phases" aria-hidden="true">
                <span>Powerplay (1–6)</span><span>Middle (7–15)</span><span>Death (16–20)</span>
              </div>
              <div className="innings-buttons">
                <button
                  id="pause"
                  ref={pauseBtnRef}
                  className="solid"
                  type="button"
                  onClick={() => {
                    if (!playingClock && over === 20) showOver(1);
                    runClock(!playingClock);
                  }}
                >
                  {playingClock ? 'Pause' : over === 20 ? 'Play again' : 'Play'}
                </button>
                <button
                  id="stop"
                  className="quiet"
                  type="button"
                  onClick={() => { stopInnings(); playBtnRef.current?.focus({ preventScroll: true }); }}
                >
                  Back to the team
                </button>
              </div>
            </div>
          )}

          {acting && faceoffText && (
            <div id="faceoff" className="innings">
              <p id="faceoff-text" role="status">
                <b>{faceoffText.title}</b> {faceoffText.detail}
              </p>
              <div className="innings-buttons">
                <button
                  id="again"
                  ref={againBtnRef}
                  className="solid"
                  type="button"
                  onClick={() => {
                    if (whole) { setWhole(false); stageRef.current?.whole(false); }
                    stageRef.current?.again();
                  }}
                >
                  Bowl again
                </button>
                <button
                  id="whole"
                  className="quiet"
                  type="button"
                  onClick={() => {
                    const next = !whole;
                    setWhole(next);
                    stageRef.current?.whole(next);
                  }}
                >
                  {whole ? 'Close-up' : 'Whole field'}
                </button>
                <button
                  id="faceoff-stop"
                  className="quiet"
                  type="button"
                  onClick={() => { stopDuel(); duelsAnchorRef.current?.scrollIntoView(); }}
                >
                  Back
                </button>
              </div>
            </div>
          )}

          <PlayerCard
            p={picked}
            team={team}
            data={data}
            photos={photos}
            stats={stats}
            sheet={s}
            squad={P}
            pieAt={pieAt}
            onPieAt={setPieAt}
            onClose={() => pickPlayer(null)}
            onRuleOut={p => { ruleOut(p); sheetRef.current?.scrollIntoView(); }}
          />

          {!has3d && (
            <p id="no3d" className="no3d">This browser cannot show the 3D ground. Everything below still works.</p>
          )}
        </section>

        <section id="sheet" className="band" ref={sheetRef}>
          <div className="wrap sheet-grid">
            <div className="paper">
              <div className="paper-head">
                <div className="paper-meta">
                  <span className="paper-chip">Official format · XI + 1</span>
                  <span className="paper-chip" id="paper-os">Overseas {osCount} / 4</span>
                </div>
                <h2 id="paper-team">{teamData.name}</h2>
                <p id="paper-toss">IPL {teamData.season}, {TOSS[toss].toLowerCase()}, starting eleven</p>
              </div>
              <ol id="paper-list">
                {elevenSheet.map((p, i) => (
                  <li key={p} className={`${p === s.replaced ? 'goes' : ''}${usualSet.has(p) ? '' : ' fresh'}`}>
                    <b>{batsAsImpact && p === s.replaced ? '' : i + 1}</b>
                    <Avatar player={p} name={P[p].name} teamKey={team} cls="sm" photos={photos} />
                    <span>{P[p].name}</span>
                    <small>{usualSet.has(p) ? roleOf(P[p]) : 'Comes in'}</small>
                  </li>
                ))}
              </ol>
              <p id="paper-impact" className="paper-impact">
                <b>Impact Player</b> {P[s.impact].name} on for {P[s.replaced].name}, to {batsAsImpact ? `bat at ${s.order.indexOf(s.impact) + 1}` : 'bowl'}
              </p>
              <div className="paper-foot">
                <p id="paper-score" className="paper-score">
                  The model ranks this team <b>{rank}</b> when they {toss === 'BAT_FIRST' ? 'bat' : 'bowl'} first, {Math.abs(rel) < 0.05 ? 'level with the average team' : `about ${Math.abs(rel).toFixed(1)} runs ${rel > 0 ? 'better' : 'worse'} than the average team`}. Use this to compare teams, not to predict a result.
                </p>
                <p id="paper-confidence" className="paper-score">
                  {thinPicks.length
                    ? `${thinPicks.length} of the 12 picks have fewer than ${THIN} recent weighted balls with both bat and ball. Treat their ratings and this lineup as uncertain: ${listFmt.format(thinPicks.map(p => P[p].name))}.`
                    : `All 12 picks have at least ${THIN} recent weighted balls with bat or ball. Ratings still do not account for injuries, pitch or opposition.`}
                </p>
              </div>
            </div>

            <div className="sheet-side">
              <p className="eyebrow">Scenario simulator</p>
              <h2>Someone injured?</h2>
              <p className="measure">Rule out one player and see the best team without them. Every answer is a full re-pick, not a like-for-like swap.</p>
              <p id="diff" className="diff" role="status">
                {!out ? 'Nobody is ruled out. Highlighted names are in the twelve.'
                  : !usualSet.has(out) ? `${P[out].name} was not in the twelve, so nothing changes.`
                    : `Without ${P[out].name}: ${diffIn.join(' and ')} ${diffIn.length > 1 ? 'come' : 'comes'} in${diffLost.length ? `, and ${diffLost.join(' and ')} ${diffLost.length > 1 ? 'drop' : 'drops'} out` : ''}. ${diffCost >= 0.1 ? `That costs about ${diffCost} runs.` : diffCost <= -0.1 ? `The model scores this team ${-diffCost} runs higher, because a captain no longer has to start.` : 'The model rates the two teams level.'}${P[out].captain ? ' No captain is fixed in this version.' : ''}`}
              </p>
              <div className="panel-box">
                <div className="panel-head">
                  <span className="panel-title">Squad availability</span>
                  <span className="legend-inline"><span><i className="dot-in" />In twelve</span><span><i className="dot-out" />Ruled out</span></span>
                </div>
                <div id="squad" className="squad" role="group" aria-label="Rule out a player">
                  {Object.keys(P).filter(p => P[p].rated).map(p => (
                    <button
                      key={p}
                      type="button"
                      aria-pressed={p === out}
                      className={[...s.xi, s.impact].includes(p) ? 'in' : undefined}
                      onClick={() => ruleOut(p)}
                    >
                      {P[p].name}
                    </button>
                  ))}
                </div>
                {unrated.length > 0 && (
                  <p id="unrated" className="note">
                    Also in the squad: {listFmt.format(unrated)}. They have never played in the IPL, so there is nothing to rate them on and the model does not pick them.
                  </p>
                )}
              </div>
              <div id="why-not" className="panel-box">
                <h3>Why not him?</h3>
                <p className="note">Pick a player the model left out of its full-strength team.</p>
                <div className="squad" role="group" aria-label="Ask about a player who was left out">
                  {benched.map(p => (
                    <button key={p} type="button" aria-pressed={p === asked} onClick={() => setAsked(p === asked ? '' : p)}>{P[p].name}</button>
                  ))}
                </div>
                <div id="why-text" role="status">
                  {asked && !usualSet.has(asked) && <p>{whyNot(data, team, toss, asked).join(' ')}</p>}
                  {asked && usualSet.has(asked) && <p>{P[asked].name} is in the team for this toss.</p>}
                </div>
              </div>
              <h3>What the coach should know</h3>
              <ul id="briefing" className="briefing">
                {s.briefing.map((b, i) => <li key={i}>{b}</li>)}
              </ul>
            </div>
          </div>
        </section>

        <section id="moves" className="band alt">
          <div className="wrap">
            <div className="section-head">
              <div>
                <p className="eyebrow">Auction &amp; trades</p>
                <h2>New for 2027</h2>
                <p id="moves-text" className="measure">
                  {teamData.name} have {allP.length} players, {allP.filter(q => q.overseas).length} of them from overseas. {allP.find(q => q.captain).name} is captain.{' '}
                  {freshPicked.length
                    ? `Of the ${freshIds.length} newcomers, the model picks ${listFmt.format(freshPicked)}.`
                    : `The model picks none of the ${freshIds.length} newcomers.`}
                </p>
              </div>
              <div id="moves-kpis" className="kpi-strip" aria-label="Squad counts">
                {[['Squad', allP.length], ['Overseas', allP.filter(q => q.overseas).length], ['New picks', freshPicked.length]].map(([k, v]) => (
                  <div key={k} className="kpi-pill"><small>{k}</small><b>{v}</b></div>
                ))}
              </div>
            </div>
            <div className="moves-grid">
              <div className="card-panel">
                <div className="list-head"><h3 className="in-head">In</h3><span id="joined-count" className="count-pill">{joined.length} in</span></div>
                <ul id="joined" className="moved">
                  {joined.map(([p, q]) => (
                    <li key={p}>
                      <b>{q.name}</b> <span>{howMap[q.joined]}</span>
                      {!usualSet.has(p) && <button type="button" className="ask" aria-label={`Why not ${q.name}?`} onClick={() => askWhy(p)}>Why not him?</button>}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="card-panel">
                <div className="list-head"><h3 className="out-head">Out</h3><span id="left-count" className="count-pill">{leftList.length} out</span></div>
                <ul id="left" className="moved">
                  {leftList.map(([n, w]) => <li key={n}><b>{n}</b> <span>{w}</span></li>)}
                </ul>
              </div>
            </div>
          </div>
        </section>

        <section id="bowling" className="band">
          <div className="wrap">
            <p className="eyebrow">20-over allocation</p>
            <h2>Twenty overs, planned</h2>
            <p id="bowl-text" className="measure">
              {seqWho.length} bowlers share the innings. {P[topDeath[0]].name} gets the most of the last five overs, with {topDeath[1].DEATH}. Nobody can bowl more than four.
            </p>
            <div className="table-card">
              <div className="scroll" tabIndex={0} role="region" aria-label="Bowling plan, over by over">
                <table id="overs" className="overs">
                  <thead>
                    <tr>
                      <th scope="col">Bowler</th>
                      {PHASES.map(([, n, k]) => <th key={n} scope="colgroup" colSpan={k}>{n}</th>)}
                      <th scope="col">Overs</th>
                    </tr>
                  </thead>
                  <tbody>
                    {seqWho.map(p => (
                      <tr key={p}>
                        <th scope="row">{P[p].name}</th>
                        {s.sequence.map((b, i) => (
                          <td key={i} className={i === 6 || i === 15 ? 'edge' : undefined}>
                            {b === p && <span className="ov">{i + 1}</span>}
                          </td>
                        ))}
                        <td className="sum">{s.sequence.filter(b => b === p).length}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="action-row">
              <p className="note measure">
                The model decides how many overs each bowler gets in each part of the innings. The order shown inside each part is one legal way to bowl them, with nobody bowling twice in a row.
              </p>
              {has3d && (
                <button id="watch" className="solid" type="button" onClick={() => { groundRef.current?.scrollIntoView(); startInnings(); }}>
                  Watch it on the ground
                </button>
              )}
            </div>
            <h3>If the innings goes wrong</h3>
            <dl id="options" className="options">
              {s.options.map((o, i) => {
                const move = o.best !== o.usual;
                return (
                  <div key={i} className={move ? 'move' : undefined}>
                    <dt>{o.wickets} down after {o.overs} overs</dt>
                    <dd>
                      <b>{move ? `Send ${P[o.best].name} early` : `Stick with ${P[o.usual].name}`}</b>{' '}
                      {move
                        ? `Worth about ${o.gain} runs over ${P[o.usual].name}.${o.balls < THIN ? ' Based on little batting data.' : ''}`
                        : o.cost >= 1
                          ? `Sending ${P[o.closest].name} instead costs about ${o.cost} runs.`
                          : `Sending ${P[o.closest].name} instead makes no real difference.`}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>
        </section>

        <section id="venue" className="band alt">
          <div className="wrap">
            <div className="section-head">
              <div>
                <p className="eyebrow">Ground report</p>
                <h2>Pick the ground</h2>
                <p className="measure">See whether a ground has helped spin or pace, and what that would change in this team.</p>
                <label className="against v-pick">
                  Ground{' '}
                  <select id="v-ground" value={activeVenue} onChange={e => setVenue(e.target.value)}>
                    {Object.entries(groundsMap).map(([k, x]) => (
                      <option key={k} value={k}>{x.city}, {x.name}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div id="v-kpis" className="kpi-strip" aria-label="Ground figures">
                {[['Matches since 2023', vg.matches], ['Average first innings', vg.first], ['Chases won', `${vg.chased} of ${vg.decided}`]].map(([k, v]) => (
                  <div key={k} className="kpi-pill"><small>{k}</small><b>{v}</b></div>
                ))}
              </div>
            </div>
            <p id="v-text" className="duel duel-card" role="status">
              <b>{vHelps}</b>{' '}
              <span>
                {vSize < 0.1 ? 'Neither has done better here than usual.' : `${vg.edge > 0 ? 'Spin' : 'Pace'} has been about ${vSize.toFixed(1)} runs an over better here than usual, measured against ${vg.edge > 0 ? 'pace' : 'spin'}, with wickets counted.`}
                {vg.matches < 15 ? ` Only ${vg.matches} matches since 2023, so treat this with care.` : ''}
              </span>
              <span>
                <i>For {teamData.name}</i>{' '}
                {out ? 'Worked out with everyone fit, so clear the ruled-out player to see it.'
                  : `${vChange.in.length ? `Bring in ${listFmt.format(vChange.in.map(p => P[p].name))} for ${listFmt.format(vChange.out.map(p => P[p].name))}. ${vChange.gain < 0.05 ? 'That makes almost no difference.' : `Worth about ${vChange.gain} runs, if you trust the ground.`}` : 'Keep the same twelve.'}${vWas === vNow ? ` Spin still bowls ${vNow} of the 20 overs.` : ` Spin bowls ${vNow} of the 20 overs, not ${vWas}.`}`}
              </span>
            </p>
            <p className="note measure">
              This is advice, not the team above. In IPL 2025 and 2026, grounds that had helped spin or pace usually kept doing so. But when the model picked teams for the ground, they matched the real teams slightly less often: 9.17 of 12 names against 9.20. So the team sheet does not use it.
            </p>
            <h3>This team at this ground</h3>
            <div className="table-card">
              <div className="scroll" tabIndex={0} role="region" aria-label="Player records at this ground">
                <table id="v-players" className="mp-bowlers v-players">
                  <thead><tr><th scope="col">Player</th><th scope="col">Batting</th><th scope="col">Bowling</th></tr></thead>
                  <tbody>
                    {[...new Set([...s.order, ...s.xi, s.impact])].map(p => {
                      const { bat: b, bowl: w } = vg.records[p] ?? {};
                      return (
                        <tr key={p}>
                          <th scope="row">{P[p].name}</th>
                          <td>{b?.[1] ? `${b[0]} off ${b[1]}, out ${b[2]}` : 'None'}</td>
                          <td>{w?.[0] ? `${w[2]} for ${w[1]} in ${Math.floor(w[0] / 6)}${w[0] % 6 ? `.${w[0] % 6}` : ''} overs` : P[p].bowls ? 'None' : ''}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            <p className="note measure">
              All IPL seasons, and history only. A player&apos;s own record at a ground told us little or nothing about later matches there. Our data has no pitch reports, dew, weather or boundary sizes.
            </p>
          </div>
        </section>

        <section id="match-plan" className="band">
          <div className="wrap">
            <p className="eyebrow">Head-to-head strategy</p>
            <h2>Plan the match</h2>
            <p className="measure">Choose an opponent, then plan either innings. Each side uses the team and overs the model picked for it.</p>
            <div className="matchup-bar">
              <label className="against">
                Your team{' '}
                <select id="mp-team" value={team} onChange={e => chooseTeam(e.target.value)}>
                  {teams.map(k => <option key={k} value={k}>{data.teams[k].name}</option>)}
                </select>
              </label>
              <span className="vs-badge" aria-hidden="true">vs</span>
              <label className="against">
                Against{' '}
                <select id="mp-foe" value={foe} onChange={e => { stopDuel(); const k = e.target.value; setFoe(k); if (side !== team) setSide(k); stageRef.current?.versus(k); }}>
                  {teams.filter(k => k !== team).map(k => <option key={k} value={k}>{data.teams[k].name}</option>)}
                </select>
              </label>
              <div className="seg" id="mp-side" role="group" aria-label="Batting side">
                {[team, foe].map(k => (
                  <button key={k} type="button" aria-pressed={side === k} onClick={() => setSide(k)}>
                    {SHORT[k]} batting
                  </button>
                ))}
              </div>
            </div>

            <div className="panel-box mp-card">
              <div className="mp-head">
                <h3 id="mp-title">{SHORT[side]} batting, {SHORT[mp.bowls]} bowling</h3>
                <div className="bar-legend" aria-hidden="true">
                  <span><i className="sw pos" />Batters gain</span>
                  <span><i className="sw neg" />Bowlers gain</span>
                </div>
              </div>
              <p id="mp-text" className="measure" role="status">
                {mpKnown.length > 1 ? (
                  <>
                    {SHORT[side]} should take on <b>{mp.B[mpKnown[0].w].name}</b>, planned for {mpKnown[0].overs.length > 1 ? 'overs' : 'over'} {overList(mpKnown[0])}, and play <b>{mp.B[mpKnown.at(-1).w].name}</b> with more care. {SHORT[mp.bowls]} should keep {mp.B[mpKnown.at(-1).w].name} for {mpKnown.at(-1).overs.length > 1 ? 'overs' : 'over'} {overList(mpKnown.at(-1))}.
                  </>
                ) : (
                  'There is too little data on these bowlers to say whom to attack.'
                )}
              </p>
              <div className="scroll" tabIndex={0} role="region" aria-label="Planned bowlers comparison">
                <table id="mp-bowlers" className="mp-bowlers">
                  <thead>
                    <tr><th scope="col">Bowler</th><th scope="col">Overs</th><th scope="col">Runs an over for the batters</th></tr>
                  </thead>
                  <tbody>
                    {mp.rows.map(r => (
                      <tr key={r.w} className={r.thin ? 'thin' : undefined}>
                        <th scope="row">
                          {mp.B[r.w].name}
                          {r.thin && <small>Little recent IPL data</small>}
                        </th>
                        <td>{r.overs.map(o => o + 1).join(', ')}</td>
                        <td>
                          <div>
                            <span className="mp-bar" aria-hidden="true">
                              <i className={r.edge < 0 ? 'less' : 'more'} style={{ width: `${((Math.abs(r.edge) / mpTop) * 50).toFixed(1)}%` }} />
                            </span>
                            <b title={`${Math.abs(r.edge).toFixed(1)} runs an over ${r.edge < 0 ? 'fewer' : 'more'} than this attack's average`}>
                              {signed(+r.edge.toFixed(1))}
                            </b>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="note measure">
                Each bar is the runs per over the batters should gain or lose compared with this attack&apos;s average over, with wickets counted. It uses the ratings of the batters likely to be in at that stage. The gaps are small, and one over can go either way.
              </p>
            </div>

            <div className="cost-card">
              <div>
                <h3>What a wicket costs</h3>
                <p className="measure">From every full first innings since 2023: how many runs teams still added from each position.</p>
                <div className="mp-when">
                  <label><span>Overs gone</span> <b id="mp-over-n">{mpOver}</b><input id="mp-over" type="range" min={0} max={19} value={mpOver} onChange={e => setMpOver(+e.target.value)} /></label>
                  <label><span>Wickets down</span> <b id="mp-down-n">{mpDown}</b><input id="mp-down" type="range" min={0} max={9} value={mpDown} onChange={e => setMpDown(+e.target.value)} /></label>
                </div>
              </div>
              <p id="mp-cost" className="duel cost-readout" role="status">
                <b>{wicketCost < 0.5 ? 'A wicket costs almost nothing here' : `A wicket costs about ${Math.round(wicketCost)} ${Math.round(wicketCost) === 1 ? 'run' : 'runs'}`}</b>
                <span>
                  Teams went on to add about {Math.round(wicketNow)} more from {mpDown} down after {mpOver} {mpOver === 1 ? 'over' : 'overs'}.{' '}
                  {wicketCost < 3 ? 'Attack: wickets are cheap.' : wicketCost < 9 ? 'Pick your moments: attack the weaker bowlers, and let the better ones go.' : 'Be careful: losing a wicket hurts more than a quiet over.'}
                  {wicketCost >= 0.5 ? ` A shot that adds a 10% chance of getting out needs to bring about ${(wicketCost / 10).toFixed(1)} extra runs to be worth it.` : ''}
                </span>
              </p>
            </div>

            <h3>How the batters have done against each kind of bowling</h3>
            <div className="table-intro">
              <p className="measure">
                Strike rate in T20 internationals and 19 leagues, with balls faced in brackets and the number of times out. Hatched cells have under 60 balls. Only bowlers in the ten current squads are counted, because we do not know how everyone else bowls.
              </p>
              <div className="sample-legend" aria-hidden="true">
                <span><i className="cell-key firm" />60+ balls</span>
                <span><i className="cell-key faint hatched" />Low sample (&lt;60)</span>
              </div>
            </div>
            <div className="table-card">
              <div className="scroll" tabIndex={0} role="region" aria-label="Batters against kinds of bowling">
                <table id="mp-types" className="matrix">
                  <thead>
                    <tr>
                      <td />
                      {data.plan.types.map(t => <th key={t} scope="col">{KINDS[t]}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {mp.order.map(b => (
                      <tr key={b}>
                        <th scope="row">{mp.A[b].name}</th>
                        {(data.plan.records[b] ?? data.plan.types.map(() => [0])).map(([n, r, outs], i) =>
                          n ? (
                            <td key={i} className={n < 60 ? 'faint' : 'firm'}>
                              {Math.round((100 * r) / n)} <small>({n})</small> <small>out {outs}</small>
                            </td>
                          ) : (
                            <td key={i} className="faint">None</td>
                          )
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <p className="note measure">
              This is history, not a forecast. Over 42,799 balls of IPL 2023 to 2026, a batter&apos;s earlier record against a kind of bowling told us almost nothing about the next season, so it does not affect the plan above. Our data has no ball speeds, lengths, shot directions, pitch, dew or fielder speeds, so the plan leaves them out.
            </p>
          </div>
        </section>

        <div ref={duelsAnchorRef}>
          <FieldExplorer
            data={data}
            photos={photos}
            team={team}
            foe={foe}
            side={side}
            phase={phase}
            plan={plan}
            match={match}
            score={score}
            customSpots={customSpots}
            slowOverRate={slowOverRate}
            has3d={has3d}
            activeDuel={lastDuel[pairKey] ?? null}
            onTeam={chooseTeam}
            onFoe={k => { stopDuel(); setFoe(k); if (side !== team) setSide(k); stageRef.current?.versus(k); setCustomSpots(null); }}
            onSide={k => { setSide(k); setCustomSpots(null); }}
            onPhase={setPhase}
            onPlan={setPlan}
            onMatch={setMatch}
            onScore={setScore}
            onCustomSpots={setCustomSpots}
            onSlowOverRate={setSlowOverRate}
            onSelectDuel={(b, w) => { setLastDuel(prev => ({ ...prev, [pairKey]: [b, w] })); setCustomSpots(null); }}
            onStartDuel={startDuel}
          />
        </div>

        <RecordsSection data={data} stats={stats} photos={photos} />

        <section id="proof" className="band">
          <div className="wrap">
            <div className="proof-grid">
              <div>
                <p className="eyebrow">Backtest · IPL 2025 &amp; 2026</p>
                <h2>Does it beat the coach? No evidence that it does</h2>
                <p className="measure">We re-picked teams for the 148 matches of IPL 2025 and 2026, using only what was known before each one, then counted how many of the 12 names matched the team that played.</p>
                <p className="measure">The model shared 9.2 names on average. Picking at random shares 7.2. Simply repeating the last team shares 10.5, so habit still predicts selection better than the model does.</p>
                <p className="measure">The team the model scored higher won 53.2% of 124 matches. That is too close to a coin toss to claim anything.</p>
                <div className="proof-kpis">
                  <div className="stat-tile"><small>Random 12</small><strong>7.2</strong><span>of 12 names</span></div>
                  <div className="stat-tile active"><small>Model (271 sheets)</small><strong>9.2</strong><span>of 12 names</span></div>
                  <div className="stat-tile"><small>Repeat last team</small><strong>10.5</strong><span>of 12 names</span></div>
                  <div className="stat-tile"><small>Higher score won</small><strong>53.2%</strong><span>of 124 matches</span></div>
                </div>
              </div>
              <figure className="hist-card">
                <figcaption>Team sheets by names shared with the real team, out of 12</figcaption>
                <div id="hist" className="hist">
                  {[[7.2, 'Random', ''], [9.2, 'Model', 'us'], [10.5, 'Last team', '']].map(([x, name, c]) => (
                    <p key={name} className={`mean ${c}`} style={{ left: `${(((x - histRows[0][0] + 0.5) / histRows.length) * 100).toFixed(2)}%` }}>
                      {name}<b>{x}</b>
                    </p>
                  ))}
                  {histRows.map(([k, n]) => (
                    <div key={k}>
                      <b>{n}</b>
                      <i style={{ height: `${((n / histMax) * 13.5).toFixed(2)}rem` }} />
                      <span>{k}</span>
                    </div>
                  ))}
                </div>
              </figure>
            </div>
          </div>
        </section>

        <section id="how" className="band alt">
          <div className="wrap">
            <p className="eyebrow">Behind the picks</p>
            <h2>How it works</h2>
            <ol className="how">
              <li><h3>Collect</h3><p>Every ball of {data.meta.matches.toLocaleString()} IPL matches comes from Cricsheet and goes into a DuckDB database.</p></li>
              <li><h3>Rate</h3><p>Each player gets batting and bowling ratings for the powerplay, middle and last five overs. Recent matches count more, and a player with little data is rated cautiously.</p></li>
              <li><h3>Pick</h3><p>An exact optimizer (a mixed-integer linear program) chooses the eleven, Impact Player, batting order and overs together. It cannot break the IPL rules on overseas players, overs or keepers.</p></li>
              <li><h3>Check</h3><p>The method re-picked two past seasons using only earlier matches. <a href="#proof">The results</a> are shown, including where it falls short.</p></li>
            </ol>
            <p className="measure"><b>Built with</b> Python, DuckDB and SciPy for the model, and React, Three.js and Vite for this site. No AI chooses or changes a player.</p>
            <p className="measure">Made by <b>Sai Teja Ragula</b>. <a href="https://github.com/dhonitheja/Cric-Analyst">See the code on GitHub</a>.</p>
          </div>
        </section>
      </main>

      <footer className="foot">
        <div className="wrap foot-grid">
          <div>
            <p className="foot-brand">IPL AI Analyst</p>
            <p id="source">
              Built on {data.meta.balls.toLocaleString()} balls from {data.meta.matches.toLocaleString()} IPL matches up to {metaDay}. Ball-by-ball data from <a href="https://cricsheet.org">Cricsheet</a>, used under the Open Data Commons Attribution License.
            </p>
            <p>This is an independent project with no link to the IPL, the BCCI or any team.</p>
          </div>
          <div>
            <p>Squads are for IPL 2027, taken from team announcements, Wikipedia, a fan site and press reports after the 16 December 2026 auction. Injuries, replacements and late withdrawals are not included. Overseas and wicketkeeper flags were entered by hand. The model knows nothing about pitch, dew, weather or injuries.</p>
            <p>The figures are generic poses, not likenesses. Batting hands and bowling styles come mostly from Wikipedia. In the 3D scenes the deliveries and shots are for show, and so are the fields in &quot;Play 20 overs&quot;: the model does not predict single balls.</p>
            <details>
              <summary>Photo credits</summary>
              <p>Photos come from Wikimedia Commons and are shown smaller and cropped. They do not mean the player or photographer supports this site. Players without a free photo show initials.</p>
              <ul id="credits">
                {Object.entries(photos).map(([p, ph]) => (
                  <li key={p}>{namedPlayers[p] ?? p}: <Credit photo={ph} /></li>
                ))}
              </ul>
            </details>
          </div>
        </div>
      </footer>

      <div className="dock" role="group" aria-label="Choose the match">
        <select id="team-pick" aria-label="Team" value={team} onChange={e => chooseTeam(e.target.value)}>
          {teams.map(k => <option key={k} value={k}>{data.teams[k].name}</option>)}
        </select>
        <div className="seg" id="teams" role="group" aria-label="Team">
          {teams.map(k => (
            <button key={k} type="button" title={data.teams[k].name} aria-label={data.teams[k].name} aria-pressed={team === k} onClick={() => chooseTeam(k)}>
              {k.toUpperCase()}
            </button>
          ))}
        </div>
        <span className="dock-sep" aria-hidden="true" />
        <div className="seg" id="toss" role="group" aria-label="Toss">
          {Object.entries(TOSS).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              aria-pressed={toss === k}
              onClick={() => {
                if (k !== toss) {
                  stopInnings();
                  stopDuel();
                  setToss(k);
                  setSwapped(false);
                  setPicked(null);
                  stageRef.current?.focus(null);
                }
              }}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
