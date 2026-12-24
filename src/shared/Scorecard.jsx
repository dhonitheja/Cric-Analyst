/* A finished match: the front page, both innings, the best player, and pictures to send to people who did not ask. */
import { useEffect, useRef, useState } from 'react';
import { Jersey, Trophy } from './Art.jsx';
import { hero, highlights, pack } from './record.js';
import { frontPage } from './lines.js';
import { SHAPES, STYLES, poster } from './share.js';
import { GAMES, overText } from '../engine/sim.js';

export const resultLink = m => new URL(`result.html#r=${pack(m)}`, location.href).href;
export const Score = ({ m, looks = [], shirts }) => (
  <div className="sc" ref={shirts}>
    {[m.first, 1 - m.first].map(i => { const s = m.sides[i]; return (
      <div key={i} className={`sc-side ${m.winner === i ? 'won' : ''}`}>
        <Jersey team={s.team} name={s.name} look={looks[i]?.look ?? 0} number={looks[i]?.number ?? ''} />
        <div><b>{s.name}</b><p className="sc-runs mono">{s.runs}/{s.wickets} <small>({overText(s.balls)})</small></p></div>
        <ol className="sc-balls" aria-label={`Every ball ${s.name} faced`}>{s.balls_.map((b, k) => <li key={k} className={b === 'W' ? 'out' : b === '4' || b === '6' ? 'big' : ''}>{b}</li>)}</ol>
      </div>
    ); })}
  </div>
);

export function FrontPage({ m, heading: H = 'h1' }) {
  const page = frontPage(m), top = hero(m);
  return (
    <div className="front">
      <p className="front-name">The Dugout Times</p>
      <p className="front-line"><span>{new Date(m.at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}</span><span>{GAMES[m.mode].name}</span></p>
      <H>{page.head}</H>
      <p className="front-deck">{page.deck}</p>
      <div className="front-cols">
        <p><b>Player of the match:</b> {top.name}, {top.why}.</p>
        {highlights(m).map(t => <p key={t}>{t}.</p>)}
      </div>
    </div>
  );
}

/** box: a ref to the element that holds the two shirts drawn by Score. */
export function Share({ m, box }) {
  const [style, setStyle] = useState('paper'), [shape, setShape] = useState('story'), [pic, setPic] = useState(null), [said, setSaid] = useState(''), link = resultLink(m), text = `${frontPage(m).head}. ${frontPage(m).deck}`;
  useEffect(() => {
    let alive = true, url;
    const drawn = [...(box.current?.querySelectorAll('.jersey') ?? [])], shirts = m.first ? drawn.reverse() : drawn;
    poster(m, { style, shape, shirts, tally: m.tally }).then(blob => { if (!alive || !blob) return; url = URL.createObjectURL(blob); setPic({ url, file: new File([blob], `two-overs-${shape}.png`, { type: 'image/png' }) }); }).catch(() => setSaid('This browser could not draw the picture. The link still works.'));
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
  }, [m, style, shape, box]);
  const pick = (list, value, set, label) => <div className="tabs" role="group" aria-label={label}>{Object.entries(list).map(([k, l]) => <button key={k} type="button" aria-pressed={k === value} onClick={() => set(k)}>{l}</button>)}</div>;
  const copy = async () => { try { await navigator.clipboard.writeText(link); setSaid('Link copied.'); } catch { setSaid(link); } };
  const native = async () => { try { await navigator.share(pic && navigator.canShare?.({ files: [pic.file] }) ? { files: [pic.file], text: `${text} ${link}` } : { title: 'Match result', text, url: link }); } catch { /* closed without sharing */ } };
  return (
    <section className="share" aria-label="Share the result">
      <div className="share-pic">{pic ? <img src={pic.url} alt={`${STYLES[style]} picture of the result: ${text}`} className={shape} /> : <p>Printing the paper&hellip;</p>}</div>
      <div className="share-do">
        <h2>Tell everyone</h2>
        {pick(STYLES, style, setStyle, 'Style')}{pick(SHAPES, shape, setShape, 'Shape')}
        <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(`${text} ${link}`)}`} target="_blank" rel="noopener noreferrer">Send on WhatsApp</a>
        {typeof navigator.share === 'function' && <button type="button" className="btn line" onClick={native}>Share</button>}
        {pic && <a className="btn line" href={pic.url} download={pic.file.name}>Download picture</a>}
        <button type="button" className="btn line" onClick={copy}>Copy link</button>
        <p role="status" className="fine said-link">{said}</p>
      </div>
    </section>
  );
}
export const Cup = () => <Trophy className="cup up" />;
