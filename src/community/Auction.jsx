import { useEffect, useMemo, useRef, useState } from 'react';
import { Avatar } from '../shared/Avatar.jsx';
import { Jersey, Trophy } from '../shared/Art.jsx';
import { SHORT } from '../analyst/helpers.js';
import { CHOICES, COLOURS, banter, cannot, crore, full, hammer, limitOf, purseOf, squadOf, start, step, strength } from './auction.js';
import { fold } from './club.js';

const KITS = ['plain', 'hoops', 'sash'], CPU = ['Night Watchmen', 'Tuk Tuk Tigers', 'Third Umpires', 'Chai Break XI', 'Deep Fine Legs'];
const Kit = ({ side, number = '' }) => <Jersey colours={[side.colour, '#fcf6e7', '#ffffff']} look={KITS.indexOf(side.jersey)} name={side.name} number={number} />;

/** The auctioneer's browser runs the sale: brings out players, drops the hammer, and bids for the computer's sides. last: no more players after this one. */
function useHammer(a, boss, players, send, last) {
  const at = useRef({ key: '', t: 0, limits: {}, next: 0 }), [left, setLeft] = useState(0), latest = useRef(null), busy = useRef(false);
  latest.current = { a, boss, last };
  useEffect(() => {
    const timer = setInterval(async () => {
      const { a, boss, last } = latest.current, L = a.lot, key = `${L?.n ?? 0}/${L?.bids.length ?? 0}/${L?.gone}/${a.by}`, me = at.current;
      if (key !== me.key) { if (!L || L.bids.length === 0) me.limits = {}; me.key = key; me.t = Date.now(); me.next = Date.now() + 1300 + Math.random() * 1700; }
      const wait = L && !L.gone && L.bid ? Math.min(a.cfg.secs, 8) : a.cfg.secs, gap = (Date.now() - me.t) / 1000;
      setLeft(a.phase === 'live' && L && !L.gone ? Math.max(0, wait - gap) : 0);
      if (!boss || a.phase !== 'live' || busy.current) return;
      const act = async b => { busy.current = true; await send(typeof b === 'function' ? b : { auction: a.id, ...b }); busy.current = false; };
      if (!L || L.gone) {
        if (L && gap < 3) return;
        const done = new Set([...a.sold.map(s => s.player), ...a.unsold]), need = Object.keys(a.sides).length * a.cfg.size, rest = [...players.values()].filter(p => !done.has(p.id)).slice(0, Math.max(12, need - a.sold.length));
        if (last || full(a) || !rest.length) return act({ k: 'close-sale' });
        return act({ k: 'lot', player: rest[Math.floor(Math.random() * rest.length)].id });
      }
      if (gap >= wait) return act(entries => hammer(fold(entries, players).auctions[a.id], L));
      if (Date.now() < me.next) return;
      me.next = Date.now() + 1300 + Math.random() * 1700;
      const price = L.bid ? L.bid.amount + step(L.bid.amount) : players.get(L.player).base;
      const keen = Object.keys(a.sides).filter(w => a.sides[w].computer && !cannot(a, w, price, players) && price <= (me.limits[w] ??= Math.max(players.get(L.player).base, limitOf(a, w, players, Math.random))));
      if (keen.length) await act({ k: 'bid', as: keen[Math.floor(Math.random() * keen.length)], lot: L.n, amount: price });
    }, 200);
    return () => clearInterval(timer);
  }, [players, send]);
  return left;
}

