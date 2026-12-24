/* Meme Dugout: the wall, the auction timeline, battles and the Meme Lord table, inside the party. */
import { useRef, useState } from 'react';
import { SHORT } from '../analyst/helpers.js';
import { TEAMS } from './engine.js';
import { approval } from './score.js';
import { crore, names } from './lines.js';
import { BATTLE, FUNNY, MEME_RULES, WALLS, lords, phase, result, wall } from './meme.js';
import { parse } from './links.js';
import { pack, readPicture } from './pics.js';
import { Chip, paint } from './Bits.jsx';
import { Face, Media } from './Post.jsx';
import { Maker } from './Maker.jsx';
import { useMeme, useNow } from './useMeme.js';

const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }), secs = ms => Math.max(0, Math.ceil(ms / 1000));
/** Text with friends' names picked out. Plain text throughout: nothing typed is ever treated as page code. */
export function Words({ s, text, me }) {
  const list = s.order.map(id => ({ id, at: `@${s.people[id].name}` })).filter(x => text.toLowerCase().includes(x.at.toLowerCase())).sort((a, b) => b.at.length - a.at.length); if (!list.length) return text;
  const esc = list.map(x => x.at.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), parts = text.split(new RegExp(`(${esc.join('|')})`, 'i'));
  return parts.map((t, i) => { const who = i % 2 ? list.find(x => x.at.toLowerCase() === t.toLowerCase()) : null; return who ? <b key={i} className={who.id === me ? 'at me' : 'at'}>{t}</b> : t; });
}
const Friends = ({ s, me, onPick }) => { const list = s.order.filter(id => id !== me && !s.people[id].left); return list.length > 0 && <div className="tags" role="group" aria-label="Tag a friend">{list.map(id => <button key={id} type="button" onClick={() => onPick(`@${s.people[id].name} `)}>@{s.people[id].name}</button>)}</div>; };

/** Post something: a link, an upload, or one from the meme maker. from: {media, text, lot, battle} to begin with. */
export function Compose({ from, onDone }) {
  const { s, me, send, link } = useMeme(), [url, setUrl] = useState(''), [media, setMedia] = useState(from.media ?? null), [text, setText] = useState(from.text ?? ''), [teams, setTeams] = useState(() => { const t = s.lots.find(l => l.n === from.lot)?.team; return t ? [t] : []; }), [lot, setLot] = useState(from.lot ?? 0), [say, setSay] = useState(''), [busy, setBusy] = useState(false), [make, setMake] = useState(!!from.make), box = useRef(null);
  const paste = v => { setUrl(v); setSay(''); const got = parse(v); if (got) { setMedia(got.media); setUrl(''); if (got.rest && !text) setText(got.rest.slice(0, 200)); } else if (v.trim().length > 12) setSay('Paste a full link that starts with https.'); };
  const keep = async drawing => { setBusy(true); setSay(''); try { const p = await pack(drawing); setMedia({ kind: 'pic', id: await link.current.put(p.bytes), w: p.w, h: p.h }); setMake(false); } catch (e) { setSay(e.message); } setBusy(false); };
  const file = async f => { if (!f) return; setSay(''); try { await keep(await readPicture(f)); } catch (e) { setSay(e.message); } };
  const post = async e => { e.preventDefault(); if (!media) { setSay('Add a link or a picture first.'); return; } setBusy(true); const ok = await send({ k: 'meme', media, text, teams, lot, battle: from.battle ?? 0, chat: !from.battle && from.chat === true }); setBusy(false); if (ok) onDone(true); };
  if (make) return <Maker lot={s.lots.find(l => l.n === lot)} onUse={keep} busy={busy} said={say} onClose={() => (from.make ? onDone(false) : setMake(false))} />;
  return (
    <form className="compose" onSubmit={post}>
      <div className="wall-top"><h3>{from.battle ? 'Your battle entry' : 'Share a meme'}</h3><button type="button" className="quiet" onClick={() => onDone(false)}>Close</button></div>
      {media ? <div className="preview"><Media m={media} alt={text} /><button type="button" className="quiet" onClick={() => setMedia(null)}>Choose something else</button></div> : <>
        <label className="field">Paste a link<input type="url" inputMode="url" autoComplete="off" placeholder="https://" value={url} onChange={e => paste(e.target.value)} /><small>Instagram Reels and posts, X posts, YouTube videos and Shorts, GIPHY and Tenor. On a phone: Share, Copy link, paste here.</small></label>
        <div className="acts"><button type="button" onClick={() => box.current.click()} disabled={busy}>Upload a picture</button><button type="button" onClick={() => setMake(true)}>Make a meme</button><input ref={box} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => { file(e.target.files[0]); e.target.value = ''; }} /></div></>}
      {say && <p className="warn" role="alert">{say}</p>}
      <label className="field">Caption<input maxLength={200} value={text} onChange={e => setText(e.target.value)} placeholder="Optional" /></label><Friends s={s} me={me} onPick={t => setText(x => `${x} ${t}`.trimStart().slice(0, 200))} />
      <details><summary>Tag franchises{teams.length ? `: ${teams.map(t => SHORT[t]).join(', ')}` : ''}</summary><div className="team-row">{Object.keys(SHORT).map(k => <button key={k} type="button" aria-pressed={teams.includes(k)} onClick={() => setTeams(l => (l.includes(k) ? l.filter(x => x !== k) : [...l, k]))}>{SHORT[k]}</button>)}</div></details>
      {!from.battle && s.lots.length > 0 && <label className="field">About which player<select value={lot} onChange={e => setLot(+e.target.value)}><option value={0}>Nobody in particular</option>{[...s.lots].reverse().map(l => <option key={l.n} value={l.n}>{l.player.name}, {l.team ? `${SHORT[l.team]}, ${crore(l.price)}` : 'unsold'}</option>)}</select></label>}
      <button type="submit" className="gold" disabled={busy || !media}>{busy ? 'One moment\u2026' : from.battle ? 'Enter the battle' : 'Post to the wall'}</button>
    </form>
  );
}

