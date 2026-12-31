/* The talking half of the Dugout: rooms, messages, stickers, cards and polls. Everything here comes from the club's notebook. */
import { useEffect, useRef, useState } from 'react';
import { TEAM_SHIRT } from '../shared/Avatar.jsx';
import { Jersey } from '../shared/Art.jsx';
import { useDay } from '../shared/me.js';
import { SHORT, TOSS } from '../analyst/helpers.js';
import { Card, Poll, Tug } from './Cards.jsx';
import { Dialog } from './Dialog.jsx';
import { Fun, NAMES, Sticker } from './Stickers.jsx';
import { createScene } from './scene.js';
import { LIMIT, REACTIONS, STICKERS, drawable, matchRoom, playerRoom, roomFor } from './store.js';

const TEAMS = Object.keys(SHORT);
const PLAY = { six: 'six', four: 'four', shot: 'four', out: 'out', howzat: 'howzat', review: 'howzat' };   // what the players do; anything else is a cheer
const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }), dayAndClock = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const when = at => (new Date(at).toDateString() === new Date().toDateString() ? clock : dayAndClock).format(at);

function TeamSelect({ label, value, onChange, without }) {
  return (
    <label>{label}
      <select value={value} onChange={e => onChange(e.target.value)}>
        {TEAMS.filter(t => t !== without).map(t => <option key={t} value={t}>{SHORT[t]}</option>)}
      </select>
    </label>
  );
}

