/* The front door: what this is, start a party, join one, rehearse with made-up players, or reopen an old one. */
import { useState } from 'react';
import { newCode } from '../engine/link.js';
import { getMe, setMe } from '../shared/me.js';
import { LOOKS } from '../shared/Art.jsx';
import { LIMIT, LOCKS } from './engine.js';
import { crore } from './lines.js';
import { forget, parties } from './room.js';
import { cloudOn } from './cloud.js';
import { ROOMS } from '../shared/paused.js';
import { Archive } from '../shared/Archive.jsx';
import { savedParties } from '../shared/saved.js';
import { Install } from './Adda.jsx';
import { Crore, Fan, HEADS, Hammer, Teams, toLakh } from './Bits.jsx';

const NAMES = ['Biryani Premier League', 'Management Gone Wrong', 'IPL Board of Directors', 'Unemployed Cricket Experts', 'Auction Adda', 'Just Here to Roast RCB'];
const FACE = 'adda-face';
const face = () => { try { return Math.min(7, Math.max(0, Math.trunc(+localStorage.getItem(FACE)) || 0)); } catch { return 0; } };

/** Nickname, franchise and shirt. onDone(person) returns true when the room let them in. */
export function Kit({ onDone, button = 'Take my seat', start }) {
  const old = getMe(), [p, setP] = useState(start ?? { name: old.name, team: old.team, number: +old.number || 0, look: old.look, face: face(), noRoast: false }), [busy, setBusy] = useState(false), set = part => setP(x => ({ ...x, ...part }));
  return (
    <form className="kit" onSubmit={async e => { e.preventDefault(); setBusy(true); try { localStorage.setItem(FACE, p.face); } catch { /* asked again next time */ } if (!getMe().name) setMe({ name: p.name.trim() }); await onDone({ ...p, name: p.name.trim() }); setBusy(false); }}>
      <div className="kit-show"><Fan p={{ ...p, moods: [] }} /></div>
      <div className="kit-in">
        <label className="field">Nickname<input required maxLength={LIMIT.name} autoComplete="nickname" value={p.name} onChange={e => set({ name: e.target.value })} /></label>
        <div className="pair"><label className="field">Shirt number<input type="number" min="0" max="999" inputMode="numeric" value={p.number} onChange={e => set({ number: Math.max(0, Math.min(999, Math.trunc(+e.target.value) || 0)) })} /></label>
          <label className="field">Shirt pattern<select value={p.look} onChange={e => set({ look: +e.target.value })}>{LOOKS.map((l, i) => <option key={l} value={i}>{l}</option>)}</select></label>
          <label className="field">Head<select value={p.face} onChange={e => set({ face: +e.target.value })}>{HEADS.map((l, i) => <option key={l} value={i}>{l}</option>)}</select></label></div>
        <p className="legend">Your franchise</p><Teams value={p.team} onPick={team => set({ team })} label="Your franchise" none="Neutral fan" />
        <label className="tick"><input type="checkbox" checked={p.noRoast} onChange={e => set({ noRoast: e.target.checked })} />Leave my name out of the roasts</label>
        <button className="gold" type="submit" disabled={busy}>{busy ? 'One moment\u2026' : button}</button>
      </div>
    </form>
  );
}

export function Start({ demo, onOpen }) {
  const [name, setName] = useState(demo ? 'Dress Rehearsal' : ''), [purse, setPurse] = useState(demo ? '60' : ''), [lock, setLock] = useState(demo ? 0 : 60), [squads, setSquads] = useState(!demo), [busy, setBusy] = useState(false);
  return (
    <form onSubmit={async e => { e.preventDefault(); if (busy) return; setBusy(true); await onOpen(newCode(), { k: 'room', name, purse: toLakh(purse), lock, squads: squads && !demo, source: demo ? 'demo' : 'manual' }); setBusy(false); }}>
      <label className="field">Name of the hall<input required maxLength={LIMIT.room} value={name} placeholder="Management Gone Wrong" onChange={e => setName(e.target.value)} /></label>
      {!demo && <div className="ideas" role="group" aria-label="Suggested names">{NAMES.map(n => <button key={n} type="button" onClick={() => setName(n)}>{n}</button>)}</div>}
      <Crore label="Purse for each franchise" value={purse} onChange={setPurse} hint={demo ? '' : 'Leave empty to hide purses. You can set each franchise on its own later.'} />
      <label className="field">Predictions close<select value={lock} onChange={e => setLock(+e.target.value)}>{LOCKS.map(n => <option key={n} value={n}>{n ? `${n} seconds after a player comes out` : 'When the host locks them'}</option>)}</select></label>
      {!demo && <label className="tick"><input type="checkbox" checked={squads} onChange={e => setSquads(e.target.checked)} />Add each team&rsquo;s squad on this site to its report card</label>}
      <button className="gold" type="submit" disabled={busy}>{demo ? 'Start the rehearsal' : 'Open the hall'}</button>
    </form>
  );
}

