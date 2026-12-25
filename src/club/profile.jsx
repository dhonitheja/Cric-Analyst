import { useEffect, useState } from 'react';
import { mount } from './mount.jsx';
import { Chrome, Foot } from '../shared/Chrome.jsx';
import { BadgeArt, Jersey, LOOKS, TipsyAlone } from '../shared/Art.jsx';
import { BadgeWall } from '../shared/BadgeWall.jsx';
import { Book, Swatch } from '../shared/Result.jsx';
import { pickTeam, setMe, useMe } from '../shared/me.js';
import { badges, mine, rivalries, totals, verdictLine } from '../shared/record.js';
import { LANGS, TONES, headline } from '../shared/lines.js';
import { SHORT } from '../analyst/helpers.js';
import { PAUSED } from '../shared/paused.js';
import { hashText } from './hash.js';

const at = m => `result.html#${encodeURIComponent(m.id)}`;
function Rival({ r }) {
  const last = r.computer ? `game.html?mode=${r.games[0].mode}&level=${r.games[0].level}` : 'community.html#play';
  const facts = [['Played', r.played], ['Tied', r.tied], [`${r.me}\u2019s highest`, r.high[0]], [`${r.name}\u2019s highest`, r.high[1]], [`Ducks, ${r.me}`, r.ducks[0]], [`Ducks, ${r.name}`, r.ducks[1]]];
  return (
    <main id="main" className="page rival">
      <p><a href="#">Back to your profile</a></p>
      <h1>{r.me} <span>vs</span> {r.name}</h1>
      <p className="rival-head">{headline(r)}</p>
      <div className="rival-score"><Jersey team={mine(r.games[0]).me.team} name={r.me} /><p className="mono"><b>{r.won}</b>&ndash;<b>{r.lost}</b></p><Jersey team={r.team} name={r.name} /></div>
      <p className="rival-streak">{r.streak.won === null ? 'The last one was tied.' : `${r.streak.won ? r.me : r.name} has won the last ${r.streak.n === 1 ? 'one' : r.streak.n}.`}</p>
      {PAUSED && !r.computer ? <p className="fine">Matches against friends are paused for now, so {r.name} gets some rest.</p> : <a className="btn red" href={last}>Challenge again</a>}
      <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="mono">{v}</dd></div>)}</dl>
      <div className="spread">
        <section><h2>Glory and shame</h2>
          <p><b>Biggest win:</b> {r.best ? <a href={at(r.best)}>{verdictLine(r.best)}</a> : 'none yet'}</p>
          <p><b>Most embarrassing defeat:</b> {r.worst ? <a href={at(r.worst)}>{verdictLine(r.worst)}</a> : 'none, somehow'}</p>
          <p><b>Favourite shots:</b> {r.shots.length ? r.shots.map(([k, n]) => `${k} (${n})`).join(', ') : 'nothing hit yet'}</p>
        </section>
        <section><h2>The whole story</h2>
          <ol className="timeline">{r.games.map(m => { const w = mine(m).won; return <li key={m.id} className={w ? 'won' : w === false ? 'lost' : ''}><time className="mono">{new Date(m.at).toLocaleDateString()}</time><a href={at(m)}>{verdictLine(m)}</a></li>; })}</ol>
        </section>
      </div>
    </main>
  );
}

