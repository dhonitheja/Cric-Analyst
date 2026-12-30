/* The menu every page shares: along the top on a computer, along the bottom on a phone. */
import { useEffect, useRef, useState } from 'react';
import { Icon, Jersey, Logo, TennisBall } from './Art.jsx';
import { setDay, useDay, useMe } from './me.js';

export const ANALYSE = [
  ['#sheet', 'Team sheet'], ['#moves', 'Squad changes'], ['#bowling', 'Bowling strategy'], ['#venue', 'Ground analysis'], ['#match-plan', 'Match planner'],
  ['#duels', 'Field settings'], ['#duel', 'Player match-ups'], ['#records', 'Historical records'], ['#proof', 'Model performance'], ['#how', 'How it works'],
];
export const analyseLink = (team, hash = '') => `./?team=${team || 'mi'}${hash}`;
const PAGES = [['home', 'Home', './', 'home'], ['play', 'Play', 'game.html', 'play'], ['analyse', 'IPL Analytics', '', 'analyse'], ['community', 'Community', 'community.html', 'dugout'], ['adda', 'Auction Adda', 'auction-adda.html', 'hammer'], ['leaderboard', 'Leaderboard', 'leaderboard.html', 'board']];

/** Moves past the menu without touching the address: the part after # says which form, invitation or scorecard is open. */
const jump = to => e => { e.preventDefault(); const at = document.querySelector(to); if (at) { at.tabIndex = -1; at.focus(); at.scrollIntoView(); } };

/** themes: false on a page that is always dark. */
export function Chrome({ page, skip = '#main', themes = true }) {
  const me = useMe(), day = useDay(), [open, setOpen] = useState(''), box = useRef(null), here = page === 'analyse';
  const href = hash => (here ? hash : analyseLink(me.team, hash));                 // on the analyst page the sections are already below
  useEffect(() => {
    if (!open) return;
    const away = e => { if (e.type === 'keydown' ? e.key === 'Escape' : !box.current?.contains(e.target)) setOpen(''); };
    addEventListener('pointerdown', away); addEventListener('keydown', away);
    return () => { removeEventListener('pointerdown', away); removeEventListener('keydown', away); };
  }, [open]);
  const sections = <ul className="sections">{ANALYSE.map(([hash, label]) => <li key={hash}><a href={href(hash)} onClick={() => setOpen('')}>{label}</a></li>)}</ul>;
  return (
    <div ref={box} className="chrome">
      <a className="skip" href={skip} onClick={jump(skip)}>Skip to the page</a>
      <header className="top">
        <a className="brand" href="./"><Logo className="brand-mark" /><span>Gully Cric</span></a>
        <nav className="menu-bar" aria-label="Main">
          <ul className="menu">
            {PAGES.map(([k, label, to]) => (k === 'analyse' ? (
              <li key={k}>
                <button type="button" aria-expanded={open === 'top'} aria-current={here ? 'page' : undefined} onClick={() => setOpen(o => (o === 'top' ? '' : 'top'))}>{label}<i className="caret" aria-hidden="true" /></button>
                {open === 'top' && <div className="drop">{!here && <a className="drop-main" href={analyseLink(me.team)}>The 3D team sheet</a>}{sections}</div>}
              </li>
            ) : <li key={k}><a href={to} aria-current={page === k ? 'page' : undefined}>{label}</a></li>))}
          </ul>
        </nav>
        <a className="you" href="profile.html" aria-label={me.name ? `Your profile, ${me.name}` : 'Your profile'} aria-current={page === 'profile' ? 'page' : undefined}>
          <Jersey team={me.team || 'mi'} number={me.number} look={me.look} /><span>{me.name || 'Profile'}</span>
        </a>
        {themes && <button type="button" className="icon-button" onClick={() => setDay(!day)} aria-label={day ? 'Switch to night' : 'Switch to day'} title={day ? 'Night' : 'Day'}><Icon name={day ? 'moon' : 'sun'} /></button>}
        <i className="roll" aria-hidden="true"><TennisBall /></i>
      </header>
      {open === 'bar' && <div className="sheet-up" role="group" aria-label="IPL Analytics">{!here && <a className="drop-main" href={analyseLink(me.team)}>The 3D team sheet</a>}{sections}</div>}
      <nav className="tabbar" aria-label="Main, phone">
        {PAGES.map(([k, label, to, icon]) => {
          const inside = <><Icon name={icon} /><span>{label}</span></>;
          return k === 'analyse' ? <button key={k} type="button" aria-expanded={open === 'bar'} aria-current={here ? 'page' : undefined} onClick={() => setOpen(o => (o === 'bar' ? '' : 'bar'))}>{inside}</button>
            : <a key={k} href={to} className={k === 'play' ? 'big' : undefined} aria-current={page === k ? 'page' : undefined}>{inside}</a>;
        })}
      </nav>
    </div>
  );
}

/** m: the match this page is about. Its own balls and wickets are named, or none if its link does not say. */
export const Foot = ({ m }) => (
  <footer className="end">
    <p><b className="painted">Gully Cric</b> {!m ? '12 balls. Three wickets. ' : m.overs && m.wickets ? `${m.overs * 6} balls. ${['One wicket', 'Two wickets', 'Three wickets', 'Four wickets', 'Five wickets'][m.wickets - 1]}. ` : ''}Zero excuses.</p>
    <p>Matches here are games between people and the computer on this site. They are never mixed with real IPL statistics, which come from <a href="https://cricsheet.org">Cricsheet</a>. Not connected with the IPL, the BCCI or any team. <a href="privacy.html">Privacy</a></p>
  </footer>
);
