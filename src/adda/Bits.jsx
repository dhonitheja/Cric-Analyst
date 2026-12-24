/* Small drawings and pieces the hall is made of. Everything here was drawn for this site: no club badges, nobody's likeness. */
import { COLOURS, Jersey } from '../shared/Art.jsx';
import { SHORT } from '../analyst/helpers.js';
import { MOODS } from './engine.js';
import { moodOf } from './score.js';

const PLAIN = ['#6d7790', '#f6ecd2', '#ffffff'], SKIN = ['#8d5a3b', '#a5714b', '#6f4327', '#c08a5e'];
export const HEADS = ['Short hair', 'Bun', 'Cap', 'Turban', 'Bald', 'Curls', 'Long hair', 'Headscarf'];
const TOPS = [
  <path d="M25 34c-3-28 53-28 50 0l-2 14H27Z" fill="#1c1614" />, <><circle cx="50" cy="8" r="10" fill="#241a16" /><path d="M25 36c-2-28 52-28 50 0l-3 16H28Z" fill="#241a16" /></>, <><path d="M26 44V34c0-28 48-28 48 0v10Z" fill="#1c1614" /><path d="M23 32c0-32 54-32 54 0Z" fill="var(--cap)" /><circle cx="50" cy="8" r="3" fill="#fff8" /></>,
  <><path d="M21 38C14 4 86 4 79 38c-18-9-40-9-58 0Z" fill="var(--cap)" /><path d="M24 30C36 12 60 10 76 26M23 36C40 20 62 20 77 34" stroke="#0004" strokeWidth="3" fill="none" /></>, null,
  <g fill="#2b1d16">{[[28, 26], [38, 14], [52, 10], [65, 16], [73, 28], [30, 40], [70, 41], [50, 26], [42, 38], [59, 38]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="11" />)}</g>, <path d="M24 34c-3-30 55-30 52 0l5 46H19Z" fill="#33211a" />, <path d="M22 38c-3-36 59-36 56 0l5 42H17Z" fill="var(--cap)" />,
];
/** Somebody in the hall, seen from behind, wearing their shirt. */
export function Fan({ p, online = true, float, you }) {
  const c = COLOURS[p.team] ?? PLAIN, mood = MOODS[moodOf(p) ?? ''] ;
  return (
    <span className={`fan ${online ? '' : 'gone'}`} style={{ '--cap': c[1] }}>
      {float && <i className="fan-pop" key={float.id} aria-hidden="true">{float.e}</i>}
      <svg className="fan-head" viewBox="0 0 100 84" aria-hidden="true"><path d="M41 56h18v28H41Z" fill={SKIN[p.look % 4]} /><ellipse cx="50" cy="38" rx="24" ry="28" fill={SKIN[(p.number + p.look) % 4]} />{TOPS[p.face] ?? null}</svg>
      <Jersey colours={c} team={p.team || 'none'} name={p.name} number={p.number} look={p.look} />
      {mood && <i className="fan-mood" title={mood[0]} aria-hidden="true">{mood[1]}</i>}
      <span className="sr">{p.name}, {p.team ? `${SHORT[p.team]} supporter` : 'neutral'}{you ? ' (you)' : ''}, {online ? 'here' : 'away'}{mood ? `, mood: ${mood[0]}` : ''}</span>
    </span>
  );
}
export const Hammer = ({ className = '' }) => (
  <svg className={`hammer ${className}`} viewBox="0 0 220 170" aria-hidden="true">
    <g className="hammer-arm"><path d="M96 74 206 130" stroke="#6b3d1d" strokeWidth="13" strokeLinecap="round" /><path d="M100 72 204 126" stroke="#a4672f" strokeWidth="4" strokeLinecap="round" /><g transform="rotate(27 80 62)"><rect x="42" y="34" width="76" height="52" rx="5" fill="#7a4520" /><rect x="42" y="34" width="76" height="16" rx="5" fill="#a4672f" /><rect x="36" y="30" width="14" height="60" rx="4" fill="#e9b949" /><rect x="110" y="30" width="14" height="60" rx="4" fill="#e9b949" /></g></g>
    <path d="M14 142h118l8 16H6Z" fill="#5a3316" /><rect x="22" y="130" width="102" height="14" rx="3" fill="#8a5a2b" />
  </svg>
);
export const Chip = ({ team, children }) => <span className="chip" style={{ '--c': COLOURS[team]?.[0], '--i': COLOURS[team]?.[2] }}>{children ?? SHORT[team]}</span>;
export const paint = team => ({ '--team': COLOURS[team]?.[0] ?? '#e9b949', '--team2': COLOURS[team]?.[1] ?? '#f6ecd2', '--teamink': COLOURS[team]?.[2] ?? '#14100a' });
export const SOURCE = { manual: 'Entered by the host', demo: 'Demonstration: made-up players and sales', live: 'Live data feed' };
/** A price typed in crore, kept in lakh. */
export const toLakh = v => { const n = Math.round(parseFloat(v) * 100); return Number.isFinite(n) && n > 0 ? n : 0; };
export function Crore({ label, value, onChange, hint, ...rest }) {
  return <label className="field">{label}<span className="crore"><b aria-hidden="true">{'\u20b9'}</b><input type="number" inputMode="decimal" min="0.01" max="400" step="0.01" value={value} onChange={e => onChange(e.target.value)} {...rest} /><i>crore</i></span>{hint && <small>{hint}</small>}</label>;
}
export const Teams = ({ value, onPick, label, none }) => (
  <div className="team-row" role="group" aria-label={label}>
    {none && <button type="button" aria-pressed={value === ''} onClick={() => onPick('')}>{none}</button>}
    {Object.keys(SHORT).map(k => <button key={k} type="button" aria-pressed={value === k} style={{ '--c': COLOURS[k][0], '--i': COLOURS[k][2] }} onClick={() => onPick(k)}>{SHORT[k]}</button>)}
  </div>
);