/** Joining and coming back, with the server. */
function ByLink({ onEnter, onJoin, mine }) {
  const [link, setLink] = useState(''), saved = useState(savedParties)[0];
  return (
    <section className="panel" aria-labelledby="join">
      {mine?.length > 0 && <><h2>Your parties</h2><ul className="old">{mine.map(p => <li key={p.id}><button type="button" onClick={() => onJoin(p.id)}><b>{p.body.name ?? 'Unnamed hall'}</b><small>{new Date(p.made).toLocaleDateString()}, {p.mine ? 'you host' : 'guest'}, {p.people} of 20 inside</small></button></li>)}</ul></>}
      <h2 id="join">Join your friends</h2>
      <label className="field">Invitation link<input placeholder="Paste the whole link" autoComplete="off" value={link} onChange={e => setLink(e.target.value)} /></label>
      {link.trim() ? <Kit button="Go in" onDone={x => onEnter(link, x)} /> : <p>Open the link a friend sent you, or paste it here. In a club? Its parties are listed in the clubhouse.</p>}
      <Install />
      <p className="fine">Parties are kept on this site&rsquo;s server for 30 days. Only people who came in with the host&rsquo;s link can read them.</p>
      {saved.ok.length + saved.broken.length > 0 && <Archive kind="party" saved={saved} />}
    </section>
  );
}
export function Lobby({ onOpen, onJoin, onEnter, mine }) {
  const [code, setCode] = useState(''), [how, setHow] = useState('start'), [old, setOld] = useState(parties), ok = /^[A-Za-z]{6}$/.test(code);
  return (
    <main id="main" className="lobby">
      <section className="marquee">
        <div className="beams" aria-hidden="true"><i /><i /><i /></div>
        <div className="marquee-text"><h1>Auction Adda</h1><p className="pitch">Your team. Their money. Everybody&rsquo;s opinion.</p><p>Watch the IPL auction with your friends in one room. Predict the price, go on the record, and let the auction prove you wrong.</p></div>
        <Hammer className="swing" />
        <div className="front-row" aria-hidden="true">{['csk', 'rcb', 'mi', 'srh', 'kkr', 'rr', 'gt'].map((team, i) => <Fan key={team} p={{ name: '', team, number: [7, 18, 45, 9, 12, 99, 1][i], look: i % 4, face: i, moods: [] }} />)}</div>
      </section>
      <div className="doors">
        <section className="panel" aria-labelledby="begin">
          <div className="switch" role="group" aria-label="What to open"><button type="button" aria-pressed={how === 'start'} onClick={() => setHow('start')}>Host a watch party</button><button type="button" aria-pressed={how === 'demo'} onClick={() => setHow('demo')}>Rehearse with made-up players</button></div>
          <h2 id="begin">{how === 'start' ? 'You run the hall' : 'A rehearsal'}</h2>
          <p>{how === 'start' ? 'You enter each player, bid and sale as it happens on television. Everybody else sees it at once.' : 'Twelve players who do not exist, and sales that never happened. Every screen says so. Invite friends to try it before the real day.'}</p>
          <Start key={how} demo={how === 'demo'} onOpen={onOpen} />
        </section>
        {ROOMS ? <ByLink onEnter={onEnter} onJoin={onJoin} mine={mine} /> : <section className="panel" aria-labelledby="join">
          <h2 id="join">Join your friends</h2>
          <form onSubmit={e => { e.preventDefault(); if (ok) onJoin(code.toUpperCase()); }}>
            <label className="field">Six-letter code<input className="code" required maxLength={6} pattern="[A-Za-z]{6}" title="Six letters" autoComplete="off" autoCapitalize="characters" spellCheck={false} value={code} onChange={e => setCode(e.target.value)} /></label>
            <button className="gold" type="submit" disabled={!ok}>Go in</button>
          </form>
          {old.length > 0 && <><h3>Your parties</h3><ul className="old">{old.map(p => { const room = p.log.findLast(e => e.b.k === 'room')?.b, sales = p.log.filter(e => e.b.k === 'sold'); return (
            <li key={p.code}><button type="button" onClick={() => onJoin(p.code)}><b>{room?.name ?? p.code}</b><small>{new Date(p.log[0].at).toLocaleDateString()}, {p.hosting ? 'you hosted' : 'guest'}, {sales.length} sold{sales.length ? `, ${crore(sales.reduce((n, e) => n + e.b.amount, 0))}` : ''}</small></button><button type="button" className="quiet" aria-label={`Remove ${room?.name ?? p.code} from this browser`} onClick={() => { if (confirm(`Remove ${room?.name ?? p.code} from this browser?${p.hosting && !cloudOn ? ' You are the host, so the party closes for everyone.' : ''}`)) { forget(p.code); setOld(parties()); } }}>Remove</button></li>
          ); })}</ul></>}
          <Install />
          <p className="fine">{cloudOn ? 'Parties are kept on this site\u2019s server. Only people with the code can read them.' : 'There is no server in the middle: the host\u2019s browser runs the party, so their page has to stay open. Everything travels encrypted through free public relays. Anyone with the code can come in, so share it only with friends.'}</p>
        </section>}
      </div>
    </main>
  );
}
