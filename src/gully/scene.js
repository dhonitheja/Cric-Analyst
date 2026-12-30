/* The Hyderabad lane as you see it. Everything the ball can meet stands where lane.js says it is; the rest is the street around it.
   All of it is built and painted here, so nothing is fetched. Metres. */
import * as T from '../engine/vendor/three.js';
import { DRAIN, GAP, LANE, SOLIDS, WICKET } from './lane.js';

const { half: W, gate: GATE, back: BACK, gateTop, wallTop, roofTop, backTop, window: PANE } = LANE, LONG = GATE - BACK;
let seed = 7; const roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647, among = (a, b) => a + (b - a) * roll();
const sheet = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };

/* ---------- paint ---------- */
/** Old lime plaster: blotches, streaks under the edge, damp at the foot, and places where the coat below shows. */
function plaster(x, w, h, base, below, { damp = '60,45,30', peel = 20 } = {}) {
  x.fillStyle = base; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) { const r = among(20, 120), px = roll() * w, py = roll() * h, g = x.createRadialGradient(px, py, 0, px, py, r), c = i % 2 ? '255,250,235' : '70,45,25'; g.addColorStop(0, `rgba(${c},${among(.03, .1)})`); g.addColorStop(1, `rgba(${c},0)`); x.fillStyle = g; x.fillRect(px - r, py - r, r * 2, r * 2); }
  for (let i = 0; i < peel; i++) {
    let px = roll() * w, py = h * (roll() < .6 ? among(.55, 1) : among(0, .3)); const r = among(5, 26), n = 34, o1 = roll() * 6, pts = Array.from({ length: n }, (_, k) => { const a = k / n * Math.PI * 2, d = r * (.8 + .28 * Math.sin(a * 3 + o1) + .16 * Math.sin(a * 7 + o1 * 2) + among(-.09, .09)); return [px + Math.cos(a) * d * 1.6, py + Math.sin(a) * d]; });
    for (const [c, o] of [['rgba(0,0,0,.35)', 1.5], [below, 0]]) { x.fillStyle = c; x.beginPath(); pts.forEach(([a, b], k) => x[k ? 'lineTo' : 'moveTo'](a + o, b + o)); x.closePath(); x.fill(); }
  }
  for (let i = 0; i < 70; i++) { const px = roll() * w, l = among(.1, .6) * h, g = x.createLinearGradient(0, 0, 0, l); g.addColorStop(0, `rgba(45,32,22,${among(.08, .3)})`); g.addColorStop(1, 'rgba(45,32,22,0)'); x.fillStyle = g; x.fillRect(px, 0, among(2, 9), l); }
  const g = x.createLinearGradient(0, h, 0, h * .72); g.addColorStop(0, `rgba(${damp},.62)`); g.addColorStop(.35, `rgba(${damp},.25)`); g.addColorStop(1, `rgba(${damp},0)`); x.fillStyle = g; x.fillRect(0, h * .7, w, h * .3);
  x.strokeStyle = 'rgba(40,28,20,.4)'; for (let i = 0; i < 9; i++) { let px = roll() * w, py = roll() * h; x.lineWidth = among(.6, 1.6); x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 7; k++) x.lineTo(px += among(-14, 14), py += among(4, 20)); x.stroke(); }
}
const sign = (x, text, px, py, size, colour, { font = 'Saira, "Noto Sans Telugu", sans-serif', weight = 800, tilt = 0, max = 9999, align = 'center' } = {}) => { x.save(); x.translate(px, py); x.rotate(tilt); x.font = `${weight} ${size}px ${font}`; x.textAlign = align; x.fillStyle = colour; x.fillText(text, 0, 0, max); x.restore(); };

/* ---------- shapes ---------- */
/** Everything of one material becomes one mesh, so the street costs a handful of draws. */
class Yard {
  parts = {};
  put(mat, g, colour, shade = 1) {
    const n = g.attributes.position.count, c = new T.Color(colour), Attr = g.attributes.position.constructor, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r * shade; col[i * 3 + 1] = c.g * shade; col[i * 3 + 2] = c.b * shade; }
    g.setAttribute('color', new Attr(col, 3)); (this.parts[mat] ??= []).push(g); return g;
  }
  /** A box from corner to corner. */
  box(x, y, z, colour, mat = 'matt') { return this.put(mat, new T.BoxGeometry(x[1] - x[0], y[1] - y[0], z[1] - z[0]).translate((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2), colour); }
  /** A pipe through some points. radius: one number or one for each point. */
  pipe(points, radius, colour, sides = 6, mat = 'matt') {
    const pos = [], index = []; let side = null;
    points.forEach((p, i) => {
      const a = new T.Vector3(...points[Math.max(0, i - 1)]), b = new T.Vector3(...points[Math.min(points.length - 1, i + 1)]), t = b.sub(a).normalize();
      side ??= Math.abs(t.y) < .9 ? new T.Vector3(0, 1, 0) : new T.Vector3(1, 0, 0); const u = new T.Vector3().crossVectors(side, t).normalize(), v = new T.Vector3().crossVectors(t, u); side = v.clone();
      const r = Array.isArray(radius) ? radius[i] : radius; for (let j = 0; j <= sides; j++) { const k = j / sides * Math.PI * 2; pos.push(p[0] + (u.x * Math.cos(k) + v.x * Math.sin(k)) * r, p[1] + (u.y * Math.cos(k) + v.y * Math.sin(k)) * r, p[2] + (u.z * Math.cos(k) + v.z * Math.sin(k)) * r); }
      if (i) for (let j = 0; j < sides; j++) { const q = i * (sides + 1) + j, o = q - sides - 1; index.push(o, o + 1, q, q, o + 1, q + 1); }
    });
    const g = new T.PlaneGeometry(), Attr = g.attributes.position.constructor; g.setIndex(index); g.setAttribute('position', new Attr(new Float32Array(pos), 3)); g.setAttribute('uv', new Attr(new Float32Array(pos.length / 3 * 2).map((_, i) => pos[(i >> 1) * 3 + (i & 1)]), 2)); g.computeVertexNormals(); return this.put(mat, g, colour);
  }
  ball(x, y, z, r, colour, s = [1, 1, 1], mat = 'matt', seg = 12) { return this.put(mat, new T.SphereGeometry(r, seg, Math.ceil(seg * .7)).scale(...s).translate(x, y, z), colour); }
  drum(x, y, z, r, h, colour, { top = r, mat = 'matt', seg = 14 } = {}) { return this.put(mat, new T.CylinderGeometry(top, r, h, seg).translate(x, y + h / 2, z), colour); }
  /** A wheel that rolls along z. */
  wheel(x, y, z, r, thick, colour, mat = 'matt', seg = 18) { const pts = Array.from({ length: 9 }, (_, i) => { const a = i / 8 * Math.PI * 2; return new T.Vector2(r - thick + Math.cos(a) * thick, Math.sin(a) * thick); }); return this.put(mat, new T.LatheGeometry(pts, seg).rotateZ(Math.PI / 2).translate(x, y, z), colour); }
  /** Moves everything that make() adds. */
  group(move, make) { const was = this.parts; this.parts = {}; make(); const now = this.parts; this.parts = was; for (const m in now) for (const g of now[m]) { move(g); (this.parts[m] ??= []).push(g); } }
  build(into, mats) { return Object.entries(this.parts).map(([m, list]) => { const g = list.length > 1 ? T.mergeGeometries(list) : list[0], x = new T.Mesh(g, mats[m]); x.castShadow = x.receiveShadow = true; into.add(x); return x; }); }
}

/** A window with bars, seen from the lane. face: 1 for the houses on the left of the picture, -1 for the wall on the right. */
function grille(y, face, x, z0, z1, y0, y1, frame, dark = '#1c2226', shutters = '') {
  const at = (a, b) => (face > 0 ? [x - b, x - a] : [x + a, x + b]);
  y.box(at(0, .02), [y0, y1], [z0, z1], dark); for (const [a, b] of [[z0 - .06, z0 + .04], [z1 - .04, z1 + .06]]) y.box(at(0, .07), [y0 - .06, y1 + .06], [a, b], frame);
  for (const h of [y0, y1]) y.box(at(0, .07), [h - .05, h + .05], [z0, z1], frame); y.box(at(0, .12), [y0 - .12, y0 - .05], [z0 - .12, z1 + .12], '#b7ab98');
  const n = Math.max(3, Math.round((z1 - z0) / .13)); for (let i = 1; i < n; i++) y.box(at(.035, .05), [y0, y1], [z0 + (z1 - z0) * i / n - .008, z0 + (z1 - z0) * i / n + .008], '#3d3a36'); y.box(at(.03, .055), [(y0 + y1) / 2 - .012, (y0 + y1) / 2 + .012], [z0, z1], '#3d3a36');
  if (shutters) for (const [a, b] of [[z0 - (z1 - z0) / 2, z0 - .06], [z1 + .06, z1 + (z1 - z0) / 2]]) { y.box(at(.01, .05), [y0, y1], [a, b], shutters); for (let h = y0 + .1; h < y1 - .05; h += .09) y.box(at(.05, .062), [h, h + .05], [a + .05, b - .05], shutters); }
  y.box(at(0, .42), [y1 + .16, y1 + .22], [z0 - .22, z1 + .22], '#c9bda8');
}

