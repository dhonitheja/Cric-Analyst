/* Old parties and clubs on the page: to read, not to answer. No buttons that send, and nothing is loaded from other sites. */
import { useEffect, useState } from 'react';
import { SHORT } from '../analyst/helpers.js';
import { album } from '../adda/pics.js';
import { Guard } from './Guard.jsx';
import { download } from './copy.js';
import { when } from './safe.js';

const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const Part = ({ title, n, children }) => (n > 0 ? <details><summary>{title} <small>{n}</small></summary><Guard small>{children}</Guard></details> : null);
const Said = ({ list, extra }) => <ol className="said">{list.map(m => <li key={m.id}><p><b>{m.who}</b> <time>{when(m.at)}</time></p>{m.text && <p>{m.text}</p>}{extra?.(m)}</li>)}</ol>;
const Places = ({ rows }) => <ol className="places">{rows.map(r => <li key={r.id}><span className="mono">{r.place}</span><b>{r.name}</b><span className="mono">{r.points} {r.points === 1 ? 'point' : 'points'}</span></li>)}</ol>;
/** A picture somebody made, from this browser's own store. */
function Picture({ id }) {
  const [src, setSrc] = useState(null);
  useEffect(() => { let url, on = true; album.get(id).then(b => { if (on) setSrc(b ? url = URL.createObjectURL(new Blob([b], { type: 'image/jpeg' })) : ''); }); return () => { on = false; if (url) URL.revokeObjectURL(url); }; }, [id]);
  return src ? <img src={src} alt="Meme made by a friend" /> : <p>{src === '' ? 'This picture is not in this browser.' : 'Looking for the picture\u2026'}</p>;
}

const Party = ({ p }) => (
  <>
    <p>{p.people.map(x => x.name).join(', ')}.{p.demo && ' A rehearsal with made-up players.'}</p>
    <Part title="Sold and unsold" n={p.sales.length}><ul className="sales">{p.sales.map(l => <li key={l.id}><b>{l.player}</b><span>{l.team ? `${SHORT[l.team]}, ${l.price}` : 'Unsold'}</span></li>)}</ul></Part>
    <Part title="Prediction table" n={p.table.length}><Places rows={p.table} /></Part>
    <Part title="Statements on record" n={p.claims.length}><Said list={p.claims} /></Part>
    <Part title="Memes" n={p.memes.length}><Said list={p.memes} extra={m => (m.pic ? <Picture id={m.pic} /> : m.link ? <p><a href={m.link} target="_blank" rel="noopener noreferrer">{m.what}</a></p> : <p>{m.what}</p>)} /></Part>
    <Part title="Chat" n={p.chat.length}><Said list={p.chat} /></Part>
  </>
);
const Club = ({ p }) => (
  <>
    <p>{p.people.map(x => (x.left ? `${x.name} (left)` : x.name)).join(', ')}.</p>
    <Part title="Results" n={p.results.length}><ul className="sales">{p.results.map(r => <li key={r.id}><span>{r.text}</span><small>{r.agreed ? when(r.at) : 'Never confirmed by both'}</small></li>)}</ul></Part>
    <Part title="Leagues" n={p.leagues.length}>{p.leagues.map(l => <div key={l.id}><h4>{l.name}</h4>{l.champion && <p>{l.champion} won it.</p>}<Places rows={l.rows.map((r, i) => ({ ...r, place: i + 1 }))} /></div>)}</Part>
    <Part title="Predictions" n={p.calls.length}>{p.tips.length > 0 && <Places rows={p.tips} />}{p.calls.map(m => <div key={m.id}><h4>{m.title}, {when(m.at)}</h4><ul>{m.by.map(x => <li key={x.id}><b>{x.name}</b> {x.text}</li>)}</ul></div>)}</Part>
    <Part title="Auctions" n={p.auctions.length}>{p.auctions.map(a => <div key={a.id}><h4>{when(a.at)}</h4><ul>{a.sides.map(s => <li key={s.id}><b>{s.name}</b> {s.bought.map(b => b.text).join('; ') || 'Bought nobody'}</li>)}</ul></div>)}</Part>
    {p.rooms.map(r => <Part key={r.id} title={r.title} n={r.chat.length}><Said list={r.chat} /></Part>)}
  </>
);

/** kind: 'party' or 'club'. saved: what savedParties() or savedClubs() found. */
export function Archive({ kind, saved: { ok, broken } }) {
  const [note, setNote] = useState(''), One = kind === 'party' ? Party : Club, plural = kind === 'party' ? 'parties' : 'clubs';
  const save = () => { try { download(); setNote('Saved to your downloads. It holds your chats, so keep it to yourself. Your player key, pictures, a match in progress, predictions that are still sealed and damaged records that may hold some are left out, so it is not a complete backup. They stay in this browser.'); } catch { setNote('This browser would not make the file.'); } };
  return (
    <section className="saved" aria-labelledby="saved">
      <h2 id="saved">Your old {plural}</h2>
      {ok.length + broken.length ? <p>Kept in this browser, to read only. Nothing here connects to anyone.</p> : <p>There are no saved {plural} in this browser.</p>}
      {ok.map(p => (
        <details key={p.code} className="one">
          <summary><b>{p.name}</b><small>{when(p.at)}, {many(p.people.length, 'person', 'people')}{p.hosted ? ', you hosted' : ''}</small></summary>
          <div>{p.back && <p className="fine">The newest saved copy is damaged, so this is the last good one. Anything after {when(p.at)} may be missing. The damaged copy has not been deleted.</p>}<Guard small><One p={p} />{p.lost > 0 && <p className="fine">{many(p.lost, 'damaged entry', 'damaged entries')} could not be read. {p.lost === 1 ? 'It has' : 'They have'} not been deleted.</p>}</Guard></div>
        </details>
      ))}
      {broken.length > 0 && <p role="status">{many(broken.length, kind, plural)} could not be opened because the saved record is damaged. Nothing was deleted. The download below includes {broken.length === 1 ? 'it' : 'them'}, except any part that may hold sealed predictions.</p>}
      {ok.length + broken.length > 0 && <><p><button type="button" className="btn line" onClick={save}>Download a copy</button></p><p role="status">{note}</p></>}
    </section>
  );
}
