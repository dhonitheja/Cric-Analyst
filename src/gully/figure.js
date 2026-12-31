/* The people in the lane. One body, shaped from rings and moved by thirteen bones that are worked out here: hands and feet are told where to be,
   and elbows and knees follow. Everybody is made up; looks come from LOOKS in match.js. Sizes in metres. A figure faces +z, its left hand is +x. */
import * as T from '../engine/vendor/three.js';

const [HIPS, CHEST, HEAD, UAL, UAR, FAL, FAR, THL, THR, SHL, SHR, FTL, FTR] = Array.from({ length: 13 }, (_, i) => i);
const ARM = .28, FORE = .25, HAND = .06, LEG = .42, ANKLE = .08;
const norm = a => { const n = Math.hypot(...a) || 1; return a.map(x => x / n); }, sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], mix = (a, b, k) => a + (b - a) * k, along = (a, d, k) => a.map((x, i) => x + d[i] * k);
const HANG = norm([.2, -.98, 0]), SHOULDER = [.185, 1.41, 0], HIP = [.09, .92, 0];

/* ---------- the body at rest ---------- */
/** Regions of the painted sheet: [u0, v0, u1, v1]. */
const SHIRT = [0, .5, 1, 1], FACE = [0, 0, .5, .5], CLOTH = [.52, .02, .73, .48], SKIN = [.77, .27, .98, .48], SHOE = [.77, .02, .98, .23];
function body(look) {
  const pos = [], uv = [], shade = [], bones = [], weights = [], index = [], seams = [];
  const put = (p, u, v, s, [a, b = a, w = 0]) => { pos.push(...p); uv.push(u, v); shade.push(s, s, s); bones.push(a, b); weights.push(1 - w, w); return pos.length / 3 - 1; };
  /** rings: [centre, radius across, radius deep, bones, shade]. up: which way "deep" points for a tube that lies along z. */
  function tube(rings, region, { sides = 12, cap = [false, false], up = [0, 0, 1], wave } = {}) {
    const [u0, v0, u1, v1] = region, rows = [];
    rings.forEach(([c, rx, rz, b, s = 1], i) => {
      const t = norm(sub(rings[Math.min(i + 1, rings.length - 1)][0], rings[Math.max(i - 1, 0)][0])), W = norm(along(up, t, -dot(up, t))); let U = cross(W, t); if (U[0] < 0) U = U.map(x => -x);
      const row = []; for (let j = 0; j <= sides; j++) { const a = j / sides * Math.PI * 2, k = wave ? 1 + wave(a, i) : 1; row.push(put(c.map((x, q) => x + (U[q] * Math.cos(a) * rx + W[q] * Math.sin(a) * rz) * k), mix(u0, u1, j / sides), mix(v0, v1, i / (rings.length - 1)), s, b)); }
      seams.push([row[0], row[sides]]); rows.push(row); row.turn = dot(cross(U, W), t) > 0;
    });
    const quad = (a, b, c, d, turn) => (turn ? index.push(a, b, c, b, d, c) : index.push(a, c, b, b, c, d));
    for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < sides; j++) quad(rows[i][j], rows[i][j + 1], rows[i + 1][j], rows[i + 1][j + 1], rows[i].turn);
    cap.forEach((on, end) => {
      if (!on) return; const i = end ? rings.length - 1 : 0, [c, , , b, s = 1] = rings[i], row = rows[i], m = put(c, (u0 + u1) / 2, mix(v0, v1, end), s, b);
      for (let j = 0; j < sides; j++) (row.turn === !!end ? index.push(m, row[j], row[j + 1]) : index.push(m, row[j + 1], row[j]));
    });
  }
  const y = (h, rx, rz, b, s, z = 0) => [[0, h, z], rx, rz, b, s], fold = (n, d) => (a, i) => Math.sin(a * n + i * 1.7) * d * (i < 3 ? 1 : .3);
  const dress = look.cut === 'tail' ? .03 : 0;                                   // a longer, looser top
  tube([y(.83 - dress, .212, .152, [HIPS], .72), y(.92, .196, .14, [HIPS], .9), y(1.03, .172, .12, [HIPS, CHEST, .4]), y(1.14, .168, .113, [CHEST]), y(1.25, .178, .121, [CHEST]), y(1.34, .176, .118, [CHEST]), y(1.4, .158, .104, [CHEST]), y(1.442, .118, .088, [CHEST]), y(1.468, .074, .072, [CHEST], .9)], SHIRT, { sides: 20, wave: fold(5, .02) });
  tube([y(1.43, .062, .062, [CHEST], .7), y(1.48, .052, .055, [CHEST, HEAD, .4], .8), y(1.54, .05, .054, [HEAD], .75, .004)], SKIN);
  tube([y(1.484, .02, .024, [HEAD], .8, .058), y(1.496, .046, .05, [HEAD], .82, .036), y(1.52, .06, .072, [HEAD], .92, .018), y(1.555, .069, .085, [HEAD], 1, .008), y(1.595, .075, .092, [HEAD], 1, .003), y(1.635, .077, .096, [HEAD]), y(1.675, .073, .091, [HEAD], 1, -.002), y(1.708, .057, .072, [HEAD], 1, -.004), y(1.728, .03, .04, [HEAD], 1, -.005), y(1.733, .004, .005, [HEAD], 1, -.005)], FACE, { sides: 20, cap: [true, false] });
  tube([[[0, 1.618, .092], .006, .006, [HEAD]], [[0, 1.592, .104], .011, .011, [HEAD]], [[0, 1.574, .108], .016, .012, [HEAD], .95], [[0, 1.567, .094], .013, .006, [HEAD], .7]], SKIN, { sides: 8, cap: [true, true] });
  for (const s of [1, -1]) tube([[[s * .073, 1.62, -.004], .003, .008, [HEAD]], [[s * .083, 1.61, -.008], .009, .02, [HEAD]], [[s * .084, 1.585, -.006], .008, .016, [HEAD], .9], [[s * .076, 1.565, 0], .003, .006, [HEAD], .8]], SKIN, { sides: 8 });
  /* hair: a shell over the head that ends higher at the forehead than at the neck */
  const cut = look.cut, low = a => { const f = Math.sin(a), side = Math.abs(Math.cos(a)); return f > 0 ? mix(1.6, cut === 'crop' ? 1.683 : 1.672, Math.min(1, f * 1.5)) : mix(1.6, cut === 'long' || cut === 'tail' ? 1.47 : 1.535, Math.min(1, -f * 1.3)) + (side > .9 ? -.012 : 0); };
  const PROFILE = [[1.47, .062, .075, -.02], [1.52, .066, .078, -.004], [1.555, .072, .087, .004], [1.6, .077, .094, .002], [1.64, .079, .098, 0], [1.68, .074, .093, -.002], [1.71, .06, .076, -.004], [1.735, .036, .048, -.005], [1.746, .004, .006, -.005]];
  const thick = { crop: .006, side: .013, long: .016, curls: .02, tail: .011, cap: .006 }[cut], N = 24, M = 8, first = pos.length / 3;
  for (let i = 0; i <= M; i++) for (let j = 0; j <= N; j++) {
    const a = j / N * Math.PI * 2, h = mix(low(a) + (i ? 0 : Math.sin(j * 5.3) * .006), 1.746, (i / M) ** .8), k = Math.max(0, PROFILE.findIndex(p => p[0] >= h) - 1), [p, q] = [PROFILE[k], PROFILE[Math.min(k + 1, 8)]], t = Math.min(1, Math.max(0, (h - p[0]) / (q[0] - p[0] || 1)));
    const lump = cut === 'curls' ? Math.sin(a * 9 + i * 2.1) * Math.cos(i * 2.4 + a * 3) * .011 : Math.sin(a * 13 + i * .7) * .0028, grow = i ? thick + lump + (cut === 'side' && Math.sin(a) > 0 && h > 1.68 ? .012 : 0) : .001;
    put([Math.cos(a) * (mix(p[1], q[1], t) + grow), h + (i === M ? thick : grow * .6), Math.sin(a) * (mix(p[2], q[2], t) + grow) + mix(p[3], q[3], t)], .5 + .01, .01, i ? .85 + .15 * Math.sin(a * 7 + i) : .6, [HEAD]);
    if (i && j) { const at = first + i * (N + 1) + j; index.push(at - N - 2, at - 1, at - N - 1, at - N - 1, at - 1, at); }
    if (j === N) seams.push([first + i * (N + 1), first + i * (N + 1) + N]);
  }
  const DARK = [.505, .005, .515, .015], TRIM = [.745, .005, .755, .015];
  if (cut === 'tail') tube([[[0, 1.66, -.095], .018, .018, [HEAD]], [[0, 1.645, -.135], .03, .028, [HEAD]], [[0, 1.55, -.155], .032, .026, [HEAD, CHEST, .15]], [[0, 1.45, -.14], .022, .018, [HEAD, CHEST, .4]], [[0, 1.4, -.128], .004, .004, [HEAD, CHEST, .5]]], DARK, { sides: 8 });
  if (cut === 'cap') {
    tube([y(1.635, .09, .11, [HEAD], .7), y(1.69, .09, .109, [HEAD]), y(1.728, .07, .086, [HEAD]), y(1.752, .04, .05, [HEAD]), y(1.758, .004, .005, [HEAD])], TRIM, { sides: 18 });
    tube([[[0, 1.662, .085], .07, .006, [HEAD]], [[0, 1.66, .13], .066, .005, [HEAD]], [[0, 1.65, .165], .04, .004, [HEAD]]], TRIM, { sides: 12, up: [0, 1, 0], cap: [false, true] });
  }
  for (const s of [1, -1]) {
    const L = s > 0, ua = L ? UAL : UAR, fa = L ? FAL : FAR, th = L ? THL : THR, sh = L ? SHL : SHR, ft = L ? FTL : FTR, d = [HANG[0] * s, HANG[1], 0], from = [SHOULDER[0] * s, SHOULDER[1], 0], at = k => along(from, d, k);
    const cap = (x, h) => [x * s, h, 0], up = [0, 0, 1];
    if (!look.bare) tube([[cap(.07, 1.405), .045, .06, [CHEST]], [cap(.115, 1.405), .056, .074, [CHEST]], [cap(.155, 1.395), .062, .076, [CHEST, ua, .25]], [cap(.19, 1.37), .066, .074, [CHEST, ua, .6]], [at(.075), .066, .07, [ua]], [at(.12), .062, .066, [ua]], [at(.19), .065, .069, [ua], .85], [at(.195), .052, .055, [ua], .5]], [0, .5, .2, .7], { sides: 12, up, wave: fold(3, .02) });
    tube([...(look.bare ? [[cap(.09, 1.405), .03, .045, [CHEST]], [cap(.13, 1.4), .044, .058, [CHEST]], [cap(.165, 1.39), .052, .06, [CHEST, ua, .3]], [cap(.192, 1.365), .054, .058, [CHEST, ua, .65]]] : [[at(.05), .04, .042, [ua]]]), [at(.1), .047, .05, [ua]], [at(.18), .044, .046, [ua], .95], [at(.25), .036, .039, [ua, fa, .25]], [at(ARM), .035, .038, [ua, fa, .5]], [at(.32), .038, .04, [ua, fa, .85]], [at(.38), .036, .036, [fa]], [at(.46), .027, .027, [fa]], [at(.525), .022, .025, [fa]]], SKIN, { sides: 10 });
    tube([[at(.515), .021, .026, [fa]], [at(.55), .022, .038, [fa]], [at(.585), .021, .04, [fa]], [at(.62), .017, .034, [fa], .9], [at(.645), .008, .02, [fa], .8]], SKIN, { sides: 8, cap: [false, true] });
    tube([[along(at(.54), [0, 0, 1], .03), .012, .012, [fa]], [along(at(.565), [0, 0, 1], .05), .011, .011, [fa]], [along(at(.59), [0, 0, 1], .055), .005, .005, [fa]]], SKIN, { sides: 6, cap: [false, true] });
    const x = h => mix(HIP[0], .1, (HIP[1] - h) / LEG) * s, leg = (h, rx, rz, b, k, z = 0) => [[x(h), h, z], rx, rz, b, k];
    tube([leg(.98, .05, .08, [HIPS]), leg(.92, .078, .1, [HIPS], .8), leg(.86, .086, .102, [HIPS, th, .4], .75), leg(.78, .089, .1, [th], .95), leg(.68, .087, .094, [th]), leg(.575, .09, .096, [th], .9), leg(.57, .07, .076, [th], .45)], CLOTH, { sides: 14, wave: fold(4, .025) });
    tube([leg(.62, .062, .068, [th], .7), leg(.55, .054, .06, [th, sh, .2]), leg(.5, .05, .056, [th, sh, .5], 1, .006), leg(.45, .047, .053, [th, sh, .85]), leg(.38, .049, .056, [sh], 1, -.012), leg(.3, .044, .05, [sh], 1, -.014), leg(.18, .032, .036, [sh], 1, -.006), leg(.1, .029, .034, [sh, ft, .4], .9)], SKIN, { sides: 12 });
    tube([leg(.16, .036, .041, [sh], .9), leg(.115, .036, .042, [sh, ft, .5], .95), leg(.08, .04, .05, [ft], .9)], [.745, .02, .765, .04], { sides: 12 });
    const foot = (z, h, rx, ry, k) => [[x(ANKLE), h, z], rx, ry, [ft], k];
    tube([foot(-.075, .05, .02, .03, .8), foot(-.06, .052, .037, .046), foot(-.01, .056, .042, .053), foot(.05, .046, .045, .043), foot(.11, .038, .047, .035), foot(.155, .032, .04, .028), foot(.178, .028, .018, .016, .85)], SHOE, { sides: 12, up: [0, 1, 0], cap: [true, true] });
  }
  const g = new T.PlaneGeometry(), Attr = g.attributes.position.constructor; g.setIndex(index);
  g.setAttribute('position', new Attr(new Float32Array(pos), 3)); g.setAttribute('uv', new Attr(new Float32Array(uv), 2)); g.setAttribute('color', new Attr(new Float32Array(shade), 3)); g.deleteAttribute('normal'); g.computeVertexNormals();
  const n = g.attributes.normal.array; for (const [a, b] of seams) { const m = norm([0, 1, 2].map(i => n[a * 3 + i] + n[b * 3 + i])); for (const i of [0, 1, 2]) n[a * 3 + i] = n[b * 3 + i] = m[i]; }
  return { g, rest: new Float32Array(pos), flat: new Float32Array(n), bones: new Uint8Array(bones), weights: new Float32Array(weights) };
}

