/* What happens before the first ball: choosing a kind of match, the lobby where two friends get ready, and the toss. */
import { useEffect, useState } from 'react';
import * as C from '../engine/sim.js';
import { LEVELS } from '../engine/bot.js';
import { Jersey } from '../shared/Art.jsx';
import { SHORT } from '../analyst/helpers.js';

const ABOUT = { quick: '2 overs, 3 wickets', super: '6 balls, 2 wickets', gully: 'Brick wickets, house rules', series: 'First to two wins', nets: 'Bat or bowl, no result' };
const HOUSE = { tip: 'One tip, one hand is out', building: 'Hit the building on the full: out', window: `Break the window: lose ${C.FINE} runs`, last: 'Last man bats alone', noLbw: 'No leg before' };

/** Overs, wickets and house rules for a gully match. */
export function GullyRules({ rules, onChange, disabled }) {
  const r = C.tidyRules(rules), num = (k, label, max) => <label>{label}<select value={r[k]} disabled={disabled} onChange={e => onChange({ ...r, [k]: +e.target.value })}>{Array.from({ length: max }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label>;
  return (
    <fieldset className="house">
      <legend>House rules</legend>
      <div className="row">{num('overs', 'Overs', 5)}{num('wickets', 'Wickets', 5)}</div>
      {Object.entries(HOUSE).map(([k, label]) => <label key={k} className="check"><input type="checkbox" checked={r.house[k]} disabled={disabled} onChange={e => onChange({ ...r, house: { ...r.house, [k]: e.target.checked } })} /> {label}</label>)}
    </fieldset>
  );
}
/** Two places to play. The same choice stands on both. */
export const Grounds = ({ here }) => <nav className="grounds" aria-label="Where to play">{[['stadium', 'game.html', 'Stadium', 'Floodlights and a full side'], ['gully', 'game.html?ground=gully', 'Gully Days', 'Brick wickets in a Hyderabad lane']].map(([k, to, name, about]) => <a key={k} href={to} aria-current={here === k ? 'page' : undefined}><b>{name}</b><small>{about}</small></a>)}</nav>;
export function Modes({ rules, onChange, only = Object.keys(C.GAMES), disabled }) {
  return (
    <>
      <div className="modes" role="group" aria-label="Kind of match">
        {only.map(k => <button key={k} type="button" disabled={disabled} aria-pressed={rules.mode === k} onClick={() => onChange(C.tidyRules({ mode: k }))}><b>{C.GAMES[k].name}</b><small>{ABOUT[k]}</small></button>)}
      </div>
      {rules.mode === 'gully' && <GullyRules rules={rules} onChange={onChange} disabled={disabled} />}
      {rules.mode === 'nets' && <div className="opts" role="group" aria-label="Practise">{[['bat', 'Batting'], ['bowl', 'Bowling']].map(([k, l]) => <button key={k} type="button" aria-pressed={rules.nets === k} onClick={() => onChange({ ...rules, nets: k })}>{l}</button>)}</div>}
    </>
  );
}
export const Levels = ({ level, onChange }) => <div className="opts four" role="group" aria-label="How good is the computer">{Object.entries(LEVELS).map(([k, { name }]) => <button key={k} type="button" aria-pressed={level === k} onClick={() => onChange(k)}>{name}</button>)}</div>;

/** The dressing room. Both shirts, what is between you, the settings, and two people who say they are ready. */
export function Lobby({ S, seat, look, rival, teams, online, send }) {
  const other = 1 - seat, solo = !S.rules.lobby, host = seat === 0, both = S.teams.every(Boolean), watching = seat > 1, sides = watching ? [0, 1] : [seat, other];
  return (
    <section id="squads">
      <h2>{watching ? 'In the dressing rooms' : 'Pick your team'}</h2>
      <div className="versus">
        {sides.map((i, k) => (
          <div key={i} className={S.ready[i] ? 'set' : ''}>
            {S.teams[i] ? <Jersey key={S.teams[i]} className="turn" team={S.teams[i]} name={S.names[i]} number={i === seat ? look.number : ''} look={i === seat ? look.look : 0} /> : <span className="no-shirt">?</span>}
            <b>{S.names[i]}</b><small>{!solo && !online[i] ? 'Offline' : S.ready[i] ? 'Ready' : S.teams[i] ? SHORT[S.teams[i]] : 'Choosing'}</small>{k === 0 && <i aria-hidden="true">v</i>}
          </div>
        ))}
      </div>
      {rival && <p className="history">Between you: {rival.me} {rival.won}, {rival.name} {rival.lost}{rival.tied ? `, ${rival.tied} tied` : ''}. {rival.streak.won !== null && `${rival.streak.won ? rival.me : rival.name} won the last ${rival.streak.n === 1 ? 'one' : rival.streak.n}.`}</p>}
      {!watching && (
        <div id="sides">
          {teams.map(([k, name, colour]) => <button key={k} type="button" aria-pressed={k === S.teams[seat]} disabled={k === S.teams[other]} onClick={() => send({ k: 'team', team: k })}><i style={{ background: colour }} />{name}</button>)}
        </div>
      )}
      {!watching && both && !solo && <button type="button" className="main" aria-pressed={S.ready[seat]} onClick={() => send({ k: 'ready', on: !S.ready[seat] })}>{S.ready[seat] ? `Ready. Waiting for ${S.names[other]}` : 'I am ready'}</button>}
      <details open={!solo || undefined}>
        <summary>Match settings</summary>
        {!solo && S.games === 0 && <Modes rules={S.rules} only={['quick', 'super', 'gully', 'series']} disabled={!host} onChange={rules => send({ k: 'rules', rules: { ...rules, lobby: true } })} />}
        <div id="level" className="opts" role="group" aria-label="Ball speed">
          {[[false, 'Standard', 'Slowed ball, timing ring'], [true, 'Pro', 'Faster ball, no ring']].map(([pro, label, about]) => <button key={label} type="button" aria-pressed={S.pro === pro} disabled={!host} onClick={() => send({ k: 'level', pro })}>{label}<small>{about}</small></button>)}
        </div>
        {!host && <p className="note">{S.names[0]} decides these.</p>}
      </details>
    </section>
  );
}

/** Three, two, one, then the coin. */
export function CoinToss({ S, seat, send }) {
  const [n, setN] = useState(S.rules.lobby ? 3 : 0), mine = S.tossWon === seat;
  useEffect(() => { if (n < 0) return; const t = setTimeout(() => setN(x => x - 1), n ? 800 : 1700); return () => clearTimeout(t); }, [n]);
  if (n > 0) return <section id="toss" className="count"><p key={n} role="status">{n}</p></section>;
  return (
    <section id="toss">
      <div className={`big-toss ${n === 0 ? 'spin' : ''}`} aria-hidden="true"><span className="coin"><b>{S.names[S.tossWon].slice(0, 1).toUpperCase()}</b><b>?</b></span></div>
      <h2 id="tosshead" role="status">{n === 0 ? 'Up it goes' : mine ? 'You won the toss' : `${S.names[S.tossWon]} won the toss and is choosing`}</h2>
      {n < 0 && mine && <div className="row" id="choose"><button className="main" type="button" onClick={() => send({ k: 'choose', bat: true })}>Bat first</button><button className="main" type="button" onClick={() => send({ k: 'choose', bat: false })}>Bowl first</button></div>}
    </section>
  );
}
