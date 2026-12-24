/* The Auction Times as a picture: upright for a story, square for a feed. */
import { fit } from '../shared/share.js';
import { SHORT } from '../analyst/helpers.js';
import { TEAMS } from './engine.js';
import { crore, verdict } from './lines.js';

export const place = n => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
/** The facts in somebody's report, for the page and the picture. x: see person() in score.js. */
export const facts = x => [
  ['Favourite team', x.p.team ? TEAMS[x.p.team] : 'Neutral'], ['Correct predictions', x.asked ? `${x.right}/${x.asked}` : 'None made'], ['Prediction points', x.points], ['Management approval', x.approval === null ? 'No votes' : `${x.approval}%`],
  ['Emotional breakdowns', x.breakdowns], ['Said Trust the Process', `${x.trust} ${x.trust === 1 ? 'time' : 'times'}`], ['Statements disproved', `${x.receipts.length}/${x.claims}`], ['Final ranking', x.points ? `${place(x.place)} of ${x.of}` : 'Unranked'],
];
export function headline(x, s) {
  const own = s.lots.filter(l => l.team && l.team === x.p.team), top = [...own].sort((a, b) => b.price - a.price)[0], t = SHORT[x.p.team];
  if (x.receipts.length) return `${x.p.name} proved wrong, asks for privacy`;
  if (x.of > 1 && x.place === 1 && x.points) return `${x.p.name} saw it all coming`;
  if (top) return `${t} spend ${crore(top.price)}. ${x.p.name} looks at the ceiling`;
  return x.p.team ? `${t} buy nobody. ${x.p.name} calls it a strategy` : `Neutral fan ${x.p.name} enjoys everyone\u2019s pain`;
}
export async function paper(x, s, won, shape) {
  await Promise.all(['900 80px Fraunces', '700 40px Barlow', '600 30px Plex', '500 30px Inter'].map(f => document.fonts.load(f, 'Aa').catch(() => {})));
  const tall = shape === 'story', W = 1080, H = tall ? 1920 : 1080, el = document.createElement('canvas'), c = el.getContext('2d'), pad = 60, w = W - pad * 2; el.width = W; el.height = H;
  c.fillStyle = '#f2e4bf'; c.fillRect(0, 0, W, H); for (let i = 0; i < 2600; i++) { c.fillStyle = `rgba(80,55,20,${(i * 7919 % 10) / 170})`; c.fillRect(i * 7907 % W, i * 104729 % H, 2, 2); }
  const ink = '#16203a', rule = (y, h) => { c.fillStyle = ink; c.fillRect(pad, y, w, h); }, text = (t, y, o) => fit(c, t, o.center ? W / 2 : pad, y, o.w ?? w, o);
  c.fillStyle = ink; let y = text('The Auction Times', tall ? 80 : 34, { max: tall ? 120 : 86, lines: 1, font: '900 #px Fraunces', center: true }); rule(y + 4, 5); rule(y + 13, 2);
  c.fillStyle = ink; c.font = '500 25px Inter'; c.textAlign = 'left'; c.fillText(new Date(s.last).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }), pad, y + 48); c.textAlign = 'right'; c.fillText(s.source === 'demo' ? 'REHEARSAL: fictional auction' : s.name, W - pad, y + 48); rule(y + 62, 2);
  y += tall ? 110 : 80; c.fillStyle = '#b3261e'; y = text(`${x.p.name}\u2019s auction day report`, y, { max: tall ? 56 : 40, lines: 1, font: '700 #px Barlow', center: true }) + 8;
  c.fillStyle = ink; y = text(`${headline(x, s)}.`, y, { max: tall ? 100 : 60, lines: tall ? 4 : 2, font: '900 #px Fraunces', center: true, gap: 1.02 }) + (tall ? 40 : 16);
  const list = facts(x), cols = tall ? 1 : 2, rows = Math.ceil(list.length / cols), rowH = tall ? 82 : 66, cw = w / cols;
  list.forEach(([k, v], i) => { const cx = pad + (i % cols) * cw, cy = y + Math.floor(i / cols) * rowH, right = cx + cw - (cols > 1 && i % 2 === 0 ? 28 : 0); c.textAlign = 'left'; c.fillStyle = '#4a4334'; c.font = `500 ${tall ? 33 : 25}px Inter`; c.fillText(k, cx, cy + rowH * .55); c.textAlign = 'right'; c.fillStyle = ink; let size = tall ? 42 : 31; do { c.font = `700 ${size}px Barlow`; size -= 2; } while (c.measureText(String(v)).width > cw * .5 && size > 16); c.fillText(String(v), right, cy + rowH * .55); c.fillStyle = '#16203a55'; c.fillRect(cx, cy + rowH - 6, right - cx, 2); });
  y += rows * rowH + (tall ? 26 : 12);
  if (won.length) { c.fillStyle = '#8a5a00'; y = text(`Awards: ${won.join(', ')}`, y, { max: tall ? 40 : 30, lines: 2, font: '700 #px Barlow', center: true, gap: 1.2 }) + (tall ? 26 : 8); }
  c.fillStyle = ink; text(`\u201c${verdict(x)}\u201d`, y, { max: tall ? 62 : 38, lines: tall ? 4 : 3, font: '900 #px Fraunces', center: true, gap: 1.18, w: w - 60 });
  rule(H - (tall ? 118 : 72), 3); c.fillStyle = ink; c.font = `700 ${tall ? 38 : 30}px Barlow`; c.textAlign = 'left'; c.fillText('Auction Adda', pad, H - (tall ? 64 : 28)); c.textAlign = 'right'; c.fillText('IPL AI Analyst', W - pad, H - (tall ? 64 : 28));
  return new Promise(done => el.toBlob(done, 'image/png'));
}