/* ---------- clothes, skin and face, painted on one sheet ---------- */
const tone = (hex, k) => { const n = parseInt(hex.slice(1), 16), f = c => Math.round(Math.max(0, Math.min(255, k < 0 ? c * (1 + k) : c + (255 - c) * k))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
function paint(look, { number = '', name = '', kind = 0 } = {}) {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), box = ([u0, v0, u1, v1], col) => { x.fillStyle = col; x.fillRect(u0 * S - 4, (1 - v1) * S - 4, (u1 - u0) * S + 8, (v1 - v0) * S + 8); };
  let seed = kind * 97 + 11; const roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  box(SHIRT, look.top); x.save(); x.beginPath(); x.rect(0, 0, S, S / 2); x.clip();
  if (look.print) for (let i = 0; i < 90; i++) { x.save(); x.translate(roll() * S, roll() * S / 2); x.rotate(roll() * 6); x.fillStyle = [look.trim, tone(look.trim, .35), '#b5563c'][i % 3]; x.beginPath(); x.ellipse(0, 0, 13, 5, 0, 0, 7); x.fill(); x.restore(); }
  for (let i = 0; i < 26; i++) { const at = roll() * S, w = 10 + roll() * 26, g = x.createLinearGradient(at, 0, at + w, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.5, i % 2 ? 'rgba(0,0,0,.13)' : 'rgba(255,255,255,.11)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.save(); x.transform(1, 0, (roll() - .5) * .5, 1, 0, 0); x.fillRect(at, roll() * 120, w, 60 + roll() * 150); x.restore(); }
  x.fillStyle = look.trim; x.globalAlpha = .9; x.fillRect(0, 0, S, 11); if (look.number) x.fillRect(0, S / 2 - 16, S, 8); x.globalAlpha = 1;
  /* the back: a number, and the name while it is short enough to read */
  x.textAlign = 'center'; x.fillStyle = look.trim; x.save(); x.translate(S * .75, 0); x.scale(-1, 1);
  x.font = '800 96px Saira, "Arial Narrow", sans-serif'; if (number !== '') x.fillText(String(number), 0, 166); let size = 31; x.font = `700 ${size}px Saira, "Noto Sans Telugu", sans-serif`; const wide = x.measureText(name).width; if (wide > 136) x.font = `700 ${Math.max(13, size * 136 / wide)}px Saira, "Noto Sans Telugu", sans-serif`; x.fillText(name, 0, 72); x.restore(); x.restore();
  box(CLOTH, look.legs); if (look.stripe) { x.fillStyle = look.stripe; for (const u of [.52, .73, .623]) x.fillRect(u * S - 5, S * .52, 9, S * .46); }
  for (let i = 0; i < 10; i++) { x.fillStyle = i % 2 ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.07)'; x.fillRect(S * .51 + roll() * S * .22, S * .52, 3 + roll() * 7, S * .46); }
  box(SKIN, look.skin); box(FACE, look.skin); box(SHOE, look.shoes); box([.745, .02, .765, .04], '#e9e4d6'); box([.505, .005, .515, .015], look.hair); box([.745, .005, .755, .012], look.trim);
  x.fillStyle = '#d9d2c2'; x.fillRect(S * .77, S * .955, S * .21, 9); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(S * .77, S * .955 - 3, S * .21, 3);
  /* the face looks out of the sheet at a quarter of the way round */
  const fx = S * .125, dark = tone(look.skin, -.45), light = tone(look.skin, .16);
  const soft = (px, py, rx, ry, col) => { x.save(); x.translate(px, py); x.scale(rx, ry); const g = x.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(-1, -1, 2, 2); x.restore(); };
  /* rows of the head are evenly spread over the sheet, not by height */
  const ROW = [1.484, 1.496, 1.52, 1.555, 1.595, 1.635, 1.675, 1.708, 1.728, 1.733], at = h => { let i = ROW.findIndex(r => r >= h); i = Math.max(1, i); return S * (1 - .5 * ((i - 1 + (h - ROW[i - 1]) / (ROW[i] - ROW[i - 1])) / 9)); }; 
  soft(fx, at(1.57), 60, 60, light.replace('rgb', 'rgba').replace(')', ',.55)')); for (const s of [1, -1]) soft(fx + s * 17, at(1.612), 15, 12, 'rgba(30,10,0,.35)');
  for (const s of [1, -1]) {
    const ex = fx + s * 16, ey = at(1.608); x.fillStyle = '#efe9df'; x.beginPath(); x.ellipse(ex, ey, 7.5, 4.4, 0, 0, 7); x.fill(); x.fillStyle = '#1b0f08'; x.beginPath(); x.arc(ex, ey, 4, 0, 7); x.fill(); x.fillStyle = '#fff'; x.fillRect(ex + 1, ey - 2, 1.6, 1.6);
    x.strokeStyle = '#120a06'; x.lineWidth = 2; x.beginPath(); x.ellipse(ex, ey, 8, 5, 0, Math.PI * 1.08, Math.PI * 1.92); x.stroke(); x.strokeStyle = look.hair; x.lineWidth = look.cut === 'tail' ? 3 : 4.6; x.beginPath(); x.moveTo(ex - 10, at(1.628) + (s < 0 ? 0 : 2)); x.quadraticCurveTo(ex, at(1.633) - 3, ex + 10, at(1.628) + (s < 0 ? 2 : 0)); x.stroke();
  }
  x.fillStyle = 'rgba(120,45,35,.75)'; x.beginPath(); x.ellipse(fx, at(1.541), 13, 5, 0, 0, Math.PI); x.fill(); x.fillStyle = '#f2ece0'; x.fillRect(fx - 9, at(1.541) - 1, 18, 3); x.strokeStyle = dark; x.lineWidth = 2; x.beginPath(); x.moveTo(fx - 14, at(1.543)); x.quadraticCurveTo(fx, at(1.54) + 2, fx + 14, at(1.543)); x.stroke();
  if (look.cut === 'long') { x.fillStyle = look.hair; x.globalAlpha = .8; x.fillRect(fx - 15, at(1.552), 30, 6); x.globalAlpha = 1; }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}

/* ---------- poses: a list of numbers that can be mixed ---------- */
const PARTS = { hip: 3, lean: 3, chest: 3, head: 3, hl: 3, hr: 3, el: 3, er: 3, fl: 3, fr: 3, foot: 4, knee: 2, grip: 3, dir: 3, face: 3, hold: 1 }, AT = {}; let SIZE = 0; for (const k in PARTS) { AT[k] = SIZE; SIZE += PARTS[k]; }
const REST = { hip: [0, .93, 0], lean: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0], hl: [.27, .86, .06], hr: [-.27, .86, .06], el: [.35, 0, -1], er: [-.35, 0, -1], fl: [.12, ANKLE, 0], fr: [-.12, ANKLE, 0], foot: [0, 0, .15, -.15], knee: [.12, -.12], grip: [0, .8, .3], dir: [0, -1, 0], face: [1, 0, 0], hold: [0] };
const pose = (o, base = REST) => { const p = new Float32Array(SIZE); for (const k in PARTS) p.set(o[k] ?? (base instanceof Float32Array ? base.subarray(AT[k], AT[k] + PARTS[k]) : base[k]), AT[k]); return p; };
export const blend = (a, b, k, out = new Float32Array(SIZE)) => { for (let i = 0; i < SIZE; i++) out[i] = a[i] + (b[i] - a[i]) * k; out[AT.hold] = k < .5 ? a[AT.hold] : b[AT.hold]; return out; };
/** The same pose for a left-hander. */
export const mirror = p => {
  const q = p.slice(), flip = (k, i = 0) => { q[AT[k] + i] = -p[AT[k] + i]; }, swap = (a, b) => { for (let i = 0; i < 3; i++) { q[AT[a] + i] = p[AT[b] + i] * (i ? 1 : -1); q[AT[b] + i] = p[AT[a] + i] * (i ? 1 : -1); } };
  for (const k of ['hip', 'grip', 'dir', 'face']) flip(k); for (const k of ['lean', 'chest', 'head']) { flip(k, 1); flip(k, 2); } swap('hl', 'hr'); swap('el', 'er'); swap('fl', 'fr');
  const f = AT.foot, k = AT.knee; q[f] = p[f + 1]; q[f + 1] = p[f]; q[f + 2] = -p[f + 3]; q[f + 3] = -p[f + 2]; q[k] = -p[k + 1]; q[k + 1] = -p[k]; q[AT.hold] = -p[AT.hold]; return q;
};
const ease = k => k * k * (3 - 2 * k), out = [0, 1, 2, 3].map(() => new Float32Array(SIZE)); let spare = 0; const next = () => out[spare = (spare + 1) & 3];
/** keys: [[time, pose], ...] */
export const play = (keys, t) => { let i = keys.findIndex(k => k[0] > t); if (i < 0) return keys.at(-1)[1]; if (!i) return keys[0][1]; const [a, p] = keys[i - 1], [b, q] = keys[i]; return blend(p, q, ease((t - a) / (b - a)), next()); };

export const STAND = pose({}), HIPSHOT = pose({ hip: [.02, .93, 0], lean: [0, .1, .05], hl: [.23, 1.0, .06], el: [1, 0, -.3], hr: [-.29, .88, .08], fl: [.15, ANKLE, .05], fr: [-.13, ANKLE, 0] });
export const READY = pose({ hip: [0, .74, -.12], lean: [.62, 0, 0], chest: [.12, 0, 0], head: [-.6, 0, 0], hl: [.17, .66, .32], hr: [-.17, .66, .32], el: [1, .1, -.4], er: [-1, .1, -.4], fl: [.27, ANKLE, 0], fr: [-.27, ANKLE, 0], foot: [0, 0, .4, -.4], knee: [.4, -.4] });
export const REACH = pose({ hip: [0, .88, 0], lean: [.05, 0, 0], head: [-.35, 0, 0], hl: [.07, 1.62, .36], hr: [-.07, 1.62, .36], el: [1, -.4, 0], er: [-1, -.4, 0], fl: [.16, ANKLE, .1], fr: [-.18, ANKLE, -.12] });
export const LOW = pose({ hip: [0, .55, -.1], lean: [.75, 0, 0], head: [-.4, 0, 0], hl: [.07, .4, .5], hr: [-.07, .4, .5], fl: [.24, ANKLE, .12], fr: [-.24, ANKLE + .05, -.2], foot: [0, .7, .3, -.3], knee: [.4, -.4] });
export const PICK = pose({ hip: [0, .56, -.05], lean: [1.05, .2, 0], head: [-.7, 0, 0], hl: [.24, .5, .25], hr: [-.08, .13, .5], fl: [.18, ANKLE, .28], fr: [-.22, ANKLE + .08, -.3], foot: [0, .9, .2, -.2] });
const COCK = pose({ hip: [0, .9, -.05], lean: [-.12, -.9, 0], chest: [0, -.3, 0], head: [0, 1.1, 0], hl: [.12, 1.5, .5], hr: [-.42, 1.62, -.34], er: [-1, -.2, -.6], fl: [.12, .3, .45], fr: [-.14, ANKLE, -.12] });
const HURL = pose({ hip: [0, .88, .18], lean: [.3, .35, 0], chest: [.1, .35, 0], head: [-.2, -.6, 0], hl: [.32, .95, -.12], hr: [-.12, 1.6, .66], fl: [.1, ANKLE, .5], fr: [-.12, .2, -.25], foot: [0, .9, 0, 0] });
const THROWN = pose({ hip: [0, .84, .22], lean: [.6, .5, 0], chest: [.15, .35, 0], head: [-.5, -.7, 0], hl: [.34, .95, -.25], hr: [.14, .8, .45], fl: [.1, ANKLE, .45], fr: [-.1, .35, -.1], foot: [0, .7, 0, 0] });
export const THROW = [[0, PICK], [.22, COCK], [.38, HURL], [.62, THROWN], [1.1, STAND]];
export const CHEER = pose({ hip: [0, .97, 0], lean: [-.08, 0, 0], head: [-.2, 0, 0], hl: [.36, 1.95, .08], hr: [-.36, 1.95, .08], el: [1, 0, -.3], er: [-1, 0, -.3], fl: [.13, .16, 0], fr: [-.13, .2, -.05], foot: [.5, .5, 0, 0] });
export const SORRY = pose({ hip: [0, .92, 0], lean: [.12, 0, 0], chest: [.12, 0, 0], head: [.45, 0, 0], hl: [.13, 1.6, .12], hr: [-.13, 1.6, .12], el: [1, .1, .3], er: [-1, .1, .3] });
export const POINT = pose({ lean: [0, .3, 0], hr: [-.2, 1.5, .62], hl: [.24, 1.0, .05], el: [1, 0, -.3], fl: [.14, ANKLE, .08] });
export const SIT = pose({ hip: [0, .5, -.04], lean: [.22, 0, 0], head: [-.1, 0, 0], hl: [.14, .62, .3], hr: [-.12, .64, .32], el: [1, -.2, -.3], er: [-1, -.2, -.3], fl: [.13, ANKLE, .4], fr: [-.13, ANKLE, .36], knee: [.1, -.1] });
export const CLAP = pose({ hl: [.035, .84, .34], hr: [-.035, .84, .34], el: [1, -.5, 0], er: [-1, -.5, 0], lean: [.12, 0, 0] }, SIT);
export const RAIL = pose({ hip: [0, .9, -.12], lean: [.3, 0, 0], chest: [.1, 0, 0], head: [-.2, 0, 0], hl: [.2, 1.04, .34], hr: [-.2, 1.04, .34], el: [1, -.1, -.3], er: [-1, -.1, -.3] });
export const WAVE = pose({ hr: [-.38, 1.75, .3] }, RAIL);

/* batting, for a right-hander: the bowler is on the figure's left */
export const GUARD = pose({ hip: [-.03, .8, -.08], lean: [.42, .25, 0], chest: [.12, .1, 0], head: [-.34, 1.05, 0], fl: [.2, ANKLE, .02], fr: [-.2, ANKLE, 0], foot: [0, 0, .55, -.05], knee: [.35, -.05], grip: [.02, .87, .27], dir: [-.42, -.9, .1], face: [.9, -.4, .2], hold: [1], el: [.6, .5, .4], er: [-.7, .1, -.3] });
const LIFT = pose({ hip: [-.07, .82, -.05], lean: [.3, .1, 0], chest: [.06, -.25, 0], head: [-.28, 1.3, 0], fl: [.26, ANKLE + .03, .04], fr: [-.2, ANKLE, 0], grip: [-.18, 1.14, .24], dir: [-.5, .84, -.05], face: [.7, .5, .4], el: [.7, .2, .7], er: [-.8, -.2, -.5] }, GUARD);
const DOWN = pose({ hip: [.1, .77, .03], lean: [.34, .3, 0], chest: [.1, .1, 0], head: [.05, 1.0, 0], fl: [.56, ANKLE, .2], fr: [-.2, ANKLE + .04, -.02], foot: [0, .5, 1.0, .1], knee: [.9, .2], grip: [.2, .93, .38], dir: [-.1, -.98, .14], face: [.98, -.1, .15], el: [.8, .5, .5], er: [-.4, -.4, -.8] }, GUARD);
const THROUGH = pose({ hip: [.16, .84, .06], lean: [.1, .7, 0], chest: [-.05, .4, 0], head: [-.05, .45, 0], fl: [.56, ANKLE, .2], fr: [-.16, ANKLE + .1, 0], foot: [0, 1, 1.1, .4], knee: [1, .5], grip: [.42, 1.42, .3], dir: [.42, .86, .2], face: [-.8, .5, .3], el: [.9, .4, .3], er: [.1, -.7, -.6] }, GUARD);
const BIG = pose({ hip: [.13, .88, .02], lean: [-.12, 1.0, 0], chest: [-.12, .6, 0], head: [-.25, .1, 0], fl: [.5, ANKLE, .16], fr: [-.16, ANKLE + .14, .02], foot: [0, 1.1, 1.2, .8], knee: [1.1, .8], grip: [.34, 1.56, .02], dir: [-.05, -.1, -1], face: [0, 1, 0], el: [.8, .3, -.2], er: [.5, -.4, .7] }, GUARD);
const MISS = pose({ hip: [.08, .82, .02], lean: [.25, .6, 0], head: [0, -.2, 0], grip: [.3, 1.15, .3], dir: [.6, .5, .5], face: [-.5, .8, .3], fl: [.42, ANKLE, .14] }, GUARD);
export const BACKLIFT = [[0, GUARD], [1, LIFT]];
/** From the start of the swing: contact at .16 seconds. */
export const DRIVE = [[0, LIFT], [.16, DOWN], [.34, THROUGH], [1.1, THROUGH], [1.7, GUARD]], LOFT = [[0, LIFT], [.16, DOWN], [.4, BIG], [1.3, BIG], [1.9, GUARD]], AIR = [[0, LIFT], [.16, DOWN], [.36, MISS], [.9, MISS], [1.5, GUARD]];

/* bowling, right arm */
const GATHER = pose({ hip: [0, 1.0, 0], lean: [0, -.5, 0], head: [0, .5, 0], hl: [.1, 1.42, .24], hr: [-.02, 1.26, .24], fl: [.1, .38, .2], fr: [-.1, .3, -.1], foot: [.3, .6, 0, 0] });
const LOAD = pose({ hip: [0, .9, -.05], lean: [-.2, -.95, 0], chest: [0, -.2, 0], head: [.1, 1.1, 0], hl: [.18, 1.88, .3], hr: [-.2, .84, -.36], fl: [.1, .42, .5], fr: [-.06, ANKLE, -.1], foot: [-.2, 0, 0, -1] });
const LET = pose({ hip: [.02, .83, .26], lean: [.2, -.05, .16], chest: [.1, .15, .1], head: [-.2, 0, -.1], hl: [.28, 1.05, .15], hr: [-.14, 1.98, .5], er: [-1, 0, .1], fl: [.06, ANKLE, .5], fr: [-.1, .2, -.3], foot: [0, .9, 0, -.4] });
const OVER = pose({ hip: [.02, .8, .26], lean: [.8, .45, 0], chest: [.2, .3, 0], head: [-.8, -.6, 0], hl: [.34, .95, -.3], hr: [.2, .5, .5], fl: [.08, ANKLE, .3], fr: [-.12, .45, .05], foot: [0, .7, 0, 0] });
export const BOWL = [[1.22, GATHER], [1.36, GATHER], [1.5, LOAD], [1.62, LET], [1.84, OVER], [2.4, READY]];
const RUN = pose({}); 
/** Running: phase goes round once for two steps. bat: whether one hand carries it. */
export function stride(phase, fast = 1, bat = false) {
  const p = next(); p.set(RUN); const set = (k, ...x) => p.set(x, AT[k]);
  const leg = q => { q -= Math.floor(q); if (q < .38) { const k = q / .38; return [mix(.34, -.36, k) * fast, ANKLE + Math.max(0, k - .7) * .2, k * .7 - .1]; } const k = (q - .38) / .62; return [mix(-.36, .34, ease(k)) * fast, ANKLE + Math.sin(k * Math.PI) ** .9 * .38 * fast + .06 * (1 - k), mix(1.3, -.2, k)]; };
  const [lz, ly, lp] = leg(phase), [rz, ry, rp] = leg(phase + .5), s = Math.sin(phase * Math.PI * 2 + .6), bob = Math.abs(Math.cos(phase * Math.PI * 2)) * .05;
  set('hip', 0, .87 + bob, 0); set('lean', .24 * fast, s * .16, 0); set('chest', .04, -s * .4, 0); set('head', -.2 * fast, s * .2, 0); set('fl', .08, ly, lz); set('fr', -.08, ry, rz); set('foot', lp, rp, 0, 0); set('knee', 0, 0);
  set('hl', .24, 1.06 - s * .14, -s * .34 + .12); set('hr', -.24, 1.06 + s * .14, s * .34 + .12);
  if (bat) { set('hold', 2); set('grip', -.26, 1.02, .24); set('dir', .1, -.45, .88); set('face', 1, 0, 0); }
  return p;
}

/* ---------- a figure ---------- */
const M = Array.from({ length: 13 }, () => new Float64Array(12)), restOf = [];
/** A frame from its origin, the way along the bone and the way it bends. */
const frame = (o, y, z) => { y = norm(y); z = norm(along(z, y, -dot(z, y))); return [cross(y, z), y, z, o]; };
{
  const straight = o => [[1, 0, 0], [0, 1, 0], [0, 0, 1], o], d = s => [HANG[0] * s, HANG[1], 0], F = [0, 0, 1];
  restOf[HIPS] = straight([0, .95, 0]); restOf[CHEST] = straight([0, 1.12, 0]); restOf[HEAD] = straight([0, 1.49, 0]);
  for (const [s, ua, fa, th, sh, ft] of [[1, UAL, FAL, THL, SHL, FTL], [-1, UAR, FAR, THR, SHR, FTR]]) {
    const a = [SHOULDER[0] * s, SHOULDER[1], 0], h = [HIP[0] * s, HIP[1], 0], down = norm([.01 * s, -LEG, 0]);
    restOf[ua] = frame(a, d(s), F); restOf[fa] = frame(along(a, d(s), ARM), d(s), F); restOf[th] = frame(h, down, F); restOf[sh] = frame(along(h, down, LEG), down, F); restOf[ft] = straight([.1 * s, ANKLE, 0]);
  }
}
const write = (bone, f) => { const r = restOf[bone], m = M[bone]; for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) m[i * 4 + j] = f[0][i] * r[0][j] + f[1][i] * r[1][j] + f[2][i] * r[2][j]; m[i * 4 + 3] = f[3][i] - m[i * 4] * r[3][0] - m[i * 4 + 1] * r[3][1] - m[i * 4 + 2] * r[3][2]; } };
const turn = (x, y, z) => { const [a, b, c, d, e, f] = [Math.cos(x), Math.sin(x), Math.cos(y), Math.sin(y), Math.cos(z), Math.sin(z)]; return [[c * e + d * b * f, a * f, -d * e + c * b * f], [-c * f + d * b * e, a * e, d * f + c * b * e], [d * a, -b, c * a]]; };
const by = (A, B) => B.map(v => [0, 1, 2].map(i => A[0][i] * v[0] + A[1][i] * v[1] + A[2][i] * v[2])), move = (A, o, v) => o.map((x, i) => x + A[0][i] * v[0] + A[1][i] * v[1] + A[2][i] * v[2]);
/** Two bones from a to b: where the joint between them is, and where the end comes to if b is too far. */
function bend(a, b, l1, l2, pole) {
  const d = sub(b, a), far = Math.hypot(...d) || 1e-6, dir = d.map(x => x / far), n = Math.min(l1 + l2 - .004, Math.max(.12, far)), c = (l1 * l1 + n * n - l2 * l2) / (2 * l1 * n), side = norm(along(pole, dir, -dot(pole, dir)));
  return { mid: along(along(a, dir, l1 * c), side, l1 * Math.sqrt(Math.max(0, 1 - c * c))), end: along(a, dir, n), side };
}
const WOOD = new Map();
function batMesh() {
  if (WOOD.has('bat')) return WOOD.get('bat');
  const c = document.createElement('canvas'); c.width = 128; c.height = 512; const x = c.getContext('2d'); x.fillStyle = '#c99a5b'; x.fillRect(0, 0, 128, 512);
  for (let i = 0; i < 128; i += 2) { x.fillStyle = `rgba(${i % 6 ? '90,55,20' : '255,235,190'},${.05 + .1 * Math.abs(Math.sin(i * .37))})`; x.fillRect(i, 0, 1 + (i % 3), 512); }
  x.fillStyle = 'rgba(70,40,15,.35)'; for (let i = 0; i < 26; i++) { x.beginPath(); x.ellipse((i * 53) % 128, 250 + (i * 71) % 230, 3 + i % 6, 2 + i % 4, 0, 0, 7); x.fill(); } x.fillStyle = 'rgba(60,35,12,.5)'; x.fillRect(0, 488, 128, 24);
  for (const y of [120, 150, 330, 352]) { x.fillStyle = '#b3281e'; x.fillRect(0, y, 128, 15); x.fillStyle = 'rgba(255,255,255,.25)'; x.fillRect(0, y + 2, 128, 2); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; const wood = new T.MeshStandardMaterial({ map: t, roughness: .75 }), tape = new T.MeshStandardMaterial({ color: '#2a2320', roughness: .95 });
  const blade = new T.BoxGeometry(.112, .56, .05, 4, 6, 2), p = blade.attributes.position; for (let i = 0; i < p.count; i++) { const h = p.getY(i) / .56 + .5, mid = 1 - Math.abs(p.getX(i)) / .056; if (p.getZ(i) < 0) p.setZ(i, -.012 - .032 * mid * Math.min(1, (1 - h) * 1.6 + .25)); else p.setZ(i, .012 + .003 * mid); if (h > .99) p.setX(i, p.getX(i) * .72); if (h < .01) p.setY(i, p.getY(i) + .018 * (1 - mid)); } blade.computeVertexNormals(); blade.translate(0, -.61, 0);
  return WOOD.set('bat', [new T.Mesh(blade, wood), new T.Mesh(new T.CylinderGeometry(.0165, .0185, .34, 10).translate(0, -.17, 0), tape)]).get('bat');
}
/** look: one of LOOKS. bat: whether this one carries a bat. */
export function figure(look, { number = '', name = '', kind = 0, bat = false, tall = 1 } = {}) {
  const { g, rest, flat, bones, weights } = body(look), map = paint(look, { number, name, kind }), mesh = new T.Mesh(g, new T.MeshStandardMaterial({ map, vertexColors: true, roughness: .95, side: T.DoubleSide })), group = new T.Group();
  mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; group.add(mesh); group.scale.setScalar(tall);
  let stick; if (bat) { stick = new T.Group(); for (const m of batMesh()) { const x = new T.Mesh(m.geometry, m.material); x.castShadow = true; stick.add(x); } group.add(stick); }
  const P = g.attributes.position, N = g.attributes.normal, f = { g: group, mesh, hands: [[0, 0, 0], [0, 0, 0]], pose: null, basis: new T.Matrix4() };
  f.set = p => {
    f.pose = p; const at = k => [p[AT[k]], p[AT[k] + 1], p[AT[k] + 2]], hold = p[AT.hold], hip = at('hip'), A = turn(...at('lean')), up = move(A, hip, [0, .17, 0]), C = by(A, turn(...at('chest'))), neck = move(C, up, [0, .37, 0]), D = by(C, turn(...at('head')));
    write(HIPS, [...A, hip]); write(CHEST, [...C, up]); write(HEAD, [...D, neck]);
    let hl = at('hl'), hr = at('hr'); const grip = at('grip'), dir = norm(at('dir'));
    if (hold) { const near = along(grip, dir, .05), far = along(grip, dir, .17); if (Math.abs(hold) === 1) [hl, hr] = hold > 0 ? [near, far] : [far, near]; else if (hold > 0) hr = near; else hl = near; }
    if (stick) { stick.visible = !!hold; const down = dir.map(x => -x), z = norm(along(at('face'), dir, -dot(at('face'), dir))), x = cross(down, z); f.basis.set(x[0], down[0], z[0], grip[0], x[1], down[1], z[1], grip[1], x[2], down[2], z[2], grip[2], 0, 0, 0, 1); stick.matrixAutoUpdate = false; stick.matrix.copy(f.basis); }
    [[1, hl, 'el', UAL, FAL, 'fl', THL, SHL, FTL, 0], [-1, hr, 'er', UAR, FAR, 'fr', THR, SHR, FTR, 1]].forEach(([s, h, e, ua, fa, ft, th, sh, fo, i]) => {
      const a = move(C, up, [SHOULDER[0] * s, SHOULDER[1] - 1.12, 0]), arm = bend(a, h, ARM, FORE + HAND, move(C, [0, 0, 0], at(e))), back = arm.side.map(x => -x); f.hands[i] = arm.end;
      write(ua, frame(a, sub(arm.mid, a), back)); write(fa, frame(arm.mid, sub(arm.end, arm.mid), back));
      const q = move(A, hip, [HIP[0] * s, HIP[1] - .95, 0]), ky = p[AT.knee + i], leg = bend(q, at(ft), LEG, LEG, [Math.sin(ky), 0, Math.cos(ky)]);
      write(th, frame(q, sub(leg.mid, q), leg.side)); write(sh, frame(leg.mid, sub(leg.end, leg.mid), leg.side)); write(fo, [...turn(p[AT.foot + i], p[AT.foot + 2 + i], 0), leg.end]);
    });
    const o = P.array, n = N.array;
    for (let i = 0, k = 0, w = 0; i < rest.length; i += 3, k += 2, w += 2) {
      const x = rest[i], y = rest[i + 1], z = rest[i + 2], a = flat[i], b = flat[i + 1], c = flat[i + 2], m = M[bones[k]], v = weights[w + 1], u = 1 - v;
      let px = m[0] * x + m[1] * y + m[2] * z + m[3], py = m[4] * x + m[5] * y + m[6] * z + m[7], pz = m[8] * x + m[9] * y + m[10] * z + m[11];
      if (v) { const q = M[bones[k + 1]]; px = px * u + (q[0] * x + q[1] * y + q[2] * z + q[3]) * v; py = py * u + (q[4] * x + q[5] * y + q[6] * z + q[7]) * v; pz = pz * u + (q[8] * x + q[9] * y + q[10] * z + q[11]) * v; }
      o[i] = px; o[i + 1] = py; o[i + 2] = pz; n[i] = m[0] * a + m[1] * b + m[2] * c; n[i + 1] = m[4] * a + m[5] * b + m[6] * c; n[i + 2] = m[8] * a + m[9] * b + m[10] * c;
    }
    P.needsUpdate = N.needsUpdate = true;
  };
  /** Where a hand is in the lane: 0 left, 1 right. */
  f.hand = i => { group.updateMatrixWorld(); return new T.Vector3(...f.hands[i]).applyMatrix4(group.matrixWorld); };
  f.free = () => { g.dispose(); map.dispose(); mesh.material.dispose(); };
  f.set(STAND); return f;
}
