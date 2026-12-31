/* The Community page while clubs are paused: what there is and what is coming, the old clubs to read, and Beat the Analyst, which needs nobody else. It never opens a connection. */
import { useEffect, useMemo, useState } from 'react';
import { Archive } from '../shared/Archive.jsx';
import { Bricks, Friend, Tipsy } from '../shared/Art.jsx';
import { Chrome, Foot } from '../shared/Chrome.jsx';
import { Notice } from '../shared/Timeout.jsx';
import { useMe } from '../shared/me.js';
import { savedClubs } from '../shared/saved.js';
import { invitationIn } from '../rooms/invite.js';
import { Board } from './Board.jsx';
import { BeatTheAnalyst } from './CommunityApp.jsx';
import { Door } from './Doors.jsx';
import { pool } from './auction.js';

const read = () => location.hash.slice(1), viewOf = hash => (['analyst', 'create'].includes(hash) ? hash : hash === 'join' || invitationIn(`#${hash}`) ? 'join' : '');
/** One line for each day of the week, from the man who is always on the terrace. */
const TERRACE = [
  'Pitch report: two potholes and one sleeping dog. The captain will bat first.', 'Rain stopped play. It was Aunty watering her plants.', 'The ball is on the roof. We are waiting for the thin boy.', 'New rule: whoever lost the last ball brings the next one.',
  'That was not a wide. The scooter moved.', 'The light is poor, but nobody has told the batter.', 'The third umpire is upstairs. He says come in, dinner is ready.',
];
export const Terrace = () => {
  const says = TERRACE[new Date().getDay()];
  return (
    <div className="terrace">
      <p className="says">{says}</p>
      <svg viewBox="0 -16 486 166" aria-hidden="true">
        <Friend x={42} y={146} pose="cheer" shirt="#0b5cad" shorts="#fcf6e7" skin="#a5714b" /><Bricks x={176} y={146} /><Friend x={140} y={146} pose="bat" shirt="#eab747" shorts="#14213d" cap="#0a5a47" />
        <g className="lob"><circle cx="196" cy="86" r="8" fill="#dcec4f" stroke="#4b5710" strokeWidth="1.5" /></g>
        <Friend x={350} y={146} pose="bowl" shirt="#c53524" shorts="#fcf6e7" skin="#6f4327" flip /><Tipsy x={424} y={146} ball={false} />
      </svg>
    </div>
  );
};

export function Closed() {
  const me = useMe(), [hash, setHash] = useState(read), [data, setData] = useState(null), [error, setError] = useState(false), view = viewOf(hash);
  useEffect(() => {
    fetch('data.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(setData).catch(() => setError(true));
    const on = () => setHash(old => { const now = read(); if (viewOf(old) !== viewOf(now)) requestAnimationFrame(() => (now === 'my-clubs' ? document.getElementById(now)?.scrollIntoView() : scrollTo(0, 0))); return now; });
    addEventListener('hashchange', on); return () => removeEventListener('hashchange', on);
  }, []);
  const saved = useMemo(() => (data ? savedClubs({ data, players: pool(data) }) : savedClubs()), [data]);
  return (
    <>
      <Chrome page="community" />
      <main id="main" className="page dugout">
        {view && <p className="way-back"><a href="#">Back to Community</a></p>}
        {!view && <header className="colony"><div><h1>Community</h1><p>Everyone is a cricket expert until it&rsquo;s their turn to bat.</p></div><Terrace /></header>}
        {(view === 'create' || view === 'join') && <h1>{view === 'create' ? 'Create Club' : 'Join Club'}</h1>}
        {view !== 'analyst' && <Notice>{hash.startsWith('join-') ? 'Your invitation is fine, but the club is shut for now. ' : ''}Everything with friends is paused. Solo matches, IPL Analytics and your old clubs all work.</Notice>}
        {!view ? <><Board clubs={saved.ok.length + saved.broken.length} /><div id="my-clubs"><Archive kind="club" saved={saved} /></div></>
          : view !== 'analyst' ? <Door key={view} kind={view} me={me} hash={hash} />
            : data ? <BeatTheAnalyst data={data} /> : <p role="status">{error ? 'Could not load the teams. Refresh the page to try again.' : 'Putting the kettle on\u2026'}</p>}
      </main>
      <Foot />
    </>
  );
}