function scooter(y) {
  const { x, z } = SOLIDS.scooter, cx = (x[0] + x[1]) / 2 + .08, cz = (z[0] + z[1]) / 2, blue = '#7f9aa6', dark = '#1d1d1f', chrome = '#c9c9c4';
  y.group(g => g.rotateY(.06).translate(cx, 0, cz), () => {
    for (const w of [-.6, .62]) { y.wheel(0, .23, w, .23, .055, dark); y.drum(0, 0, 0, .1, .07, chrome, { mat: 'metal' }).translate(0, -.035, 0).rotateZ(Math.PI / 2).translate(0, .23, w); }
    for (const s of [1, -1]) y.ball(s * .15, .47, -.5, .28, blue, [.62, .82, 1.35], 'paint', 16); y.ball(0, .56, -.5, .24, blue, [.8, .75, 1.6], 'paint', 16); y.box([-.17, .17], [.25, .3], [-.3, .4], blue, 'paint'); y.box([-.13, .13], [.3, .315], [-.24, .36], dark);
    y.put('paint', new T.CylinderGeometry(.34, .3, .62, 16, 1, true, -.95, 1.9).scale(1, 1, .5).translate(0, .6, .3), blue); y.ball(0, .36, .63, .19, blue, [.62, .72, 1.25], 'paint', 14); y.pipe([[0, .3, .6], [0, .95, .44]], .04, blue, 8, 'paint');
    y.ball(0, .98, .44, .12, blue, [1.25, .8, 1], 'paint', 14); y.drum(0, 0, 0, .085, .05, '#f3efe0', { mat: 'metal' }).rotateX(Math.PI / 2).translate(0, .98, .53); y.pipe([[-.36, 1, .34], [-.2, 1.01, .43], [.2, 1.01, .43], [.36, 1, .34]], .016, chrome, 6, 'metal'); for (const s of [1, -1]) { y.pipe([[s * .27, 1.005, .39], [s * .37, 1, .335]], .024, dark, 8); y.pipe([[s * .22, 1.02, .43], [s * .3, 1.2, .42]], .006, chrome, 4, 'metal'); y.ball(s * .3, 1.23, .42, .055, chrome, [1, .8, .3], 'metal', 10); }
    y.ball(0, .8, -.27, .16, '#3a2a22', [1, .42, 1.2]); y.ball(0, .81, -.68, .16, '#3a2a22', [1, .42, 1.2]); y.box([-.1, .1], [.4, .5], [-.98, -.965], '#f2d11c'); y.ball(0, .6, -.93, .04, '#b3201c', [1.4, 1, .6]); y.wheel(0, .56, -.98, .19, .045, dark);
  });
}
function cycle(y) {
  const { x, z } = SOLIDS.cycle, cz = (z[0] + z[1]) / 2, dark = '#191a1c', frame = '#22402f', chrome = '#b9b9b3';
  y.group(g => g.rotateZ(-.16).translate((x[0] + x[1]) / 2 - .12, 0, cz), () => {
    for (const w of [-.55, .55]) { y.wheel(0, .34, w, .34, .02, dark, 'matt', 26); y.wheel(0, .34, w, .315, .009, chrome, 'metal', 26); y.drum(0, 0, 0, .025, .09, chrome, { mat: 'metal', seg: 8 }).translate(0, -.045, 0).rotateZ(Math.PI / 2).translate(0, .34, w); for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; y.pipe([[.012, .34, w], [0, .34 + Math.sin(a) * .31, w + Math.cos(a) * .31]], .0022, chrome, 3, 'metal'); } }
    const crank = [0, .3, -.05], seat = [0, .78, -.2], head = [0, .8, .36], fork = [0, .68, .4]; for (const p of [[crank, seat], [crank, fork], [seat, head], [[.02, .34, -.55], crank], [[.02, .34, -.55], [.01, .74, -.19]], [fork, [.02, .34, .55]], [head, fork]]) y.pipe(p, .016, frame, 7, 'paint');
    y.pipe([[-.27, .92, .22], [-.24, .95, .38], [0, .93, .42], [.24, .95, .38], [.27, .92, .22]], .011, chrome, 6, 'metal'); y.pipe([[0, .8, .36], [0, .94, .41]], .013, chrome, 6, 'metal'); y.ball(0, .84, -.22, .1, dark, [.75, .4, 1.35]); y.box([-.07, .07], [.7, .715], [-.72, -.3], chrome, 'metal'); y.drum(0, 0, 0, .085, .012, chrome, { mat: 'metal' }).rotateZ(Math.PI / 2).translate(.03, .3, -.05);
    y.pipe([[0, .1, -.94], [0, .42, -.92], [0, .66, -.72], [0, .7, -.5]], .02, dark, 5); y.box([-.012, .012], [.36, .4], [-.55, -.05], frame, 'paint'); y.put('matt', new T.CylinderGeometry(.13, .1, .2, 10, 1, true).translate(0, .82, .56), '#8c6a3c'); y.box([.02, .05], [.93, .95], [.3, .36], '#c33', 'paint');
  });
}

function leaf(x, r, colour) { x.fillStyle = colour; x.beginPath(); x.moveTo(0, -r); x.quadraticCurveTo(r * .55, -r * .1, 0, r); x.quadraticCurveTo(-r * .55, -r * .1, 0, -r); x.fill(); x.strokeStyle = 'rgba(255,255,220,.25)'; x.lineWidth = 1; x.beginPath(); x.moveTo(0, -r); x.lineTo(0, r); x.stroke(); }

