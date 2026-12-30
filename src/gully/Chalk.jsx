/* The rules of the street, drawn on a board: tap a place to change what it counts for. */
import { useState } from 'react';
import * as L from './lane.js';
import * as M from './match.js';

const W = 320, H = 470, px = x => (L.LANE.half + 1.9 - x) / (L.LANE.half * 2 + 3.8) * W, py = z => 26 + (L.LANE.gate - z) / (L.LANE.gate - L.LANE.back) * (H - 40);
/** Where each place is on the board, in percent. */
const SPOT = { gap: [50, 12.5], window: [83, 33], house: [83, 54], roof: [16, 29], scooter: [16, 47], drain: [83, 77] };
const box = (b, c) => <rect x={px(b.x[1])} y={py(b.z[1])} width={px(b.x[0]) - px(b.x[1])} height={py(b.z[0]) - py(b.z[1])} fill={c} />;
const YES = { tip: 'One tip, one hand is out', last: 'Last batter carries on alone', trial: 'Trial ball before each innings', lbw: 'Leg before counts', super: 'A tie goes to a super over' };
const num = (label, value, list, set, name = String) => <label>{label}<select value={value} onChange={e => set(+e.target.value)}>{list.map(n => <option key={n} value={n}>{name(n)}</option>)}</select></label>;

export function Chalk({ rules: r, size, onChange, streets, onStreets }) {
  const [said, setSaid] = useState('Tap a chalk mark to change what it counts for.'), [name, setName] = useState(r.street);
  const set = part => { const next = M.tidyRules({ ...r, ...part }); onChange(next); };
  const turn = k => { const { options, name: what } = L.MARKS[k], keys = Object.keys(options), next = keys[(keys.indexOf(r[k]) + 1) % keys.length]; set({ [k]: next }); setSaid(`${what}: ${options[next]}. ${L.MARKS[k].about[next]}`); };
  const known = [...M.STREETS, ...streets], keep = () => { const street = M.nick(name, '', 18); if (!street) { setSaid('Give the street a name first.'); return; } const next = { ...r, street }; onStreets([...streets.filter(s => s.street !== street), next].slice(-12)); onChange(next); setSaid(`Saved as ${street}.`); };
  return (
    <div className="chalk-rules">
      <label>Street<select value={known.findIndex(s => M.sameRules(s, r))} onChange={e => { const s = known[+e.target.value]; if (s) { set(s); setName(s.street); setSaid(`${s.street} it is.`); } }}><option value={-1} disabled>Your own mix</option>{known.map((s, i) => <option key={i} value={i}>{s.street}</option>)}</select></label>
      <div className="board">
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true"><rect width={W} height={H} fill="#24362f" /><g fill="none" stroke="#f4efe0" strokeWidth="2.5" strokeLinecap="round" opacity=".85"><path d={`M${px(L.LANE.half)} ${py(L.LANE.gate)}V${py(L.LANE.back)}M${px(-L.LANE.half)} ${py(L.LANE.gate)}V${py(L.LANE.back)}`} /><path d={`M${px(L.LANE.half)} ${py(L.LANE.gate)}H${px(-L.LANE.half)}`} strokeWidth="6" stroke="#58b7ae" />
          {[L.WICKET, L.BAT].map(z => <path key={z} d={`M${px(1.1)} ${py(z)}H${px(-1.1)}M${px(.12)} ${py(z) - 5}h9`} />)}<path d={`M${px(0)} ${py(L.BAT) - 12}V${py(L.WICKET) + 14}`} strokeDasharray="3 9" /></g>
          {box(L.SOLIDS.scooter, '#8fb3c4')}{box(L.SOLIDS.steps, '#9a917c')}{box(L.SOLIDS.tank, '#111')}<circle cx={px(3.3)} cy={py(-2.5)} r="11" fill="#5c8a4a" /><rect x={px(-L.LANE.half)} y={py(L.LANE.window.z[1])} width="7" height={py(L.LANE.window.z[0]) - py(L.LANE.window.z[1])} fill="#7ec3d4" />
          <text x={W / 2} y={H - 8} textAnchor="middle" fill="#f4efe0" fontFamily="Barlow" fontWeight="700" fontSize="15">You bat here</text></svg>
        <p className="fixed-mark" style={{ left: '50%', top: '4.5%' }}><b>6</b> over it, <b>4</b> off it</p>
        {Object.entries(L.MARKS).map(([k, m]) => <button key={k} type="button" style={{ left: `${SPOT[k][0]}%`, top: `${SPOT[k][1]}%` }} className={{ out: 'bad', six: 'good', two: 'good' }[r[k]] ?? ''} onClick={() => turn(k)}><small>{m.name}</small><b>{m.options[r[k]]}</b></button>)}
      </div>
      <p className="said" role="status">{said}</p>
      <div className="row two">{num('Overs each', r.overs, M.OVERS, overs => set({ overs }))}
        <label>Ball<select value={r.ball} onChange={e => set({ ball: e.target.value })}><option value="tennis">Green tennis ball</option><option value="rubber">Rubber ball, bouncier</option></select></label>
        {num('Wickets', Math.min(r.wickets || size, size), Array.from({ length: size }, (_, i) => i + 1), w => set({ wickets: w === size ? 0 : w }), n => (n === size ? 'Everyone' : String(n)))}
        <label>Strike<select value={r.turns ? 'all' : 'classic'} disabled={size < 2} onChange={e => set({ turns: e.target.value === 'all' })}><option value="classic">Classic: run and change ends</option><option value="all">Everybody plays: take turns</option></select></label></div>
      {r.turns && size > 1 && <p className="note">One batter at a time, {M.turnLength(r, size)} legal {M.turnLength(r, size) === 1 ? 'ball' : 'balls'} each, then the next. Runs are run for you.</p>}{size < 2 && <p className="note">One against one has no partner, so there is nobody to take turns with or to be left alone.</p>}
      {Object.entries(YES).map(([k, label]) => { const no = k === 'last' && (size < 2 || r.turns || r.wickets > 0); return <label key={k} className="check"><input type="checkbox" checked={r[k] && !no} disabled={no} onChange={e => set({ [k]: e.target.checked })} /> <span>{label}{k === 'last' && r.wickets > 0 && size > 1 && <small> (only when everyone bats)</small>}</span></label>; })}
      <div className="row save"><label className="grow">Name this street<input value={name} maxLength={24} placeholder="Water Tank Road" onChange={e => setName(e.target.value)} /></label><button type="button" onClick={keep}>Save street</button></div>
      {streets.some(s => s.street === r.street) && <button type="button" onClick={() => { onStreets(streets.filter(s => s.street !== r.street)); setSaid(`${r.street} is gone from your list.`); set({ street: '' }); setName(''); }}>Remove {r.street} from the list</button>}
    </div>
  );
}
