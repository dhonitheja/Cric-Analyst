/* The predictions room: each club calls real IPL matches and keeps its own table for the season. */
import { useEffect, useMemo, useState } from 'react';
import { SHORT } from '../analyst/helpers.js';
import { findPlayer } from '../analyst/matchday.js';
import { Swatch } from '../shared/Result.jsx';
import { PAUSED } from '../shared/paused.js';
import { Dialog } from './Dialog.jsx';
import { PARTS, callOf, due, face, isOpen, matches, mayList, points, table } from './predict.js';

/** The season from the live feed, with names turned into our players. An empty list until the feed is connected. */
export function useSeason() {
  const [live, setLive] = useState([]);
  useEffect(() => {
    let on = true, data;
    const load = async () => {
      const got = await fetch('api/season').then(r => r.json()).catch(() => ({})); if (!got.matches?.length) return;
      data ??= await fetch('data.json').then(r => r.json()).catch(() => null); if (!on || !data) return;
      const ids = (t, l) => l.map(n => findPlayer(data.teams[t].players, n) ?? n);
      setLive(got.matches.map(m => ({ ...m, result: m.result && { ...m.result, xi: Object.fromEntries(Object.entries(m.result.xi).map(([t, l]) => [t, ids(t, l)])) } })));
    };
    load(); const t = setInterval(() => document.hidden || load(), 3e5);
    return () => { on = false; clearInterval(t); };
  }, []);
  return live;
}
const clock = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }), when = at => clock.format(at);
const year = m => m.id.slice(0, 4), WEEK = 7 * 864e5;
const local = at => new Date(at - new Date(at).getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
/** The next half past seven in India, the usual start. */
const evening = () => { const d = new Date(); d.setUTCHours(14, 0, 0, 0); return +d > Date.now() ? +d : +d + 864e5; };

export function TipTable({ club, list, me }) {
  const rows = table(club, list), done = list.filter(m => m.result).length;
  return (
    <>
      <ol className="slate">{rows.map(r => (
        <li key={r.id} className={r.id === me ? 'is-me' : ''}>
          <span className="mono place">{r.place}</span><span className="face" aria-hidden="true">{r.title[0]}</span>
          <p><b>{r.name}</b><small>{r.title[1]}</small></p>
          <p className="tally">{r.calls > 0 && <><span>{r.right} of {r.calls} right</span><span>{r.won} {r.won === 1 ? 'winner' : 'winners'} called</span></>}</p>
          <strong className="mono">{r.points}<small> {r.points === 1 ? 'point' : 'points'}</small></strong>
        </li>))}</ol>
      <p className="fine">{done ? `Counted from ${done} finished IPL ${done === 1 ? 'match' : 'matches'}.` : 'Nobody has a point yet. The table starts with the first finished match.'}</p>
    </>
  );
}

const Either = ({ label, teams, value, onPick, none }) => <fieldset className="either"><legend>{label}</legend><div>{teams.map(t => <button key={t} type="button" aria-pressed={value === t} onClick={() => onPick(t)}><Swatch team={t} />{SHORT[t]}</button>)}{none && <button type="button" aria-pressed={value === 'none'} onClick={() => onPick('none')}>No result</button>}</div></fieldset>;
function Eleven({ data, team, names, onChange }) {
  const { players, sheets } = data.teams[team];
  return (
    <fieldset className="eleven"><legend>{SHORT[team]}: {names.length} of 11</legend>
      <button type="button" className="quiet" onClick={() => onChange(sheets[''].BAT_FIRST.xi)}>Start with the analyst&rsquo;s eleven</button>
      <div>{Object.entries(players).map(([id, p]) => <label key={id} className="tick"><input type="checkbox" checked={names.includes(id)} disabled={names.length >= 11 && !names.includes(id)} onChange={e => onChange(e.target.checked ? [...names, id] : names.filter(x => x !== id))} />{p.name}</label>)}</div>
    </fieldset>
  );
}

/** My calls on one match. Only what is still open can be changed, and only changes are sent. */
function Slip({ data, m, club, me, send, now }) {
  const kept = Object.fromEntries(Object.keys(PARTS).map(k => [k, callOf(club, m, me, k)])), [draft, setDraft] = useState({}), [team, setTeam] = useState(m.teams[0]), [picking, setPicking] = useState(false);
  const open = k => isOpen(m, k, now), v = k => (k in draft ? draft[k] : kept[k]), set = (k, x) => setDraft({ ...draft, [k]: x }), xi = v('xi');
  const out = Object.fromEntries(Object.entries(draft).filter(([k, x]) => open(k) && x !== undefined && x !== '' && JSON.stringify(x) !== JSON.stringify(kept[k]) && (k !== 'xi' || x.names.length === 11)).map(([k, x]) => [k, k === 'score' ? +x : x]));
  const n = Object.keys(kept).filter(k => kept[k] !== undefined).length, half = open('xi') && draft.xi && draft.xi.names.length !== 11;
  return (
    <form className="calls" onSubmit={async e => { e.preventDefault(); if (Object.keys(out).length && await send({ k: 'tip', match: m.id, ...out })) setDraft({}); }}>
      {open('toss') ? <Either label="Who wins the toss?" teams={m.teams} value={v('toss')} onPick={t => set('toss', t)} /> : <p className="shut">🔒 Toss {kept.toss ? `called: ${SHORT[kept.toss]}` : 'closed without you'}</p>}
      <Either label="Who wins the match?" teams={m.teams} value={v('win')} onPick={t => set('win', t)} />
      <label>First innings total<input type="number" inputMode="numeric" min="0" max="400" step="1" placeholder="187" value={v('score') ?? ''} onChange={e => set('score', e.target.value)} /></label>
      {open('xi') ? (
        <div className="pick-xi"><p><b>Playing eleven</b> {xi ? `${SHORT[xi.team]}, ${xi.names.length} of 11` : 'Pick one team and name its side.'}</p><button type="button" className="btn line" onClick={() => { setTeam(xi?.team ?? m.teams[0]); setPicking(true); }}>{xi ? 'Change the eleven' : 'Pick an eleven'}</button></div>
      ) : <p className="shut">🔒 Eleven {kept.xi ? `named for ${SHORT[kept.xi.team]}` : 'closed without you'}</p>}
      <div className="btns"><button className="btn red" type="submit" disabled={!Object.keys(out).length}>{n ? 'Change my calls' : 'Lock in my calls'}</button></div>
      <p className="fine" role="status">{half ? 'The eleven needs all 11 names before it is sent.' : n ? `${n} of 4 called. You can change your mind until each one closes.` : 'Toss and eleven close 35 minutes before the first ball. Winner and total close at the first ball.'}</p>
      {picking && <Dialog title="Pick an eleven" onClose={() => setPicking(false)}>
        <Either label="Which team?" teams={m.teams} value={team} onPick={t => { setTeam(t); if (xi?.team !== t) set('xi', { team: t, names: [] }); }} />
        <Eleven data={data} team={team} names={xi?.team === team ? xi.names : []} onChange={names => set('xi', { team, names })} />
        <button type="button" className="btn" onClick={() => setPicking(false)}>Done</button></Dialog>}
    </form>
  );
}

const say = (part, v) => (v === undefined ? 'No call' : part === 'score' ? v : part === 'xi' ? SHORT[v.team] : SHORT[v]);
/** Who called what. A call is shown to the others once nobody can change theirs. */
function Everyone({ m, club, now }) {
  const sealed = club.called[m.id], people = club.order.map(id => club.members[id]).filter(p => !p.left && (sealed?.[p.id] || club.tips[m.id]?.[p.id])), shut = Object.keys(PARTS).filter(k => !isOpen(m, k, now)), shown = sealed ? shut.filter(k => m.opened?.includes(k)) : shut;
  if (!people.length) return <p className="fine">Nobody has called this one yet.</p>;
  if (!shown.length) return <ul className="hush">{people.map(p => <li key={p.id}><span aria-hidden="true">🤐</span> <b>{p.name}</b> has called it</li>)}<li className="fine">{!sealed ? 'This page shows nobody\u2019s calls before they close. They are not locked away, though: a friend who knows how could look.' : shut.length ? 'Opening the calls that have closed\u2026' : 'The calls are locked away on the server until they close. Nobody can look before that, not even the captain.'}</li></ul>;
  return (
    <div className="scroll"><table className="book called"><thead><tr><th>Player</th>{shown.map(k => <th key={k}>{PARTS[k].name}</th>)}</tr></thead>
      <tbody>{people.map(p => <tr key={p.id}><td><b>{p.name}</b></td>{shown.map(k => { const v = callOf(club, m, p.id, k), got = points(k, v, m.result); return <td key={k}>{say(k, v)}{v !== undefined && m.result && <span className="got"><span aria-hidden="true">{face(k, got)}</span> {got === null ? 'not counted' : `+${got}`}</span>}</td>; })}</tr>)}</tbody></table></div>
  );
}

function Outcome({ data, m, onSend }) {
  const [toss, setToss] = useState(null), [win, setWin] = useState(null), [score, setScore] = useState(''), [xi, setXi] = useState({}), off = win === 'none', part = Object.values(xi).some(l => l.length > 0 && l.length < 11);
  return (
    <form onSubmit={e => { e.preventDefault(); onSend({ toss, win, score: score === '' ? null : +score, xi: Object.fromEntries(Object.entries(xi).filter(([, l]) => l.length === 11)) }); }}>
      <Either label="Who won the match?" teams={m.teams} value={win} onPick={setWin} none />
      <Either label="Who won the toss?" teams={m.teams} value={toss} onPick={setToss} />
      <label>First innings total<input type="number" inputMode="numeric" min="0" max="400" required={!off} value={score} onChange={e => setScore(e.target.value)} /></label>
      <details><summary>Add the playing elevens</summary>{m.teams.map(t => <Eleven key={t} data={data} team={t} names={xi[t] ?? []} onChange={l => setXi({ ...xi, [t]: l })} />)}</details>
      <button className="btn red" type="submit" disabled={!win || (!off && !toss) || part}>Write it down</button>
      <p className="fine">{part ? 'An eleven needs all 11 names, or none.' : 'Points are given once a second member confirms the same result.'}</p>
    </form>
  );
}
const told = r => (r.win === 'none' ? 'No result' : `${SHORT[r.win]} won. ${SHORT[r.toss] ?? 'Nobody we know of'} won the toss${r.score === null ? '' : `, ${r.score} in the first innings`}.`);

function Match({ data, m, club, me, send, now, sealed }) {
  const [asking, setAsking] = useState(false), said = club.outcomes[m.id] ?? {}, other = Object.entries(said).find(([id]) => id !== me), started = now >= m.starts, by = !m.live && club.members[m.by]?.name, named = r => Object.keys(r.xi).map(t => SHORT[t]).join(' and ');
  // What the club's own list has for this match, when that is not what the live feed says: only that can be taken off, and not once the match is about to start
  const own = !m.live ? m : m.twin ?? (m.listed && Math.abs(m.listed - m.starts) >= 6e4 ? { id: m.id, starts: m.listed } : null), drop = !!own && !m.result && now < m.starts - PARTS.toss.shut && !mayList(club, me, { k: 'match-off', match: own.id }, now);
  const no = sealed && m.live && !m.listed && !started ? mayList(club, me, { k: 'match', teams: m.teams, starts: m.starts }, now) : '';      // the server would not put it on the list, so it takes no calls
  return (
    <article className={`tie ${m.result ? 'settled' : ''}`}>
      <header><h3><Swatch team={m.teams[0]} />{SHORT[m.teams[0]]} <span>v</span> <Swatch team={m.teams[1]} />{SHORT[m.teams[1]]}</h3><p className="mono">{when(m.starts)}</p></header>
      {by && <p className="fine">Added by {by}. The calls close by the time above, so say so if it is wrong. The captain can take it off until the first calls close.</p>}
      {m.live && own && !started && <p className="fine">Your club has this match down for {when(own.starts)}. {m.twin ? 'It takes calls again once that one is off the list.' : 'Calls close by the earlier time.'} The captain can take it off, and whoever calls it next puts it down with the right time.</p>}
      {no && !m.twin && <p className="fine">{no}</p>}
      {m.result && <p className="told">{told(m.result)}</p>}
      {!started && !m.result && !no && <Slip data={data} m={m} club={club} me={me} send={send} now={now} />}
      <Everyone m={m} club={club} now={now} />
      {started && !m.result && (m.live ? <p className="fine">The result comes in by itself after the match.</p> : (
        <div className="verdict">
          {other && !said[me] && <p><b>{club.members[other[0]].name}</b> says: {told(other[1])}{named(other[1]) && ` With the eleven for ${named(other[1])}.`}</p>}
          {said[me] && <p>You wrote: {told(said[me])} {other ? `${club.members[other[0]].name} wrote something else, so nothing counts yet.` : 'Waiting for one friend to confirm it.'}</p>}
          <div className="btns">{other && JSON.stringify(said[me]) !== JSON.stringify(other[1]) && <button type="button" className="btn red" onClick={() => send({ k: 'outcome', match: m.id, ...other[1] })}>{said[me] ? `Agree with ${club.members[other[0]].name}` : 'That is right'}</button>}
            <button type="button" className="btn line" onClick={() => setAsking(true)}>{said[me] || other ? 'Write a different result' : 'Write down the result'}</button></div>
        </div>))}
      {drop && <button type="button" className="quiet" onClick={() => send({ k: 'match-off', match: own.id })}>{own === m ? 'Remove this match' : 'Take the wrong one off'}</button>}
      {asking && !m.result && <Dialog title={`${SHORT[m.teams[0]]} v ${SHORT[m.teams[1]]}`} onClose={() => setAsking(false)}><Outcome data={data} m={m} onSend={async o => { if (await send({ k: 'outcome', match: m.id, ...o })) setAsking(false); }} /></Dialog>}
    </article>
  );
}

function AddMatch({ club, me, send, now }) {
  const [a, setA] = useState('csk'), [b, setB] = useState('mi'), [at, setAt] = useState(() => local(evening())), starts = new Date(at).getTime(), good = a !== b && Number.isFinite(starts), no = good ? mayList(club, me, { k: 'match', teams: [a, b], starts }, now) : '';
  const pick = (v, set, l) => <label>{l}<select value={v} onChange={e => set(e.target.value)}>{Object.entries(SHORT).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>;
  return (
    <form className="slip add-match" onSubmit={e => { e.preventDefault(); if (good && !no) send({ k: 'match', teams: [a, b], starts }); }}>
      <h2>Add an IPL match</h2><div>{pick(a, setA, 'Home')}{pick(b, setB, 'Away')}</div>
      <label>First ball, in your time<input type="datetime-local" required value={at} onChange={e => setAt(e.target.value)} /></label>
      <button className="btn" type="submit" disabled={!good || !!no}>Add the match</button>
      <p className="fine">{a === b ? 'Pick two different teams.' : no || 'Check the time: calls close by it. A wrong one can be taken off and added again, but not once the match was to start.'}</p>
    </form>
  );
}

export function Predictions({ data, C, groups, onNew }) {
  const { club, me, code, sealed, ahead: fast = 0 } = C, live = useSeason(), [now, setNow] = useState(() => Date.now() + fast), [span, setSpan] = useState('all'), [copied, setCopied] = useState(false);
  useEffect(() => { const t = setInterval(() => setNow(Date.now() + fast), 15e3); return () => clearInterval(t); }, [fast]);
  const all = useMemo(() => matches(club, live), [club, live]), season = all.length ? year(all.findLast(m => m.starts < now + 60 * 864e5) ?? all[0]) : String(new Date(now).getFullYear()), list = all.filter(m => year(m) === season);
  /** The server only takes calls on matches of the club's own list, so one from the live feed is put there first. */
  const send = async b => { const m = sealed && b.k === 'tip' && !club.matches[b.match] && all.find(m => m.id === b.match); if (m) await C.send({ k: 'match', teams: m.teams, starts: m.starts }, true); return C.send(b); };
  // Whoever looks when calls have closed has them published, for everybody. A little later than others, so that not all ask at once
  const closed = sealed ? Object.keys(club.called).filter(id => due(club, id, now).length) : [], ready = closed[Math.floor(now / 15e3) % closed.length];      // each in its turn, so that one that is refused does not hold up the others
  useEffect(() => { if (!ready) return; const t = setTimeout(() => C.send({ k: 'reveal', match: ready }, true), 300 + Math.random() * 2500); return () => clearTimeout(t); }, [ready, now, club.opened, C.send]);
  const next = list.filter(m => !m.result), done = list.filter(m => m.result).reverse(), ahead = next.slice(0, 6);
  const invite = C.invite ?? `${location.origin}${location.pathname}#join-${code}`, copy = async () => { try { await navigator.clipboard.writeText(invite); setCopied(true); } catch { prompt('Copy this link', invite); } };
  return (
    <div className="predict">
      <div className="lead"><h1>Predictions</h1><p>Call the toss, the eleven, the winner and the total in real IPL matches. Whole season, one table, no excuses.</p></div>
      <div className="groups">
        <label>Group<select value={code} onChange={e => C.open(e.target.value)}>{C.all.map(c => <option key={c} value={c}>{(c === code ? club.name : groups[c]) || c}</option>)}</select></label>
        <button type="button" className="btn line" onClick={onNew}>New group</button>{invite && <button type="button" className="btn line" onClick={copy}>{copied ? 'Link copied' : 'Copy invite link'}</button>}
      </div>
      <section className="board"><div className="board-head"><h2>{club.name || 'Your group'}, IPL {season}</h2><div className="tabs" role="group" aria-label="When">{[['all', 'Whole IPL'], ['week', 'Last 7 days']].map(([k, l]) => <button key={k} type="button" aria-pressed={span === k} onClick={() => setSpan(k)}>{l}</button>)}</div></div>
        <TipTable club={club} me={me} list={span === 'week' ? list.filter(m => m.starts > now - WEEK) : list} />
        <details><summary>How points work</summary><ul><li>🪙 Toss: 1</li><li>🏆 Winner: 3</li><li>🧮 First innings total: 5 exactly right, 3 within 5 runs, 1 within 15</li><li>📋 Playing eleven: 5 for all 11, 3 for 10, 2 for 9, 1 for 8. The Impact Player does not count.</li><li>No result: only the toss counts.</li></ul></details></section>
      <section><h2>Next up</h2>{ahead.length ? ahead.map(m => <Match key={m.id} {...{ data, m, club, me, send, now, sealed }} />) : <p>No matches to call. Add the next one below.</p>}{next.length > 6 && <p className="fine">{next.length - 6} more {next.length === 7 ? 'match' : 'matches'} to come.</p>}</section>
      {!live.length && <AddMatch club={club} me={me} send={send} now={now} />}
      {done.length > 0 && <section><h2>Finished</h2>{done.slice(0, 4).map(m => <Match key={m.id} {...{ data, m, club, me, send, now, sealed }} />)}{done.length > 4 && <details><summary>{done.length - 4} earlier</summary>{done.slice(4).map(m => <Match key={m.id} {...{ data, m, club, me, send, now, sealed }} />)}</details>}</section>}
    </div>
  );
}

/** Every group's season table, for the leaderboard page. */
export function GroupTables({ groups }) {
  const live = useSeason();
  const rows = groups.map(g => { const all = matches(g.club, live), last = all.findLast(m => m.result); return { ...g, season: last && year(last), list: last ? all.filter(m => year(m) === year(last)) : [] }; }).filter(g => g.season);
  return (
    <section className="predict"><h2>Who reads the IPL best</h2>
      {rows.length ? rows.map(g => <div className="board" key={g.code}><h3>{g.club.name || g.code}, IPL {g.season}</h3><TipTable club={g.club} list={g.list} /></div>) : <p>No finished predictions{PAUSED ? ' in this browser, and new ones are paused.' : ' yet. Each group you are in gets its own table here.'}</p>}
      <a className="btn" href="community.html#predict">{PAUSED ? 'Read your old clubs' : 'Open predictions'}</a></section>
  );
}
