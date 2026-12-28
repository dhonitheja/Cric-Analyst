/* After the last ball: who won, what it did to the rivalry, new badges, and another go. */
import { useRef } from 'react';
import * as C from '../engine/sim.js';
import { BadgeArt, Confetti } from '../shared/Art.jsx';
import { Cup, FrontPage, Score, Share } from '../shared/Scorecard.jsx';
import { headline } from '../shared/lines.js';

export function Finish({ S, seat, card, earned, rival, line, look, watching, send, club }) {
  const box = useRef(null), won = S.result.winner === seat, champ = C.champion(S), series = S.rules.best > 1, live = series && champ === null, other = 1 - seat;
  const asked = S.again[seat], wants = S.again[other];
  const again = live ? 'Next match' : S.rules.nets ? 'Another net' : S.rules.lobby ? (wants ? `Accept ${S.names[other]}\u2019s rematch` : 'Ask for a rematch') : 'Play again';
  const nets = S.rules.nets ? S.score[S.bat] : null;
  return (
    <section id="finish">
      {(won || (watching && S.result.winner !== null)) && !live && <Confetti team={S.teams[S.result.winner]} />}
      <h2 id="winner">{won && !nets && <Cup />}{S.result.winner === null ? S.result.text : `${won ? 'You win' : `${S.names[S.result.winner]} wins`} ${S.result.text}`}</h2>
      {line && <p className="last-word">{line}</p>}
      {series && <p className="series"><b>{S.names[0]} {S.wins[0]}</b><span>{champ === null ? 'Best of three' : `${S.names[champ]} takes the series`}</span><b>{S.wins[1]} {S.names[1]}</b></p>}
      {!watching && <button id="again" className="main" type="button" disabled={asked && !live} onClick={() => send({ k: 'again' })}>{asked ? `Waiting for ${S.names[other]}` : again}</button>}
      {nets && <p className="nets-sum">{seat === S.bat ? `You made ${nets.runs} off ${nets.balls} balls and were out ${nets.wickets} times.` : `You took ${nets.wickets} wickets and gave away ${nets.runs} in ${nets.balls} balls.`} Nets are not counted in your record.</p>}
      {earned.length > 0 && <div className="earned"><h3>{earned.length === 1 ? 'New badge' : 'New badges'}</h3>{earned.map(b => <div key={b.id}><BadgeArt id={b.id} /><p><b>{b.name}</b> {b.joke}</p></div>)}</div>}
      {card && (
        <>
          <FrontPage m={card} heading="h3" />
          <Score m={card} shirts={box} looks={card.sides.map((_, i) => (i === seat ? look : null))} />
          {rival && <p className="history"><b>{rival.me} {rival.won}&ndash;{rival.lost} {rival.name}.</b> {headline(rival)} <a href={`profile.html#rival-${encodeURIComponent(rival.id)}`}>See the rivalry</a></p>}
          {club && <p className="note">Your club hears about this when you open <a href="community.html#pavilion">the Dugout</a>.</p>}
          <Share key={card.id} m={card} box={box} />
        </>
      )}
      <p className="note"><a href="privacy.html">Privacy</a></p>
    </section>
  );
}
