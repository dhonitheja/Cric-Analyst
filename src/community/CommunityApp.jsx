/* The Dugout: a private club for up to ten friends. The part of the page shown comes from the address, so links and the Back button work. */
import { useEffect, useMemo, useState } from 'react';
import { Chrome, Foot } from '../shared/Chrome.jsx';
import { BadgeArt, Bricks, Friend, Jersey, Tipsy, TipsyAlone } from '../shared/Art.jsx';
import { Swatch } from '../shared/Result.jsx';
import { getMe, pickTeam, setMe, useMe } from '../shared/me.js';
import { BADGES, table, verdictLine } from '../shared/record.js';
import { SHORT } from '../analyst/helpers.js';
import { GAMES } from '../engine/sim.js';
import { newCode } from '../engine/link.js';
import { agreed } from './club.js';
import { pool } from './auction.js';
import { call } from './calls.js';
import { CallCard } from './CallCard.jsx';
import { Dialog } from './Dialog.jsx';
import { Rooms, when } from './Rooms.jsx';
import { Leagues } from './League.jsx';
import { Auctions } from './Auction.jsx';
import { Predictions } from './Predict.jsx';
import { clubs } from './results.js';
import { useClub } from './useClub.js';

const read = () => { try { return decodeURIComponent(location.hash.slice(1)); } catch { return ''; } };
const isRoom = h => h === 'pavilion' || /^[mp]-/.test(h), go = id => { location.hash = encodeURIComponent(id); };
const TABS = [['', 'Dressing room'], ['pavilion', 'Talk'], ['predict', 'Predictions'], ['league', 'League'], ['auction', 'Auction'], ['analyst', 'Beat the Analyst']];
const PLAYABLE = ['quick', 'super', 'gully', 'series'], OLD = 3 * 36e5;

