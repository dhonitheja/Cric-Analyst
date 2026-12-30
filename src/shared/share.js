/* Draws a finished match as a picture: a newspaper front page or a broadcast scorecard, upright for a story or square for a feed. */
import { COLOURS } from './Art.jsx';
import { hero, highlights } from './record.js';
import { frontPage, slogan } from './lines.js';
import { GAMES, overText } from '../engine/sim.js';

export const STYLES = { paper: 'Newspaper', tv: 'Scorecard' }, SHAPES = { story: 'Story', square: 'Square' };
const FONTS = ['900 80px Fraunces', '700 40px Barlow', '500 30px Plex', '600 30px Plex', '500 30px Inter', '400 40px Shrikhand'];
/** A canvas as a PNG file. Not toBlob: after a click or a touch Chrome keeps that waiting for an idle moment, one second and at times nearly seven. */
export function png(el) {
  const data = el.toDataURL('image/png').split(',')[1]; if (!data) throw new Error('no picture');
  return new Blob([Uint8Array.from(atob(data), b => b.charCodeAt(0))], { type: 'image/png' });
}
/** Breaks text into lines that fit. */
function wrap(c, text, width) {
  const lines = ['']; for (const w of text.split(' ')) { const t = `${lines.at(-1)} ${w}`.trim(); if (c.measureText(t).width <= width || !lines.at(-1)) lines[lines.length - 1] = t; else lines.push(w); } return lines;
}
/** Writes text as large as fits in the box, and returns where it ended. */
export function fit(c, text, x, y, width, { max, min = 24, lines = 3, font, gap = 1.05, center = false }) {
  let size = max, list;
  for (; ; size -= 3) { c.font = font.replace('#', size); list = wrap(c, text, width); if (size <= min || (list.length <= lines && list.every(l => c.measureText(l).width <= width))) break; }
  c.textAlign = center ? 'center' : 'left';
  list.forEach((l, i) => c.fillText(l, x, y + size * (.8 + i * gap)));
  return y + size * (gap * list.length) + 4;
}
/** Writes a list of notes as large as fits between y and bottom, all in one size. */
function notesIn(c, list, x, y, width, bottom, { max, gap = 1.25, space, ...look }) {
  let size = max; const tall = () => { c.font = look.font.replace('#', size); return list.reduce((n, t) => n + size * gap * wrap(c, t, width).length + 4 + space, 0); };
  while (size > 16 && y + tall() > bottom) size -= 1;
  for (const t of list) y = fit(c, t, x, y, width, { ...look, max: size, min: size, gap }) + space;
}
const picture = svg => new Promise(done => {
  if (!svg) { done(null); return; }
  const copy = svg.cloneNode(true), img = new Image(); copy.setAttribute('width', 480); copy.setAttribute('height', 464); copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const words = [...copy.querySelectorAll('text')]; svg.querySelectorAll('text').forEach((t, i) => { const w = t.getComputedTextLength(); if (w) { words[i].setAttribute('textLength', w); words[i].setAttribute('lengthAdjust', 'spacingAndGlyphs'); } });   // a picture cannot use the page's fonts, so its letters are held to the same width
  img.onload = () => done(img); img.onerror = () => done(null); img.src = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
});

/** The site's sign and name, written on a picture. x: where it ends, or its middle. */
let sign;
export async function brand(c, x, y, size, colour, center = false) {
  sign ??= new Promise(done => { const img = new Image(); img.onload = () => done(img); img.onerror = () => { sign = undefined; done(null); }; img.src = './logo.svg'; });
  await document.fonts.load('400 40px Shrikhand', 'Aa').catch(() => {});
  const img = await sign, big = size * 1.5; c.font = `400 ${size}px Shrikhand, Fraunces, serif`; c.textAlign = 'left'; c.fillStyle = colour;
  const w = c.measureText('Gully Cric').width, at = x - (center ? (w + big) / 2 : w);
  if (img) c.drawImage(img, at - (center ? 0 : big + size * .25), y - size * 1.1, big, big);
  c.fillText('Gully Cric', at + (center ? big + size * .25 : 0), y);
}

