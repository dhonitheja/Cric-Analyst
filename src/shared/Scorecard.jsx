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
      <p className="front-name">The Gully Times</p>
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

const FAILED = 'This browser could not draw the picture. The link still works.';
/** box: a ref to the element that holds the two shirts drawn by Score. */
export function Share({ m, box }) {
  const [style, setStyle] = useState('paper'), [shape, setShape] = useState('story'), [pic, setPic] = useState(null), [said, setSaid] = useState(''), wanted = useRef(false), kept = useRef({}), save = useRef(null), of = `${style} ${shape}`, ready = pic?.of === of, link = resultLink(m), text = `${frontPage(m).head}. ${frontPage(m).deck}`, words = `${text} Gully Cric: ${link}`;
  useEffect(() => {
    let alive = true, url;
    const drawn = [...(box.current?.querySelectorAll('.jersey') ?? [])], shirts = m.first ? drawn.reverse() : drawn;
    poster(m, { style, shape, shirts, tally: m.tally }).then(blob => { if (!alive) return; url = URL.createObjectURL(blob); setSaid(s => (s === FAILED ? '' : s)); setPic({ of: `${style} ${shape}`, url, file: new File([blob], `scorecard-${shape}.png`, { type: 'image/png' }) }); }).catch(() => { if (!alive) return; wanted.current = false; setPic(null); setSaid(FAILED); });
    return () => { alive = false; if (url) setTimeout(() => URL.revokeObjectURL(url), 6e4); };   // not at once: the link on the page may still point to it, or a download may be starting
  }, [m, style, shape, box]);
  /** Download pressed while the chosen picture is still being drawn: it is saved once, when it is there and the choice has stood for a moment. The same picture is not saved twice within a second, however often it is pressed, even when it was drawn anew in between. */
  const download = e => {
    const now = performance.now(), again = kept.current.of === pic.of && now - kept.current.at < 1000;
    wanted.current = !ready;
    if (!ready || again) e.preventDefault(); else kept.current = { of: pic.of, at: now };
  };
  useEffect(() => { if (!ready || !wanted.current) return; const t = setTimeout(() => { if (wanted.current) save.current?.click(); }, 300); return () => clearTimeout(t); }, [ready, of]);
  const pick = (list, value, set, label) => <div className="tabs" role="group" aria-label={label}>{Object.entries(list).map(([k, l]) => <button key={k} type="button" aria-pressed={k === value} onClick={() => set(k)}>{l}</button>)}</div>;
  const copy = async () => { try { await navigator.clipboard.writeText(link); setSaid('Link copied.'); } catch { setSaid(link); } };
  const native = async () => { try { await navigator.share(pic && navigator.canShare?.({ files: [pic.file] }) ? { files: [pic.file], text: words } : { title: 'Gully Cric match result', text, url: link }); } catch { /* closed without sharing */ } };
  return (
    <section className="share" aria-label="Share the result">
      <div className="share-pic">{pic ? <img src={pic.url} alt={`${STYLES[style]} picture of the result: ${text}`} className={shape} /> : <p>Printing the paper&hellip;</p>}</div>
      <div className="share-do">
        <h2>Tell everyone</h2>
        {pick(STYLES, style, setStyle, 'Style')}{pick(SHAPES, shape, setShape, 'Shape')}
        <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(words)}`} target="_blank" rel="noopener noreferrer">Send on WhatsApp</a>
        {typeof navigator.share === 'function' && <button type="button" className="btn line" disabled={Boolean(pic) && !ready} onClick={native}>Share</button>}
        {pic && <a ref={save} onClick={download} className="btn line" href={pic.url} download={pic.file.name}>Download picture</a>}
        <button type="button" className="btn line" onClick={copy}>Copy link</button>
        <p role="status" className="fine said-link">{said}</p>
      </div>
    </section>
  );
}
export const Cup = () => <Trophy className="cup up" />;