/** Name and team, asked once, before anything that other people will see. */
function Who({ onDone }) {
  const me = useMe(), [name, setName] = useState(me.name), [team, setTeam] = useState(me.team || 'mi');
  return (
    <form onSubmit={e => { e.preventDefault(); if (!name.trim()) return; setMe({ name: name.trim() }); pickTeam(team); onDone(); }}>
      <label>Your name<input required maxLength={18} autoComplete="nickname" value={name} onChange={e => setName(e.target.value)} /></label>
      <label>Your team<select value={team} onChange={e => setTeam(e.target.value)}>{Object.entries(SHORT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <button className="btn" type="submit">That is me</button>
    </form>
  );
}
function Challenge({ friends, onSend, first }) {
  const [mode, setMode] = useState(first.mode ?? 'quick'), [to, setTo] = useState(first.to ?? '');
  return (
    <form onSubmit={e => { e.preventDefault(); onSend({ mode, to }); }}>
      <label>Match<select value={mode} onChange={e => setMode(e.target.value)}>{PLAYABLE.map(k => <option key={k} value={k}>{GAMES[k].name}</option>)}</select></label>
      {friends.length > 0 && <label>Who<select value={to} onChange={e => setTo(e.target.value)}><option value="">Anyone in the club</option>{friends.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
      <button className="btn red" type="submit">Open the match</button>
      <p className="fine">The match opens in a new tab. Keep it open: your browser keeps the score. {friends.length ? 'Your club sees the challenge here.' : 'You get a link to send your friend.'}</p>
    </form>
  );
}
function Join({ onMatch, onClub }) {
  const [code, setCode] = useState(''), ok = /^[A-Za-z]{6}$/.test(code);
  return (
    <form onSubmit={e => { e.preventDefault(); if (ok) onMatch(code.toUpperCase()); }}>
      <label>Six-letter code<input className="code" required maxLength={6} pattern="[A-Za-z]{6}" title="Six letters" autoComplete="off" autoCapitalize="characters" spellCheck={false} value={code} onChange={e => setCode(e.target.value)} /></label>
      <div className="btns"><button className="btn red" type="submit" disabled={!ok}>Join a match</button><button className="btn" type="button" disabled={!ok} onClick={() => onClub(code.toUpperCase())}>Join a club</button><button className="btn line" type="button" disabled={!ok} onClick={() => { location.href = `game.html?watch=${code.toUpperCase()}`; }}>Watch a match</button></div>
    </form>
  );
}
function NewClub({ onMake }) {
  const [name, setName] = useState('');
  return <form className="new-club" onSubmit={e => { e.preventDefault(); if (name.trim()) onMake(name.trim()); }}><label>Club name<input required maxLength={40} placeholder="Block C Cricket Board" value={name} onChange={e => setName(e.target.value)} /></label><button className="btn" type="submit">Start the club</button></form>;
}

function HeadToHead({ members, results }) {
  const [a, setA] = useState(members[0]?.id), [b, setB] = useState(members[1]?.id), pair = results.filter(m => m.sides.some(s => s.id === a) && m.sides.some(s => s.id === b)), wins = id => pair.filter(m => m.winner !== null && m.sides[m.winner].id === id).length;
  const pick = (v, set, not, label) => <select aria-label={label} value={v} onChange={e => set(e.target.value)}>{members.filter(m => m.id !== not).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select>;
  return <section className="h2h"><h2>Head to head</h2><div>{pick(a, setA, b, 'First player')}<p className="mono">{wins(a)}&ndash;{wins(b)}</p>{pick(b, setB, a, 'Second player')}</div>{!pair.length && <p className="fine">These two have not finished a match yet.</p>}</section>;
}

function DressingRoom({ C, dares, onChallenge, onLeave, ask }) {
  const { club, code, me, online, state } = C, members = club.order.map(id => club.members[id]).filter(m => !m.left), results = Object.values(club.results).sort((x, y) => y.at - x.at), done = agreed(club), board = table(done).slice(0, 5), [copied, setCopied] = useState(false), [name, setName] = useState('');
  const invite = `${location.origin}${location.pathname}#join-${code}`, text = `Join ${club.name || 'my club'} in the Dugout. Big talk, short matches: ${invite}`;
  const copy = async () => { try { await navigator.clipboard.writeText(invite); setCopied(true); } catch { prompt('Copy this link', invite); } };
  return (
    <>
      <section className="bench-wrap" aria-labelledby="club">
        <div className="lead"><h2 id="club">{club.name || 'Your club'}</h2><p role="status">{{ joining: 'Finding the others\u2026', waiting: 'Reading the club from the others\u2026', live: online.length > 1 ? `${online.length} of ${members.length} here now` : 'Nobody else is here right now', off: 'Could not connect. You may be offline, or this network may be blocking it. Try mobile data or another Wi-Fi. Messages wait in this browser.' }[state]}</p></div>
        <ul className="bench">
          {members.map(m => <li key={m.id} className={online.includes(m.id) ? 'here' : ''}><Jersey team={m.team} name={m.name} number={m.number} look={m.look} /><b>{m.name}</b>{m.nick && <small>{m.nick}</small>}<span className="pins">{m.shown.map(b => BADGES.some(x => x.id === b) && <BadgeArt key={b} id={b} />)}</span>{m.id === me ? <a href="profile.html">Your profile</a> : <button type="button" onClick={() => onChallenge({ to: m.id })}>Challenge</button>}<i>{online.includes(m.id) ? 'Here' : 'Away'}</i></li>)}
          {members.length < 10 && <li className="space"><span aria-hidden="true">+</span><b>Room for {10 - members.length} more</b></li>}
        </ul>
        <div className="invite"><p>Club code <b className="mono">{code}</b></p><a className="btn" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">Invite on WhatsApp</a><button type="button" className="btn line" onClick={copy}>{copied ? 'Link copied' : 'Copy invite link'}</button></div>
      </section>
      <div className="spread">
        <section id="open"><h2>On the pitch</h2>
          {dares.length ? <ul className="dares">{dares.map(d => { const by = club.members[d.by]; return (
            <li key={d.code} className={d.to === me ? 'for-me' : ''}><Swatch team={by.team} /><p><b>{d.by === me ? 'You' : by.name}</b> {d.to ? <>challenged <b>{d.to === me ? 'you' : club.members[d.to].name}</b></> : 'will play anyone'}<small>{GAMES[d.rules.mode].name}, {when(d.at)}</small></p>
              {d.by === me ? <><a className="btn line" href={d.host} target="_blank" rel="noopener">Open it</a><button type="button" className="quiet" onClick={() => C.send({ k: 'dare-off' })}>Call it off</button></> : <>{(!d.to || d.to === me) && <a className="btn red" href={d.join} target="_blank" rel="noopener">Accept</a>}<a className="btn line" href={d.watch} target="_blank" rel="noopener">Watch</a></>}
            </li>); })}</ul> : <p>No challenges out. Someone has to start it.</p>}
          <button type="button" className="btn red" onClick={() => onChallenge({})}>Challenge the club</button>
        </section>
        <section><h2>Results</h2>
          {results.length ? <ul className="club-results">{results.slice(0, 8).map(r => <li key={r.card.id}>{r.agreed ? <a href={`result.html#${encodeURIComponent(r.card.id)}`}>{verdictLine(r.card)}</a> : <span>{verdictLine(r.card)} <small>Waiting for the other player to confirm</small></span>}{r.card.sides.some(s => s.id === me) && <button type="button" className="quiet" onClick={() => onChallenge({ to: r.card.sides.find(s => s.id !== me)?.id, mode: PLAYABLE.includes(r.card.mode) ? r.card.mode : 'quick' })}>Rematch</button>}</li>)}</ul> : <p>Nothing finished yet. A result counts once both players&rsquo; browsers report the same score.</p>}
          {board.length > 0 && <><h3>Club table</h3><ol className="mini-table">{board.map((r, i) => <li key={r.id}><span className="mono">{i + 1}</span><Swatch team={r.team} /><b>{r.name}</b><span className="mono">{r.won} won</span></li>)}</ol></>}
        </section>
      </div>
      {members.length > 1 && <HeadToHead members={[...members].sort((x, y) => (y.id === me) - (x.id === me))} results={done} />}
      <details className="club-more">
        <summary>Club settings</summary>
        {C.all.length > 1 && <label>Your clubs<select value={code} onChange={e => C.open(e.target.value)}>{C.all.map(c => <option key={c} value={c}>{c === code ? club.name || c : c}</option>)}</select></label>}
        {club.founder === me && <form onSubmit={async e => { e.preventDefault(); if (name.trim() && await C.send({ k: 'club', name })) setName(''); }}><label>Rename the club<input maxLength={40} value={name} placeholder={club.name} onChange={e => setName(e.target.value)} /></label><button className="btn line" type="submit">Rename</button></form>}
        <div className="btns"><button type="button" className="btn line" onClick={() => ask('club')}>Start another club</button><button type="button" className="btn line" onClick={onLeave}>Leave this club</button></div>
        <p className="fine">The club lives in its members&rsquo; browsers, not on a server. Members swap news whenever two of them are here at the same time, encrypted, through free public relays. Anyone with the code can join and read it, so share it only with friends.</p>
      </details>
    </>
  );
}

export function BeatTheAnalyst({ data }) {
  const me = useMe(), [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9)), [kind, setKind] = useState(''), c = useMemo(() => call(data, seed, kind || undefined), [data, seed, kind]);
  const next = k => { setKind(k); setSeed(Math.floor(Math.random() * 1e9)); };
  return (
    <>
      <div className="lead"><h1>Beat the Analyst</h1><p>Real squads, real ratings, one decision. The model has seen every IPL ball since 2008. You have a feeling.</p></div>
      <div className="beat"><div className="slip">{c ? <CallCard key={seed} data={data} call={c} heading="h2" /> : <p>No decision to make there. Try another.</p>}<button type="button" className="btn" onClick={() => next(kind)}>Next decision</button></div>
        <aside><p className="big-points mono">{me.points}</p><p>strategy points</p><p>You and the analyst have agreed {me.agreed} {me.agreed === 1 ? 'time' : 'times'}.</p>
          <label>Decisions about<select value={kind} onChange={e => next(e.target.value)}><option value="">Everything</option><option value="over">Who bowls</option><option value="pick">Who plays</option><option value="field">The field</option><option value="par">The score</option></select></label></aside></div>
    </>
  );
}

export function CommunityApp() {
  const [data, setData] = useState(null), [photos, setPhotos] = useState({}), [error, setError] = useState(''), [hash, setHash] = useState(read), [dialog, setDialog] = useState(null), player = useMe();
  const players = useMemo(() => (data ? pool(data) : null), [data]), C = useClub(players), { club, me, mine, code, send } = C;
  useEffect(() => {
    const ok = r => { if (!r.ok) throw new Error(r.status); return r.json(); };
    fetch('data.json').then(ok).then(setData).catch(() => setError('Could not load the teams. Refresh the page to try again.')); fetch('photos.json').then(ok).then(setPhotos).catch(() => {});
    const on = () => { setHash(read()); scrollTo(0, 0); }; addEventListener('hashchange', on); return () => removeEventListener('hashchange', on);
  }, []);
  const groups = useMemo(() => Object.fromEntries(clubs().map(g => [g.code, g.club.name])), [C.all, code]);
  const close = () => setDialog(null);
  /** Runs it now, or once this player has a name. */
  const named = run => { if (getMe().name.trim()) run(); else setDialog({ k: 'who', run }); };
  const enter = c => named(() => { C.open(c); go(''); });
  useEffect(() => { const c = /^join-([A-Za-z]{6})$/.exec(hash)?.[1]?.toUpperCase(); if (c) { history.replaceState(null, '', location.pathname); setHash(''); if (!C.all.includes(c)) setDialog({ k: 'invited', code: c }); else C.open(c); } }, [hash]);
  useEffect(() => { if (hash === 'play' && data) setDialog(d => d ?? { k: 'dare', first: {} }); }, [hash, data]);

  const friends = club.order.map(id => club.members[id]).filter(m => !m.left && m.id !== me);
  const link = d => { const q = `&mode=${d.rules.mode}&club=${code}${d.fixture ? `&fixture=${encodeURIComponent(d.fixture)}` : ''}`; return { ...d, host: `game.html?host=${d.code}${q}`, join: `game.html?room=${d.code}${q}`, watch: `game.html?watch=${d.code}` }; };
  const dares = club.dares.filter(d => Date.now() - d.at < OLD && club.members[d.by] && !club.members[d.by].left).map(link).reverse();
  const challenge = async ({ mode = 'quick', to = '', fixture = '' }) => {
    const tab = window.open('', '_blank'), d = { code: newCode(), rules: { mode }, fixture }, url = code && mine ? link(d).host : `game.html?host=${d.code}&mode=${mode}`;
    if (tab) { tab.opener = null; tab.location.href = new URL(url, location.href).href; } else location.href = url;
    if (code && mine) await send({ k: 'dare', code: d.code, rules: { mode, lobby: true }, to, fixture });
  };
  const again = async o => { const old = dares.find(d => d.by === me && d.fixture === o.fixture); if (old) window.open(old.host, '_blank', 'noopener'); else await challenge(o); };
  const leave = () => setDialog({ k: 'leave' });
  useEffect(() => { const t = document.querySelector('.dug-tabs [aria-current]'); if (t) t.parentElement.scrollLeft = t.offsetLeft - t.parentElement.offsetLeft - 40; });
  const tab = isRoom(hash) ? 'pavilion' : ['predict', 'league', 'auction', 'analyst'].includes(hash) ? hash : '';
  const nav = <nav className="dug-tabs" aria-label="The Dugout">{TABS.map(([k, l]) => <a key={k} href={`#${k}`} aria-current={tab === k ? 'page' : undefined}>{l}</a>)}</nav>;
  const needClub = what => <div className={tab ? 'nothing need' : 'need-one'}>{tab && <TipsyAlone />}<div><h2>{what} needs a club</h2><p>A club is just you and your friends. It takes a name and nothing else. You can start one alone and invite people later.</p><NewClub onMake={n => named(() => C.create(n))} /><button type="button" className="quiet" onClick={() => setDialog({ k: 'join' })}>I have a club code</button></div></div>;
  const waiting = code && !mine, full = waiting && C.full;
  const joining = <p className="slip" role="status">{full ? 'This club already has ten people.' : player.name ? (C.state === 'off' ? 'Could not connect. You may be offline, or this network may be blocking it. Try mobile data or another Wi-Fi. This page keeps trying.' : C.state === 'waiting' ? (C.online.length ? 'Reading the club before you go in\u2026' : 'Nobody from this club is here yet. You go in as soon as one of them opens it, so ask a friend to open the page.') : 'Joining the club\u2026') : 'Tell the club who you are first.'} {!player.name && <button type="button" className="btn" onClick={() => setDialog({ k: 'who', run() {} })}>Set your name</button>} {(full || C.state !== 'live') && <button type="button" className="btn" onClick={C.leave}>Close it</button>}</p>;

  if (!data) return <><Chrome page="community" /><main id="main" className="page"><p role="status">{error || 'Putting the kettle on\u2026'}</p></main></>;
  return (
    <>
      <Chrome page="community" />
      {tab === 'pavilion' && mine ? <main id="main" className="community">{nav}<Rooms data={data} photos={photos} club={club} me={me} asked={hash} go={go} send={send} onChallenge={() => setDialog({ k: 'dare', first: {} })} /></main> : (
        <main id="main" className={`page dugout ${tab ? '' : 'front-of'}`}>
          {!tab && (
            <section className="dug-hero">
              <div><h1>Big Talk. Two Overs.</h1><p>Everyone is a cricket expert until it&rsquo;s their turn to bat.</p>
                <div className="btns"><button type="button" className="btn red" onClick={() => setDialog({ k: 'dare', first: {} })}>Challenge a friend</button><button type="button" className="btn" onClick={() => setDialog({ k: 'join' })}>Join with code</button><a className="btn line" href="game.html?mode=nets">Practise solo</a></div></div>
              <svg className="dug-art" viewBox="0 0 470 203" aria-hidden="true">
                <path d="M0 200H470" stroke="#fcf6e7" strokeWidth="3" opacity=".35" />
                <Bricks x={112} y={200} /><Friend x={70} y={200} pose="bat" shirt="#eab747" shorts="#14213d" cap="#c53524" />
                <Friend x={250} y={200} pose="cheer" shirt="#c53524" shorts="#fcf6e7" skin="#6f4327" /><Friend x={340} y={200} pose="field" shirt="#4f8fd0" shorts="#fcf6e7" skin="#a5714b" flip /><Tipsy x={410} y={200} />
              </svg>
            </section>
          )}
          {nav}
          {C.note && <p className="slip" role="alert">{C.note}</p>}
          {code && C.outside && <p className="slip" role="alert">The others&rsquo; browsers have no place for you in this club: it already has ten people. What you write here does not reach them.</p>}
          {code && !C.saving && <p className="slip" role="alert">This browser has no room left to save the club. Keep this page open: what is new here is gone when you close it, unless a friend has it too.</p>}
          {code && C.back && <p className="slip" role="status">Part of this club&rsquo;s saved copy was damaged. What was still good is here, and the rest comes back from your friends when they are online. The damaged copy has not been deleted.</p>}
          {tab === 'analyst' ? <BeatTheAnalyst data={data} />
            : !code ? needClub({ '': 'The dressing room', pavilion: 'Talking', predict: 'The prediction room', league: 'A league', auction: 'An auction' }[tab])
              : waiting ? joining
                : tab === 'predict' ? <Predictions key={code} data={data} C={C} groups={groups} onNew={() => setDialog({ k: 'club' })} />
                : tab === 'league' ? <Leagues club={club} me={me} online={C.online} send={send} dares={dares} onPlay={again} />
                  : tab === 'auction' ? <Auctions data={data} photos={photos} players={players} club={club} me={me} online={C.online} send={send} />
                    : <DressingRoom key={code} C={C} dares={dares} onChallenge={first => setDialog({ k: 'dare', first })} onLeave={leave} ask={k => setDialog({ k })} />}
        </main>
      )}
      {tab !== 'pavilion' && <Foot />}
      {dialog?.k === 'who' && <Dialog title="Who are you?" onClose={close}><Who onDone={() => { const { run } = dialog; close(); run(); }} /></Dialog>}
      {dialog?.k === 'dare' && <Dialog title="Challenge a friend" onClose={close}><Challenge friends={mine ? friends : []} first={dialog.first} onSend={o => { close(); if (hash === 'play') go(''); challenge(o); }} /></Dialog>}
      {dialog?.k === 'join' && <Dialog title="Join with code" onClose={close}><Join onMatch={c => { location.href = `game.html?room=${c}`; }} onClub={c => { close(); enter(c); }} /></Dialog>}
      {dialog?.k === 'club' && <Dialog title="Start a club" onClose={close}><NewClub onMake={n => { close(); named(() => C.create(n)); }} /></Dialog>}
      {dialog?.k === 'invited' && <Dialog title="You are invited" onClose={close}><p>A friend wants you in their club, <b className="mono">{dialog.code}</b>. Members will see your name, team, shirt, badges and club results.</p><button type="button" className="btn red" onClick={() => { const c = dialog.code; close(); enter(c); }}>Join the club</button></Dialog>}
      {dialog?.k === 'leave' && <Dialog title="Leave the club?" onClose={close}><p>{club.name || 'The club'} is removed from this browser, with its talk and results. Your own match history stays. You can come back with the code <b className="mono">{code}</b>.</p><button type="button" className="btn red" onClick={() => { close(); C.leave(); }}>Leave the club</button></Dialog>}
    </>
  );
}
