/* Auction Adda while parties are paused: why, what still works, and the old parties to read. It never opens a connection. */
import { useEffect, useMemo, useState } from 'react';
import { Archive } from '../shared/Archive.jsx';
import { SAFER, TIMEOUT, TeaBreak } from '../shared/Timeout.jsx';
import { savedParties } from '../shared/saved.js';
import { incoming } from './shareIn.js';

const invited = () => /^#[A-Za-z]{6}$/.test(location.hash);
export function Closed() {
  const saved = useMemo(savedParties, []), [guest, setGuest] = useState(invited);
  useEffect(() => { document.documentElement.dataset.theme = 'night'; const on = () => setGuest(invited()); addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, []);
  return (
    <div className="adda">
      <a className="skip" href="#main" onClick={e => { e.preventDefault(); document.getElementById('main')?.scrollIntoView(); }}>Skip to the page</a>
      <header className="bar"><a href="./" className="home">IPL AI Analyst</a><p className="room-name">Auction Adda</p></header>
      <main id="main" className="lobby closed">
        <section className="marquee">
          <div className="marquee-text"><h1>{TIMEOUT}</h1><p className="pitch">{SAFER}</p>
            <p>{guest ? 'Your invitation is fine, but the hall is shut for now. ' : ''}Auction Adda parties are paused, so nobody can start or join one. Your old parties are still here to read.{incoming ? ' The link you shared was not sent to anyone.' : ''}</p></div>
          <TeaBreak className="tea" />
        </section>
        <div className="doors">
          <div className="panel"><Archive kind="party" saved={saved} /></div>
          <section className="panel" aria-labelledby="meanwhile"><h2 id="meanwhile">Meanwhile</h2><p>The computer has padded up, and the analyst never left.</p>
            <div className="acts"><a className="gold" href="game.html">Play the computer</a><a className="button" href="./?team=mi">See the team sheets</a><a className="button" href="community.html#analyst">Beat the Analyst</a></div></section>
        </div>
      </main>
      <footer className="foot">A game between friends. Not connected with the IPL, the BCCI or any team. Player records come from <a href="https://cricsheet.org">Cricsheet</a>. <a href="privacy.html">Privacy</a></footer>
    </div>
  );
}
