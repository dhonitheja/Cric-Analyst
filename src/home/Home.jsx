import { useEffect, useMemo, useState } from 'react';
import { ANALYSE, Chrome, Foot, analyseLink } from '../shared/Chrome.jsx';
import { Ball, Bricks, COLOURS, Friend, Jersey, Tipsy, TipsyAlone, Trophy } from '../shared/Art.jsx';
import { Book, Swatch } from '../shared/Result.jsx';
import { pickTeam, setMe, useMe } from '../shared/me.js';
import { rivalries, table } from '../shared/record.js';
import { BALL_JOKES, headline } from '../shared/lines.js';
import { GAMES } from '../engine/sim.js';
import { SHORT } from '../analyst/helpers.js';
import { call, today } from '../community/calls.js';
import { CallCard } from '../community/CallCard.jsx';
import { clubResults } from '../community/results.js';
import { PAUSED } from '../shared/paused.js';
import { Street } from './Street.jsx';

const greeting = h => (h < 5 ? 'Still awake' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');
const MENU = [
  ['quick', 'Two overs, three wickets. The house special.'], ['super', 'One over, two wickets, no time for tea.'], ['series', 'First to two wins. Bring a grudge.'], ['nets', 'Just you and the bowling machine.'],
];

const FRIENDS = [
  ['community.html#league', 'Friends Premier League', '2 to 10 friends', 'Fixtures, net run rate, play-offs, arguments.'], ['community.html#predict', 'IPL predictions', 'whole season', 'Call the toss, the eleven and the score. Be wrong in front of friends.'],
  ['community.html#auction', 'Mock auction', 'play money', 'Spend \u20b9100 crore you do not have.'], ['auction-adda.html', 'Auction Adda', 'watch party', 'Watch the real auction with friends. Bring memes.'],
];

const RULES = [
  ['One tip, one hand', 'Catch it after one bounce, with one hand, and the batter goes home.', <Friend x={45} y={118} pose="field" shirt="#0b5cad" shorts="#fcf6e7" />],
  ['Over the wall is out', 'You hit it there, you ring the bell.', <Bricks x={45} y={112} />],
  ['Bat owner bats first', 'There was no toss. It is their bat.', <Friend x={32} y={118} scale={.85} pose="bat" shirt="#c53524" shorts="#14213d" cap="#0a5a47" skin="#6f4327" />],
  ['Dog stops play', 'If Tipsy has the ball, it is a dead ball. Negotiate.', <Tipsy x={36} y={112} />],
];

function Joker() {
  const [n, setN] = useState(0);
  return (
    <div className="joker">
      <button type="button" key={n} onClick={() => setN(x => x + 1)} aria-label="The match ball. Do not touch"><Ball /></button>
      <p role="status">{n ? BALL_JOKES[(n - 1) % BALL_JOKES.length] : 'Please do not touch the match ball.'}</p>
    </div>
  );
}

function Today() {
  const me = useMe(), day = today(), [data, setData] = useState(null), [error, setError] = useState(false);
  useEffect(() => { fetch('data.json').then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(setData).catch(() => setError(true)); }, []);
  const c = useMemo(() => data && call(data, day), [data, day]);
  return (
    <section className="slip" aria-labelledby="today">
      <h2 id="today">Today&rsquo;s call</h2>
      <p className="fine">One captain&rsquo;s decision a day, the same for everyone. Can you agree with the analyst?</p>
      {error ? <p>Could not load the team data. Refresh to try again.</p> : c ? <CallCard data={data} call={c} done={me.daily?.[day]?.pick} onAnswer={o => setMe({ daily: { [day]: { pick: o.id, points: o.points } } })} /> : <p>Reading the pitch&hellip;</p>}
      {(me.points ?? 0) > 0 && <p className="fine">Your strategy points so far: <b className="mono">{me.points}</b></p>}
    </section>
  );
}

export function Home() {
  const me = useMe(), team = me.team || 'mi', [flip, setFlip] = useState(0);
  const recent = [...me.matches].sort((a, b) => b.at - a.at), rivals = rivalries(me.matches).slice(0, 3), board = table([...clubResults(), ...me.matches]).slice(0, 5);
  return (
    <>
      <Chrome page="home" />
      <main id="main" className="home">
        <section className="wall">
          <div className="wall-text">
            <p className="hello">{me.name ? `${greeting(new Date().getHours())}, ${me.name}. ${recent.length ? 'Fancy another?' : 'Your side is waiting.'}` : `${greeting(new Date().getHours())}. You are batting first.`}</p>
            <h1>Big Talk.<br />Two Overs.</h1>
            <p className="sub">12 balls. Three wickets. Zero excuses.</p>
            <div className="btns">
              {!PAUSED && <a className="btn red" href="community.html#play">Challenge a friend</a>}
              <a className={PAUSED ? 'btn red' : 'btn'} href="game.html?mode=quick">Play against the computer</a>
              <a className="btn line" href={analyseLink(me.team)}>Explore the analytics</a>
            </div>
          </div>
          <Street shirts={COLOURS[team]} />
        </section>

        <section className="washing" aria-labelledby="washing">
          <div className="lead"><h2 id="washing">Pick your colours</h2><p>The whole site changes shirt with you. {me.team ? `You are in ${SHORT[me.team]} colours.` : 'Take one off the line.'}</p></div>
          <div className="clothesline" role="group" aria-label="Favourite team">
            {Object.keys(SHORT).map((k, i) => (
              <button key={k} type="button" aria-pressed={me.team === k} style={{ '--i': i }} onClick={() => { pickTeam(k); setFlip(n => n + 1); }}>
                <Jersey key={me.team === k ? flip : 0} className={me.team === k && flip ? 'turn' : ''} team={k} name={me.team === k ? me.name : ''} number={me.team === k ? me.number : ''} look={me.look} /><span>{SHORT[k]}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="street-rules" aria-labelledby="rules">
          <h2 id="rules">Rules of our street</h2>
          <ul>{RULES.map(([rule, why, art]) => <li key={rule}><svg viewBox="0 0 100 122" aria-hidden="true">{art}</svg><b>{rule}</b><small>{why}</small></li>)}</ul>
        </section>

        <div className="spread">
          <Today />
          <section aria-labelledby="book">
            <h2 id="book">Your scorebook</h2>
            {recent.length ? <><Book matches={recent.slice(0, 6)} /><p><a href="profile.html">All {recent.length} {recent.length === 1 ? 'match' : 'matches'} and your badges</a></p></>
              : <div className="nothing"><TipsyAlone className="dog" /><p>Nothing written yet. Tipsy has kept the pages clean. Finish a match and it is entered here.</p></div>}
          </section>
        </div>

        <section className="chalk" aria-labelledby="chalk">
          <div className="chalk-in">
            <h2 id="chalk">On the menu</h2>
            <ul>
              <li><a href="game.html?ground=gully"><b>Gully Days</b><i aria-hidden="true" /><span className="mono">2 ov, one lane</span><small>Brick wickets, a teal gate, your own gang.</small></a></li>
              {MENU.map(([k, about]) => <li key={k}><a href={`game.html?mode=${k}`}><b>{GAMES[k].name}</b><i aria-hidden="true" /><span className="mono">{GAMES[k].overs} ov, {GAMES[k].wickets} wkt</span><small>{about}</small></a></li>)}
              {FRIENDS.map(([to, name, what, about]) => <li key={to}><a href={to}><b>{name}</b><i aria-hidden="true" /><span className="mono">{PAUSED ? 'coming soon' : what}</span><small>{PAUSED ? 'Paused while we make the dressing room safer.' : about}</small></a></li>)}
              <li><a href="community.html#analyst"><b>Beat the Analyst</b><i aria-hidden="true" /><span className="mono">real decisions</span><small>You against the model that picks the team sheets.</small></a></li>
            </ul>
          </div>
        </section>

        <div className="spread turned">
          <section aria-labelledby="rivals">
            <h2 id="rivals">Rivalries</h2>
            {rivals.length ? (
              <ol className="rivals">
                {rivals.map(r => <li key={r.id}><a href={`profile.html#rival-${encodeURIComponent(r.id)}`}><b>{r.me} vs {r.name}</b><span className="mono">{r.won}&ndash;{r.lost}</span><small>{headline(r)}</small></a></li>)}
              </ol>
            ) : <p className="nothing-text">No rivals yet. Beat somebody and they will come looking for you.</p>}
          </section>
          <section aria-labelledby="friends">
            <h2 id="friends">Friends&rsquo; table</h2>
            {board.length ? (
              <><ol className="mini-table">{board.map((r, i) => <li key={r.id}><span className="mono">{i + 1}</span><Swatch team={r.team} /><b>{r.name}</b><span className="mono">{r.won} won</span></li>)}</ol><p><a href="leaderboard.html">See every table</a></p></>
            ) : <div className="nothing"><Trophy className="cup" /><p>Empty until two friends finish a match. The computer is not allowed on this list, however much it asks.</p></div>}
          </section>
        </div>

        <section className="desk" aria-labelledby="desk">
          <div className="lead"><h2 id="desk">The analyst&rsquo;s desk</h2><p>The serious half. An IPL 2027 playing XI, Impact Player and bowling plan for all ten teams, worked out from every ball since 2008.</p></div>
          <ol className="index">{ANALYSE.map(([hash, label]) => <li key={hash}><a href={analyseLink(me.team, hash)}>{label}</a></li>)}</ol>
          <Joker />
        </section>
      </main>
      <Foot />
    </>
  );
}
