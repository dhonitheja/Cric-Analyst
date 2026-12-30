/* The host's desk: bring out a player, follow the bidding, drop the hammer, and correct mistakes. Also the demo script and the live feed. */
import { useEffect, useRef, useState } from 'react';
import { LOCKS, ROLES } from './engine.js';
import { crore } from './lines.js';
import { left } from './score.js';
import { nextDemo, nextLive } from './feeds.js';
import { Crore, Teams, toLakh } from './Bits.jsx';

const BASES = [30, 40, 50, 75, 100, 125, 150, 200];
/** A name, matched to this site's players when it can be. onPick(player or null) */
export function PlayerField({ books, value, onChange, label = 'Player', ...rest }) {
  const found = books.names.get(value.trim().toLowerCase());
  return <label className="field">{label}<input required maxLength={40} list="adda-players" autoComplete="off" value={value} onChange={e => onChange(e.target.value)} {...rest} /><small>{found ? `${ROLES[found.role]}${found.overseas ? ', overseas' : ''}. ${found.seasons ? `${found.seasons} IPL ${found.seasons === 1 ? 'season' : 'seasons'}` : 'No IPL matches on record'}.` : value.trim() ? 'Not in this site\u2019s records. You can still use the name.' : 'Start typing a name.'}</small></label>;
}
export const asPlayer = (books, text) => { const f = books.names.get(text.trim().toLowerCase()); return f ? { id: f.id, name: f.name, role: f.role, overseas: f.overseas, seasons: f.seasons } : { name: text.trim(), role: 'bat', overseas: false, seasons: 0 }; };

