/* After the hammer: votes, the awards night, and everybody's newspaper. */
import { useEffect, useMemo, useState } from 'react';
import { Trophy } from '../shared/Art.jsx';
import { TEAMS, VOTED } from './engine.js';
import { awards, person } from './score.js';
import { names, verdict } from './lines.js';
import { facts, headline, paper } from './paper.js';
import { paint } from './Bits.jsx';

function Vote({ s, me, send }) {
  const others = s.order.filter(id => id !== me && !s.banned.includes(id));
  return others.length ? <section className="votes"><h3>The room votes</h3>{Object.entries(VOTED).map(([k, name]) => <label key={k} className="field">{name}<select value={s.votes[k]?.[me] ?? ''} onChange={e => e.target.value && send({ k: 'vote', award: k, who: e.target.value })}><option value="">Choose somebody</option>{others.map(id => <option key={id} value={id}>{s.people[id].name}</option>)}</select></label>)}<p className="fine">You can change your vote. Nobody can vote for themselves.</p></section> : <p className="fine">Votes need at least two people in the hall.</p>;
}
function Paper({ s, me, list }) {
  const people = s.order.filter(id => !s.banned.includes(id)), [who, setWho] = useState(me), [shape, setShape] = useState('story'), [pic, setPic] = useState(null), [said, setSaid] = useState(''), id = people.includes(who) ? who : people[0], x = useMemo(() => person(s, id), [s, id]);
  const won = list.filter(a => a.kind === 'friend' && a.who.includes(id)).map(a => a.name), text = `The Auction Times${s.source === 'demo' ? ' (rehearsal, fictional auction)' : ''}: ${headline(x, s)}. ${verdict(x)}`;
  useEffect(() => { let alive = true, url; setPic(null); paper(x, s, won, shape).then(b => { if (!alive || !b) return; url = URL.createObjectURL(b); setPic({ url, file: new File([b], `auction-times-${shape}.png`, { type: 'image/png' }) }); }).catch(() => alive && setSaid('This browser could not print the paper as a picture.')); return () => { alive = false; if (url) setTimeout(() => URL.revokeObjectURL(url), 6e4); }; }, [x, shape, won.join()]);
  const share = async () => { try { await navigator.share(navigator.canShare?.({ files: [pic.file] }) ? { files: [pic.file], text } : { text }); } catch { /* closed without sharing */ } };
  return (
    <section className="paper-wrap">
      <article className="paper"><p className="paper-name">The Auction Times</p><p className="paper-line"><span>{new Date(s.last).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}</span><span>{s.source === 'demo' ? 'Rehearsal: fictional auction' : s.name}</span></p><p className="paper-for">{x.p.name}&rsquo;s auction day report</p><h3>{headline(x, s)}</h3><dl>{facts(x).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>{won.length > 0 && <p><b>Awards:</b> {won.join(', ')}</p>}<blockquote>{verdict(x)}</blockquote></article>
      <div className="paper-do">
        <label className="field">Whose paper<select value={id} onChange={e => setWho(e.target.value)}>{people.map(p => <option key={p} value={p}>{s.people[p].name}{p === me ? ' (you)' : ''}</option>)}</select></label>
        <div className="switch" role="group" aria-label="Picture shape">{[['story', 'Story'], ['square', 'Square']].map(([k, l]) => <button key={k} type="button" aria-pressed={shape === k} onClick={() => setShape(k)}>{l}</button>)}</div>
        <div className="acts">{pic ? <a className="gold" href={pic.url} download={pic.file.name}>Download picture</a> : <span className="fine" role="status">{said || 'Printing\u2026'}</span>}{pic && typeof navigator.share === 'function' && <button type="button" onClick={share}>Share picture</button>}<a className="button" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">Send on WhatsApp</a></div>
        <p className="fine">For an Instagram story, download the upright picture, or press Share on a phone and choose Instagram. WhatsApp&rsquo;s link carries the words; Share sends the picture.</p>
      </div>
    </section>
  );
}
export function Finale({ s, me, books, send, boss }) {
  const list = useMemo(() => awards(s, books.data, books.pool), [s, books]), [n, setN] = useState(0), next = list[n];
  if (!s.ended) return <div className="finale"><h3>Awards night</h3><p>{boss ? 'End the day from your desk when the auction is over. The envelopes open then.' : 'The envelopes open when the host ends the day.'}</p><Vote s={s} me={me} send={send} /></div>;
  const who = a => (a.kind === 'team' ? a.who.map(t => TEAMS[t]) : a.who.map(id => s.people[id].name));
  return (
    <div className="finale">
      <h3>Awards night</h3><Vote s={s} me={me} send={send} />
      {!list.length && <p>Nobody did enough to win anything. That is almost an award.</p>}
      <ol className="awards" aria-live="polite">{list.slice(0, n).map(a => <li key={a.id} className={a.kind} style={paint(a.kind === 'team' ? a.who[0] : s.people[a.who[0]]?.team)}><Trophy /><div><h4>{a.name}</h4><b>{names(who(a))}</b><p>{a.why}</p><small>{a.how}</small></div></li>)}</ol>
      {next && <div className="acts"><button type="button" className="gold" onClick={() => setN(x => x + 1)}>{n ? 'Open the next envelope' : 'Open the first envelope'}</button><button type="button" onClick={() => setN(list.length)}>Open all {list.length}</button></div>}
      <Paper s={s} me={me} list={list} />
    </div>
  );
}
