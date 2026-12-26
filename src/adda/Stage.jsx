/* The stage: who is up, the bidding, the hammer, and everything the room does about it. */
import { useEffect, useMemo, useState } from 'react';
import { Avatar } from '../shared/Avatar.jsx';
import { Confetti } from '../shared/Art.jsx';
import { SHORT } from '../analyst/helpers.js';
import { REACTIONS, ROLES, locked } from './engine.js';
import { approval, gain, left, marks, moodOf, receipts, would } from './score.js';
import { claimText, crore, faith, names, receipt, wouldLine } from './lines.js';
import { LotMemes } from './Memes.jsx';
import { Chip, Crore, Hammer, Teams, paint, toLakh } from './Bits.jsx';

const rate = (a, b, k) => (b ? (k * a / b).toFixed(1) : '\u2013');
/** Career numbers from Cricsheet, only when this site has them. */
function Facts({ p, books, away }) {
  const f = p.id && books.book.get(p.id), r = f?.record; if (!r) return <p className="fine">{away ? 'A made-up player, so there is no record.' : 'No IPL record on this site.'}</p>;
  const [faced, runs, outs] = r.bat, [balls, gave, took] = r.bowl, bat = [['Runs', runs], ['Average', rate(runs, outs, 1)], ['Strike rate', rate(runs, faced, 100)]], bowl = [['Wickets', took], ['Economy', rate(gave, balls, 6)], ['Balls a wicket', rate(balls, took, 1)]];
  return <><dl className="stats"><div><dt>Matches</dt><dd>{r.played}</dd></div>{[...(p.role === 'bowl' ? bowl : bat), ...(p.role === 'all' ? bowl : [])].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl><p className="fine">IPL {r.years[0]} to {r.years.at(-1)}, from Cricsheet.{f.now ? ` On this site\u2019s ${SHORT[f.now]} squad list.` : ''}</p></>;
}
function Plate({ p, books, demo }) {
  const photo = books.photos[p.id];
  return (
    <div className="plate">
      <div className="portrait"><Avatar key={p.id ?? p.name} player={p.id} name={p.name} cls="stage-face" teamKey={null} photos={books.photos} />{photo && <a className="fine" href={photo.source} target="_blank" rel="noopener noreferrer">Photo: {photo.author}, {photo.licence}</a>}</div>
      <div><h2>{p.name}</h2><p className="role">{ROLES[p.role]}{p.overseas ? ', overseas' : ''}</p><Facts p={p} books={books} away={demo} /></div>
    </div>
  );
}
function Countdown({ to, ahead }) {
  const [now, setNow] = useState(Date.now()); useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);
  const n = Math.max(0, Math.ceil((to - now - ahead) / 1000)); return <span className="mono">{n}s</span>;
}

/** Sealed until the lock. mine: this browser's own copy, because the room only says who has predicted, not what. */
function Predict({ s, me, ahead, send, code }) {
  const L = s.lot, key = `adda-tip:${code}`, read = () => { try { const t = JSON.parse(localStorage.getItem(key)); return t?.n === L.n ? t : null; } catch { return null; } };
  const [t, setT] = useState(() => read() ?? { sold: null, team: '', price: '', over: null, buy: null, max: '' }), [saved, setSaved] = useState(() => !!read()), [shut, setShut] = useState(locked(L, Date.now() + ahead)), set = part => { setT(x => ({ ...x, ...part })); setSaved(false); };
  useEffect(() => { if (L.locked) { setShut(true); return; } if (!L.locks) return; const w = setTimeout(() => setShut(true), Math.max(0, L.locks - Date.now() - ahead)); return () => clearTimeout(w); }, [L.locked, L.locks, ahead]);
  const pick = (label, k, list) => <div className="choice" role="group" aria-label={label}><p>{label}</p><div>{list.map(([v, l]) => <button key={l} type="button" disabled={shut} aria-pressed={t[k] === v} onClick={() => set({ [k]: v, ...(k === 'sold' && !v && { team: '', price: '' }) })}>{l}</button>)}</div></div>;
  const save = async e => { e.preventDefault(); if (await send({ k: 'tip', n: L.n, tip: { sold: t.sold, team: t.team, price: toLakh(t.price), over: t.over, buy: t.buy, max: toLakh(t.max) } })) { setSaved(true); try { localStorage.setItem(key, JSON.stringify({ ...t, n: L.n })); } catch { /* shown again only after the lock */ } } };
  const open = s.tips[L.n];
  return (
    <form className="predict" onSubmit={save}>
      <div className="predict-top"><h3>{shut ? 'Predictions are locked' : 'Call it'}</h3><p role="status">{L.in.length} sealed{!shut && L.locks > 0 && <>, closing in <Countdown to={L.locks} ahead={ahead} /></>}</p></div>
      {shut && open ? <ul className="opened">{Object.entries(open).map(([id, x]) => s.people[id] && <li key={id}><b>{s.people[id].name}</b><span>{x.sold === false ? 'Unsold' : [x.team && SHORT[x.team], x.price && crore(x.price)].filter(Boolean).join(', ') || (x.sold ? 'Sold' : '\u2013')}{x.over !== null && `, ${x.over ? 'over' : 'under'} the line`}{x.buy !== null && `, ${x.buy ? 'would buy' : 'would skip'}`}</span></li>)}{!Object.keys(open).length && <li>Nobody made a call.</li>}</ul> : (
        <>
          {pick('What happens?', 'sold', [[true, 'Sold'], [false, 'Unsold']])}
          {t.sold !== false && <><Teams value={t.team} onPick={team => !shut && set({ team, sold: true })} label="Who buys him?" /><Crore label="Final price" value={t.price} disabled={shut} onChange={price => set({ price, sold: true })} /></>}
          {L.line > 0 && pick(`Past ${crore(L.line)}?`, 'over', [[true, 'Over'], [false, 'Under']])}
          <div className="own-call">{pick('If it were your money?', 'buy', [[true, 'Buy'], [false, 'Skip']])}{t.buy && <Crore label="Most you would pay" value={t.max} disabled={shut} onChange={max => set({ max })} />}</div>
          {!shut && <button type="submit" className="gold">{saved ? 'Sealed. Change it until the lock' : L.in.includes(me) ? 'Seal the change' : 'Seal my prediction'}</button>}
          {shut && <p>{L.in.includes(me) ? 'Your call is in. Everybody\u2019s calls are shown as soon as the host\u2019s page confirms the lock.' : 'You did not call this one.'}</p>}
        </>
      )}
    </form>
  );
}