function Comment({ c, m, replies, onReply }) {
  const { s, me, boss, send } = useMeme(), n = Object.keys(c.laughs).length, flags = s.flags.filter(f => f.id === c.id).length;
  return <li><p><b>{s.people[c.by]?.name}</b> <Words s={s} text={c.text} me={me} /></p><p className="tools">{c.by !== me && <button type="button" aria-pressed={!!c.laughs[me]} onClick={() => send({ k: 'mlaugh', id: m.id, c: c.id, on: !c.laughs[me] })}>😂 {c.laughs[me] ? 'Laughed' : 'Laugh'}{n ? ` (${n})` : ''}</button>}{c.by === me && n > 0 && <span>😂 {n}</span>}<button type="button" onClick={() => onReply(c)}>Reply</button>{(c.by === me || boss) && <button type="button" onClick={() => send({ k: 'mdel', id: m.id, c: c.id })}>Delete</button>}{c.by !== me && <button type="button" onClick={() => send({ k: 'mflag', id: m.id, c: c.id })}>Report</button>}{boss && flags > 0 && <em>Reported by {flags}</em>}</p>{replies?.length > 0 && <ul>{replies.map(r => <Comment key={r.id} c={r} m={m} onReply={onReply} />)}</ul>}</li>;
}
export function Card({ m, open: begin = false }) {
  const { s, me, boss, send, saved, onSave, hidden, onHide } = useMeme(), [open, setOpen] = useState(begin), [text, setText] = useState(''), [to, setTo] = useState(null), p = s.people[m.by], lot = s.lots.find(l => l.n === m.lot), mine = m.reacts[me], talk = m.talk.filter(c => !hidden.includes(c.by)), flags = s.flags.filter(f => f.id === m.id).length;
  const reply = async e => { e.preventDefault(); if (text.trim() && await send({ k: 'mtalk', id: m.id, text, to: to?.id ?? 0 })) { setText(''); setTo(null); } };
  return (
    <article className="meme" style={paint(m.teams[0] ?? lot?.team ?? m.fan)} aria-label={`Meme by ${p?.name}`}>
      <header><Face p={p} /><p><b>{p?.name}</b><time>{clock.format(m.at)}</time>{m.tags.includes(me) && <em>tagged you</em>}</p>{m.teams.map(t => <Chip key={t} team={t} />)}</header>
      {lot && <p className="about-lot">{lot.player.name}: {lot.team ? `${SHORT[lot.team]}, ${crore(lot.price)}` : 'unsold'}</p>}
      {m.text && <p className="caption"><Words s={s} text={m.text} me={me} /></p>}
      <Media m={m.media} alt={m.text} />
      <div className="funny" role="group" aria-label="React">{Object.entries(FUNNY).map(([k, [l, e]]) => { const n = Object.entries(m.reacts).filter(([id, v]) => v === k && !hidden.includes(id)); return <button key={k} type="button" aria-pressed={mine === k} aria-label={`${l}, ${n.length}`} title={n.length ? names(n.map(([id]) => s.people[id]?.name).filter(Boolean)) : l} onClick={() => send({ k: 'mreact', id: m.id, key: mine === k ? '' : k })}><i aria-hidden="true">{e}</i>{l}{n.length > 0 && <b key={n.length}>{n.length}</b>}</button>; })}</div>
      <p className="tools"><button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)}>{talk.length ? `Comments (${talk.length})` : 'Comment'}</button><button type="button" aria-pressed={saved.includes(m.id)} onClick={() => onSave(m.id)}>{saved.includes(m.id) ? 'Saved' : 'Save'}</button><button type="button" onClick={() => send({ k: 'mshare', id: m.id, text: '' })}>Share to chat</button>{m.by !== me && <button type="button" onClick={() => send({ k: 'mflag', id: m.id })}>Report</button>}{m.by !== me && <button type="button" onClick={() => onHide(m.by)}>Block {p?.name}</button>}{(m.by === me || boss) && <button type="button" onClick={() => { if (confirm('Delete this meme and its comments for everybody?')) send({ k: 'mdel', id: m.id }); }}>Delete</button>}{boss && flags > 0 && <em>Reported by {flags}</em>}</p>
      {open && <div className="comments"><ul>{talk.filter(c => !c.to).map(c => <Comment key={c.id} c={c} m={m} replies={talk.filter(r => r.to === c.id)} onReply={setTo} />)}</ul>{to && <p className="fine">Replying to {s.people[to.by]?.name} <button type="button" className="quiet" onClick={() => setTo(null)}>Cancel</button></p>}
        <form className="say" onSubmit={reply}><input aria-label="Comment" maxLength={200} placeholder={to ? 'Your comeback' : 'Say something. Use @name to tag'} value={text} onChange={e => setText(e.target.value)} /><button type="submit" disabled={!text.trim()}>Send</button></form></div>}
    </article>
  );
}
/** A few memes in a tight space: under a sale, in chat. */
export function Strip({ list }) { const [all, setAll] = useState(false); return <div className="strip">{(all ? list : list.slice(0, 2)).map(m => <Card key={m.id} m={m} />)}{list.length > 2 && <button type="button" className="quiet" onClick={() => setAll(a => !a)}>{all ? 'Show fewer' : `Show all ${list.length}`}</button>}</div>; }
/** Under a finished purchase: its memes and the ways to add one. */
export function LotMemes({ lot }) {
  const { s, me, boss, send, onCompose, hidden, now } = useMeme(), list = s.memes.filter(m => m.lot === lot.n && !hidden.includes(m.by) && shown(s, m, me, now)).reverse(), running = s.battles.length && phase(s.battles.at(-1), now) !== 'over';
  return <section className="lot-memes"><div className="wall-top"><h3>Memes about this one</h3><p>{list.length || 'None yet'}</p></div><div className="acts"><button type="button" className="gold" onClick={() => onCompose({ lot: lot.n, make: true })}>Roast this purchase</button><button type="button" onClick={() => onCompose({ lot: lot.n })}>Share a Reel</button>{boss && !running && <button type="button" onClick={() => send({ k: 'battle', lot: lot.n })}>Start a meme battle</button>}</div>{list.length > 0 && <Strip list={list} />}</section>;
}
/** Battle entries stay covered until the minute is up, so nobody copies. */
export const shown = (s, m, me, now) => !m.battle || m.by === me || phase(s.battles.find(b => b.id === m.battle), now) !== 'send';