function Next({ books, send }) {
  const [name, setName] = useState(''), [base, setBase] = useState(200), [line, setLine] = useState(''), [role, setRole] = useState('bat'), [away, setAway] = useState(false), known = books.names.get(name.trim().toLowerCase());
  const go = async e => { e.preventDefault(); const p = asPlayer(books, name); if (await send({ k: 'lot', player: known ? p : { ...p, role, overseas: away }, base, line: toLakh(line) })) { setName(''); setLine(''); } };
  return (
    <form onSubmit={go}>
      <PlayerField books={books} value={name} onChange={setName} />
      {name.trim() && !known && <div className="pair"><label className="field">Role<select value={role} onChange={e => setRole(e.target.value)}>{Object.entries(ROLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label><label className="tick"><input type="checkbox" checked={away} onChange={e => setAway(e.target.checked)} />Overseas</label></div>}
      <div className="pair"><label className="field">Base price<select value={base} onChange={e => setBase(+e.target.value)}>{BASES.map(b => <option key={b} value={b}>{crore(b)}</option>)}</select></label><Crore label="Over or under line" value={line} onChange={setLine} hint="Optional. Friends say whether the price goes past it." /></div>
      <button className="gold" type="submit">Bring out the player</button>
    </form>
  );
}
function Bidding({ s, send: out }) {
  const on = useRef({}), send = async b => { if (on.current[b.k]) return; on.current[b.k] = true; try { await out(b); } finally { delete on.current[b.k]; } };      // a second press of the same button is not a mistake to shout about
  const L = s.lot, [team, setTeam] = useState(L.team), [amount, setAmount] = useState(String((L.bid || L.base) / 100)), lakh = toLakh(amount), room = team ? left(s, team) : null;
  useEffect(() => { if (L.bid) { setAmount(String(L.bid / 100)); setTeam(L.team); } }, [L.bid, L.team]);
  const add = n => setAmount(String((lakh + n) / 100));
  return (
    <div className="bidding">
      <Teams value={team} onPick={setTeam} label="Leading franchise" />
      <div className="pair"><Crore label="Bid" value={amount} onChange={setAmount} /><div className="steps" role="group" aria-label="Raise the bid">{[[5, '+5 lakh'], [25, '+25 lakh'], [100, '+1 crore']].map(([n, l]) => <button key={n} type="button" onClick={() => add(n)}>{l}</button>)}</div></div>
      {room !== null && lakh > room && <p className="warn" role="status">That is more than the purse on file for this franchise ({crore(Math.max(0, room))}). Check the price or correct the purse.</p>}
      <div className="acts"><button type="button" onClick={() => send({ k: 'bid', team, amount: lakh })}>Update the bid</button>{!L.locked && <button type="button" onClick={() => send({ k: 'lock' })}>Lock predictions</button>}
        <button type="button" className="gold" onClick={() => send({ k: 'sold', team, amount: lakh })}>Sold</button><button type="button" className="red" onClick={() => send({ k: 'unsold' })}>Unsold</button><button type="button" className="quiet" onClick={() => send({ k: 'cancel' })}>Wrong player, take back</button></div>
    </div>
  );
}
function Script({ s, send }) {
  const [auto, setAuto] = useState(false), next = nextDemo(s), busy = useRef(false), go = async () => { if (busy.current || !next) return; busy.current = true; await send(next); busy.current = false; };
  useEffect(() => { if (!auto || !next) return; const t = setTimeout(go, next.k === 'lot' ? 9000 : !s.lot.locked && !s.lot.bid ? 12000 : 2600); return () => clearTimeout(t); }, [auto, s.seq]);
  if (!next) return <p>{s.ended ? 'The rehearsal is over.' : s.paused ? 'Paused.' : 'That was the last made-up player. End the day to hand out the awards.'}</p>;
  return <div className="acts"><button type="button" className="gold" onClick={go}>{{ lot: 'Next made-up player', bid: `Next bid: ${crore(next.amount ?? 0)}`, sold: 'Drop the hammer', unsold: 'No bids: unsold' }[next.k]}</button>{s.lot && !s.lot.locked && <button type="button" onClick={() => send({ k: 'lock' })}>Lock predictions</button>}<button type="button" aria-pressed={auto} onClick={() => setAuto(a => !a)}>{auto ? 'Stop running by itself' : 'Run by itself'}</button></div>;
}
function Feed({ s, send }) {
  const [say, setSay] = useState('Asking the feed\u2026'), now = useRef(s); now.current = s;
  useEffect(() => {
    let alive = true, timer;
    const ask = async () => {
      try {
        const f = await fetch('/api/auction-live').then(r => r.json()); if (!alive) return;
        if (f.off) { setSay('No live feed is connected to this site, so nothing arrives by itself. Enter the auction by hand instead.'); return; }
        if (f.error || !Array.isArray(f.sold)) setSay(f.error ?? 'The feed gave no usable answer.');
        else { setSay(`Feed updated ${new Date(f.at).toLocaleTimeString()}.`); for (let i = 0; alive && i < 20; i++) { const b = nextLive(now.current, f); if (!b || !await send(b)) break; await new Promise(r => setTimeout(r, 120)); } }
      } catch { if (alive) setSay('No live feed answers here. Enter the auction by hand instead.'); }
      if (alive) timer = setTimeout(ask, 5000);
    };
    ask(); return () => { alive = false; clearTimeout(timer); };
  }, [send]);
  return <p role="status">{say}</p>;
}
/** The lock countdown runs out on the host's page, which then publishes everybody's predictions. */
/** all: on the server's list anybody's page may open the predictions once the time is up. The host's goes first; the others step in when it is gone. */
export function useAutoLock(s, boss, ahead, send, all = false) {
  useEffect(() => { const L = s.lot; if (!(boss || all) || !L?.locks || L.locked) return; const t = setTimeout(() => send({ k: 'lock' }, true), Math.max(0, L.locks - Date.now() - ahead) + (all ? 250 : 60) + (boss ? 0 : 1500 + Math.random() * 4000)); return () => clearTimeout(t); }, [s.lot?.n, s.lot?.locked, boss, ahead, send, all]);
}
export function Desk({ s, books, send }) {
  const [more, setMore] = useState(false), [purse, setPurse] = useState(''), [team, setTeam] = useState('mi'), room = part => send({ k: 'room', name: s.name, source: s.source, purse: s.purse, squads: s.squads, lock: s.lock, ...part });
  return (
    <section className="desk-host" aria-labelledby="desk">
      <div className="desk-top"><h2 id="desk">Host&rsquo;s desk</h2><div className="acts"><button type="button" aria-pressed={s.paused} onClick={() => send({ k: 'pause', on: !s.paused })}>{s.paused ? 'Resume' : 'Pause'}</button><button type="button" onClick={() => send({ k: 'end', on: !s.ended })}>{s.ended ? 'Reopen the day' : 'End the day'}</button><button type="button" aria-expanded={more} onClick={() => setMore(m => !m)}>Settings</button></div></div>
      {!s.ended && !s.paused && s.source === 'demo' && <Script s={s} send={send} />}
      {s.source === 'live' && <Feed s={s} send={send} />}
      {!s.ended && !s.paused && s.source !== 'demo' && (s.lot ? <Bidding key={s.lot.n} s={s} send={send} /> : <Next books={books} send={send} />)}
      {s.paused && <p>Paused. Chat stays open; the stage waits for you.</p>}
      {more && <div className="desk-more">
        <div className="pair"><label className="field">Predictions close<select value={s.lock} onChange={e => room({ lock: +e.target.value })}>{LOCKS.map(n => <option key={n} value={n}>{n ? `After ${n} seconds` : 'When I lock them'}</option>)}</select><small>From the next player.</small></label>
          {s.source !== 'demo' && <label className="field">Where sales come from<select value={s.source} onChange={e => room({ source: e.target.value })}><option value="manual">I enter them</option><option value="live">Live data feed</option></select></label>}</div>
        <form className="pair" onSubmit={async e => { e.preventDefault(); if (await send({ k: 'purse', team, amount: toLakh(purse) })) setPurse(''); }}><Crore label="Purse at the start of the day" required value={purse} onChange={setPurse} /><button type="submit">Save for this franchise</button></form><Teams value={team} onPick={setTeam} label="Franchise" />
      </div>}
    </section>
  );
}
