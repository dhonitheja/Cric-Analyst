import { useEffect, useMemo, useState } from 'react';
import { SHORT } from './helpers.js';
import { batsFirst, compare, sample } from './matchday.js';

const list = new Intl.ListFormat('en-GB');
const clock = t => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

function Side({ data, m, team }) {
  const { players } = data.teams[team], { named } = compare(data, m, team), first = batsFirst(m, team);
  const rows = people => people.map(p => <li key={p.name} className={p.picked ? 'agreed' : undefined}><b>{p.name}</b> <span>{p.picked ? 'Model picked too' : p.id ? '' : 'Not in our squad list'}</span></li>);
  return (
    <div className="card-panel">
      <div className="list-head"><h3>{data.teams[team].name}</h3>{first !== null && <span className="count-pill">{first ? 'Batting first' : 'Bowling first'}</span>}</div>
      {!named ? <p className="measure">Team not named yet. Teams are usually given at the toss.</p> : (
        <>
          <p>The model picked {named.starts} of these eleven.{named.missing.length > 0 && ` It also wanted ${list.format(named.missing.map(p => players[p].name))}, who ${named.missing.length > 1 ? 'are' : 'is'} not in the team or on the bench.`}</p>
          <ol className="moved">{rows(named.xi)}</ol>
          {named.subs.length > 0 && <><h4>Impact Player options</h4><ul className="moved">{rows(named.subs)}</ul></>}
        </>
      )}
    </div>
  );
}

export function MatchDay({ data }) {
  const [live, setLive] = useState(null), [at, setAt] = useState(0);
  useEffect(() => {
    let alive = true;
    // No answer at all means this copy of the site has no match data service, as on GitHub Pages.
    const load = () => fetch('api/match-day').then(r => r.json()).catch(() => ({ connected: false }))
      .then(d => { if (alive) setLive(old => ((d.failed || !d.connected) && old?.matches ? { ...old, failed: true } : d)); });
    load();
    const again = setInterval(() => { if (!document.hidden) load(); }, 2 * 60e3);
    return () => { alive = false; clearInterval(again); };
  }, []);
  const made = useMemo(() => sample(data), [data]);
  const matches = live?.connected ? live.matches ?? [] : live ? [made] : [], m = matches[at] ?? matches[0];
  return (
    <section id="match-day" className="band">
      <div className="wrap">
        <div className="scene section-head">
          <div>
            <h2>Toss and teams</h2>
            <p className="measure">The teams as named on match day, beside the ones the model would pick for the same toss.</p>
          </div>
        </div>
        <div className="slab match-day">
          {live && !live.connected && <p className="sample-note"><b>Sample, not a real match.</b> Live data is not connected yet, so this toss and these teams are made up.</p>}
          {matches.length > 1 && (
            <div className="which" role="group" aria-label="Today's matches">
              {matches.map(x => <button key={x.id} type="button" className="quiet" aria-pressed={x === m} onClick={() => setAt(matches.indexOf(x))}>{SHORT[x.teams[0]]} v {SHORT[x.teams[1]]}, {clock(x.starts)}</button>)}
            </div>
          )}
          <div role="status">
            {!live ? <p>Loading today&apos;s match</p>
              : live.failed && !m ? <p>The match data did not load. This page tries again every two minutes.</p>
                : !m ? <p>No IPL match today. The toss and teams appear here on match days.</p>
                  : <p className="toss-line">{m.toss ? `${data.teams[m.toss.won].name} won the toss and chose to ${m.toss.chose}` : `${SHORT[m.teams[0]]} v ${SHORT[m.teams[1]]}${m.starts ? `, ${clock(m.starts)} in India` : ''}. No toss yet.`}</p>}
            {live?.failed && m && <p className="note">The last update did not load, so this may be a little old.</p>}
          </div>
          {m && <div className="moves-grid">{m.teams.map(t => <Side key={t} data={data} m={m} team={t} />)}</div>}
          {m && <p className="note measure">Matching the real team is not proof of a better pick. The model knows nothing about injuries, rest days or the pitch.</p>}
        </div>
      </div>
    </section>
  );
}