/** shirts: the two jersey drawings on the page, home side first. Returns a PNG blob. */
export async function poster(m, { style = 'paper', shape = 'story', shirts = [], tally } = {}) {
  await Promise.all(FONTS.map(f => document.fonts.load(f, 'Aa').catch(() => {})));
  const art = await Promise.all(shirts.map(picture)), W = 1080, H = shape === 'story' ? 1920 : 1080, tall = shape === 'story', el = document.createElement('canvas'), c = el.getContext('2d');
  el.width = W; el.height = H; c.textBaseline = 'alphabetic';
  const page = frontPage(m), top = hero(m), first = m.sides[m.first], second = m.sides[1 - m.first], notes = highlights(m).slice(0, tall ? 4 : 1), date = new Date(m.at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  const talk = slogan(m.overs ?? (m.mode === 'gully' ? 0 : GAMES[m.mode].overs));                       // a shared link does not say how long a gully match was
  const between = tally ? `Head-to-head: ${tally[0]}\u2013${tally[1]}` : '';
  if (style === 'paper') {
    const pad = 64, w = W - pad * 2, ink = '#1d1a14';
    c.fillStyle = '#f3e8cd'; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 2600; i++) { c.fillStyle = `rgba(80,55,20,${(i * 7919 % 10) / 160})`; c.fillRect(i * 7907 % W, i * 104729 % H, 2, 2); }            // paper grain, the same every time
    c.fillStyle = ink; const rule = (y, h) => c.fillRect(pad, y, w, h);
    let y = fit(c, 'The Gully Times', W / 2, tall ? 96 : 40, w, { max: tall ? 118 : 88, lines: 1, font: '900 #px Fraunces', center: true });
    rule(y + 4, 5); rule(y + 13, 2);
    c.font = '500 25px Inter'; c.textAlign = 'left'; c.fillText(date, pad, y + 48); c.textAlign = 'right'; c.fillText(`${GAMES[m.mode].name}. Price: one chai`, W - pad, y + 48); rule(y + 64, 2);
    y += tall ? 104 : 80; c.fillStyle = '#c53524'; y = fit(c, 'Breaking news', W / 2, y, w, { max: tall ? 60 : 40, lines: 1, font: '700 #px Barlow', center: true }) + (tall ? 14 : 4);
    c.fillStyle = ink; y = fit(c, `${page.head}.`, W / 2, y, w, { max: tall ? 132 : 84, lines: tall ? 3 : 2, font: '900 #px Fraunces', center: true, gap: 1.03 }) + (tall ? 22 : 8);
    c.fillStyle = '#3f382b'; y = fit(c, page.deck, W / 2, y, w - 60, { max: tall ? 44 : 32, lines: 3, font: '500 #px Inter', center: true, gap: 1.3 }) + (tall ? 30 : 12);
    const foot = H - (tall ? 130 : 78), said = tall ? [`Player of the match: ${top.name}, ${top.why}`, ...notes].map(t => `${t}.`) : [];
    const box = Math.max(tall ? 250 : 150, Math.min(tall ? 430 : 270, foot - y - (tall ? 44 + 168 + 14 + said.length * 62 : 30 + 132)));      // the drawing gives way to a long headline
    c.fillStyle = '#d9c69a'; c.fillRect(pad, y, w, box); c.fillStyle = '#b89f68'; c.fillRect(pad, y + box * .78, w, box * .22);
    art.forEach((im, i) => im && c.drawImage(im, i ? W - pad - box * 1.08 : pad + box * .05, y + box * .06, box * 1.03, box * .99));
    c.fillStyle = ink; c.textAlign = 'center'; c.font = `900 ${tall ? 90 : 64}px Fraunces`; c.fillText('v', W / 2, y + box * .58);
    y += box + (tall ? 44 : 30);
    for (const s of [first, second]) { c.fillStyle = ink; c.textAlign = 'left'; const score = `${s.runs}/${s.wickets} (${overText(s.balls)})`, mono = `600 ${tall ? 50 : 40}px Plex`; c.font = mono; const room = w - c.measureText(score).width - 30; let size = tall ? 54 : 42; do c.font = `700 ${size}px Barlow`; while (c.measureText(s.name).width > room && --size > 20); c.fillText(s.name, pad, y + 34); c.textAlign = 'right'; c.font = mono; c.fillText(score, W - pad, y + 34); rule(y + 52, 2); y += tall ? 84 : 66; }
    c.fillStyle = '#3f382b'; notesIn(c, said, pad, y + 14, w, foot - 12, { max: 36, space: 10, font: '500 #px Inter' });
    c.fillStyle = ink; rule(foot, 3); c.font = `700 ${tall ? 40 : 32}px Barlow`; c.textAlign = 'left'; c.fillText(between || talk, pad, H - (tall ? 76 : 34)); await brand(c, W - pad, H - (tall ? 76 : 34), tall ? 44 : 34, '#c53524');
  } else {
    const sky = c.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#080d16'); sky.addColorStop(1, '#17304a'); c.fillStyle = sky; c.fillRect(0, 0, W, H);
    for (const x of [130, 950]) { const g = c.createRadialGradient(x, 60, 4, x, 60, 640); g.addColorStop(0, 'rgba(255,240,200,.5)'); g.addColorStop(1, 'rgba(255,240,200,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H); }
    c.fillStyle = '#ff7628'; let y = fit(c, talk, W / 2, tall ? 110 : 44, W - 160, { max: tall ? 74 : 54, lines: 1, font: '900 #px Fraunces', center: true });
    c.fillStyle = '#d3dae3'; c.font = '500 30px Inter'; c.fillText(`${GAMES[m.mode].name}, ${date}`, W / 2, y + 40); y += tall ? 110 : 66;
    const row = tall ? 300 : 238, k = [m.first, 1 - m.first];
    [first, second].forEach((s, i) => {
      const [main, other, ink] = COLOURS[s.team]; c.fillStyle = '#111c2b'; c.fillRect(60, y, W - 120, row); c.fillStyle = main; c.fillRect(60, y, 270, row); c.fillStyle = other; c.fillRect(330, y, 10, row); void ink;
      if (art[k[i]]) c.drawImage(art[k[i]], 85, y + (row - 215) / 2, 222, 215);
      c.fillStyle = '#f5f5f5'; fit(c, s.name, 370, y + 28, 620, { max: 66, lines: 1, font: '700 #px Barlow' }); c.font = `600 ${tall ? 104 : 82}px Plex`; c.textAlign = 'left'; c.fillText(`${s.runs}/${s.wickets}`, 366, y + row - 42); c.textAlign = 'right'; c.font = '500 38px Plex'; c.fillStyle = '#eab747'; c.fillText(`${overText(s.balls)} ov`, W - 90, y + row - 46);
      y += row + 22;
    });
    c.fillStyle = '#ff7628'; c.fillRect(60, y, W - 120, tall ? 130 : 96); c.fillStyle = '#160800'; fit(c, m.winner === null ? 'Match tied' : `${m.sides[m.winner].name} won ${m.text}`, W / 2, y + (tall ? 38 : 24), W - 180, { max: tall ? 62 : 52, lines: 1, font: '700 #px Barlow', center: true }); y += tall ? 180 : 122;
    c.fillStyle = '#f5f5f5'; y = fit(c, `Player of the match: ${top.name}, ${top.why}`, W / 2, y, W - 160, { max: tall ? 44 : 36, lines: 2, font: '700 #px Barlow', center: true, gap: 1.2 }) + (tall ? 30 : 6);
    if (tall) { c.fillStyle = '#d3dae3'; notesIn(c, notes, W / 2, y, W - 180, H - 370, { max: 38, space: 14, font: '500 #px Inter', center: true }); }
    if (tall) { c.fillStyle = '#eab747'; fit(c, page.deck, W / 2, H - 350, W - 200, { max: 50, lines: 3, font: '900 #px Fraunces', center: true, gap: 1.2 }); }
    c.textAlign = 'center'; c.fillStyle = '#d3dae3'; c.font = '700 36px Barlow'; if (between) { c.textAlign = 'left'; c.fillText(between, 60, H - (tall ? 80 : 26)); } await brand(c, between ? W - 60 : W / 2, H - (tall ? 80 : 26), tall ? 46 : 34, '#f5f5f5', !between);
  }
  return png(el);
}
