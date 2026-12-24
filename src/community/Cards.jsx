import { useState } from 'react';
import { Avatar } from '../shared/Avatar.jsx';
import { SHORT, TOSS, roleOf } from '../analyst/helpers.js';
import { fieldFor } from '../engine/fields.js';
import { Sticker } from './Stickers.jsx';
import { teamOf } from './store.js';

const PHASE = { PP: 'powerplay', MID: 'middle overs', DEATH: 'last five overs' };

function PlayerStats({ data, photos, player }) {
  const team = teamOf(data, player);
  if (!team) return <p>This player is no longer in a squad.</p>;
  const q = data.teams[team].players[player];
  return (
    <div className="c-player">
      <Avatar player={player} name={q.name} teamKey={team} cls="lg" photos={photos} />
      <div>
        <h4>{q.name}</h4>
        <p>{SHORT[team]}, {roleOf(q).toLowerCase()}</p>
        <dl>
          {q.faced > 0 && <><div><dt>IPL runs</dt><dd>{q.runs.toLocaleString()}</dd></div><div><dt>Strike rate</dt><dd>{(100 * q.runs / q.faced).toFixed(1)}</dd></div></>}
          {q.balls >= 30 && <><div><dt>Wickets</dt><dd>{q.wickets}</dd></div><div><dt>Economy</dt><dd>{(6 * q.conceded / q.balls).toFixed(2)}</dd></div></>}
        </dl>
      </div>
    </div>
  );
}

function Eleven({ data, team, toss }) {
  const T = data.teams[team], sheet = T?.sheets[''][toss];
  if (!sheet) return <p>This team sheet is no longer available.</p>;
  return (
    <>
      <h4>{T.name}, {TOSS[toss].toLowerCase()}</h4>
      <ol>{sheet.order.map(p => <li key={p}>{T.players[p].name}</li>)}</ol>
      <p>Impact swap: {T.players[sheet.impact].name} for {T.players[sheet.replaced].name}.</p>
      <a href={`./?team=${team}&toss=${toss === 'BOWL_FIRST' ? 'bowl' : 'bat'}#sheet`}>Open the team sheet</a>
    </>
  );
}

function Field({ data, batter, bowler, phase }) {
  const a = teamOf(data, batter), b = teamOf(data, bowler);
  const q = data.teams[a]?.players[batter], r = data.teams[b]?.players[bowler];
  if (!q || !r?.kind) return <p>This field plan is no longer available.</p>;
  const { spots, mode } = fieldFor(data.fields, q, r, { phase, plan: '', match: '' });
  return (
    <div className="c-field">
      <svg viewBox="-73 -73 146 146" role="img" aria-label={`Fielders: ${spots.map(s => s.name).join(', ')}`}>
        <circle r="70" className="grass" /><circle r="29" className="ring" /><rect x="-2" y="-10" width="4" height="20" className="strip" />
        {spots.map(s => <circle key={s.name} cx={s.x} cy={s.z} r="3.6" className="man" />)}
      </svg>
      <div>
        <h4>{r.name} to {q.name}</h4>
        <p>{{ attack: 'Attacking', standard: 'Balanced', defend: 'Defensive' }[mode]} field in the {PHASE[phase]}.</p>
        <p>{spots.map(s => s.name).join(', ')}.</p>
      </div>
    </div>
  );
}

/** Lands while it is new; an old toss is simply shown. */
function Toss({ side, at }) {
  const [spin] = useState(() => Date.now() - at < 3000);
  return (
    <div className={spin ? 'toss spin' : 'toss'}>
      <span className={`coin ${side}`} aria-hidden="true"><b>H</b><b>T</b></span>
      <p>{side === 'heads' ? 'Heads' : 'Tails'}</p>
    </div>
  );
}

export function Card({ card, data, photos, color, at, onPlay }) {
  if (card.kind === 'sticker') return <button type="button" className="stuck" title="Play it again" onClick={onPlay}><Sticker name={card.name} text={card.text} color={color} /></button>;
  if (card.kind === 'toss') return <Toss side={card.side} at={at} />;
  return (
    <div className="c-card">
      {card.kind === 'player' && <PlayerStats data={data} photos={photos} player={card.player} />}
      {card.kind === 'xi' && <Eleven data={data} team={card.team} toss={card.toss} />}
      {card.kind === 'field' && <Field data={data} {...card} />}
    </div>
  );
}

/** Two answers in a match room: the ball sits nearer the end that is winning. */
export function Tug({ poll, me, colors, onVote }) {
  const votes = Object.values(poll.votes), n = [0, 1].map(i => votes.filter(v => v === i).length), mine = poll.votes[me];
  const at = votes.length ? 100 * n[0] / votes.length : 50;
  return (
    <div className="tug">
      <h4>{poll.question}</h4>
      {poll.options.map((o, i) => (
        <button key={o} type="button" aria-pressed={mine === i} onClick={() => onVote(i)} style={{ '--c': colors[i] }}>{o}<b>{n[i]} {n[i] === 1 ? 'vote' : 'votes'}</b></button>
      ))}
      <div className="rope" aria-hidden="true" style={{ '--a': colors[0], '--b': colors[1], '--at': `${100 - at}%` }}><i /></div>
    </div>
  );
}

export function Poll({ poll, me, onVote }) {
  const votes = Object.values(poll.votes), mine = poll.votes[me];
  return (
    <div className="c-card c-poll">
      <h4>{poll.question}</h4>
      {poll.options.map((o, i) => {
        const n = votes.filter(v => v === i).length;
        return (
          <button key={o} type="button" aria-pressed={mine === i} onClick={() => onVote(i)}>
            <i style={{ width: `${votes.length ? 100 * n / votes.length : 0}%` }} />
            <span>{o}</span><b>{n} {n === 1 ? 'vote' : 'votes'}</b>
          </button>
        );
      })}
    </div>
  );
}