function PlayerSelect({ label, data, value, onChange, bowlers }) {
  return (
    <label>{label}
      <select value={value} onChange={e => onChange(e.target.value)}>
        {TEAMS.map(t => (
          <optgroup key={t} label={SHORT[t]}>
            {(bowlers ? data.teams[t].bowlers : data.teams[t].batters).map(p => <option key={p} value={p}>{data.teams[t].players[p].name}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

const Tabs = ({ options, value, onChange, label }) => (
  <div className="tabs" role="group" aria-label={label}>
    {options.map(([k, text]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}>{text}</button>)}
  </div>
);

function NewRoom({ data, onOpen }) {
  const [kind, setKind] = useState('match'), [a, setA] = useState('csk'), [b, setB] = useState('rcb'), [player, setPlayer] = useState('SA Yadav');
  return (
    <form onSubmit={e => { e.preventDefault(); onOpen(kind === 'match' ? matchRoom(a, b) : playerRoom(player)); }}>
      <Tabs label="Talk about" value={kind} onChange={setKind} options={[['match', 'A match'], ['player', 'A player']]} />
      {kind === 'match' ? (
        <div className="pair">
          <TeamSelect label="Team" value={a} without={b} onChange={setA} />
          <TeamSelect label="Against" value={b} without={a} onChange={setB} />
        </div>
      ) : <PlayerSelect label="Player" data={data} value={player} onChange={setPlayer} />}
      <button className="solid" type="submit">Open the room</button>
    </form>
  );
}

function Share({ data, photos, room, onShare }) {
  const [kind, setKind] = useState(room.kind === 'match' ? 'xi' : 'player');
  const [player, setPlayer] = useState(room.player ?? 'JJ Bumrah'), [team, setTeam] = useState(room.teams[0]), [toss, setToss] = useState('BAT_FIRST');
  const [batter, setBatter] = useState(room.player ?? 'V Kohli'), [bowler, setBowler] = useState('JJ Bumrah'), [phase, setPhase] = useState('PP');
  const card = { player: { kind, player }, xi: { kind, team, toss }, field: { kind, batter, bowler, phase } }[kind];
  return (
    <form onSubmit={e => { e.preventDefault(); onShare(card); }}>
      <Tabs label="What to share" value={kind} onChange={setKind} options={[['player', 'Player'], ['xi', 'Playing XI'], ['field', 'Field plan']]} />
      {kind === 'player' && <PlayerSelect label="Player" data={data} value={player} onChange={setPlayer} />}
      {kind === 'xi' && (
        <div className="pair">
          <TeamSelect label="Team" value={team} onChange={setTeam} />
          <label>Toss<select value={toss} onChange={e => setToss(e.target.value)}>{Object.entries(TOSS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        </div>
      )}
      {kind === 'field' && (
        <>
          <div className="pair">
            <PlayerSelect label="Batter" data={data} value={batter} onChange={setBatter} />
            <PlayerSelect label="Bowler" data={data} value={bowler} onChange={setBowler} bowlers />
          </div>
          <Tabs label="Part of the innings" value={phase} onChange={setPhase} options={[['PP', 'Powerplay'], ['MID', 'Middle'], ['DEATH', 'Last five']]} />
        </>
      )}
      <Card card={card} data={data} photos={photos} />
      <button className="solid" type="submit">Share it</button>
    </form>
  );
}

function NewPoll({ room, onAsk }) {
  const [question, setQuestion] = useState(room.kind === 'match' ? 'Who wins this one?' : '');
  const [options, setOptions] = useState(room.kind === 'match' ? room.teams.map(t => SHORT[t]) : ['', '']);
  const given = options.map(o => o.trim()).filter(Boolean), ok = question.trim() && new Set(given).size >= 2;
  return (
    <form onSubmit={e => { e.preventDefault(); if (ok) onAsk({ question, options }); }}>
      <label>Question<input required maxLength={120} value={question} onChange={e => setQuestion(e.target.value)} /></label>
      {options.map((o, i) => (
        <label key={i}>Answer {i + 1}
          <input required={i < 2} maxLength={LIMIT.option} value={o} onChange={e => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))} />
        </label>
      ))}
      {options.length < 4 && <button type="button" className="quiet" onClick={() => setOptions([...options, ''])}>Add an answer</button>}
      {given.length >= 2 && new Set(given).size < 2 && <p role="alert">The answers need to be different.</p>}
      <button className="solid" type="submit" disabled={!ok}>Ask the room</button>
    </form>
  );
}

/** The 3D ground above the room. Stickers and new messages set it off. */
function Ground({ data, room, members, day, act }) {
  const canvas = useRef(null), scene = useRef(null), [seats, setSeats] = useState([]), [flat, setFlat] = useState(false);
  const q = room.player && data.teams[room.teams[0]].players[room.player];
  const people = room.kind === 'group' ? members.map((m, i) => ({ name: m.name, team: m.team, pose: i ? 'field' : 'bat' }))
    : q ? [{ team: room.teams[0], pose: q.keeper ? 'keep' : q.bowls && q.slot >= 8 ? 'bowl' : 'bat' }] : [];
  const key = JSON.stringify([room.id, room.teams, people]);
  useEffect(() => {
    try { scene.current = createScene(canvas.current, setSeats); } catch { setFlat(true); }      // no 3D here: the team colours stay
    return () => { scene.current?.dispose(); scene.current = null; };
  }, []);
  useEffect(() => { scene.current?.set(room, people); }, [key]);
  useEffect(() => { scene.current?.light(day); }, [day]);
  useEffect(() => { if (act) scene.current?.play(PLAY[act.name] ?? 'cheer', act.team); }, [act]);
  return (
    <div className="ground3d" style={{ background: `linear-gradient(90deg, ${TEAM_SHIRT[room.teams[0]]}, ${TEAM_SHIRT[room.teams[1] ?? room.teams[0]]})` }}>
      <canvas ref={canvas} aria-hidden="true" hidden={flat} />
      {seats.map((p, i) => <span key={i} className="seat" style={{ left: `${p.x * 100}%` }}>{p.name}</span>)}
      {act && <Fun key={act.n} name={act.name} color={TEAM_SHIRT[act.team]} />}
    </div>
  );
}

function Tray({ team, onStick, onClose }) {
  const [words, setWords] = useState('');
  return (
    <div className="tray" onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <div className="sheet-of" role="group" aria-label="Stickers">
        {STICKERS.map(n => <button key={n} type="button" title={NAMES[n]} onClick={() => onStick({ name: n })}><Sticker name={n} color={TEAM_SHIRT[team]} /></button>)}
      </div>
      <div className="own">
        <input aria-label="Your own sticker" placeholder="Write your own sticker" maxLength={LIMIT.sticker} value={words} onChange={e => setWords(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); if (words.trim()) { onStick({ name: 'words', text: words }); setWords(''); } } }} />
        <button type="button" className="quiet" disabled={!words.trim()} onClick={() => { onStick({ name: 'words', text: words }); setWords(''); }}>Send sticker</button>
      </div>
    </div>
  );
}

function Message({ m, me, who, room, data, photos, day, send, onPlay, onHide, captain }) {
  const mine = m.by === me, end = room.kind === 'match' ? ['left', 'right'][room.teams.indexOf(who.team)] ?? 'middle' : mine ? 'right' : 'left';   // in a match room people sit at their own team's end
  const across = room.kind === 'match' && m.poll?.options.length === 2, vote = option => send({ k: 'vote', room: room.id, id: m.id, option });
  const colors = m.poll?.options.map((o, i) => TEAM_SHIRT[TEAMS.find(t => SHORT[t] === o)] ?? TEAM_SHIRT[room.teams[i]] ?? '#c53524');
  return (
    <li className={`msg ${across ? 'across' : end}`} data-team={who.team} data-theme={day ? 'day' : 'night'}>
      <Jersey className="avatar-shirt" team={who.team} number={who.number} look={who.look} />
      <div className="said">
        <p className="by"><b>{mine ? 'You' : who.name}</b><time dateTime={new Date(m.at).toISOString()}>{when(m.at)}</time></p>
        {m.text && <p className="words">{m.text}</p>}
        {m.card && drawable(data, m.card) && <Card card={m.card} data={data} photos={photos} color={TEAM_SHIRT[who.team]} at={m.at} onPlay={() => onPlay(m.card.name, who.team)} />}
        {m.poll && (across ? <Tug poll={m.poll} me={me} colors={colors} onVote={vote} /> : <Poll poll={m.poll} me={me} onVote={vote} />)}
        <div className="tools">
          {REACTIONS.map(e => { const n = m.reactions?.[e]?.length ?? 0; return <button key={e} type="button" aria-label={`React with ${e}${n ? `, ${n} so far` : ''}`} aria-pressed={!!m.reactions?.[e]?.includes(me)} onClick={() => send({ k: 'react', room: room.id, id: m.id, emoji: e })}>{e}{n > 0 && ` ${n}`}</button>; })}
          {mine ? <button type="button" onClick={() => send({ k: 'del', room: room.id, id: m.id })}>Delete</button> : <>{captain && <button type="button" onClick={() => send({ k: 'del', room: room.id, id: m.id })}>Delete</button>}<button type="button" onClick={() => onHide(m.by)}>Hide {who.name}</button></>}
        </div>
      </div>
    </li>
  );
}

const hiddenNow = () => { try { const l = JSON.parse(localStorage.getItem('hidden')); return Array.isArray(l) ? l : []; } catch { return []; } };
/** captain: this person may delete what others wrote. onChallenge: left out where friends' matches are not open. */
export function Rooms({ data, photos, club, me, asked, go, send, onChallenge, captain = false, privacy = 'Only people with the club code can read this. Messages are encrypted on the way.' }) {
  const day = useDay(), [dialog, setDialog] = useState(''), [drafts, setDrafts] = useState({}), [tray, setTray] = useState(false), [act3d, setAct3d] = useState(null), [hidden, setHidden] = useState(hiddenNow);
  const listRef = useRef(null), boxRef = useRef(null), members = club.order.map(id => club.members[id]).filter(m => !m.left), my = club.members[me];
  const ids = [...new Set(['pavilion', ...Object.keys(club.rooms), asked])], rooms = ids.map(id => roomFor(data, id)).filter(Boolean), room = roomFor(data, asked) ?? rooms[0];
  const messages = (club.rooms[room.id] ?? []).filter(m => !hidden.includes(m.by) && club.members[m.by]), last = messages.at(-1), draft = drafts[room.id] ?? '';
  const hide = who => { const next = hidden.includes(who) ? hidden.filter(x => x !== who) : [...hidden, who]; setHidden(next); try { localStorage.setItem('hidden', JSON.stringify(next)); } catch { /* lasts for this visit */ } };
  const perform = (name, team) => setAct3d(a => ({ n: (a?.n ?? 0) + 1, name: name ?? 'cheer', team }));
  const seen = useRef('');
  useEffect(() => { const l = listRef.current; if (l) l.scrollTop = l.scrollHeight; }, [room.id, last?.id, tray]);
  useEffect(() => {                                                                 // a new message sets the players off, whoever wrote it
    const was = seen.current; seen.current = `${room.id} ${last?.id}`;
    if (last && was.startsWith(`${room.id} `) && was !== seen.current && Date.now() - last.at < 2e4) perform(last.card?.name, club.members[last.by].team);
  }, [room.id, last?.id]);
  const say = async rest => { if (await send({ k: 'say', room: room.id, ...rest }) && rest.text) setDrafts(d => ({ ...d, [room.id]: '' })); };
  const submit = e => { e?.preventDefault(); if (draft.trim()) say({ text: draft }); boxRef.current?.focus(); };
  const listed = (kind, title) => { const some = rooms.filter(r => r.kind === kind); return some.length > 0 && (
    <section><h2>{title}</h2><ul>{some.map(r => <li key={r.id}><a href={`#${encodeURIComponent(r.id)}`} aria-current={r.id === room.id ? 'page' : undefined}><span className="flag" style={{ background: r.teams.length ? `linear-gradient(90deg, ${TEAM_SHIRT[r.teams[0]]} 50%, ${TEAM_SHIRT[r.teams[1] ?? r.teams[0]]} 50%)` : '#c53524' }} />{r.title}</a></li>)}</ul></section>
  ); };
  return (
    <div className="grounds">
      <nav className="rooms" aria-label="Rooms">
        <h1>{club.name || 'Your club'}</h1>
        <p className="fine">{privacy}</p>
        <button type="button" className="btn" onClick={() => setDialog('room')}>Open a room</button>
        {listed('group', 'Everyone')}{listed('match', 'Matches')}{listed('player', 'Players')}
        {hidden.some(w => club.members[w]) && <section><h2>Hidden people</h2><ul>{hidden.filter(w => club.members[w]).map(w => <li key={w} className="hidden-one">{club.members[w].name}<button type="button" className="quiet" onClick={() => hide(w)}>Show again</button></li>)}</ul></section>}
      </nav>
      <section className={`room in-${room.kind}`} aria-label={room.title}>
        <div className="room-head">
          <Ground data={data} room={room.teams.length ? room : { ...room, teams: [my?.team ?? 'mi'] }} members={members} day={day} act={act3d} />
          <div className="board">{room.kind === 'match' ? <h2><span>{SHORT[room.teams[0]]}</span> <small>v</small> <span>{SHORT[room.teams[1]]}</span></h2> : <h2>{room.title}</h2>}</div>
          <button type="button" className="quiet back" onClick={() => setDialog('list')}>Rooms</button>
        </div>
        <ol className="talk" ref={listRef} aria-live="polite" tabIndex={0} aria-label={`Messages in ${room.title}`}>
          {messages.length ? messages.map(m => <Message key={m.id} m={m} me={me} who={club.members[m.by]} room={room} data={data} photos={photos} day={day} send={send} onPlay={perform} onHide={hide} captain={captain} />) : <li className="empty">Quiet in here. Somebody say something they will regret by the second over.</li>}
        </ol>
        <form className="composer" onSubmit={submit}>
          {tray && <Tray team={my?.team ?? 'mi'} onStick={card => say({ card: { kind: 'sticker', ...card } })} onClose={() => setTray(false)} />}
          <div className="extras">
            <button type="button" className="quiet" aria-expanded={tray} onClick={() => setTray(o => !o)}>Stickers</button>
            <button type="button" className="quiet" onClick={() => say({ card: { kind: 'toss', side: Math.random() < .5 ? 'heads' : 'tails' } })}>Toss a coin</button>
            <button type="button" className="quiet" onClick={() => setDialog('share')}>Share a card</button>
            <button type="button" className="quiet" onClick={() => setDialog('poll')}>Start a poll</button>
            {onChallenge && <button type="button" className="quiet" onClick={onChallenge}>Challenge to a match</button>}
          </div>
          <textarea id="say" ref={boxRef} rows={1} maxLength={LIMIT.text} aria-label={`Message ${room.title}`} placeholder={`Message ${room.title}`} value={draft} onChange={e => setDrafts(d => ({ ...d, [room.id]: e.target.value }))} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) submit(e); }} />
          <button className="solid" type="submit" disabled={!draft.trim()}>Send</button>
        </form>
      </section>
      {dialog === 'list' && <Dialog title="Rooms" onClose={() => setDialog('')}><div className="room-list" onClick={e => { if (e.target.closest('a')) setDialog(''); }}>{listed('group', 'Everyone')}{listed('match', 'Matches')}{listed('player', 'Players')}</div><button type="button" className="btn" onClick={() => setDialog('room')}>Open a room</button></Dialog>}
      {dialog === 'room' && <Dialog title="Open a room" onClose={() => setDialog('')}><NewRoom data={data} onOpen={id => { setDialog(''); go(id); }} /></Dialog>}
      {dialog === 'share' && <Dialog title="Share a card" onClose={() => setDialog('')}><Share data={data} photos={photos} room={room.teams.length ? room : { ...room, teams: [my?.team ?? 'mi'] }} onShare={card => { setDialog(''); say({ card }); }} /></Dialog>}
      {dialog === 'poll' && <Dialog title="Start a poll" onClose={() => setDialog('')}><NewPoll room={room} onAsk={poll => { setDialog(''); say({ poll }); }} /></Dialog>}
    </div>
  );
}