function Timeline({ onShow }) {
  const { s, me, hidden, onCompose, now } = useMeme(); if (!s.lots.length) return <p className="empty">Each player who leaves the stage appears here, with the memes about them.</p>;
  return <ol className="timeline">{[...s.lots].reverse().map(l => { const list = s.memes.filter(m => m.lot === l.n && !hidden.includes(m.by) && shown(s, m, me, now)), a = approval(l.reacts), talk = list.reduce((n, m) => n + m.talk.length, 0); return <li key={l.n} style={paint(l.team)}><p className="when"><time>{clock.format(l.at)}</time></p><button type="button" className="link" onClick={() => onShow(l.n)}>{l.player.name}</button><p>{l.team ? `Sold to ${SHORT[l.team]} for ${crore(l.price)}` : 'Unsold'}{a === null ? '' : `. ${a}% approve`}. {list.length} {list.length === 1 ? 'meme' : 'memes'}, {talk} {talk === 1 ? 'comment' : 'comments'}.</p>{list.length ? <Strip list={[...list].reverse()} /> : <button type="button" onClick={() => onCompose({ lot: l.n })}>Add the first meme</button>}</li>; })}</ol>;
}
function Battle({ onCompose }) {
  const { s, me, boss, send, now } = useMeme(), x = s.battles.at(-1), p = phase(x, now), lot = x && s.lots.find(l => l.n === x.lot), last = s.lots.at(-1), table = lords(s, now), mine = x ? s.memes.filter(m => m.battle === x.id && m.by === me).length : 0, vote = x?.votes[me], { list, winners } = x ? result(s, x) : { list: [], winners: [] };
  return (
    <div className="battle-tab">
      {p === 'send' && <section className="arena"><p className="countdown mono">{secs(x.until - now)}</p><h3>Meme battle: {lot?.player.name ?? 'open topic'}</h3><p>{list.length} {list.length === 1 ? 'entry' : 'entries'} in. Everybody&rsquo;s stay covered until the clock runs out.</p>{mine < BATTLE.entries ? <div className="acts"><button type="button" className="gold" onClick={() => onCompose({ battle: x.id, lot: x.lot, make: true })}>Make a meme</button><button type="button" onClick={() => onCompose({ battle: x.id, lot: x.lot })}>Paste a link or upload</button></div> : <p>Both your entries are in.</p>}</section>}
      {p === 'vote' && <section className="arena"><p className="countdown mono">{secs(x.ends - now)}</p><h3>Vote for the funniest</h3><p>{vote ? 'Your vote is in. Totals show when voting ends.' : 'One vote each, and not for yourself.'}</p>{!list.length && <p>Nobody entered. The auction wins this one.</p>}<div className="entries">{[...list].sort((a, b) => a.m.id - b.m.id).map(({ m }) => <div key={m.id} className={vote === m.id ? 'picked' : ''}><Media m={m.media} alt={m.text} />{m.text && <p className="caption"><Words s={s} text={m.text} me={me} /></p>}{m.by === me ? <p className="fine">Yours</p> : <button type="button" className={vote ? '' : 'gold'} disabled={!!vote} onClick={() => send({ k: 'bvote', id: m.id })}>{vote === m.id ? 'Your vote' : 'Vote for this'}</button>}</div>)}</div></section>}
      {p === 'over' && <section className="arena"><h3>{winners.length ? `${names([...new Set(winners.map(w => s.people[w.m.by].name))])} won the last battle` : 'The last battle had no winner'}</h3><div className="entries">{list.map(({ m, votes }) => <div key={m.id} className={winners.some(w => w.m.id === m.id) ? 'picked' : ''}><Media m={m.media} alt={m.text} /><p><b>{s.people[m.by].name}</b>, {votes} {votes === 1 ? 'vote' : 'votes'}</p></div>)}</div></section>}
      {(!x || p === 'over') && (boss ? last ? <button type="button" className="gold" onClick={() => send({ k: 'battle', lot: last.n })}>Start a 60-second battle about {last.player.name}</button> : <p className="empty">Battles start after a player is sold or goes unsold.</p> : <p className="fine">The host can start a battle after any player.</p>)}
      <section><h3>Meme Lord table</h3>{table.length ? <ol className="ranks">{table.map(r => <li key={r.id} className={r.id === me ? 'mine' : ''}><span className="mono">{r.place}</span><b>{r.place === 1 && r.points ? '👑 ' : ''}{s.people[r.id].name}</b><small>Battles won: {r.wins}. Votes: {r.votes}. Reactions: {r.laughs}</small><strong className="mono">{r.points}</strong></li>)}</ol> : <p className="fine">The crown is waiting for the first meme.</p>}<details><summary>How meme points work</summary><ul>{MEME_RULES.map(r => <li key={r}>{r}</li>)}</ul></details></section>
    </div>
  );
}
const VIEWS = { wall: 'Wall', time: 'Timeline', fight: 'Battle' };
export function Dugout({ view, setView, onShow }) {
  const { s, me, saved, hidden, clearHidden, onCompose, now } = useMeme(), [tab, setTab] = useState('all'), feed = useRef(null), team = s.people[me]?.team, list = wall(s, tab, { team, saved, hidden, at: now }).filter(m => shown(s, m, me, now)), live = s.battles.length && phase(s.battles.at(-1), now) !== 'over';
  const go = d => { const el = feed.current, all = [...el.children], at = all.findIndex(c => c.offsetTop - el.offsetTop >= el.scrollTop - 4); all[Math.max(0, Math.min(all.length - 1, (at < 0 ? all.length - 1 : at) + d))]?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
  const none = { all: 'No memes yet. The auction is providing material; somebody has to use it.', reels: 'No Reels or Shorts yet.', x: 'No X posts yet.', hot: 'Nothing is trending. React to something.', mine: team ? `No memes about ${TEAMS[team]} yet. Enjoy the silence.` : 'You came as a neutral, so you have no franchise to be roasted about.', roast: 'Nobody has been roasted yet.', saved: 'Memes you save are listed here, only for you.' };
  return (
    <div className="dugout">
      <div className="dug-top"><div className="switch" role="group" aria-label="Meme Dugout">{Object.entries(VIEWS).map(([k, l]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)}>{l}{k === 'fight' && live ? ' ⏱️' : ''}</button>)}</div><button type="button" className="gold" onClick={() => onCompose({ lot: s.lots.at(-1)?.n ?? 0 })}>Share</button></div>
      {view === 'wall' && <><div className="walls" role="group" aria-label="Which memes">{Object.entries(WALLS).map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => { setTab(k); feed.current?.scrollTo(0, 0); }}>{l}</button>)}</div>
        {hidden.length > 0 && <p className="fine">You blocked {hidden.length} {hidden.length === 1 ? 'person' : 'people'} on this device. <button type="button" className="quiet" onClick={clearHidden}>Unblock</button></p>}
        {list.length ? <div className="feed" ref={feed}>{list.map(m => <Card key={m.id} m={m} />)}</div> : <p className="empty">{none[tab]}</p>}{list.length > 1 && <div className="flick"><button type="button" onClick={() => go(-1)}>Previous</button><button type="button" onClick={() => go(1)}>Next meme</button></div>}</>}
      {view === 'time' && <Timeline onShow={onShow} />}{view === 'fight' && <Battle onCompose={onCompose} />}
    </div>
  );
}
/** Shown over everything while a battle runs. */
export function BattleBar({ onGo }) { const { s, now } = useMeme(), x = s.battles.at(-1), p = phase(x, now); return p === 'send' || p === 'vote' ? <button type="button" className="battle-bar" onClick={onGo}><b>Meme battle</b> {p === 'send' ? `${secs(x.until - now)}s to enter` : `${secs(x.ends - now)}s to vote`}</button> : null; }
/** The auction in one line, for phones, above the memes. */
export function NowBar({ onBack }) {
  const { s } = useMeme(), L = s.lot, l = s.lots.at(-1);
  return <div className="now-bar" style={paint(L?.team || l?.team)}><p aria-live="polite">{L ? <><b>{L.player.name}</b> {L.bid ? <>{crore(L.bid)} <Chip team={L.team} /></> : `from ${crore(L.base)}`}</> : l ? <><b>{l.player.name}</b> {l.team ? <>sold, {crore(l.price)} <Chip team={l.team} /></> : 'unsold'}</> : 'No player on the stage yet'}</p><button type="button" className="gold" onClick={onBack}>Back to the auction</button></div>;
}
export { useNow };
