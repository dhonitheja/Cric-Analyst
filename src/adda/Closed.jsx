/* Auction Adda while parties are paused: why, what still works, and the old parties to read. It never opens a connection. */
import { useEffect, useMemo, useState } from 'react';
import { Archive } from '../shared/Archive.jsx';
import { Chrome } from '../shared/Chrome.jsx';
import { Notice } from '../shared/Timeout.jsx';
import { savedParties } from '../shared/saved.js';
import { Hammer } from './Bits.jsx';
import { incoming } from './shareIn.js';

const invited = () => /^#[A-Za-z]{6}$/.test(location.hash);
export function Closed() {
  const saved = useMemo(savedParties, []), [guest, setGuest] = useState(invited);
  useEffect(() => { document.documentElement.dataset.theme = 'night'; const on = () => setGuest(invited()); addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, []);
  return (
    <><Chrome page="adda" themes={false} />
    <div className="adda">
      <main id="main" className="lobby closed">
        <section className="marquee">
          <div className="marquee-text"><h1>Auction Adda</h1><p className="pitch">Watch the real IPL auction with friends. Shout at the screen together.</p></div>
          <Hammer className="swing" />
        </section>
        <div className="tape-in"><Notice>{guest ? 'Your invitation is fine, but the hall is shut for now. ' : ''}Nobody can start or join a party. Your old parties are still here to read.{incoming ? ' The link you shared was not sent to anyone.' : ''}</Notice></div>
        <div className="doors">
          <div className="panel"><Archive kind="party" saved={saved} /></div>
          <section className="panel" aria-labelledby="meanwhile"><h2 id="meanwhile">Meanwhile</h2><p>The computer has padded up, and the analyst never left.</p>
            <div className="acts"><a className="gold" href="game.html">Play the computer</a><a className="button" href="./?team=mi">See the team sheets</a><a className="button" href="community.html#analyst">Beat the Analyst</a></div></section>
        </div>
      </main>
      <footer className="foot">A game between friends. Not connected with the IPL, the BCCI or any team. Player records come from <a href="https://cricsheet.org">Cricsheet</a>. <a href="privacy.html">Privacy</a></footer>
    </div></>
  );
}
