/* Gully Days before a match: who plays, on which side, and by which rules. */
import { useEffect, useMemo, useState } from 'react';
import { Grounds, Levels } from '../game/Setup.jsx';
import { Friend } from '../shared/Art.jsx';
import { Chalk } from './Chalk.jsx';
import * as M from './match.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const many = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`, overs = n => `${Math.floor(n / 6)}.${n % 6}`;
export const Face = ({ p, pose = 'field' }) => { const l = M.LOOKS[p.look]; return <svg viewBox="-52 -148 104 156" aria-hidden="true"><Friend pose={pose} shirt={l.top} shorts={l.legs} skin={l.skin} hair={l.hair} cap={l.cut === 'cap' ? l.trim : undefined} flip={p.hand === 'L'} /></svg>; };

function Player({ p, onChange, or, label, full, more }) {
  const [text, setText] = useState(p.name), set = part => onChange({ ...p, ...part }); useEffect(() => { if (M.nick(text, or) !== p.name) setText(p.name); }, [p.name]);
  const fields = <div className="row two"><label>Number<input inputMode="numeric" value={p.number} maxLength={2} onChange={e => { const n = +e.target.value.replace(/\D/g, ''); set({ number: clamp(n, 0, 99) }); }} /></label>
    <label>Hand<select value={p.hand} onChange={e => set({ hand: e.target.value })}><option value="R">Right</option><option value="L">Left</option></select></label><label>Bowls<select value={p.bowl} onChange={e => set({ bowl: e.target.value })}>{Object.entries(M.BOWLS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label></div>;
  const looks = <div className="looks" role="radiogroup" aria-label={`How ${p.name} looks`}>{M.LOOKS.map((l, i) => <button key={i} type="button" role="radio" aria-checked={p.look === i} aria-label={l.name} onClick={() => set({ look: i })}><Face p={{ ...p, look: i }} pose={p.look === i ? 'cheer' : 'field'} /></button>)}</div>;
  const name = <label className="grow">{label}<input value={text} maxLength={24} autoComplete={full ? 'nickname' : 'off'} spellCheck={false} onChange={e => { setText(e.target.value); set({ name: M.nick(e.target.value, or) }); }} onBlur={() => setText(p.name)} /></label>;
  if (full) return <>{name}<details><summary>Number, hand, bowling and look</summary>{fields}{looks}</details></>;
  return <div className="mate"><span className="face"><Face p={p} /></span>{name}<details><summary>Change {p.name}</summary>{fields}{looks}{more}</details></div>;
}

/* ---------- friends round one phone ---------- */
const mixed = list => { const l = [...list]; for (let i = l.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [l[i], l[k]] = [l[k], l[i]]; } return l; };
function Side({ x, i, set, versus }) {
  const key = i ? 'foes' : 'mine', list = x[key], put = (k, p) => set({ ...x, [key]: list.map((q, n) => (n === k ? p : q)) }), team = x.teams[i], call = part => set({ ...x, teams: x.teams.map((t, n) => (n === i ? { ...t, ...part } : t)) }), [text, setText] = useState(team.name);
  return <section className="side" style={{ borderColor: M.COLOURS[team.colour] }}><h3>{M.gang(x, i)}</h3>
    <div className="row"><label className="grow">Team name<input value={text} maxLength={24} placeholder={M.gang({ ...x, teams: [{}, {}] }, i)} onChange={e => { setText(e.target.value); call({ name: M.nick(e.target.value, '', 14) }); }} /></label><label>Colour<select value={team.colour} onChange={e => call({ colour: e.target.value })}>{Object.keys(M.COLOURS).map(c => <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>)}</select></label></div>
    {versus && x.size > 1 && <label className="check"><input type="checkbox" checked={x.one[i]} onChange={e => set({ ...x, one: x.one.map((o, n) => (n === i ? e.target.checked : o)) })} /> <span>{list[0].name} plays for the whole side</span></label>}
    {list.slice(0, x.size).map((p, k) => <Player key={k} p={p} or={(i ? M.FOES : M.MATES)[k].name} label={k ? `Player ${k + 1}` : 'Captain'} onChange={q => put(k, q)} more={<>
      {versus && !x.one[i] && <label className="check"><input type="checkbox" checked={p.bot} onChange={e => put(k, { ...p, bot: e.target.checked })} /> <span>The computer plays {p.name}</span></label>}
      {k > 0 && <button type="button" onClick={() => { const l = [...list]; [l[0], l[k]] = [l[k], l[0]]; set({ ...x, [key]: l }); }}>Make {p.name} captain</button>}</>} />)}
  </section>;
}
function Party({ x, set, play, back, rules }) {
  const versus = x.play !== 'together', size = x.size, alone = versus && x.one[0] && x.one[1] && size > 1, humans = !versus ? size : alone ? 2 : size * 2 + (x.common ? 1 : 0) - (x.foes[size - 1].bot ? 1 : 0), odd = versus && !alone && humans % 2 === 1;
  const seats = () => [...x.mine.slice(0, size), ...x.foes.slice(0, size), ...(x.common ? [x.extra] : [])];
  const shuffle = () => { const l = mixed(seats()); set({ ...x, mine: x.mine.map((p, i) => (i < size ? l[i] : p)), foes: x.foes.map((p, i) => (i < size ? l[size + i] : p)), ...(x.common && { extra: l.at(-1) }) }); };
  const opt = on => set(on ? { ...M.suggest(x, humans, 'versus') } : { ...x, common: false, size: size + 1, foes: x.foes.map((p, i) => ({ ...p, bot: i === size })), mine: x.mine.map((p, i) => (i === size ? x.extra : p)) });
  return <>
    <button type="button" className="back" onClick={back}>Back to playing solo</button><h2>Play on one phone</h2><p className="note">Pass the phone round. The bowler picks a ball in secret, then the batter gets the phone.</p>
    <div className="pair" role="radiogroup" aria-label="How to play">{[['versus', 'Against each other', 'Two sides, one phone'], ['together', 'All on one side', 'Friends against the computer']].map(([k, a, b]) => <button key={k} type="button" role="radio" aria-checked={(versus ? 'versus' : 'together') === k} onClick={() => set(M.suggest(x, k === 'versus' ? clamp(humans, 2, 10) : clamp(humans, 2, 5), k))}><b>{a}</b><small>{b}</small></button>)}</div>
    <div className="row two"><label>Friends playing<select value={humans} onChange={e => set(M.suggest(x, +e.target.value, versus ? 'versus' : 'together'))}>{Array.from({ length: versus ? 9 : 4 }, (_, i) => i + 2).map(n => <option key={n} value={n}>{n}{versus ? `: ${M.SUGGEST[n][0]} v ${M.SUGGEST[n][0]}${M.SUGGEST[n][1] ? ' and one common' : ''}` : ` friends, ${n} v ${n}`}</option>)}</select></label>
      {versus && humans === 2 && <label>Each of you plays<select value={alone ? size : 1} onChange={e => { const n = +e.target.value; set({ ...x, size: n, one: [n > 1, n > 1], common: false, mine: x.mine.map(p => ({ ...p, bot: false })), foes: x.foes.map(p => ({ ...p, bot: false })) }); }}><option value={1}>One player, 1 v 1</option>{[2, 3, 4, 5].map(n => <option key={n} value={n}>A gang of {n}</option>)}</select></label>}</div>
    {odd && <label className="check"><input type="checkbox" checked={x.common} onChange={e => opt(e.target.checked)} /> <span>One friend bats for both sides<small> (untick, and the computer fills the empty place)</small></span></label>}
    {versus && !alone && <button type="button" onClick={shuffle}>Shuffle the teams</button>}
    <Side key={`a${x.play}`} {...{ x, set, versus }} i={0} />
    {x.common && <section className="side"><h3>Bats for both</h3><Player p={x.extra} or={M.COMMON.name} label="Common player" onChange={extra => set({ ...x, extra })} /><p className="note">Bats last for each side, fields for the side in the field, never bowls. Somebody else takes the place in a rematch.</p></section>}
    <Side key={`b${x.play}`} {...{ x, set, versus }} i={1} />
    {!versus && <><p className="note">How good is the other gang?</p><Levels level={x.level} onChange={level => set({ ...x, level })} /></>}
    {rules}
    <button id="gully-party" type="button" className="main" onClick={play}>To the toss<small>{x.common ? `${size} v ${size} and ${x.extra.name}` : `${size} v ${size}`}, {many(x.rules.overs, 'over')} each</small></button>
  </>;
}

/* ---------- the first screen ---------- */
const LATER = [['Create a match', 'Matches between phones are paused while we make them safe.'], ['Join friends', 'Paused with it. Play on one phone tonight.']];
export function Street({ setup, setSetup, party, setParty, mode, setMode, held, prefs, keep, play, carry, start }) {
  const put = (team, i, p) => setSetup(x => ({ ...x, [team]: x[team].map((q, k) => (k === i ? p : q)) })), m = held.match, s = useMemo(() => (m ? M.fold(m) : null), [m]), S = s && s.phase !== 'toss' ? s.score[s.bat] : null, done = s?.phase === 'over';
  const now = mode === 'party' ? party : setup, change = mode === 'party' ? setParty : setSetup, rules = <details className="chalked"><summary>House rules: {now.rules.street || 'your own mix'}</summary><Chalk key={mode} rules={now.rules} size={now.size + (now.common ? 1 : 0)} onChange={rules => change(x => ({ ...x, rules }))} streets={prefs.streets} onStreets={streets => keep({ streets })} /></details>;
  return (
    <main id="card" className="sheet gd-sheet street" tabIndex={-1}>
      <Grounds here="gully" />
      <h1>Gully Days</h1><p className="line">We grew up. The game didn&rsquo;t.</p>
      {held.damaged && <p className="history" role="alert">{held.kept ? 'Your last lane match could not be read, so it was put aside, not deleted. Your other matches are as they were.' : 'Your last lane match cannot be read, and there was no room to put a copy aside, so it was left where it is until you start a new one.'}</p>}
      {m ? <section className="carry"><h2>{done ? 'Your last match' : 'A match is waiting'}</h2><p>{M.gang(m.setup, 0)} v {M.gang(m.setup, 1)}: {done ? s.result.winner === null ? 'match tied' : `${M.gang(m.setup, s.result.winner)} won ${s.result.text}` : S ? `${M.gang(m.setup, s.bat)} ${S.runs}/${S.wickets} after ${overs(S.balls)}${s.innings ? `, ${s.score[1 - s.bat].runs + 1 - S.runs} to win` : ''}` : 'at the toss'}.</p><div className="two"><button type="button" className="main" onClick={carry}>{done ? 'See the scorecard' : 'Carry on'}</button><button type="button" onClick={start}>{done ? 'New match' : 'Drop it and start new'}</button></div></section>
        : mode === 'party' ? <Party x={party} set={setParty} play={play} back={() => setMode('solo')} rules={rules} /> : <>
        <Player full p={setup.mine[0]} or="You" label="Your name" onChange={p => put('mine', 0, p)} />
        <button id="gully-play" type="button" className="main" onClick={play}>Play solo<small>{many(setup.rules.overs, 'over')} each, {setup.size} v {setup.size}, against the computer</small></button>
        <button id="gully-friends" type="button" className="main alt" onClick={() => setMode('party')}>Play on one phone<small>2 to 10 friends, passing it round</small></button>
        <p className="note">How good is the other gang?</p><Levels level={setup.level} onChange={level => setSetup(x => ({ ...x, level }))} />
        {rules}
        <details><summary>Your gang and theirs</summary><label>Players a side<select value={setup.size} onChange={e => setSetup(x => ({ ...x, size: +e.target.value }))}>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}</select></label>{setup.size > 1 && <h3>With you</h3>}{setup.mine.slice(1, setup.size).map((p, i) => <Player key={i} p={p} or={M.MATES[i + 1].name} label={`Friend ${i + 1}`} onChange={q => put('mine', i + 1, q)} />)}<h3>Against you</h3>{setup.foes.slice(0, setup.size).map((p, i) => <Player key={i} p={p} or={M.FOES[i].name} label={`Rival ${i + 1}`} onChange={q => put('foes', i, q)} />)}</details>
        <details><summary>Picture and sound</summary><Knobs {...{ prefs, keep }} /></details>
      </>}
      {(m || mode !== 'party') && <ul className="later" aria-label="With friends on other phones">{LATER.map(([b, why]) => <li key={b}><button type="button" disabled>{b}</button><small>{why}</small></li>)}</ul>}
      <p className="note"><a href="game.html?mode=gully">The old gully rules, on the big ground</a></p>
    </main>
  );
}
export const Knobs = ({ prefs, keep }) => <div className="rules"><label className="check"><input type="checkbox" checked={prefs.sound} onChange={e => keep({ sound: e.target.checked })} /> Sound</label><label className="check"><input type="checkbox" checked={prefs.labels} onChange={e => keep({ labels: e.target.checked })} /> 4, 6 and OUT signs on the walls</label>
  <label>Picture<select value={prefs.quality} onChange={e => keep({ quality: e.target.value })}><option value="auto">Suit this device</option><option value="high">Best</option><option value="low">Simplest, saves battery</option></select></label></div>;