export function Receipt({ r, tone, onShare }) {
  const c = receipt(r, tone);
  return <article className="receipt"><h4>Receipt check</h4><p className="receipt-when">{c.when}, {r.name} said:</p><blockquote>{c.said}{c.words && <> <q>{c.words}</q></>}</blockquote><p><b>Then:</b> {c.now}</p><p className="receipt-line">{c.line}</p>{onShare && <button type="button" onClick={onShare}>Show the room</button>}</article>;
}

/** One finished player: the stamp, the wall of reactions, roasts, receipts, and who called it. */
export function Sale({ s, lot, me, books, roast, tone, mute, send, boss, onClose }) {
  const [fix, setFix] = useState(null), mine = lot.reacts[me], yes = approval(lot.reacts), score = useMemo(() => marks(s, lot), [s, lot]), w = would(s, lot), got = receipts(s).filter(r => r.lot.n === lot.n), adds = lot.team ? gain(books.data, books.pool, lot.team, lot.player.id) : null;
  const wall = Object.entries(REACTIONS).map(([k, x]) => [k, x, Object.entries(lot.reacts).filter(([, v]) => v === k).map(([id]) => s.people[id]?.name).filter(Boolean)]);
  const loyal = !mute && lot.team && yes !== null && yes < 50 ? Object.entries(lot.reacts).filter(([id, k]) => s.people[id]?.team === lot.team && REACTIONS[k][2] > 0 && !s.people[id].noRoast).map(([id]) => s.people[id].name) : [];
  const calls = Object.entries(score).filter(([id]) => s.people[id]).sort((a, b) => b[1].points - a[1].points);
  return (
    <article className={`sale ${lot.team ? 'sold' : 'unsold'}`} style={paint(lot.team)}>
      {onClose && <button type="button" className="quiet close" onClick={onClose}>Back to the stage</button>}
      <div className="sale-top"><Plate p={lot.player} books={books} demo={s.source === 'demo'} /><div className="stamp-wrap"><Hammer className="hit" /><p className="stamp" role="status">{lot.team ? 'Sold' : 'Unsold'}</p>{lot.team ? <p className="sold-to"><b>{crore(lot.price)}</b><Chip team={lot.team} /></p> : <p className="sold-to">No bids at {crore(lot.base)}</p>}{lot.fixed && <p className="fine">Corrected by the host</p>}</div></div>
      {!mute && roast?.length > 0 && <div className="roast"><p>{roast[0]}</p>{roast[1] && <p>{roast[1]}</p>}</div>}
      <section className="wall" aria-label="Reactions">
        <div className="wall-top"><h3>What does the room say?</h3><p>{yes === null ? 'No verdict yet' : <><b className="mono">{yes}%</b> approve</>}</p></div>
        {yes !== null && <div className="meter" aria-hidden="true"><i style={{ width: `${yes}%` }} /></div>}
        <div className="wall-grid">{wall.map(([k, [label, e], who]) => <button key={k} type="button" aria-pressed={mine === k} className={who.length ? 'has' : ''} onClick={() => send({ k: 'react', n: lot.n, key: mine === k ? '' : k })}><i key={who.length} aria-hidden="true">{e}</i><b>{label}</b><span className="mono">{who.length || ''}</span>{who.length > 0 && <small>{names(who)}</small>}</button>)}</div>
        {loyal.length > 0 && <p className="aside">{faith(names(loyal), lot.n)}</p>}
      </section>
      {got.map(r => <Receipt key={r.id} r={r} tone={tone} onShare={() => send({ k: 'say', text: '', receipt: r.id })} />)}
      <LotMemes lot={lot} />
      <div className="after">
        {calls.length > 0 && <section><h3>Who called it</h3><ul className="calls">{calls.map(([id, m]) => <li key={id}><b>{s.people[id].name}</b><span>{[m.exact && 'exact price', m.close && 'closest price', m.team && 'right franchise', m.sold && (lot.team ? 'sold' : 'unsold'), m.over && 'right side of the line'].filter(Boolean).join(', ') || 'not this time'}</span><b className="mono">+{m.points}</b></li>)}</ul></section>}
        {(w.asked > 0 || adds !== null) && <section><h3>Who would you buy?</h3>
          <dl className="compare"><div><dt>The franchise</dt><dd>{lot.team ? `Bought at ${crore(lot.price)}` : 'All ten said no'}</dd></div>{w.asked > 0 && <div><dt>The room</dt><dd>{w.buy} buy, {w.skip} skip{w.max ? `, up to ${crore(w.max)} on average` : ''}</dd></div>}{w.guess > 0 && <div><dt>Average guess</dt><dd>{crore(w.guess)}</dd></div>}
            <div><dt>This site&rsquo;s analyst</dt><dd>{adds === null ? lot.team ? 'No rating for this player' : 'Nothing to compare: nobody bought' : adds > 1 ? `Buy: adds about ${adds} runs a match to the ${SHORT[lot.team]} squad on file` : adds > 0 ? `Close call: adds ${adds} runs a match` : `Skip: does not improve the ${SHORT[lot.team]} eleven on file`}</dd></div></dl>
          {!mute && wouldLine(w, lot) && <p className="aside">{wouldLine(w, lot)}</p>}</section>}
      </div>
      {boss && (fix ? (
        <form className="fix" onSubmit={async e => { e.preventDefault(); if (await send({ k: 'fix', n: lot.n, team: fix.team, amount: fix.team ? toLakh(fix.price) : 0 })) setFix(null); }}>
          <h3>Correct this sale</h3><Teams value={fix.team} onPick={team => setFix(f => ({ ...f, team }))} label="Bought by" none="Unsold" />{fix.team && <Crore label="Price" required value={fix.price} onChange={price => setFix(f => ({ ...f, price }))} />}
          <div className="acts"><button className="gold" type="submit">Save the correction</button><button type="button" onClick={() => setFix(null)}>Leave it</button><button type="button" className="red" onClick={async () => { if (confirm(`Remove ${lot.player.name} from the record? Predictions and reactions for this player stop counting.`)) { setFix(null); onClose?.(); send({ k: 'drop', n: lot.n }); } }}>Remove from the record</button></div>
        </form>
      ) : <button type="button" className="quiet" onClick={() => setFix({ team: lot.team, price: String(lot.price / 100) })}>Correct this sale</button>)}
    </article>
  );
}