/** quality: 'high' or 'low'. */
export function buildScene(quality) {
  seed = 7; const scene = new T.Scene(), y = new Yard(), high = quality === 'high', HAZE = '#f0d9b4'; scene.fog = new T.Fog(HAZE, 24, 165);
  const noise = sheet(256, 256, (x, w, h) => { x.fillStyle = '#808080'; x.fillRect(0, 0, w, h); for (let i = 0; i < 9000; i++) { const l = 90 + roll() * 80 | 0; x.fillStyle = `rgba(${l},${l},${l},.5)`; x.fillRect(roll() * w, roll() * h, 1 + roll() * 2, 1 + roll() * 2); } }); noise.wrapS = noise.wrapT = T.RepeatWrapping;
  const coat = (map, more) => new T.MeshStandardMaterial({ map, roughness: 1, ...(high && { bumpMap: noise, bumpScale: 1.2 }), ...more });
  const mats = { matt: new T.MeshStandardMaterial({ vertexColors: true, roughness: .95, side: T.DoubleSide }), paint: new T.MeshStandardMaterial({ vertexColors: true, roughness: .38, metalness: .15, side: T.DoubleSide }), metal: new T.MeshStandardMaterial({ vertexColors: true, roughness: .35, metalness: .6, side: T.DoubleSide }), far: new T.MeshBasicMaterial({ vertexColors: true }) };
  const plane = (w, h, mat, place, cast = false) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), mat); place(m); m.receiveShadow = true; m.castShadow = cast; scene.add(m); return m; };

  /* light: late afternoon, from behind the batter and over the low wall */
  scene.add(new T.HemisphereLight('#ffe9cd', '#a58466', high ? 1.75 : 1.95)); const sun = new T.DirectionalLight('#ffd08a', 4.1); sun.position.set(-8.5, 15, -13); sun.target.position.set(0, 0, 1.5); scene.add(sun, sun.target);
  if (high) { sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -13, right: 15, top: 13, bottom: -13, near: 1, far: 48 }); sun.shadow.normalBias = .035; sun.shadow.bias = -.0004; sun.shadow.radius = 2.5; }
  /* sky */
  const dome = new T.Mesh(new T.SphereGeometry(150, 24, 14), new T.MeshBasicMaterial({ side: T.BackSide, fog: false, depthWrite: false, map: sheet(512, 512, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h * .56); g.addColorStop(0, '#6fa9c9'); g.addColorStop(.45, '#a9cbd0'); g.addColorStop(.75, '#f3dcae'); g.addColorStop(1, '#f6cf95'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) { const px = roll() * w, py = h * among(.2, .47), r = among(20, 70), c = x.createRadialGradient(0, 0, 0, 0, 0, 1); c.addColorStop(0, `rgba(255,240,214,${among(.12, .4)})`); c.addColorStop(1, 'rgba(255,240,214,0)'); x.save(); x.translate(px, py); x.scale(r, r * .2); x.fillStyle = c; x.fillRect(-1, -1, 2, 2); x.restore(); }
  }) })); dome.renderOrder = -1; scene.add(dome);

  /* ---------- the road ---------- */
  const PX = 1024 / (W * 2), chalk = (x, f) => { x.save(); x.strokeStyle = x.fillStyle = 'rgba(246,242,230,.86)'; x.lineCap = 'round'; f(); x.restore(); };
  const road = sheet(1024, high ? 3072 : 1536, (x, w, h) => {
    x.scale(1, h / 3072); h = 3072; const gz = z => (GATE - z) / LONG * h, gx = u => (u + W) * PX; x.fillStyle = '#7d7973'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 26000; i++) { const l = roll(); x.fillStyle = l < .5 ? `rgba(40,34,30,${among(.1, .4)})` : `rgba(225,212,190,${among(.08, .35)})`; x.fillRect(roll() * w, roll() * h, among(1, 3.4), among(1, 3.4)); }
    for (let i = 0; i < 60; i++) { const px = roll() * w, py = roll() * h, r = among(50, 240), g = x.createRadialGradient(px, py, 0, px, py, r), c = i % 3 ? '176,160,138' : '46,42,40'; g.addColorStop(0, `rgba(${c},${among(.08, .26)})`); g.addColorStop(1, `rgba(${c},0)`); x.fillStyle = g; x.fillRect(px - r, py - r, 2 * r, 2 * r); }
    for (const [u, z, a, b] of [[1.6, 3, 150, 210], [-2, -9, 210, 120], [.4, 10, 260, 90]]) { x.fillStyle = 'rgba(48,45,44,.55)'; x.save(); x.translate(gx(u), gz(z)); x.rotate(.05); x.fillRect(-a / 2, -b / 2, a, b); x.strokeStyle = 'rgba(25,22,20,.5)'; x.lineWidth = 5; x.strokeRect(-a / 2, -b / 2, a, b); x.restore(); }
    for (let i = 0; i < 34; i++) { let px = roll() * w, py = roll() * h, a = roll() * 6.3; const turn = a; for (let k = 0; k < 30; k++) { x.strokeStyle = `rgba(38,32,28,${among(.2, .55)})`; x.lineWidth = among(.8, 2.4); x.beginPath(); x.moveTo(px, py); a = turn + among(-1.1, 1.1); x.lineTo(px += Math.cos(a) * among(4, 12), py += Math.sin(a) * among(4, 12)); x.stroke(); } }
    for (const [edge, dir] of [[0, 1], [w, -1]]) { const g = x.createLinearGradient(edge, 0, edge + dir * 130, 0); g.addColorStop(0, 'rgba(150,112,72,.95)'); g.addColorStop(.5, 'rgba(160,126,86,.45)'); g.addColorStop(1, 'rgba(160,126,86,0)'); x.fillStyle = g; x.fillRect(Math.min(edge, edge + dir * 130), 0, 130, h); }
    chalk(x, () => {
      const line = (pts, lw = 7) => { for (let n = 0; n < 3; n++) { x.globalAlpha = .5; x.lineWidth = lw * among(.5, 1); x.beginPath(); pts.forEach(([a, b], i) => x[i ? 'lineTo' : 'moveTo'](gx(a) + among(-2, 2), gz(b) + among(-2, 2))); x.stroke(); } };
      for (const s of [-1, 1]) { const at = z => s * z; line([[-1.15, at(WICKET - .9)], [1.15, at(WICKET - .9)]]); line([[-.95, at(WICKET + .5)], [-.95, at(WICKET - .9)]]); line([[.95, at(WICKET + .5)], [.95, at(WICKET - .9)]]); line([[-.95, at(WICKET + .02)], [.95, at(WICKET + .02)]], 5); }
      x.globalAlpha = .55; sign(x, 'NO CRYING', gx(-2.3), gz(-9.4), 58, 'rgba(246,242,230,.8)', { weight: 700, tilt: .06 }); for (let i = 0; i < 5; i++) { const px = gx(2) + (i % 2) * 74, py = gz(8.8) - i * 62; x.lineWidth = 4; x.strokeRect(px, py, 72, 60); }
    });
    for (let i = 0; i < 60; i++) { x.fillStyle = 'rgba(90,60,30,.25)'; x.fillRect(gx(among(-.4, .4)), gz(among(-6.4, -2)), among(3, 9), among(8, 26)); }
  });
  const ground = plane(W * 2, LONG, coat(road), m => { m.rotation.x = -Math.PI / 2; m.rotation.z = Math.PI; m.position.z = (GATE + BACK) / 2; }); ground.material.map.anisotropy = 16;
  plane(80, 90, new T.MeshStandardMaterial({ color: '#a08a6c', roughness: 1 }), m => { m.rotation.x = -Math.PI / 2; m.position.set(0, -.03, 20); });
  y.box([-W, -W + .34], [0, .025], [BACK, 9.2], '#7d746a'); for (let z = -11.6; z < 9; z += 1.1) y.box([-W + .05, -W + .29], [.025, .032], [z, z + .5], '#2b2826');

  /* ---------- the houses on the left of the picture ---------- */
  const wall = (z0, z1, top, base, below, extra, o) => { const w = z1 - z0; return plane(w, top, coat(sheet(1024, Math.round(1024 * top / w), (x, a, b) => { plaster(x, a, b, base, below, o); extra?.(x, a, b, z => (z - z0) / w * a, h => b - h / top * b); })), m => { m.rotation.y = -Math.PI / 2; m.position.set(W, top / 2, (z0 + z1) / 2); }, true); };
  const X = W; // the face of the houses
  wall(BACK, -1.2, roofTop, '#6fb3a6', '#c9b18a', (x, a, b, u, v) => { x.fillStyle = 'rgba(31,92,88,.85)'; x.fillRect(0, v(.95), a, b); x.fillStyle = 'rgba(240,232,210,.7)'; x.fillRect(0, v(.97), a, 5); sign(x, 'స్వాగతం', u(-9.2), v(2.05), 50, 'rgba(250,240,215,.85)'); sign(x, 'WELCOME', u(-9.2), v(1.72), 27, 'rgba(250,240,215,.7)'); });
  wall(-1.2, 6.2, roofTop, '#ead9b0', '#b98a5e', (x, a, b, u, v) => { x.fillStyle = 'rgba(168,74,52,.8)'; x.fillRect(0, v(.8), a, b); });
  wall(6.2, GATE, roofTop, '#d98d86', '#d8c39a', (x, a, b, u, v) => { x.fillStyle = '#f4ead2'; x.fillRect(u(8.2), v(3.32), u(12.6) - u(8.2), v(2.72) - v(3.32)); x.strokeStyle = '#a2261f'; x.lineWidth = 7; x.strokeRect(u(8.2), v(3.32), u(12.6) - u(8.2), v(2.72) - v(3.32)); sign(x, 'KIRANA & GENERAL', u(10.4), v(2.92), 50, '#a2261f', { max: u(12.4) - u(8.4) }); });
  for (const [z0, z1, c] of [[BACK, -1.2, '#4f8f85'], [-1.2, 6.2, '#cdb68a'], [6.2, GATE, '#b56f69']]) { y.box([X - .1, X + .25], [roofTop - .55, roofTop - .42], [z0, z1], c); y.box([X - .06, X + 4], [roofTop - .02, roofTop + .06], [z0, z1], c); y.box([X, X + 4], [0, roofTop], [z0 + .01, z0 + .06], c); y.box([X, X + 4], [0, roofTop], [z1 - .06, z1 - .01], c); }
  /* turquoise house: steps, grilled door, window, plants */
  const st = SOLIDS.steps; for (let i = 0; i < 4; i++) y.box([st.x[0] + i * .26, X], [i * .18, (i + 1) * .18], st.z, ['#b9ad9b', '#c3b7a4', '#b5a996', '#c0b4a1'][i]);
  y.box([X - .02, X + .01], [.72, 2.85], [-5.5, -4.3], '#3a2b20'); for (const z of [-5.56, -4.3]) y.box([X - .1, X], [.72, 2.92], [z, z + .07], '#7c4a2b'); y.box([X - .1, X], [2.85, 2.93], [-5.56, -4.23], '#7c4a2b'); for (let i = 1; i < 9; i++) y.box([X - .07, X - .05], [.72, 2.85], [-5.5 + i * 1.2 / 9 - .008, -5.5 + i * 1.2 / 9 + .008], '#8f9a93'); for (const h of [.95, 1.5, 2.1, 2.6]) y.box([X - .075, X - .045], [h - .012, h + .012], [-5.5, -4.3], '#8f9a93');
  y.box([X - .55, X], [3.05, 3.13], [-6.3, -3.5], '#d3c8b2'); grille(y, 1, X, -10.4, -9.2, 3.6, 5, '#7c4a2b', '#1d2529', '#2f6d67'); grille(y, 1, X, -5.6, -4.2, 3.7, 5.1, '#7c4a2b', '#1d2529', '#2f6d67'); grille(y, 1, X, -3.2, -2.1, 1.25, 2.35, '#7c4a2b');
  y.box([X - .02, X + .01], [.02, 2.1], [-8.2, -7.2], '#2c5f8a'); for (const h of [.2, 1.15]) y.box([X - .045, X - .02], [h, h + .8], [-8.05, -7.35], '#366f9f'); y.ball(X - .06, 1.05, -7.3, .025, '#d8c060', [1, 1, 1], 'metal', 8);
  const pots = [[3.55, -6.65, .8], [3.9, -6.9, 1.1], [3.8, -3.25, .9], [3.5, -3.05, .65], [3.95, 1.35, 1], [3.95, 4.3, 1.2], [3.8, 4.75, .7]]; for (const [px, pz, k] of pots) { y.drum(px, 0, pz, .11 * k, .24 * k, '#a9573a', { top: .15 * k }); y.drum(px, .22 * k, pz, .16 * k, .04, '#94492f'); }
  /* cream house: balcony with a jaali, door, laundry */
  const by = 3.15; y.box([X - 1, X], [by - .14, by], [-.6, 3.9], '#d8c8a2'); for (const z of [-.4, 1.65, 3.7]) y.pipe([[X - .9, by - .14, z], [X - .02, by - .75, z]], .05, '#c4b08a', 5); y.box([X - 1, X - .92], [by + .82, by + .9], [-.6, 3.9], '#b5533c'); y.box([X - 1, X - .92], [by, by + .08], [-.6, 3.9], '#d8c8a2');
  for (const s of [-.6, 3.82]) y.box([X - 1, X], [by + .82, by + .9], [s, s + .08], '#b5533c'); for (let i = 0; i <= 15; i++) y.box([X - .99, X - .93], [by, by + .85], [-.6 + i * .295, -.6 + i * .295 + .05], '#e8dcc0'); for (let i = 0; i < 15; i++) { const z = -.6 + i * .295 + .17; y.put('matt', new T.RingGeometry(.075, .115, 4).rotateY(Math.PI / 2).translate(X - .96, by + .45, z), '#e8dcc0'); }
  y.box([X - .02, X + .01], [by, by + 2.05], [.9, 1.9], '#40291c'); y.box([X - .06, X], [by, by + 2.1], [1.36, 1.42], '#5b7f8c'); y.box([X - .02, X + .01], [0, 2.1], [.05, 1.05], '#4b7a4c'); for (const h of [.2, 1.15]) y.box([X - .045, X - .02], [h, h + .8], [.18, .92], '#5b8f5b'); grille(y, 1, X, 2.3, 3.7, 1.2, 2.35, '#5b7f8c', '#1d2529'); y.box([X - .5, X], [2.45, 2.52], [-.15, 1.25], '#c9bda8');
  /* corner shop: shutter half down, jars on the counter, a string of packets */
  y.box([X - .02, X + .01], [.5, 2.6], [8.2, 12.4], '#30241c'); y.box([X - .3, X], [.02, .95], [8.2, 12.4], '#6d8f9e'); y.box([X - .36, X], [.95, 1], [8.15, 12.45], '#e6dcc4'); for (let h = 1.98; h < 2.62; h += .08) y.box([X - .09, X - .02], [h, h + .065], [8.2, 12.4], '#8b9aa0', 'metal'); for (let i = 0; i < 9; i++) { y.drum(X - .2, 1, 8.5 + i * .32, .075, .19, ['#e8b04a', '#d9593d', '#9ec3c9', '#e9d9a6'][i % 4], { mat: 'paint', seg: 10 }); y.drum(X - .2, 1.19, 8.5 + i * .32, .055, .035, '#a32a23', { seg: 10 }); }
  for (let i = 0; i < 12; i++) y.box([X - .13, X - .115], [1.62 - (i % 3) * .05, 1.95], [8.4 + i * .33, 8.58 + i * .33], ['#d8342c', '#f0c231', '#2f7f56', '#2b63a8'][i % 4], 'paint');
  y.box([X - .75, X], [3.55, 3.6], [7.9, 12.7], '#c9bda8'); grille(y, 1, X, 7.4, 8.6, 4, 5.2, '#efe6cf', '#1d2529', '#6f3d38'); grille(y, 1, X, 10.6, 11.8, 4, 5.2, '#efe6cf', '#1d2529', '#6f3d38');

  /* ---------- the neighbour's wall on the right ---------- */
  const [z0, z1] = PANE.z, [y0, y1] = PANE.y, D = -W;
  plane(LONG, wallTop, coat(sheet(high ? 2048 : 1024, high ? 512 : 256, (x, w, h) => {
    x.scale(w / 2048, h / 512); const u = z => (GATE - z) / LONG * 2048, v = q => 512 - q / wallTop * 512; plaster(x, 2048, 512, '#cf8369', '#dcb793', { peel: 80 }); x.fillStyle = 'rgba(120,58,44,.45)'; x.fillRect(0, v(.55), 2048, 512);
    for (let i = 0; i < 7; i++) { const px = u(among(-11, 13)), py = v(among(.5, 2.4)); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) if (roll() < .75) { x.fillStyle = ['#a2543c', '#8f4733', '#b0644a'][(r + c) % 3]; x.fillRect(px + c * 20 + (r % 2) * 10, py + r * 8, 18, 6.5); } }
    sign(x, 'STICK NO BILLS', u(-3.6), v(2.35), 40, 'rgba(250,238,214,.72)'); sign(x, 'ఇక్కడ పార్కింగ్ వద్దు', u(-3.6), v(1.85), 27, 'rgba(250,238,214,.6)'); for (const [z, c, t] of [[-8.6, '#efe0b8', 'KITE\nFESTIVAL'], [-7.7, '#9fc4c0', 'TUITIONS\nMATHS'], [7.4, '#efd48a', 'GULLY\nCUP 1998']]) { x.save(); x.translate(u(z), v(1.75)); x.rotate(among(-.05, .05)); x.fillStyle = c; x.fillRect(-32, -45, 64, 86); t.split('\n').forEach((l, i) => sign(x, l, 0, -16 + i * 22, 14, '#7a2a20', { max: 58 })); x.fillStyle = 'rgba(60,40,20,.2)'; x.fillRect(-32, 10, 64, 31); x.restore(); }
    chalk(x, () => { x.lineWidth = 3; for (const s of [0, 15, 30]) { x.beginPath(); x.moveTo(u(6.1) + s, v(.1)); x.lineTo(u(6.1) + s, v(.85)); x.stroke(); } });
  })), m => { m.rotation.y = Math.PI / 2; m.position.set(D, wallTop / 2, (GATE + BACK) / 2); }, true);
  y.box([D - .3, D + .08], [wallTop - .02, wallTop + .12], [BACK, GATE], '#b9836a'); y.box([D - 7, D], [wallTop - .05, wallTop], [BACK, GATE], '#a89078');
  for (let i = 0; i < 9; i++) { const z = 1 + i * .62; y.box([D - 1.5, D - 1.42], [wallTop, wallTop + .75], [z, z + .07], '#cbb89a'); } y.box([D - 1.52, D - 1.4], [wallTop + .72, wallTop + .82], [.9, 6.2], '#cbb89a'); y.box([D - 6, D - 3], [wallTop, wallTop + 2.6], [-3.5, 1], '#d8c49a'); y.box([D - 6.1, D - 2.8], [wallTop + 2.6, wallTop + 2.7], [-3.7, 1.2], '#b5533c');
  /* the window: three pairs of panes, a curtain behind, bars in front */
  const cw = 768, ch = Math.round(768 * (y1 - y0) / (z1 - z0)), broken = [];
  const glass = sheet(cw, ch, () => {}); const pane = () => {
    const x = glass.image.getContext('2d'); x.fillStyle = '#23303a'; x.fillRect(0, 0, cw, ch); for (let i = 0; i < 26; i++) { x.fillStyle = ['#d98a4a', '#e7a765', '#c9743a'][i % 3]; x.globalAlpha = .8; if (i % 9 < 7) x.fillRect(i * cw / 26, 0, cw / 26 - 2, ch); } x.globalAlpha = 1;
    const g = x.createLinearGradient(0, 0, cw, ch); g.addColorStop(0, 'rgba(255,236,196,.5)'); g.addColorStop(.35, 'rgba(120,160,175,.35)'); g.addColorStop(.6, 'rgba(250,225,180,.42)'); g.addColorStop(1, 'rgba(30,45,55,.5)'); x.fillStyle = g; x.fillRect(0, 0, cw, ch); x.fillStyle = 'rgba(255,255,255,.16)'; for (const s of [60, 330, 590]) { x.beginPath(); x.moveTo(s, 0); x.lineTo(s + 70, 0); x.lineTo(s - 40, ch); x.lineTo(s - 90, ch); x.fill(); }
    for (const [px, py] of broken) { x.save(); x.translate(px, py); const n = 15, pts = Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2, r = i % 2 ? 26 + (i * 37) % 17 : 62 + (i * 53) % 30; return [Math.cos(a) * r, Math.sin(a) * r]; }); x.fillStyle = '#0d1013'; x.beginPath(); pts.forEach(([a, b], i) => x[i ? 'lineTo' : 'moveTo'](a, b)); x.closePath(); x.fill(); x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 2; x.stroke(); pts.forEach(([a, b], i) => { x.beginPath(); x.moveTo(a, b); x.lineTo(a * (1.5 + (i % 3) * .4), b * (1.5 + (i % 4) * .3)); x.stroke(); }); x.restore(); }
    glass.needsUpdate = true;
  }; pane();
  plane(z1 - z0, y1 - y0, new T.MeshStandardMaterial({ map: glass, roughness: .25, metalness: .1 }), m => { m.rotation.y = Math.PI / 2; m.position.set(D + .015, (y0 + y1) / 2, (z0 + z1) / 2); });
  const FR = '#2f6f86'; for (const h of [y0 - .05, y1 - .05, (y0 + y1) / 2 + .25]) y.box([D, D + .08], [h, h + .1], [z0 - .1, z1 + .1], FR); for (let i = 0; i <= 6; i++) { const z = z0 + (z1 - z0) * i / 6; y.box([D, D + (i % 2 ? .05 : .085)], [y0, y1], [z - (i % 2 ? .025 : .05), z + (i % 2 ? .025 : .05)], FR); } for (let i = 1; i < 24; i++) { const z = z0 + (z1 - z0) * i / 24; y.box([D + .07, D + .082], [y0, y1], [z - .006, z + .006], '#4a4038'); } y.box([D, D + .2], [y0 - .14, y0 - .05], [z0 - .2, z1 + .2], '#cbb89a'); y.box([D, D + .5], [y1 + .14, y1 + .21], [z0 - .25, z1 + .25], '#b9836a');
  /* the tank on its stand, a door, a pipe, a meter box */
  const tk = SOLIDS.tank, tx = (tk.x[0] + tk.x[1]) / 2; y.box(tk.x, [1.45, 1.6], tk.z, '#a99c8a'); for (const z of [tk.z[0], tk.z[1] - .16]) for (const x of [tk.x[0] + .02, tk.x[1] - .18]) y.box([x, x + .16], [0, 1.45], [z, z + .16], '#b3a694'); y.box(tk.x, [0, .5], [tk.z[0] + .2, tk.z[1] - .2], '#9c5a42');
  for (const z of [tk.z[0] + .45, tk.z[1] - .45]) { const pts = [[0, 0], ...Array.from({ length: 15 }, (_, i) => [.42 + (i % 2) * .025, .02 + i * .098]), [.36, 1.5], [.2, 1.6], [.2, 1.72], [0, 1.74]].map(([a, b]) => new T.Vector2(a, b)); y.put('paint', new T.LatheGeometry(pts, 20).translate(tx, 1.6, z), '#1c1d1f'); } y.pipe([[tk.x[1] - .05, 1.7, tk.z[0] - .02], [tk.x[1] - .05, .1, tk.z[0] - .02]], .02, '#c9c4b8', 6);
  y.box([D - .01, D + .02], [.02, 2.15], [-6.6, -5.5], '#3b2a22'); y.box([D + .02, D + .05], [.05, 2.1], [-6.52, -6.08], '#2c5f8a'); y.box([D + .02, D + .05], [.05, 2.1], [-6.02, -5.58], '#2c5f8a'); for (const z of [-6.68, -5.5]) y.box([D, D + .09], [0, 2.25], [z, z + .08], '#cbb89a'); y.box([D, D + .5], [2.3, 2.37], [-6.9, -5.2], '#b9836a'); y.box([D, D + .3], [0, .12], [-6.7, -5.4], '#b9ad9b');
  y.pipe([[D + .06, 0, -1.1], [D + .06, wallTop, -1.1]], .045, '#8f8578', 8); y.box([D, D + .14], [1.35, 1.85], [-2.05, -1.65], '#6f7a78', 'paint'); y.pipe([[D + .05, 1.85, -1.85], [D + .05, 3.4, -1.85], [D - .2, 5.6, -2.2]], .012, '#1d1b1a', 4);

  /* ---------- the gate ---------- */
  const GW = W * 2, gate = new T.PlaneGeometry(GW, gateTop, 220, 1), gp = gate.attributes.position; for (let i = 0; i < gp.count; i++) gp.setZ(i, Math.sin(gp.getX(i) * 42) * .022); gate.computeVertexNormals();
  const gateMat = new T.MeshStandardMaterial({ roughness: .62, metalness: .25, side: T.DoubleSide, map: sheet(1024, 354, (x, w, h) => { x.fillStyle = '#2f9a94'; x.fillRect(0, 0, w, h); for (let i = 0; i < 260; i++) { const px = roll() * w, py = roll() < .6 ? h * among(.7, 1) : roll() * h, r = among(3, 26), g = x.createRadialGradient(px, py, 0, px, py, r), c = i % 3 ? '146,74,32' : '20,70,70'; g.addColorStop(0, `rgba(${c},${among(.25, .8)})`); g.addColorStop(1, `rgba(${c},0)`); x.fillStyle = g; x.fillRect(px - r, py - r, 2 * r, 2 * r); } for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(140,72,34,${among(.12, .45)})`; x.fillRect(roll() * w, among(0, .5) * h, among(1, 4), among(20, 170)); } x.fillStyle = 'rgba(15,50,50,.7)'; x.fillRect(w / 2 - 3, 0, 6, h); }) });
  const door = new T.Mesh(gate, gateMat); door.rotation.y = Math.PI; door.position.set(0, gateTop / 2, GATE + .03); door.castShadow = door.receiveShadow = true; scene.add(door);
  for (const h of [.25, 1.45, 2.72]) y.box([-W, W], [h, h + .09], [GATE - .05, GATE - .005], '#237a75', 'paint'); for (const x of [-W + .02, -.09, .03, W - .1]) y.box([x, x + .07], [.05, gateTop], [GATE - .05, GATE - .005], '#237a75', 'paint'); y.pipe([[-.35, 1.35, GATE - .08], [.35, 1.35, GATE - .08]], .02, '#77726a', 6, 'metal'); y.box([-.06, .06], [1.18, 1.34], [GATE - .11, GATE - .05], '#b58f3a', 'metal');
  for (const s of [-1, 1]) { y.box([s * W - .32, s * W + .32], [0, 3.3], [GATE - .02, GATE + .5], '#cdb591'); y.box([s * W - .4, s * W + .4], [3.3, 3.42], [GATE - .1, GATE + .58], '#b5533c'); y.ball(s * W, 3.58, GATE + .24, .17, '#cdb591'); }

  /* ---------- the back wall and the tea house behind it ---------- */
  plane(W * 2, backTop, coat(sheet(1024, 317, (x, w, h) => { plaster(x, w, h, '#6d9cb0', '#d8c39a', { peel: 24 }); sign(x, 'DOUBLE X BATS', w * .27, h * .46, 60, 'rgba(250,240,215,.75)', { max: 400 }); sign(x, 'for big hitters', w * .27, h * .62, 30, 'rgba(250,240,215,.65)', { weight: 600 }); })), m => { m.position.set(0, backTop / 2, BACK); }, true); y.box([-W, W], [backTop - .02, backTop + .1], [BACK - .3, BACK + .06], '#b9ad9b');
  const cafe = plane(9.6, 6.2, coat(sheet(1024, 660, (x, w, h) => {
    plaster(x, w, h, '#e3cf9c', '#b98a5e'); x.fillStyle = '#1d5a4a'; x.fillRect(60, 205, w - 120, 118); x.strokeStyle = '#f2c230'; x.lineWidth = 7; x.strokeRect(70, 215, w - 140, 98); sign(x, 'IRANI CHAI', w * .36, 292, 74, '#f7ecca', { max: 460 }); sign(x, 'ఇరానీ చాయ్', w * .74, 286, 50, '#f2c230', { max: 300 });
    for (const px of [150, 420, 690]) { x.fillStyle = '#4a2f1e'; x.fillRect(px, 40, 170, 130); x.fillStyle = '#26343a'; x.fillRect(px + 10, 50, 70, 110); x.fillRect(px + 90, 50, 70, 110); } x.fillStyle = '#2a1d15'; x.fillRect(90, 350, w - 180, 310); for (let i = 0; i < 7; i++) { x.fillStyle = 'rgba(255,205,120,.85)'; x.beginPath(); x.arc(170 + i * 115, 392, 13, 0, 7); x.fill(); const g = x.createRadialGradient(170 + i * 115, 392, 0, 170 + i * 115, 392, 90); g.addColorStop(0, 'rgba(255,190,100,.4)'); g.addColorStop(1, 'rgba(255,190,100,0)'); x.fillStyle = g; x.fillRect(80 + i * 115, 300, 180, 180); }
  })), m => { m.position.set(0, 3.1, BACK - 1.9); }); cafe.castShadow = false; y.box([-4.9, 4.9], [6.2, 6.35], [BACK - 2.6, BACK - 1.6], '#b5533c'); for (let i = 0; i < 18; i++) y.box([-4.7 + i * .52, -4.7 + i * .52 + .52], [2.78, 2.84], [BACK - 1.9, BACK - .7], i % 2 ? '#f2ead4' : '#c33b2c');

  /* ---------- poles, wires, washing, a kite that got away ---------- */
  const pole = (x, z, h) => { y.drum(x, 0, z, .11, h, '#8d8073', { top: .075 }); for (const [q, w] of [[h - .35, .8], [h - .85, .65]]) { y.box([x - .04, x + .04], [q, q + .08], [z - w, z + w], '#6b5a48'); for (const s of [-w + .08, -w / 2, w / 2, w - .08]) y.drum(x, q + .08, z + s, .035, .1, '#e8e2d2', { seg: 8 }); } y.box([x - .2, x + .16], [h - 2.1, h - 1.5], [z - .22, z + .22], '#77807c', 'paint'); };
  pole(-4.75, -2.2, 7.6); pole(-4.75, 8.4, 7.4); pole(4.75, 14.9, 7.4); const sag = (a, b, d, r = .009, c = '#1b1918') => y.pipe(Array.from({ length: 13 }, (_, i) => { const k = i / 12; return a.map((v, q) => v + (b[q] - v) * k - (q === 1 ? Math.sin(k * Math.PI) * d : 0)); }), r, c, 3);
  for (const o of [-.7, -.35, .35, .7]) { sag([-4.75, 7.4, -2.2 + o], [-4.75, 7.2, 8.4 + o], .35 + Math.abs(o) * .3); sag([-4.75, 7.4, -2.2 + o], [-4.9, 7.3, -17 + o], .5); sag([-4.75, 7.2, 8.4 + o], [4.75, 7.2, 14.9 + o * .4], .4 + o * .15); }
  for (const [z, q, e, d] of [[-2.6, 6.6, -5, .6], [-2, 6.7, 1.2, .45], [-1.7, 6.2, 3, .8], [8.1, 6.4, 6.9, .5], [8.7, 6.6, 9.9, .7], [8.4, 6, 4.8, .95]]) sag([-4.75, q, z], [X, 5.5, e], d, .008); for (let i = 0; i < 5; i++) { const pts = Array.from({ length: 16 }, (_, k) => [-4.72 + Math.cos(k * .9 + i) * among(.1, .3), 6 + Math.sin(k * 1.1) * .22, -2.2 + Math.sin(k * .8 + i) * .3]); y.pipe(pts, .008, '#1b1918', 3); }
  sag([X - .95, by + 1.75, -.5], [X - .95, by + 1.75, 3.8], .1, .006, '#d9d2c2'); for (const z of [-.5, 3.8]) y.pipe([[X - .95, by + .85, z], [X - .95, by + 1.8, z]], .018, '#8b8378', 5);
  const cloth = []; for (const [z, w, h, c, s] of [[.05, .55, .75, '#d8453a', 1], [.75, .5, .6, '#f0ead8', 0], [2.3, .62, .95, '#e7a92c', 2], [3.05, .5, .7, '#3f7fae', 0]]) {
    const g = new T.PlaneGeometry(w, h, 6, 7).translate(0, -h / 2, 0), m = new T.Mesh(g, new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 1, map: sheet(64, 96, (x) => { x.fillStyle = c; x.fillRect(0, 0, 64, 96); x.fillStyle = 'rgba(255,255,255,.35)'; if (s) for (let i = 0; i < 12; i++) x.fillRect(s > 1 ? 0 : i * 6, s > 1 ? i * 9 : 0, s > 1 ? 64 : 2, s > 1 ? 2 : 96); x.fillStyle = 'rgba(0,0,0,.12)'; for (let i = 0; i < 5; i++) x.fillRect(i * 13 + 4, 0, 4, 96); }) }));
    m.rotation.y = -Math.PI / 2; m.position.set(X - .95, by + 1.68, z); m.castShadow = true; m.rest = g.attributes.position.array.slice(); cloth.push(m); scene.add(m);
  }
  const kite = new T.Mesh(new T.PlaneGeometry(.5, .5).rotateZ(Math.PI / 4), new T.MeshStandardMaterial({ side: T.DoubleSide, map: sheet(64, 64, (x) => { x.fillStyle = '#d8342c'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#f0c231'; x.fillRect(0, 0, 32, 32); x.fillRect(32, 32, 32, 32); }) })); kite.position.set(-1.3, 6.15, 11.2); kite.rotation.set(.3, .5, .5); kite.castShadow = true; scene.add(kite); y.pipe([[-1.3, 5.8, 11.2], [-1.2, 5.4, 11.3], [-1.4, 5, 11.2], [-1.25, 4.6, 11.3]], .012, '#d8342c', 4);
  scooter(y); cycle(y);
  /* what the chalk rules can open: one leaf of the gate, and the slabs over the drain */
  const gapDoor = new T.Group(), ditch = new T.Group(); gapDoor.visible = ditch.visible = false; scene.add(gapDoor, ditch);
  { const add = (g, geometry, mat, at, ry = 0) => { const m = new T.Mesh(geometry, mat); m.position.set(...at); m.rotation.y = ry; g.add(m); return m; }, w = GAP.half * 2;
    add(gapDoor, new T.PlaneGeometry(w, GAP.top), new T.MeshBasicMaterial({ map: sheet(128, 220, (x, a, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#e9c58d'); g.addColorStop(.55, '#c98f5c'); g.addColorStop(.62, '#8f7358'); g.addColorStop(1, '#a88e70'); x.fillStyle = g; x.fillRect(0, 0, a, h); x.fillStyle = '#7d4a35'; x.fillRect(0, 40, 34, 100); x.fillStyle = '#5b6f5a'; x.fillRect(92, 60, 36, 80); }) }), [0, GAP.top / 2, GATE - .13], Math.PI);
    add(gapDoor, new T.BoxGeometry(.05, GAP.top, w * .8), new T.MeshStandardMaterial({ color: '#2f9a94', roughness: .6, metalness: .25 }), [GAP.half + .02, GAP.top / 2, GATE - .1 - w * .4]).castShadow = true;
    const long = DRAIN.z[1] - DRAIN.z[0], wide = DRAIN.x - D, mid = (DRAIN.z[0] + DRAIN.z[1]) / 2; add(ditch, new T.PlaneGeometry(wide, long).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: '#1b1a16', roughness: .35 }), [D + wide / 2, .012, mid]);
    add(ditch, new T.BoxGeometry(.07, .05, long), new T.MeshStandardMaterial({ color: '#8d8478', roughness: 1 }), [DRAIN.x, .025, mid]); }

  /* ---------- trees ---------- */
  const tufts = [], tree = (path, radii, limbs, spread, n, tint) => {
    y.pipe(path, radii, '#6a5442', 9); const top = path.at(-1);
    for (const [from, ...ends] of limbs) { const a = path[from]; for (const e of ends) { const mid = a.map((v, i) => (v + e[i]) / 2 + (i === 1 ? .3 : 0)); y.pipe([a, mid, e], [radii[from] * .6, radii[from] * .4, .03], '#6a5442', 6); for (let i = 0; i < n; i++) { const u = Math.acos(among(-1, 1)), v = roll() * 6.3, r = spread * Math.cbrt(roll()); tufts.push([[e[0] + Math.sin(u) * Math.cos(v) * r, e[1] + Math.cos(u) * r * .62, e[2] + Math.sin(u) * Math.sin(v) * r], among(.5, .95), tint]); } } } void top;
  }, n = high ? 34 : 16, tr = SOLIDS.tree, bx = (tr.x[0] + tr.x[1]) / 2, bz = (tr.z[0] + tr.z[1]) / 2;
  tree([[bx + .05, 0, bz], [bx, 1.2, bz + .02], [bx - .02, 2.4, bz - .04], [bx - .22, 3.6, bz - .02], [bx - .7, 4.9, bz + .1], [bx - 1.2, 6, bz + .2]], [.27, .21, .19, .18, .15, .11], [[3, [3.6, 5.9, -4.6], [2.2, 5.6, .6]], [4, [1, 6.7, -4], [3.4, 7.2, -1.2]], [5, [.2, 7, -2.2], [1.3, 7.4, -.9]]], 1.25, n, 0);
  tree([[-6.4, 0, -8.4], [-6.2, 3, -8.3], [-5.7, 5, -8], [-5, 6.3, -7.6]], [.28, .22, .17, .1], [[1, [-7, 5.4, -10]], [2, [-4.2, 6.1, -9.4], [-6.4, 6.8, -6.6]], [3, [-3.4, 6.9, -7], [-4.6, 7.4, -5.6]]], 1.3, n, 1);
  tree([[-6.6, 0, 3], [-6.4, 3.2, 3.1], [-6, 5, 3.4], [-5.6, 6.2, 3.7]], [.25, .2, .15, .1], [[1, [-7.2, 5.6, 1.6]], [2, [-5.2, 5.9, 2], [-6.6, 6.7, 5]], [3, [-4.7, 6.8, 4.2]]], 1.2, n, 1);
  tree([[2.6, 0, 19], [2.8, 3, 19], [2.6, 5, 18.8], [2.2, 6, 18.6]], [.3, .24, .18, .1], [[2, [4, 6, 18], [1, 6.2, 19.5]], [3, [2.4, 7.4, 18.6]]], 1.6, n, 2); tree([[-7, 0, 20], [-6.6, 4, 20], [-6, 5.6, 19.8]], [.3, .22, .1], [[1, [-5, 6, 19]], [2, [-6.2, 7, 20], [-7.6, 6.2, 20]]], 1.6, n, 2);
  const tuft = sheet(256, 256, (x) => { for (let i = 0; i < 30; i++) { x.save(); x.translate(128 + among(-82, 82), 128 + among(-82, 82)); x.rotate(roll() * 6.3); leaf(x, among(17, 34), ['#7f9b45', '#5f8238', '#94ab54', '#486b30'][i % 4]); x.restore(); } }), leafMat = new T.MeshStandardMaterial({ map: tuft, alphaTest: .45, side: T.DoubleSide, roughness: 1 }), crown = new T.InstancedMesh(new T.PlaneGeometry(1, 1), leafMat, tufts.length), M = new T.Matrix4(), Q = new T.Quaternion(), tone = [['#e8f2c8', '#cfe0a0'], ['#f5e28a', '#d6e09a', '#ffe06a'], ['#c8d8b0', '#d8dcb0']];
  tufts.forEach(([p, s, t], i) => { Q.set(roll() - .5, roll() - .5, roll() - .5, roll() - .5).normalize(); M.compose(new T.Vector3(...p), Q, new T.Vector3(s, s, s)); crown.setMatrixAt(i, M); crown.setColorAt(i, new T.Color(tone[t][Math.floor(roll() * tone[t].length)])); }); crown.castShadow = true; crown.receiveShadow = false; crown.frustumCulled = false; scene.add(crown);
  const bush = new T.InstancedMesh(new T.PlaneGeometry(1, 1), leafMat, pots.length * 7); pots.forEach(([px, pz, k], i) => { for (let j = 0; j < 7; j++) { Q.set(among(-.3, .3), roll(), among(-.3, .3), roll()).normalize(); const s = .42 * k; M.compose(new T.Vector3(px + among(-.08, .08), .4 * k + among(0, .22) * k, pz + among(-.08, .08)), Q, new T.Vector3(s, s, s)); bush.setMatrixAt(i * 7 + j, M); bush.setColorAt(i * 7 + j, new T.Color(j % 3 ? '#d9efb8' : '#e85f7d')); } }); bush.castShadow = true; scene.add(bush);
  /* fallen leaves */
  const fallen = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ alphaTest: .4, side: T.DoubleSide, roughness: 1, map: sheet(64, 64, (x) => { x.translate(32, 32); leaf(x, 29, '#e8c04a'); }) }), 230); for (let i = 0; i < 230; i++) { const edge = roll() < .6, x = edge ? (roll() < .5 ? -1 : 1) * among(2.6, 4) : among(-3, 3), z = among(BACK + .4, GATE - .4), s = among(.05, .1); Q.set(among(-.1, .1), roll(), among(-.1, .1), roll()).normalize(); M.compose(new T.Vector3(x, .012, z), Q, new T.Vector3(s, s, s)); fallen.setMatrixAt(i, M); fallen.setColorAt(i, new T.Color(['#ffffff', '#f0a858', '#d8e08a'][i % 3])); } fallen.receiveShadow = true; scene.add(fallen);

  /* ---------- beyond: roofs, and the four towers in the haze ---------- */
  const far = (x0, x1, h, z, c) => { y.box([x0, x1], [0, h], [z, z + 4], c, 'far'); for (let q = 1.6; q < h - .6; q += 1.5) for (let u = x0 + .5; u < x1 - .7; u += 1.4) y.box([u, u + .6], [q, q + .85], [z - .05, z], '#b89873', 'far'); };
  far(-15, -8.5, 7, 22, '#e2c196'); far(-9, -5, 5.2, 27, '#d9b288'); far(5.4, 9.5, 7.6, 21, '#ddb690'); far(9, 16, 6, 26, '#e6cba0'); far(3, 7, 4.6, 32, '#e8cfa6'); far(-14, -7.5, 6.5, -4, '#d9b98c'); y.box([-22, 22], [0, 3.8], [40, 44], '#ecd0a2', 'far');
  const S = '#dcbb8c', S2 = '#c9a272'; y.group(g => g.translate(-1.5, 0, 78), () => {
    y.box([-9, 9], [0, 19], [-9, 9], S, 'far'); y.box([-9.6, 9.6], [18.5, 20], [-9.6, 9.6], S2, 'far'); y.box([-4.4, 4.4], [0, 9.5], [-9.2, -9.05], '#a98257', 'far'); y.put('far', new T.CircleGeometry(4.4, 24, 0, Math.PI).rotateY(Math.PI).translate(0, 9.5, -9.15), '#a98257'); for (let i = -4; i <= 4; i++) y.box([i * 1.9 - .55, i * 1.9 + .55], [15, 17.4], [-9.2, -9.05], '#b58d60', 'far');
    for (const x of [-9, 9]) for (const z of [-9, 9]) { y.drum(x, 0, z, 1.9, 33, S, { top: 1.5, mat: 'far' }); for (const h of [12, 19, 25, 31]) y.drum(x, h, z, 2.5, .8, S2, { top: 2.7, mat: 'far' }); y.ball(x, 34, z, 2, S, [1, 1.15, 1], 'far', 16); y.drum(x, 36, z, .12, 2.4, S2, { mat: 'far' }); }
  });
  y.build(scene, mats);

  /* ---------- bricks for wickets ---------- */
  const clay = ['#a9583f', '#98503a', '#b4694c'].map(c => new T.MeshStandardMaterial({ roughness: 1, map: sheet(128, 64, (x, w, h) => { x.fillStyle = c; x.fillRect(0, 0, w, h); for (let i = 0; i < 700; i++) { x.fillStyle = roll() < .5 ? 'rgba(60,25,15,.35)' : 'rgba(240,200,170,.28)'; x.fillRect(roll() * w, roll() * h, among(1, 3), among(1, 3)); } x.fillStyle = 'rgba(200,185,165,.55)'; for (let i = 0; i < 14; i++) x.fillRect(roll() * w, roll() < .5 ? 0 : h - 4, among(5, 22), among(2, 5)); x.strokeStyle = 'rgba(70,30,20,.5)'; x.lineWidth = 3; x.strokeRect(22, 15, w - 44, h - 30); }) })), brickG = new T.BoxGeometry(.3, .138, .15), stacks = [-WICKET, WICKET].map(z => Array.from({ length: 5 }, (_, i) => { const b = new T.Mesh(brickG, clay[(i * 2) % 3]); b.home = [among(-.012, .012), .07 + i * .145, z]; b.turn = among(-.09, .09); b.position.set(...b.home); b.rotation.y = b.turn; b.castShadow = b.receiveShadow = true; scene.add(b); return b; }));
  /** Knocks down a stack. t: seconds since the ball met it; below 0 it stands. */
  const topple = (end, t, push = -1) => stacks[end].forEach((b, i) => { const k = Math.max(0, Math.min(1, t * 2.2)), n = i / 4; b.position.set(b.home[0] + Math.sin(i * 2.4) * k * .28 * n, Math.max(.07, b.home[1] * (1 - k * k) + .07 * k + Math.sin(k * Math.PI) * .16 * n), b.home[2] + push * k * (.1 + n * .75)); b.rotation.set(push * k * n * 2.6, b.turn + k * i, k * Math.sin(i * 5) * 1.2); });

  /* ---------- what each place is worth ---------- */
  const plate = (lines, back, ink) => { const t = sheet(256, 160, (x, w, h) => { x.translate(w / 2, h / 2); x.transform(1, 0, -.14, 1, 0, 0); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(-98, -52, 206, 116); x.fillStyle = back; x.fillRect(-104, -58, 206, 114); x.strokeStyle = '#fffbe9'; x.lineWidth = 6; x.strokeRect(-104, -58, 206, 114); sign(x, lines[0], 0, lines[1] ? 14 : 30, lines[1] ? 70 : 84, ink, { max: 190 }); if (lines[1]) sign(x, lines[1], 0, 44, 25, ink, { max: 190, weight: 700 }); }); const s = new T.Sprite(new T.SpriteMaterial({ map: t, depthWrite: false, fog: false, transparent: true })); s.renderOrder = 4; return s; };
  const tags = {}, tag = (id, lines, back, ink, at, size) => { const s = plate(lines, back, ink); s.position.set(...at); s.scale.set(size * 1.6, size, 1); s.size = size; scene.add(s); (tags[id] ??= []).push(s); };
  function setTags(rules) {
    for (const l of Object.values(tags)) for (const s of l) { scene.remove(s); s.material.map.dispose(); s.material.dispose(); } for (const k in tags) delete tags[k];
    tag('gate', ['4', 'GATE'], '#f2b705', '#1d1a14', [0, 1.75, GATE - .2], 1.05); tag('six', ['6', 'OVER IT'], '#1f8a4c', '#fffbe9', [0, 3.75, GATE - .1], 1.05); if (rules.gap === 'six') tag('gap', ['6', 'GAP'], '#1f8a4c', '#fffbe9', [-1.55, 1.75, GATE - .2], .8); gapDoor.visible = rules.gap === 'six'; ditch.visible = rules.drain !== 'play';
    if (rules.scooter === 'two') tag('scooter', ['2', 'SCOOTER'], '#2d5f8f', '#fffbe9', [2.75, 1.65, -.25], .5); if (rules.drain !== 'play') tag('drain', rules.drain === 'lost' ? ['2', 'LOST'] : ['0', 'DRAIN'], '#3f4a52', '#fffbe9', [D + .55, .55, -2.6], .42); tag('window', rules.window === 'out' ? ['OUT', 'WINDOW'] : ['0', 'DEAD BALL'], '#c62b22', '#fffbe9', [D + .95, 3.25, 2.8], .72);
    for (const [id, name, at, size] of [['house', 'HOUSE', [D - .2, 4.35, -.5], .62], ['roof', 'TERRACE', [X - 1.3, 3.95, 1.65], .62]]) { const o = { dead: ['0', name, '#3f4a52'], six: ['6', name, '#1f8a4c'], out: ['OUT', name, '#c62b22'] }[rules[id]]; tag(id, o.slice(0, 2), o[2], '#fffbe9', at, size); }
  }

  /* ---------- glass that flies ---------- */
  const bits = new T.InstancedMesh(new T.CircleGeometry(.06, 3), new T.MeshStandardMaterial({ color: '#dff2f5', roughness: .1, metalness: .2, side: T.DoubleSide }), 36); bits.visible = false; bits.frustumCulled = false; scene.add(bits); let burst = null;
  const now = { t: 0 };
  return {
    scene, sun, setTags, topple,
    labels: on => { for (const l of Object.values(tags)) for (const s of l) s.visible = on; },
    /** Makes a place stand out for a moment. k from 1 down to 0. */
    pulse: (id, k) => { for (const s of tags[id] ?? []) s.scale.set(s.size * 1.6 * (1 + k * .45), s.size * (1 + k * .45), 1); },
    smash(z, h, t) { broken.push([(z1 - z) / (z1 - z0) * cw, (y1 - h) / (y1 - y0) * ch]); if (broken.length > 6) broken.shift(); pane(); burst = { t, z, h, v: Array.from({ length: 36 }, () => [among(.6, 3.2), among(-.5, 2.6), among(-1.6, 1.6), roll() * 6, among(4, 14)]) }; bits.visible = true; },
    mend() { if (broken.length) { broken.length = 0; pane(); } bits.visible = false; burst = null; },
    /** The street breathes a little: washing, leaves, falling glass. still: for people who asked for less movement. */
    tick(t, still) {
      now.t = t;
      if (!still) { for (const m of cloth) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const h = -m.rest[i * 3 + 1]; p.setZ(i, Math.sin(t * 1.7 + m.position.z * 2 + h * 3) * .07 * h + Math.sin(t * 2.9 + m.rest[i * 3] * 8) * .02 * h); } p.needsUpdate = true; } kite.rotation.z = .5 + Math.sin(t * 1.3) * .12; door.rotation.x = 0; }
      if (burst) { const q = t - burst.t; if (q > 4) { burst = null; bits.visible = false; } else { burst.v.forEach((v, i) => { const h = Math.max(.01, burst.h + v[1] * q - 4.9 * q * q), s = h <= .011 ? 0 : 1; Q.set(Math.sin(v[3] + v[4] * q * s), Math.cos(v[3]), Math.sin(v[4] * q * s * .7), .5).normalize(); M.compose(new T.Vector3(D + .1 + v[0] * Math.min(q, .9), h, burst.z + v[2] * Math.min(q, .9)), Q, new T.Vector3(1, 1, 1).multiplyScalar(.5 + v[4] / 14)); bits.setMatrixAt(i, M); }); bits.instanceMatrix.needsUpdate = true; } }
    },
    /** The gate shakes when the ball hits it. */
    rattle: q => { door.position.z = GATE + .03 + (q > 0 && q < .6 ? Math.sin(q * 60) * .03 * (1 - q / .6) : 0); },
    dispose() { sun.dispose(); scene.traverse(o => { if (o.isInstancedMesh) o.dispose(); o.geometry?.dispose(); for (const m of [o.material].flat()) if (m) { m.map?.dispose(); m.bumpMap?.dispose(); m.dispose(); } }); },
  };
}