function Sale({ a, data, photos, players, me, club, online, send, onChair }) {
  const [last, setLast] = useState(false), boss = a.by === me, left = useHammer(a, boss, players, send, last), mine = a.sides[me], L = a.lot, p = L && players.get(L.player), top = L?.bid, next = top ? top.amount + step(top.amount) : p?.base;
  const why = p && mine ? cannot(a, me, next, players) : '', word = useMemo(() => (L?.gone ? banter(a, players) : ''), [L?.n, L?.gone]), sold = L?.gone && a.sold.at(-1)?.player === L.player;
  const act = b => send({ auction: a.id, ...b }), [name, setName] = useState(`${club.members[me]?.name ?? 'My'} XI`), [colour, setColour] = useState(COLOURS[0]), [jersey, setJersey] = useState('plain');
  const [open, setOpen] = useState(me);
  if (a.phase === 'open') return (
    <div className="spread">
      <section>
        <h2>{mine ? 'Your franchise is in' : 'Enter your franchise'}</h2>
        {mine ? <div className="franchise"><Kit side={mine} /><p>Waiting for {boss ? 'you to start the sale' : `${club.members[a.by]?.name ?? 'the auctioneer'} to start`}.</p></div> : (
          <form onSubmit={e => { e.preventDefault(); act({ k: 'enter', name, colour, jersey }); }}>
            <div className="franchise"><Kit side={{ name, colour, jersey }} /></div>
            <label>Franchise name<input required maxLength={24} value={name} onChange={e => setName(e.target.value)} /></label>
            <div className="paints" role="group" aria-label="Colour">{COLOURS.map((c, i) => <button key={c} type="button" aria-label={`Colour ${i + 1}`} aria-pressed={c === colour} style={{ background: c }} onClick={() => setColour(c)} />)}</div>
            <label>Shirt<select value={jersey} onChange={e => setJersey(e.target.value)}>{KITS.map(k => <option key={k} value={k}>{k[0].toUpperCase() + k.slice(1)}</option>)}</select></label>
            <button className="btn" type="submit">Enter</button>
          </form>
        )}
      </section>
      <section>
        <h2>In the room</h2>
        <ul className="paddles">{Object.entries(a.sides).map(([id, s]) => <li key={id}><Kit side={s} /><b>{s.name}</b><small>{s.computer ? 'Computer' : club.members[id]?.name}</small></li>)}</ul>
        <p className="fine">Purse {crore(a.cfg.purse)}. {a.cfg.size} players each, at most {a.cfg.overseas} from overseas. {a.cfg.secs} seconds a lot. Play money: nothing here is worth anything.</p>
        {boss && <div className="btns"><button type="button" className="btn line" disabled={Object.keys(a.sides).length >= 10} onClick={() => { const n = Object.values(a.sides).filter(s => s.computer).length; act({ k: 'enter', as: `cpu${n + 1}`, name: CPU[n % CPU.length] + (n >= CPU.length ? ` ${n}` : ''), colour: COLOURS[(n + 3) % COLOURS.length], jersey: KITS[n % 3] }); }}>Add a computer bidder</button><button type="button" className="btn red" disabled={Object.keys(a.sides).length < 2} onClick={() => send(entries => start(fold(entries, players).auctions[a.id]))}>Start the sale</button></div>}
        {boss && Object.keys(a.sides).length < 2 && <p className="fine">You need at least two franchises.</p>}
      </section>
    </div>
  );
  if (a.phase === 'done') return <Verdict a={a} data={data} players={players} club={club} />;
  return (
    <>
      {!boss && !online.includes(a.by) && <p className="slip">The auctioneer, {club.members[a.by]?.name}, is away. The sale waits for them. {onChair && <button type="button" className="btn line" onClick={() => onChair(a)}>Take the hammer</button>}</p>}
      <div className="sale">
        {p ? (
          <section className={`lot ${L.gone ? (sold ? 'is-sold' : 'is-unsold') : ''}`} aria-live="polite">
            <Avatar key={p.id} player={p.id} name={p.p.name} teamKey={p.team} cls="lg" photos={photos} />
            <div><h2>{p.p.name}</h2><p>{p.role}, {SHORT[p.team]}{p.p.overseas ? ', overseas' : ''}. Base price {crore(p.base)}.</p><p className="fine">Base price comes from this site&rsquo;s own ratings.</p></div>
            <div className="price"><strong className="mono">{crore(top?.amount ?? p.base)}</strong><span>{top ? a.sides[top.by].name : 'No bids yet'}</span>{L.gone && <p className="stamp">{sold ? 'Sold' : 'Unsold'}</p>}</div>
            <div className="clock" role="timer"><i style={{ width: `${100 * left / (top ? Math.min(a.cfg.secs, 8) : a.cfg.secs)}%` }} /><b className="mono">{Math.ceil(left)}</b></div>
            {word ? <p className="word">{word}</p> : mine && <button type="button" className="btn red paddle" disabled={!!why} onClick={() => act({ k: 'bid', lot: L.n, amount: next })}>{why || `Bid ${crore(next)}`}</button>}
          </section>
        ) : <section className="lot"><h2>First player coming out</h2></section>}
        <section className="purses">
          {Object.entries(a.sides).map(([id, s]) => { const squad = squadOf(a, id); return (
            <details key={id} open={open === id} onToggle={e => { if (e.currentTarget.open) setOpen(id); }}>
              <summary><i style={{ background: s.colour }} /><b>{s.name}</b><span className="mono">{crore(purseOf(a, id))}</span><small>{squad.length}/{a.cfg.size}</small></summary>
              <ul>{squad.length ? squad.map(x => <li key={x}>{players.get(x).p.name} <span className="mono">{crore(a.sold.find(y => y.player === x).price)}</span></li>) : <li>Nobody yet</li>}</ul>
            </details>
          ); })}
          {boss && <button type="button" className="quiet" aria-pressed={last} onClick={() => setLast(x => !x)}>{last ? 'This is the last lot. Go on after all' : 'End the sale after this lot'}</button>}
        </section>
      </div>
      {a.sold.length > 0 && <details className="ledger"><summary>Everything sold so far</summary><ol>{[...a.sold].reverse().map(s => <li key={s.player}>{players.get(s.player).p.name} to {a.sides[s.to].name}, {crore(s.price)}, {s.bids} {s.bids === 1 ? 'bid' : 'bids'}</li>)}</ol></details>}
    </>
  );
}

