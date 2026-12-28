/* One shared thing: a platform's own player behind a press of Play, a picture, or a plain card with a way to open the original. */
import { useEffect, useRef, useState } from 'react';
import { COLOURS } from '../shared/Art.jsx';
import { KINDS, about, frame, isReel, original } from './links.js';
import { useMeme } from './useMeme.js';

const seen = new Map(), GONE = [404, 410];   // 400, 401 and 403 can be a passing refusal, so then the player itself speaks
/** Creator and title from the platform. gone: deleted, or private. Any other failure only means no name to show. */
const look = m => { const url = about(m); if (!url) return Promise.resolve({}); if (!seen.has(url)) seen.set(url, fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' }).then(async r => (r.ok ? r.json().then(d => ({ by: String(d.author_name ?? '').slice(0, 60), title: m.kind === 'x' ? '' : String(d.title ?? '').slice(0, 120) })) : { gone: GONE.includes(r.status) })).catch(() => { seen.delete(url); return {}; })); return seen.get(url); };
const PLAY = { reel: 'Play Reel', short: 'Play Short', video: 'Play video', insta: 'Show post', x: 'Show post', giphy: 'Play GIF', tenor: 'Play GIF' }, ORIGIN = { x: 'https://platform.twitter.com', reel: 'https://www.instagram.com', insta: 'https://www.instagram.com' };

/** Instagram and X say how tall their card is. Only that number is read, only from their own address and this frame. */
function Player({ m, onClose }) {
  const box = useRef(null), [h, setH] = useState(0);
  useEffect(() => {
    const on = e => {
      if (e.origin !== ORIGIN[m.kind] || e.source !== box.current?.contentWindow) return;
      let d = e.data; if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return; } }
      const n = m.kind === 'x' ? d?.['twttr.embed']?.params?.[0]?.height : d?.type === 'MEASURE' ? d.details?.height : 0; if (n > 80) setH(Math.min(1600, Math.ceil(n)));
    };
    addEventListener('message', on); return () => removeEventListener('message', on);
  }, [m]);
  return <><iframe ref={box} className={`frame ${m.kind}`} style={h ? { height: h, aspectRatio: 'auto' } : undefined} src={frame(m)} title={`${KINDS[m.kind][0]}, played by ${KINDS[m.kind][1]}`} loading="lazy" scrolling={m.kind === 'x' ? 'no' : undefined} referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation" allow={['short', 'video'].includes(m.kind) ? 'autoplay; encrypted-media; picture-in-picture; fullscreen' : 'encrypted-media; fullscreen'} /><p className="embed-foot"><button type="button" onClick={onClose}>Close</button><a href={original(m)} target="_blank" rel="noopener noreferrer nofollow">Open original</a><span>Nothing showing? It may be private or deleted.</span></p></>;
}
/** Until somebody presses Play, no outside site is contacted: it would learn the address of everyone who only scrolls past. */
function Embed({ m }) {
  const [on, setOn] = useState(false), [info, setInfo] = useState({}), [name, by] = KINDS[m.kind];
  useEffect(() => { if (!on) return; let ok = true; look(m).then(x => ok && setInfo(x)); return () => { ok = false; }; }, [on, m]);
  if (info.gone) return <LinkCard m={m} text={`This ${name} is private or deleted.`} />;
  if (on) return <div className="embed"><Player m={m} onClose={() => setOn(false)} />{(info.title || info.by) && <p className="embed-foot">{info.title && <span>{info.title}</span>}{info.by && <span className="maker">By {info.by}</span>}</p>}</div>;
  return (
    <div className={`embed facade ${m.kind} ${isReel(m) ? 'tall' : ''}`}>
      <div><b>{name}</b>{info.title && <p>{info.title}</p>}{info.by && <p className="maker">By {info.by}</p>}<button type="button" className="gold" onClick={() => setOn(true)}>{PLAY[m.kind]}</button><small>Plays inside {by}&rsquo;s own player, which then sees your visit.</small><a href={original(m)} target="_blank" rel="noopener noreferrer nofollow">Open original</a></div>
    </div>
  );
}
const LinkCard = ({ m, text }) => { const url = original(m); return <div className="link-card"><b>{new URL(url).hostname.replace(/^www\./, '')}</b><p>{text ?? url}</p><a className="button" href={url} target="_blank" rel="noopener noreferrer nofollow">Open original</a></div>; };
function Picture({ m, alt }) {
  const { link } = useMeme(), [src, setSrc] = useState(''), [big, setBig] = useState(false), [none, setNone] = useState(false);
  useEffect(() => { let ok = true, url; link.current?.pic(m.id).then(b => { if (!ok) return; if (!b) { setNone(true); return; } url = URL.createObjectURL(new Blob([b], { type: 'image/jpeg' })); setSrc(url); }); return () => { ok = false; if (url) URL.revokeObjectURL(url); }; }, [m.id, link]);
  return <button type="button" className={`picture ${big ? 'big' : ''}`} style={{ aspectRatio: `${m.w}/${m.h}` }} disabled={!src} aria-label={big ? 'Make smaller' : 'Make bigger'} onClick={() => setBig(b => !b)}>{src ? <img src={src} alt={alt || 'Meme made by a friend'} /> : <span>{none ? 'This picture is no longer available.' : 'Fetching the picture\u2026'}</span>}</button>;
}
export const Media = ({ m, alt }) => (m.kind === 'pic' ? <Picture m={m} alt={alt} /> : m.kind === 'link' ? <LinkCard m={m} /> : <Embed key={m.id} m={m} />);
export const Face = ({ p }) => <span className="face" style={{ '--c': COLOURS[p?.team]?.[0] ?? '#6d7790', '--e': COLOURS[p?.team]?.[1] ?? '#f6ecd2', '--i': COLOURS[p?.team]?.[2] ?? '#fff' }} aria-hidden="true">{(p?.name ?? '?').slice(0, 1).toUpperCase()}</span>;
