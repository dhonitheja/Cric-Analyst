import { useState } from 'react';
import { Jersey, Trophy } from '../shared/Art.jsx';
import { verdictLine } from '../shared/record.js';
import { GAMES } from '../engine/sim.js';
import { byFixture } from './club.js';
import { season } from './league.js';
import { when } from './Rooms.jsx';

const local = at => { const d = new Date(at - new Date(at).getTimezoneOffset() * 6e4); return d.toISOString().slice(0, 16); };
function Season({ league, club, me, dares, send, onPlay, online }) {
  const s = season(league, byFixture(club)), name = id => club.members[id]?.name ?? 'Someone', mine = f => f.a === me || f.b === me, champ = s.champion && club.members[s.champion];
  const left = s.fixtures.filter(f => !f.card).length;
  return (
    <article className="season">
      <div className="lead"><h2>{s.name}</h2><p>{s.members.length} players, {GAMES[s.rules.mode].name.toLowerCase()} each time. {champ ? 'Finished.' : `${left} ${left === 1 ? 'match' : 'matches'} to go in this stage.`}</p></div>
      {champ && <div className="champ"><Trophy /><Jersey team={champ.team} name={champ.name} number={champ.number} look={champ.look} /><p><b>{champ.name}</b> are champions. One person, but the ego is plural.</p></div>}
      <div className="scroll"><table className="book"><thead><tr><th>#</th><th>Player</th><th>P</th><th>W</th><th>L</th><th>T</th><th>NRR</th><th>Pts</th></tr></thead>
        <tbody>{s.table.map((r, i) => <tr key={r.id}><td className="num">{i + 1}</td><td><b>{name(r.id)}</b></td><td className="num">{r.played}</td><td className="num">{r.won}</td><td className="num">{r.lost}</td><td className="num">{r.tied}</td><td className="num">{r.rate >= 0 ? '+' : ''}{r.rate.toFixed(2)}</td><td className="num">{r.points}</td></tr>)}</tbody></table></div>
      <ol className="fixtures">
        {s.fixtures.map(f => {
          const dare = dares.find(d => d.fixture === f.id), other = f.a === me ? f.b : f.a;
          return (
            <li key={f.id} className={f.card ? 'played' : ''}>
              <small>{f.name}</small><b>{name(f.a)} v {name(f.b)}</b>
              {f.card ? <a href={`result.html#${encodeURIComponent(f.card.id)}`}>{verdictLine(f.card)}</a> : (
                <div className="fixture-do">
                  {f.when > 0 && <span className="mono">{when(f.when)}</span>}
                  {mine(f) && <label className="sr-time"><span>Set a time</span><input type="datetime-local" value={f.when ? local(f.when) : ''} onChange={e => { const at = new Date(e.target.value).getTime(); if (Number.isFinite(at)) send({ k: 'when', league: s.id, fixture: f.id, at }); }} /></label>}
                  {mine(f) && (dare && dare.by !== me ? <a className="btn red" target="_blank" rel="noopener" href={dare.join}>Join {name(dare.by)}</a> : <button type="button" className="btn" onClick={() => onPlay({ to: other, mode: s.rules.mode, fixture: f.id })}>{dare ? 'Open the match again' : online.includes(other) ? `Play ${name(other)} now` : 'Open the match'}</button>)}
                  {!mine(f) && dare && <a className="btn line" target="_blank" rel="noopener" href={dare.watch}>Watch</a>}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </article>
  );
}

export function Leagues({ club, me, online, send, dares, onPlay }) {
  const members = club.order.map(id => club.members[id]).filter(m => !m.left), [name, setName] = useState(''), [picked, setPicked] = useState(null), [mode, setMode] = useState('quick');
  const list = Object.values(club.leagues).sort((a, b) => b.at - a.at), who = picked ?? members.map(m => m.id).slice(0, 10), games = who.length * (who.length - 1) / 2;
  return (
    <>
      <div className="lead"><h1>Friends Premier League</h1><p>Everyone plays everyone. Then play-offs, a final and a trophy nobody can agree where to keep.</p></div>
      {list.map(l => <Season key={l.id} league={l} club={club} me={me} dares={dares} send={send} onPlay={onPlay} online={online} />)}
      <form className="slip" onSubmit={async e => { e.preventDefault(); if (who.length >= 2 && name.trim() && await send({ k: 'league', name, members: who, mode })) setName(''); }}>
        <h2>{list.length ? 'Start another' : 'Start a league'}</h2>
        <label>League name<input required maxLength={40} placeholder="Colony Premier League" value={name} onChange={e => setName(e.target.value)} /></label>
        <fieldset><legend>Who is in (2 to 10)</legend>{members.map(m => <label key={m.id} className="tick"><input type="checkbox" checked={who.includes(m.id)} onChange={e => setPicked(e.target.checked ? [...who, m.id].slice(0, 10) : who.filter(x => x !== m.id))} />{m.name}</label>)}</fieldset>
        <label>Each match<select value={mode} onChange={e => setMode(e.target.value)}><option value="quick">Quick match</option><option value="super">Super over</option></select></label>
        <button className="btn" type="submit" disabled={who.length < 2}>Make the fixtures</button>
        <p className="fine">{who.length < 2 ? 'Invite at least one friend to the club first.' : `${games} ${games === 1 ? 'match' : 'matches'}, then ${who.length >= 4 ? 'two qualifiers, an eliminator and a final' : 'a final'}.`}</p>
      </form>
    </>
  );
}
