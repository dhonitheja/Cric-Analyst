/* Everything round the stage: tables, talk, predictions, fans and report cards. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { SHORT } from '../analyst/helpers.js';
import { CHEERS, CLAIMS, MOODS, ROLES, TEAMS } from './engine.js';
import { RULES, approval, collapse, days, left, moodOf, receipts, report, sentiment, table } from './score.js';
import { alarm, boss as joke, claimText, crore, names } from './lines.js';
import { Chip, Crore, Teams, paint, toLakh } from './Bits.jsx';
import { PlayerField, asPlayer } from './Desk.jsx';
import { Receipt } from './Stage.jsx';
import { Words } from './Memes.jsx';
import { Media } from './Post.jsx';
import { KINDS, parse } from './links.js';

const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

export function Tables({ s, onTeam, team }) {
  return <ul className="tables">{Object.keys(TEAMS).map(k => { const buys = s.lots.filter(l => l.team === k), money = left(s, k), fans = s.order.filter(id => s.people[id].team === k && !s.people[id].left), up = s.lot?.team === k; return (
    <li key={k}><button type="button" className={up ? 'up' : ''} aria-pressed={team === k} style={paint(k)} onClick={() => onTeam(k)}><i aria-hidden="true" /><b>{SHORT[k]}</b><span className="mono">{money === null ? '' : crore(Math.max(0, money))}</span><small>{buys.length} bought{fans.length ? `, ${fans.length} in the hall` : ''}</small>{money !== null && <em aria-hidden="true"><u style={{ width: `${Math.max(0, Math.min(100, 100 * money / (s.purses[k] ?? s.purse)))}%` }} /></em>}</button></li>
  ); })}</ul>;
}

export function Card({ s, team, books, onShow, mute }) {
  const r = useMemo(() => report(s, team, books.data, books.pool), [s, team, books]), P = r.power, buy = l => <button type="button" className="link" onClick={() => onShow(l.n)}>{l.player.name}, {crore(l.price)}{approval(l.reacts) === null ? '' : ` (${approval(l.reacts)}%)`}</button>;
  return (
    <article className="report" style={paint(team)}>
      <h3>{TEAMS[team]}</h3>
      <dl className="stats"><div><dt>Spent today</dt><dd>{r.spent ? crore(r.spent) : 'Nothing'}</dd></div><div><dt>Purse left</dt><dd>{r.left === null ? 'Not set' : crore(Math.max(0, r.left))}</dd></div><div><dt>Friends approve</dt><dd>{r.approval === null ? '\u2013' : `${r.approval}%`}</dd></div><div><dt>Overseas</dt><dd>{r.overseas}</dd></div></dl>
      <h4>Squad</h4><p>{Object.entries(ROLES).map(([k, l]) => `${r.roles[k]} ${l.toLowerCase()}${r.roles[k] === 1 ? '' : 's'}`).join(', ')}.{s.squads ? ' Includes the squad this site has on file.' : ' Today\u2019s purchases only.'}</p>
      <p><b>Still missing:</b> {r.gaps.length ? r.gaps.join(', ') : 'nothing obvious'}.</p>
      <h4>Strength, from this site&rsquo;s ratings</h4>
      {P ? <><dl className="stats"><div><dt>Batting</dt><dd>{P.bat > 0 ? '+' : ''}{P.bat}</dd></div><div><dt>Bowling</dt><dd>{P.bowl > 0 ? '+' : ''}{P.bowl}</dd></div><div><dt>Value</dt><dd>{r.value === null ? '\u2013' : r.value}</dd></div></dl><p className="fine">Runs a match against an average IPL side, for the best eleven among the {r.rated} rated players of {r.squad.length}{P.faults.length ? ` (${P.faults.join(', ')})` : ''}. Value is runs a match added for each crore spent, on rated purchases.</p></> : <p className="fine">No rated players here yet, so no number.</p>}
      {r.buys.length > 0 && <><h4>Purchases</h4><ul className="buys">{r.buys.map(l => <li key={l.n}>{buy(l)}</li>)}</ul>{r.best && <p><b>Best received:</b> {r.best.player.name}</p>}{r.fought && <p><b>Most argued about:</b> {r.fought.player.name}</p>}</>}
      {!mute && <p className="aside"><b>Just for fun:</b> {joke(r)}</p>}
    </article>
  );
}

export function Talk({ s, me, boss, send, cheer, tone, hidden, onHide, onWall }) {
  const [text, setText] = useState(''), [wall, setWall] = useState(true), got = parse(text), end = useRef(null), list = s.chat.filter(m => !hidden.includes(m.by)).slice(-150), all = useMemo(() => receipts(s), [s]), muted = s.people[me]?.muted, stick = useRef(true);
  useEffect(() => { const el = end.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [list.length]);
  return (
    <div className="talk">
      <ol ref={end} className="chat" aria-live="polite" onScroll={e => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }}>
        {!list.length && <li className="quiet-room">Nobody has said anything yet. Somebody has to be wrong first.</li>}
        {list.map(m => { const p = s.people[m.by], card = m.receipt && all.find(r => r.id === m.receipt), flags = s.flags.filter(f => f.id === m.id).length; return (
          <li key={m.id} className={m.by === me ? 'mine' : ''}><p className="by">{p?.team && <Chip team={p.team} />}<b>{p?.name}</b><time>{clock.format(m.at)}</time>{boss && flags > 0 && <em>Reported by {flags}</em>}</p>{m.text && <p className="words"><Words s={s} text={m.text} me={me} /></p>}{m.meme && (() => { const x = s.memes.find(y => y.id === m.meme); return x && !hidden.includes(x.by) && <div className="in-chat">{x.by !== m.by && <p className="fine">From {s.people[x.by]?.name}</p>}{x.text && <p><Words s={s} text={x.text} me={me} /></p>}<Media m={x.media} alt={x.text} /><button type="button" className="quiet" onClick={onWall}>React on the Meme Wall</button></div>; })()}{m.text && parse(m.text) && <Media m={parse(m.text).media} />}{m.receipt && (card ? <Receipt r={card} tone={tone} /> : <p className="fine">That receipt no longer applies: the sale was corrected.</p>)}
            <p className="tools">{m.text && parse(m.text) && <button type="button" onClick={async () => { const x = parse(m.text); if (await send({ k: 'meme', media: x.media, text: '', teams: [], lot: 0 })) onWall(); }}>Put on the wall</button>}{(m.by === me || boss) && <button type="button" onClick={() => send({ k: 'del', id: m.id })}>Delete</button>}{m.by !== me && <button type="button" onClick={() => send({ k: 'flag', id: m.id })}>Report to host</button>}{m.by !== me && <button type="button" onClick={() => onHide(m.by)}>Block {p?.name}</button>}</p></li>
        ); })}
      </ol>
      {hidden.length > 0 && <button type="button" className="quiet" onClick={() => onHide('')}>Unblock {hidden.length} {hidden.length === 1 ? 'person' : 'people'}</button>}
      <div className="cheers" role="group" aria-label="Throw a reaction">{CHEERS.map(e => <button key={e} type="button" aria-label={`React with ${e}`} onClick={() => cheer(e)}>{e}</button>)}</div>
      {got && <label className="tick found"><input type="checkbox" checked={wall} onChange={e => setWall(e.target.checked)} /><span><b>{KINDS[got.media.kind][0]}</b> found. Put it on the Meme Wall too</span></label>}
      <form className="say" onSubmit={async e => { e.preventDefault(); const t = text.trim(); if (t) { setText(''); if (!await send(got && wall ? { k: 'meme', media: got.media, text: got.rest, teams: [], lot: 0, chat: true } : { k: 'say', text: t })) setText(t); } }}><label className="sr" htmlFor="say">Message</label><input id="say" maxLength={600} disabled={muted} placeholder={muted ? 'The host has muted you' : 'Say something you will regret'} autoComplete="off" value={text} onChange={e => setText(e.target.value)} /><button type="submit" className="gold" disabled={muted || !text.trim()}>Send</button></form>
    </div>
  );
}

function Claim({ s, books, send }) {
  const [kind, setKind] = useState('max'), [who, setWho] = useState(''), [team, setTeam] = useState(''), [max, setMax] = useState(''), [words, setWords] = useState(''), name = who || s.lot?.player.name || '', needs = ['never', 'change', 'sure'].includes(kind);
  const player = s.lot && name === s.lot.player.name ? s.lot.player : asPlayer(books, name), draft = name.trim() && (!needs || team) && (kind !== 'max' || toLakh(max)) ? claimText({ kind, player, team, max: toLakh(max) }) : '';
  return (
    <form className="claim" onSubmit={async e => { e.preventDefault(); if (await send({ k: 'claim', kind, player, team, max: toLakh(max), words })) { setWho(''); setWords(''); setMax(''); } }}>
      <h3>Go on the record</h3><p className="fine">Saved with the time. If the auction proves you wrong, the room gets a receipt. No taking it back.</p>
      <PlayerField books={books} value={who} required={!s.lot} placeholder={s.lot?.player.name ?? ''} onChange={setWho} />
      <label className="field">Statement<select value={kind} onChange={e => setKind(e.target.value)}>{Object.entries(CLAIMS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      {needs && <Teams value={team} onPick={setTeam} label="Franchise" />}{kind === 'max' && <Crore label="Price" required value={max} onChange={setMax} />}
      <label className="field">In your own words<input maxLength={140} value={words} placeholder="Optional" onChange={e => setWords(e.target.value)} /></label>
      {draft && <p className="draft">{draft}</p>}<button type="submit" className="gold" disabled={!draft}>Put it on the record</button>
    </form>
  );
}
export function Fans({ s, me, books, send, tone, mute }) {
  const mood = moodOf(s.people[me] ?? { moods: [] }), chart = sentiment(s), fell = mute ? [] : collapse(s), got = receipts(s), open = s.claims.filter(c => !got.some(r => r.id === c.id));
  return (
    <div className="fans-tab">
      <section><h3>How are you holding up?</h3><div className="moods" role="group" aria-label="Your mood">{Object.entries(MOODS).map(([k, [l, e]]) => <button key={k} type="button" aria-pressed={mood === k} onClick={() => send({ k: 'mood', mood: k })}><i aria-hidden="true">{e}</i>{l}</button>)}</div></section>
      {fell.map(c => <p key={c.team} className="alarm" role="alert">{alarm(c)}</p>)}
      <section><h3>Mood by franchise</h3>{chart.length ? <ul className="mood-chart">{chart.map(c => { const n = c.line.length, pts = c.line.map((v, i) => (v === null ? null : `${n > 1 ? 4 + 112 * i / (n - 1) : 60},${20 - v * 8}`)).filter(Boolean); return (
        <li key={c.team} style={paint(c.team)}><Chip team={c.team} /><svg viewBox="0 0 120 40" role="img" aria-label={`${SHORT[c.team]} fans: ${c.now > .5 ? 'happy' : c.now < -.5 ? 'unhappy' : 'mixed'} now`}><path d="M4 20H116" stroke="#ffffff30" strokeDasharray="3 3" /><polyline points={pts.join(' ')} fill="none" stroke="var(--gold)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />{pts.length > 0 && <circle cx={pts.at(-1).split(',')[0]} cy={pts.at(-1).split(',')[1]} r="4" fill="var(--gold)" />}</svg><span>{c.fans.map(f => `${s.people[f.id].name} ${MOODS[f.mood][1]}`).join('  ')}</span></li>
      ); })}</ul> : <p className="fine">The chart starts when a franchise&rsquo;s supporters pick a mood. Up is happy, and it moves after each player.</p>}</section>
      {!s.ended && <Claim s={s} books={books} send={send} />}
      <section><h3>Receipts</h3>{got.length ? [...got].reverse().map(r => <Receipt key={r.id} r={r} tone={tone} onShare={() => send({ k: 'say', text: '', receipt: r.id })} />) : <p className="fine">No contradictions yet. Give it time.</p>}
        {open.length > 0 && <><h4>Still standing</h4><ul className="standing">{[...open].reverse().map(c => <li key={c.id}><b>{s.people[c.by]?.name}</b> {claimText(c)}{c.words && <> <q>{c.words}</q></>} <time>{clock.format(c.at)}</time></li>)}</ul></>}</section>
    </div>
  );
}

export function Battle({ s, me, books, send }) {
  const all = days(s), [on, setOn] = useState(''), rows = table(s, on || undefined), [who, setWho] = useState(''), top = s.tops[me], open = !s.lots.some(l => l.team) && !s.ended, champs = on ? rows.filter(r => r.place === 1 && r.points > 0) : [];
  return (
    <div className="battle">
      <section><h3>Prediction table</h3>
        {all.length > 1 && <label className="field">Show<select value={on} onChange={e => setOn(e.target.value)}><option value="">Whole auction</option>{all.map(d => <option key={d} value={d}>{new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}</option>)}</select></label>}
        {champs.length > 0 && <p className="champion">Prediction champion of the day: <b>{names(champs.map(r => s.people[r.id].name))}</b></p>}
        <ol className="ranks">{rows.map(r => <li key={r.id} className={r.id === me ? 'mine' : ''}><span className="mono">{r.place}</span><b>{s.people[r.id].name}</b><small>{r.asked ? `${r.right} of ${r.asked} right${r.exact ? `, ${r.exact} exact` : ''}` : 'No predictions yet'}</small><strong className="mono">{r.points}</strong></li>)}</ol></section>
      <section><h3>Most expensive player</h3>{top ? <p>You said <b>{top.name}</b>.</p> : null}{open ? <form onSubmit={async e => { e.preventDefault(); if (await send({ k: 'top', player: asPlayer(books, who) })) setWho(''); }}><PlayerField books={books} value={who} onChange={setWho} /><button type="submit">{top ? 'Change my pick' : 'Lock in my pick'}</button><p className="fine">Closes when the first player is sold.</p></form> : !top && <p className="fine">Closed: you did not pick anybody.</p>}
        {Object.keys(s.tops).length > 0 && <ul className="standing">{Object.entries(s.tops).filter(([id]) => id !== me && s.people[id]).map(([id, p]) => <li key={id}><b>{s.people[id].name}</b> says {p.name}</li>)}</ul>}</section>
      <details><summary>How points work</summary><ul>{RULES.map(r => <li key={r}>{r}</li>)}</ul></details>
    </div>
  );
}
export function History({ s, onShow, shown }) {
  if (!s.lots.length) return null;
  return <section className="history" aria-labelledby="past"><h2 id="past">So far</h2><ol>{[...s.lots].reverse().map(l => { const a = approval(l.reacts); return <li key={l.n}><button type="button" aria-pressed={shown === l.n} style={paint(l.team)} onClick={() => onShow(l.n)}><b>{l.player.name}</b><span>{l.team ? `${SHORT[l.team]}, ${crore(l.price)}` : 'Unsold'}</span>{a !== null && <small>{a}% approve</small>}</button></li>; })}</ol></section>;
}
