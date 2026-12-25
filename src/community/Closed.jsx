/* The Dugout while clubs are paused: why, the old clubs to read, and Beat the Analyst, which needs nobody else. It never opens a connection. */
import { useEffect, useMemo, useState } from 'react';
import { Archive } from '../shared/Archive.jsx';
import { Chrome, Foot, analyseLink } from '../shared/Chrome.jsx';
import { SAFER, TIMEOUT, TeaBreak } from '../shared/Timeout.jsx';
import { useMe } from '../shared/me.js';
import { savedClubs } from '../shared/saved.js';
import { BeatTheAnalyst } from './CommunityApp.jsx';
import { pool } from './auction.js';

const read = () => location.hash.slice(1);
export function Closed() {
  const me = useMe(), [hash, setHash] = useState(read), [data, setData] = useState(null), [error, setError] = useState(false), solo = hash === 'analyst';
  useEffect(() => {
    fetch('data.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(setData).catch(() => setError(true));
    const on = () => { setHash(read()); scrollTo(0, 0); }; addEventListener('hashchange', on); return () => removeEventListener('hashchange', on);
  }, []);
  const saved = useMemo(() => (data ? savedClubs({ data, players: pool(data) }) : savedClubs()), [data]);
  return (
    <>
      <Chrome page="community" />
      <main id="main" className={`page dugout ${solo ? '' : 'front-of'}`}>
        {!solo && (
          <section className="dug-hero">
            <div><h1>{TIMEOUT}</h1><p>{SAFER}</p>
              <p className="why">{hash.startsWith('join-') ? 'Your invitation is fine, but the club is shut for now. ' : ''}Clubs, talk, predictions, leagues, auctions and matches against friends are paused. Your old clubs are still here to read.</p>
              <div className="btns"><a className="btn red" href="game.html">Play the computer</a><a className="btn line" href={analyseLink(me.team)}>See the team sheets</a></div></div>
            <TeaBreak className="dug-art" />
          </section>
        )}
        <nav className="dug-tabs" aria-label="The Dugout"><a href="#" aria-current={solo ? undefined : 'page'}>Old clubs</a><a href="#analyst" aria-current={solo ? 'page' : undefined}>Beat the Analyst</a></nav>
        {!solo ? <Archive kind="club" saved={saved} /> : data ? <BeatTheAnalyst data={data} /> : <p role="status">{error ? 'Could not load the teams. Refresh the page to try again.' : 'Putting the kettle on\u2026'}</p>}
      </main>
      <Foot />
    </>
  );
}
