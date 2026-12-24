/* One captain's call: pick, then see what the analyst's model would do and why. */
import { useMemo, useState } from 'react';
import { POINTS, simulate } from './calls.js';
import { setMe } from '../shared/me.js';

/** done: an answer already given (its id), so a daily call cannot be played twice. onAnswer(option): called once. */
export function CallCard({ data, call, done, onAnswer, heading: H = 'h3' }) {
  const [picked, setPicked] = useState(done ?? null), mine = call.options.find(o => o.id === picked), right = call.options.find(o => o.id === call.right), [ran, setRan] = useState(null);
  const pair = useMemo(() => (call.sim && mine && mine.id !== right.id ? [mine.id, right.id] : null), [call, mine, right]);
  const pick = o => {
    if (mine) return;
    setPicked(o.id); setMe(m => ({ points: (m.points ?? 0) + o.points, agreed: (m.agreed ?? 0) + (o.points === 100 ? 1 : 0) })); onAnswer?.(o);
  };
  return (
    <div className="call">
      <H>{call.title}</H>
      <p>{call.story}</p>
      <div className="call-options" role="group" aria-label={call.title}>
        {call.options.map(o => (
          <button key={o.id} type="button" disabled={!!mine} className={mine ? (o.id === call.right ? 'right' : o.id === mine.id ? 'wrong' : '') : ''} onClick={() => pick(o)}>
            <b>{o.name}</b>{o.note && <small>{o.note}</small>}{mine && <em>{o.points}</em>}
          </button>
        ))}
      </div>
      {mine && (
        <div className="call-why" role="status">
          <p><b>{mine.points === 100 ? 'The analyst agrees.' : mine.points === 50 ? 'A close second.' : 'The analyst would not.'}</b> The model picks {right.name}. You score {mine.points}.</p>
          <ul>{call.why.map(w => <li key={w}>{w}</li>)}</ul>
          {pair && !ran && <button type="button" className="btn line" onClick={() => setRan(simulate(data, call.sim, pair))}>Play both out on the game engine</button>}
          {ran && <p>{ran.map(x => `${x.name}: ${x.runs} runs an over, ${x.wickets} wickets`).join('. ')}. That is 300 overs each in this site&rsquo;s own game against an average pair, not an IPL statistic.</p>}
          <p className="fine">{POINTS} <a href={call.link}>See it in the analysis</a></p>
        </div>
      )}
    </div>
  );
}