export function Stage({ s, me, books, ahead, send, code, roasts, tone, mute, boss, shown, onShow }) {
  const L = s.lot, last = s.lots.at(-1), lot = shown ? s.lots.find(l => l.n === shown) : null;
  if (lot) return <Sale key={lot.n} s={s} lot={lot} me={me} books={books} roast={roasts[lot.n]} tone={tone} mute={mute} send={send} boss={boss} onClose={() => onShow(0)} />;
  if (!L) return last && !s.ended ? <div key={last.n}>{last.team && Date.now() + ahead - last.at < 15000 && <Confetti team={last.team} />}<Sale s={s} lot={last} me={me} books={books} roast={roasts[last.n]} tone={tone} mute={mute} send={send} boss={boss} /></div>
    : <div className="empty-stage"><Hammer className={s.ended ? '' : 'swing'} /><h2>{s.ended ? 'The hammer rests' : 'The stage is set'}</h2><p>{s.ended ? 'The day is over. The awards and your newspaper are ready.' : boss ? 'Bring out the first player from your desk below.' : 'The host brings out the first player. Until then: name the most expensive player, and put something bold on the record.'}</p></div>;
  const purse = L.team ? left(s, L.team) : null;
  return (
    <article key={L.n} className="live" style={paint(L.team)}>
      <Plate p={L.player} books={books} demo={s.source === 'demo'} />
      <div className="bid" aria-live="polite"><p>{L.bid ? 'Current bid' : 'Base price'}</p><strong key={L.bid} className="mono">{crore(L.bid || L.base)}</strong>{L.team ? <p className="leader"><Chip team={L.team} /> {purse !== null && <span>{crore(Math.max(0, purse))} before this bid</span>}</p> : <p className="leader">Waiting for a paddle</p>}</div>
      <Predict s={s} me={me} ahead={ahead} send={send} code={code} />
    </article>
  );
}
export { moodOf, claimText };
