import { useEffect, useMemo, useRef, useState } from 'react';
import { mount } from './mount.jsx';
import { Chrome, Foot } from '../shared/Chrome.jsx';
import { TipsyAlone } from '../shared/Art.jsx';
import { FrontPage, Score, Share } from '../shared/Scorecard.jsx';
import { rivalId, rivalries, unpack } from '../shared/record.js';
import { SHORT } from '../analyst/helpers.js';
import { getMe } from '../shared/me.js';
import { clubResults } from '../community/results.js';
import { hashText } from './hash.js';

function Result() {
  const box = useRef(null), [hash, setHash] = useState(hashText);
  useEffect(() => { const on = () => setHash(hashText()); addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, []);
  const { m, sent } = useMemo(() => {
    if (hash.startsWith('r=')) return { m: unpack(hash.slice(2), Object.keys(SHORT)), sent: true };
    const own = getMe().matches.find(x => x.id === hash), any = own ?? clubResults().find(x => x.id === hash);
    if (!own || own.computer) return { m: any ?? null };
    const r = rivalries(getMe().matches).find(x => x.id === rivalId(own));
    return { m: { ...own, tally: own.seat ? [r.lost, r.won] : [r.won, r.lost] } };
  }, [hash]);
  return (
    <>
      <Chrome page="result" />
      <main id="main" className="page result">
        {m ? (
          <>
            <FrontPage m={m} />
            <Score m={m} shirts={box} />
            {sent && <p className="fine">This scorecard is what the sender&rsquo;s browser reported.</p>}
            <Share key={hash} m={m} box={box} />
            <div className="btns"><a className="btn red" href={`game.html?mode=${m.mode}`}>Play a match like this</a><a className="btn line" href="community.html">Go to the Dugout</a></div>
          </>
        ) : <div className="nothing"><TipsyAlone /><div><h1>No scorecard here</h1><p>The link may be cut short, or the match was played in another browser. Ask for the link again.</p><a className="btn" href="game.html">Play a match</a></div></div>}
      </main>
      <Foot m={m} />
    </>
  );
}
mount(<Result />);