function Verdict({ a, data, players, club }) {
  const rows = useMemo(() => Object.entries(a.sides).map(([id, s]) => ({ id, s, squad: squadOf(a, id), ...strength(data, players, squadOf(a, id)) })).sort((x, y) => (x.faults.length ? 1 : 0) - (y.faults.length ? 1 : 0) || (x.faults.length ? y.squad.length - x.squad.length : 0) || y.total - x.total), [a, data, players]);
  const dear = [...a.sold].sort((x, y) => y.price - x.price)[0];
  return (
    <section>
      <div className="champ"><Trophy /><Kit side={rows[0].s} /><p><b>{rows[0].s.name}</b> {rows[0].faults.length ? 'came closest to a full side' : 'bought the best eleven'}{dear ? `. Dearest player: ${players.get(dear.player).p.name}, ${crore(dear.price)} to ${a.sides[dear.to].name}.` : '.'}</p></div>
      <div className="scroll"><table className="book"><thead><tr><th>#</th><th>Franchise</th><th>Batting</th><th>Bowling</th><th>Total</th><th>Left</th></tr></thead><tbody>
        {rows.map((r, i) => <tr key={r.id}><td className="num">{i + 1}</td><td><b>{r.s.name}</b><small>{r.s.computer ? 'Computer' : club.members[r.id]?.name}{r.faults.length ? `. ${r.faults.join(', ')}` : ''}</small></td><td className="num">{r.bat}</td><td className="num">{r.bowl}</td><td className="num">{r.total}</td><td className="num">{crore(purseOf(a, r.id))}</td></tr>)}
      </tbody></table></div>
      <p className="fine">Runs a match better or worse than an average IPL side, for the best legal eleven in each squad, on the same ratings that pick the team sheets.</p>
      <div className="squads">{rows.map(r => <article key={r.id}><Kit side={r.s} /><h3>{r.s.name}</h3><ul>{r.squad.map(x => <li key={x} className={r.xi.includes(x) ? 'in' : ''}>{players.get(x).p.name} <span className="mono">{crore(a.sold.find(y => y.player === x).price)}</span></li>)}</ul></article>)}</div>
    </section>
  );
}

/** onChair: on the server's list somebody else may run the sale when the auctioneer has gone. */
export function Auctions({ data, photos, players, club, me, online, send, onChair }) {
  const list = Object.values(club.auctions).sort((x, y) => y.at - x.at), [shown, setShown] = useState(''), [cfg, setCfg] = useState({ purse: 10000, size: 11, secs: 12 }), a = club.auctions[shown] ?? list[0], [fresh, setFresh] = useState(false);
  const pick = (k, label, name) => <label>{label}<select value={cfg[k]} onChange={e => setCfg({ ...cfg, [k]: +e.target.value })}>{CHOICES[k].map(v => <option key={v} value={v}>{name(v)}</option>)}</select></label>;
  return (
    <>
      <div className="lead"><h1>Mock auction</h1><p>Real players, pretend money, genuine regret.</p>{a && !fresh && <button type="button" className="btn line" onClick={() => setFresh(true)}>New auction</button>}</div>
      {list.length > 1 && !fresh && <label className="metric">Auction<select value={a.id} onChange={e => setShown(e.target.value)}>{list.map((x, i) => <option key={x.id} value={x.id}>{new Date(x.at).toLocaleDateString()}, {{ open: 'waiting to start', live: 'on now', done: 'finished' }[x.phase]} ({list.length - i})</option>)}</select></label>}
      {a && !fresh ? <Sale key={a.id} a={a} data={data} photos={photos} players={players} me={me} club={club} online={online} send={send} onChair={onChair} /> : (
        <form className="slip" onSubmit={async e => { e.preventDefault(); if (await send({ k: 'auction', cfg })) { setShown(''); setFresh(false); } }}>
          <h2>Set up the sale</h2>
          {pick('purse', 'Purse each', crore)}{pick('size', 'Squad size', v => `${v} players`)}{pick('secs', 'Time for a lot', v => `${v} seconds`)}
          <button className="btn" type="submit">Open the auction room</button><p className="fine">You are the auctioneer, so keep this page open during the sale.{onChair && ' If you have to go, a friend can take the hammer.'}</p>
        </form>
      )}
    </>
  );
}
