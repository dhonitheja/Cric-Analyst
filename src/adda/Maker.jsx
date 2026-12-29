/* The meme maker: a drawn background or your own picture, words, prices, names and stickers you can drag. */
import { useEffect, useRef, useState } from 'react';
import { COLOURS } from '../shared/Art.jsx';
import { SHORT } from '../analyst/helpers.js';
import { crore } from './lines.js';
import { EMOJI, IDEAS, STAMPS, TEMPLATES } from './templates.js';
import { readPicture } from './pics.js';
import { png } from '../shared/share.js';
import { Teams } from './Bits.jsx';
import { useMeme } from './useMeme.js';

const S = 900, FONT = '"Barlow", "Noto Sans Telugu", "Nirmala UI", "Kohinoor Telugu", sans-serif', PLAIN = ['#2b5fc4', '#e9b949', '#fff'];
const image = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
/** Words in as many as three lines, as large as they fit, white with a dark edge. */
function shout(c, text, y, up) {
  if (!text.trim()) return; let size = 96, lines;
  do { size -= 4; c.font = `700 ${size}px ${FONT}`; lines = ['']; for (const w of text.trim().split(/\s+/)) { const t = `${lines.at(-1)} ${w}`.trim(); if (c.measureText(t).width > S - 70 && lines.at(-1)) lines.push(w); else lines[lines.length - 1] = t; } } while (size > 30 && (lines.length > 3 || lines.some(l => c.measureText(l).width > S - 70)));
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineWidth = size / 6; c.strokeStyle = '#0b1020'; c.fillStyle = '#fff';
  lines.forEach((l, i) => { const at = up ? y - (lines.length - 1 - i) * size * 1.08 : y + i * size * 1.08; c.strokeText(l, S / 2, at); c.fillText(l, S / 2, at); });
}
const width = (c, x) => { c.font = x.kind === 'emoji' ? `${x.size}px sans-serif` : `700 ${x.size}px ${FONT}`; return c.measureText(x.text).width; };
function sticker(c, x, colours, on) {
  c.save(); c.translate(x.x, x.y); if (x.kind === 'stamp') c.rotate(-.12); const w = width(c, x), h = x.size; c.textAlign = 'center'; c.textBaseline = 'middle';
  if (x.kind === 'stamp') { c.strokeStyle = c.fillStyle = '#d32318'; c.lineWidth = h / 9; c.fillStyle = '#fffbe9'; c.fillRect(-w / 2 - h * .3, -h * .68, w + h * .6, h * 1.36); c.strokeRect(-w / 2 - h * .3, -h * .68, w + h * .6, h * 1.36); c.fillStyle = '#d32318'; }
  else if (x.kind === 'tag') { c.fillStyle = colours[0]; c.fillRect(-w / 2 - h * .35, -h * .7, w + h * .7, h * 1.4); c.fillStyle = colours[1]; c.fillRect(-w / 2 - h * .35, h * .58, w + h * .7, h * .12); c.fillStyle = colours[2] ?? '#fff'; } else c.fillStyle = '#000';
  c.fillText(x.text, 0, x.kind === 'emoji' ? h * .06 : 0); if (on) { c.setLineDash([12, 8]); c.lineWidth = 4; c.strokeStyle = '#fff'; c.strokeRect(-w / 2 - h * .45, -h * .8, w + h * .9, h * 1.6); } c.restore();
}