function You() {
  const me = useMe(), t = totals(me.matches), list = badges(me.matches, { agreed: me.agreed }), rivals = rivalries(me.matches), text = k => ({ value: me[k], onChange: e => setMe({ [k]: e.target.value }) });
  const pin = id => setMe(m => ({ shown: m.shown.includes(id) ? m.shown.filter(x => x !== id) : [...m.shown, id].slice(-3) }));
  const select = (k, all, label) => <label>{label}<select value={me[k]} onChange={e => setMe({ [k]: k === 'look' ? +e.target.value : e.target.value })}>{Object.entries(all).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>;
  const stats = [['Matches', t.played], ['Won', t.won], ['Lost', t.lost], ['Win rate', `${t.pct}%`], ['Strike rate', t.rate], ['Economy', t.economy], ['Highest score', t.high], ['Best streak', t.streak.best]];
  return (
    <main id="main" className="page">
      <div className="card-you">
        <div className="card-shirt"><Jersey key={me.team} className="turn" team={me.team || 'mi'} name={me.name} number={me.number} look={me.look} label={`Your shirt: ${me.name || 'no name'}, number ${me.number}`} /></div>
        <div>
          <h1>{me.name || 'Who are you?'}</h1>
          {me.nick && <p className="nick">&ldquo;{me.nick}&rdquo;</p>}
          <p>{me.team ? `${SHORT[me.team]} supporter. Suffers accordingly.` : 'No team yet. Pick one below.'}</p>
          {me.shown.length > 0 && <div className="pinned">{me.shown.map(id => <span key={id} title={list.find(b => b.id === id)?.name}><BadgeArt id={id} /></span>)}</div>}
        </div>
        <form className="you-form" onSubmit={e => e.preventDefault()}>
          <label>Name<input maxLength={18} autoComplete="nickname" {...text('name')} /></label>
          <label>Nickname<input maxLength={28} placeholder="Captain No Clue" {...text('nick')} /></label>
          <label>Favourite team<select value={me.team} onChange={e => pickTeam(e.target.value)}><option value="" disabled>Choose</option>{Object.entries(SHORT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label>Shirt number<input type="number" min="0" max="999" inputMode="numeric" value={me.number} onChange={e => setMe({ number: e.target.value === '' ? '' : Math.max(0, Math.min(999, Math.trunc(+e.target.value))) })} /></label>
          {select('look', LOOKS, 'Shirt pattern')}
        </form>
      </div>
      <h2>Your numbers</h2>
      <p className="fine">From matches you finished on this site, in this browser. Not IPL statistics.</p>
      <dl className="facts">{stats.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="mono">{t.played ? v : '\u2013'}</dd></div>)}</dl>
      <section aria-labelledby="badges"><h2 id="badges">Badges</h2><p className="fine">{list.filter(b => b.done).length} of {list.length}. Up to three go on your profile.</p><BadgeWall list={list} shown={me.shown} onPin={pin} /></section>
      <div className="spread">
        <section><h2>Rivals</h2>{rivals.length ? <ol className="rivals">{rivals.map(r => <li key={r.id}><a href={`#rival-${encodeURIComponent(r.id)}`}><b><Swatch team={r.team} />{r.name}</b><span className="mono">{r.won}&ndash;{r.lost}</span><small>{headline(r)}</small></a></li>)}</ol> : <p>Nobody has a grudge against you. Yet.</p>}</section>
        <section><h2>Match history</h2>{me.matches.length ? <Book matches={[...me.matches].sort((a, b) => b.at - a.at)} /> : <div className="nothing"><TipsyAlone /><p>No matches yet. <a href="game.html">Play one</a>.</p></div>}</section>
      </div>
      <section className="prefs"><h2>Commentary box</h2>
        <div className="you-form">{select('tone', TONES, 'Commentator')}{select('lang', LANGS, 'Language')}
          <label className="tick"><input type="checkbox" checked={me.roast} onChange={e => setMe({ roast: e.target.checked })} /> Roast mode: jokes about how you play</label>
          <label className="tick"><input type="checkbox" checked={me.spoon} onChange={e => setMe({ spoon: e.target.checked })} /> Enter me for the wooden spoon: last place on the friends&rsquo; table gets it</label>
        </div>
      </section>
    </main>
  );
}

function Profile() {
  const me = useMe(), [hash, setHash] = useState(hashText);
  useEffect(() => { const on = () => { setHash(hashText()); scrollTo(0, 0); }; addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, []);
  const r = hash.startsWith('rival-') ? rivalries(me.matches).find(x => x.id === hash.slice(6)) : null;
  return <><Chrome page="profile" />{r ? <Rival r={r} /> : <You />}<Foot /></>;
}
mount(<Profile />);
