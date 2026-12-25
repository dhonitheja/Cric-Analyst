import { useMemo, useState } from 'react';
import { mount } from './mount.jsx';
import { Chrome, Foot } from '../shared/Chrome.jsx';
import { Jersey, Spoon, TipsyAlone } from '../shared/Art.jsx';
import { Swatch } from '../shared/Result.jsx';
import { METRICS, SPANS, table } from '../shared/record.js';
import { useMe } from '../shared/me.js';
import { PAUSED } from '../shared/paused.js';
import { GroupTables } from '../community/Predict.jsx';
import { clubResults, clubs, spooners } from '../community/results.js';

function Leaderboard() {
  const me = useMe(), [metric, setMetric] = useState('wins'), [span, setSpan] = useState('all');
  const results = useMemo(() => [...clubResults(), ...me.matches], [me.matches]), rows = table(results, { metric, span }), full = table(results, { span }), willing = useMemo(spooners, []), groups = useMemo(clubs, []);
  const last = full.length > 1 ? [...full].reverse().find(r => willing.has(r.id)) : null, spoon = last && full.at(-1).id === last.id ? last : null;
  return (
    <>
      <Chrome page="leaderboard" />
      <main id="main" className="page">
        <div className="lead"><h1>Leaderboard</h1><p>You and the friends you have really played, from results both sides agree on. The computer is not on it.</p></div>
        <div className="filters">
          <div className="tabs" role="group" aria-label="When">{Object.entries(SPANS).map(([k, [l]]) => <button key={k} type="button" aria-pressed={span === k} onClick={() => setSpan(k)}>{l}</button>)}</div>
          <label className="metric">Table<select value={metric} onChange={e => setMetric(e.target.value)}>{Object.entries(METRICS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
        </div>
        {rows.length ? (
          <>
            {rows.length > 2 && <ol className="podium" aria-hidden="true">{[1, 0, 2].map(i => <li key={i} className={`p${i + 1}`}><Jersey team={rows[i].team} name={rows[i].name} number={i + 1} /><span className="mono">{i + 1}</span></li>)}</ol>}
            <div className="scroll"><table className="book ranks">
              <thead><tr><th>Place</th><th>Player</th><th>{METRICS[metric][0]}</th><th>Played</th></tr></thead>
              <tbody>{rows.map((r, i) => <tr key={r.id}><td className="num">{i + 1}</td><td><Swatch team={r.team} /><b>{r.name}</b></td><td className={metric === 'defeat' ? '' : 'num'}>{r.shown}</td><td className="num">{r.played}</td></tr>)}</tbody>
            </table></div>
            {spoon && <div className="spoon"><Spoon /><p><b>The wooden spoon</b> goes to {spoon.name}, who asked for this.</p></div>}
          </>
        ) : (
          <div className="nothing"><TipsyAlone /><div><p>{results.some(m => !m.computer) ? 'Nothing in this table for these dates.' : 'No results between friends yet. The first one goes straight to the top, which is the easiest it will ever be.'}</p>{PAUSED ? <a className="btn red" href="game.html">Play the computer</a> : <a className="btn red" href="community.html#play">Challenge a friend</a>}</div></div>
        )}
        <GroupTables groups={groups} />
      </main>
      <Foot />
    </>
  );
}
mount(<Leaderboard />);