export function Maker({ lot, onUse, onClose, busy, said }) {
  const { s } = useMeme(), box = useRef(null), art = useRef(null), drag = useRef(null), file = useRef(null), [kind, setKind] = useState(lot ? (lot.team ? 'purse' : 'press') : 'hammer'), [own, setOwn] = useState(null), [top, setTop] = useState(lot?.team ? `${SHORT[lot.team]} paid ${crore(lot.price)}` : ''), [bottom, setBottom] = useState(''), [team, setTeam] = useState(lot?.team ?? ''), [list, setList] = useState([]), [on, setOn] = useState(-1), [lang, setLang] = useState('English'), [idea, setIdea] = useState(0), [ready, setReady] = useState(0), [bad, setBad] = useState(''), colours = COLOURS[team] ?? PLAIN;
  const draw = (c, mark) => { c.fillStyle = colours[0]; c.fillRect(0, 0, S, S); const p = art.current; if (p) { const k = Math.max(S / p.width, S / p.height), w = p.width * k, h = p.height * k; c.drawImage(p, (S - w) / 2, (S - h) / 2, w, h); } if (own && team) { c.lineWidth = 36; c.strokeStyle = colours[0]; c.strokeRect(18, 18, S - 36, S - 36); c.lineWidth = 8; c.strokeStyle = colours[1]; c.strokeRect(40, 40, S - 80, S - 80); } list.forEach((x, i) => sticker(c, x, colours, mark && i === on)); shout(c, top, 78, false); shout(c, bottom, S - 78, true); };
  useEffect(() => { let ok = true; if (own) { art.current = own; setReady(n => n + 1); return; } image(`data:image/svg+xml,${encodeURIComponent(TEMPLATES[kind][1](colours[0], colours[1]))}`).then(i => { if (ok) { art.current = i; setReady(n => n + 1); } }); return () => { ok = false; }; }, [kind, own, team]);
  useEffect(() => { document.fonts.load(`700 40px Barlow`).then(() => setReady(n => n + 1), () => {}); }, []);
  useEffect(() => { const c = box.current.getContext('2d'); draw(c, true); }, [ready, top, bottom, list, on, team]);
  const add = (text, k, size = k === 'emoji' ? 150 : 64) => { setOn(list.length); setList(l => [...l, { text, kind: k, size, x: 450 + (l.length % 3 - 1) * 170, y: 470 + (l.length % 2) * 110 }].slice(0, 20)); }, edit = part => setList(l => l.map((x, i) => (i === on ? { ...x, ...part(x) } : x)));
  const at = e => { const r = box.current.getBoundingClientRect(); return [(e.clientX - r.left) * S / r.width, (e.clientY - r.top) * S / r.height]; };
  const down = e => { const [x, y] = at(e), c = box.current.getContext('2d'), i = list.findLastIndex(o => Math.abs(x - o.x) < width(c, o) / 2 + o.size * .4 && Math.abs(y - o.y) < o.size * .8); setOn(i); if (i >= 0) { drag.current = [x - list[i].x, y - list[i].y]; e.currentTarget.setPointerCapture(e.pointerId); } };
  const move = e => { if (!drag.current) return; const [x, y] = at(e), [dx, dy] = drag.current; edit(() => ({ x: Math.max(0, Math.min(S, x - dx)), y: Math.max(0, Math.min(S, y - dy)) })); };
  const keys = e => { const d = { ArrowLeft: [-15, 0], ArrowRight: [15, 0], ArrowUp: [0, -15], ArrowDown: [0, 15] }[e.key]; if (on < 0) return; if (d) { e.preventDefault(); edit(x => ({ x: x.x + d[0], y: x.y + d[1] })); } else if (e.key === 'Delete') { setList(l => l.filter((_, i) => i !== on)); setOn(-1); } };
  const final = () => { const el = document.createElement('canvas'); el.width = el.height = S; draw(el.getContext('2d'), false); return el; };
  const save = () => { const a = document.createElement('a'), url = URL.createObjectURL(png(final())); a.href = url; a.download = 'meme-dugout.png'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000); };
  return (
    <div className="maker">
      <div className="wall-top"><h3>Make a meme</h3><button type="button" className="quiet" onClick={onClose}>Close</button></div>
      <canvas ref={box} width={S} height={S} tabIndex={0} role="img" aria-label={`Your meme. Top: ${top || 'empty'}. Bottom: ${bottom || 'empty'}. ${list.length} stickers. Drag a sticker, or select it and use the arrow keys.`} onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onKeyDown={keys} />
      {on >= 0 && list[on] && <div className="acts"><label className="field">Sticker size<input type="range" min="36" max="320" value={list[on].size} onChange={e => edit(() => ({ size: +e.target.value }))} /></label><button type="button" onClick={() => { setList(l => l.filter((_, i) => i !== on)); setOn(-1); }}>Remove sticker</button></div>}
      <label className="field">Top words<input maxLength={90} value={top} onChange={e => setTop(e.target.value)} /></label><label className="field">Bottom words<input maxLength={90} value={bottom} onChange={e => setBottom(e.target.value)} /></label>
      <div className="acts"><label className="field">Stuck? Ideas in<select value={lang} onChange={e => { setLang(e.target.value); setIdea(0); }}>{Object.keys(IDEAS).map(l => <option key={l}>{l}</option>)}</select></label><button type="button" onClick={() => { const [a, b] = IDEAS[lang][idea % IDEAS[lang].length]; setTop(a); setBottom(b); setIdea(i => i + 1); }}>Give me one</button></div>
      <p className="legend">Background</p><div className="backs" role="group" aria-label="Background">{Object.entries(TEMPLATES).map(([k, [l, f]]) => <button key={k} type="button" aria-pressed={!own && kind === k} onClick={() => { setOwn(null); setKind(k); }}><img alt="" src={`data:image/svg+xml,${encodeURIComponent(f(colours[0], colours[1]))}`} />{l}</button>)}</div>
      <div className="acts"><button type="button" aria-pressed={!!own} onClick={() => file.current.click()}>Use my own picture</button><input ref={file} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { setOwn(await readPicture(f)); setBad(''); } catch (x) { setBad(x.message); } }} /></div>
      <p className="legend">Franchise colours</p><Teams value={team} onPick={setTeam} label="Franchise colours" none="Plain" />
      <p className="legend">Stickers</p><div className="tags" role="group" aria-label="Stickers">{EMOJI.map(e => <button key={e} type="button" aria-label={`Add ${e}`} onClick={() => add(e, 'emoji')}>{e}</button>)}{STAMPS.map(t => <button key={t} type="button" onClick={() => add(t, 'stamp')}>{t}</button>)}</div>
      <p className="legend">Names and prices</p><div className="tags" role="group" aria-label="Names and prices">{s.order.filter(id => !s.people[id].left).map(id => <button key={id} type="button" onClick={() => add(s.people[id].name, 'tag')}>{s.people[id].name}</button>)}{s.lots.slice(-6).reverse().map(l => <button key={l.n} type="button" onClick={() => add(`${l.player.name}${l.team ? `: ${crore(l.price)}` : ': unsold'}`, 'tag', 46)}>{l.player.name}{l.team ? `, ${crore(l.price)}` : ''}</button>)}</div>
      {(bad || said) && <p className="warn" role="alert">{bad || said}</p>}
      <div className="acts maker-end"><button type="button" className="gold" disabled={busy} onClick={() => onUse(final())}>{busy ? 'One moment\u2026' : 'Use this meme'}</button><button type="button" onClick={save}>Download</button></div>
    </div>
  );
}
