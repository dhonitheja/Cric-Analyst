// The 3D ground and the team standing on it. Draws only when something changes.
import * as T from './vendor/three.js';

const KIT = {
  csk: { shirt: '#f2bd00', trousers: '#e0ac00', trim: '#1b3f8f' },
  dc: { shirt: '#2a62d6', trousers: '#173f94', trim: '#e0322e' },
  gt: { shirt: '#26375f', trousers: '#1d2b4d', trim: '#c9a65a' },
  kkr: { shirt: '#552f98', trousers: '#432478', trim: '#e0b94a' },
  lsg: { shirt: '#b3182c', trousers: '#1f3586', trim: '#d9b35b' },
  mi: { shirt: '#0b5cad', trousers: '#0a4e94', trim: '#d9b35b' },
  pbks: { shirt: '#d8232a', trousers: '#c21d24', trim: '#d5d8dd' },
  rcb: { shirt: '#c8102e', trousers: '#191c26', trim: '#d9b35b' },
  rr: { shirt: '#e4458f', trousers: '#24438f', trim: '#24438f' },
  srh: { shirt: '#f26a1b', trousers: '#1c1b1f', trim: '#1c1b1f' },
};
const SKY = {
  night: { top: '#050914', mid: '#0d1830', low: '#24395f', fog: '#14213c' },
  day: { top: '#3f8fd0', mid: '#8cc3ea', low: '#dcecf5', fog: '#cfe3f0' },
};
const ROPE = 66;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const v = (x, y, z) => new T.Vector3(x, y, z);
const ease = t => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}

/* ---------- figures ---------- */
// Every figure is a generic statuette: poses come from the player's job, never from a likeness.
const UP = v(0, 1, 0);
function between(a, b, r) {
  const d = b.clone().sub(a);
  const g = new T.CapsuleGeometry(r, d.length(), 5, 12);
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(UP, d.clone().normalize()));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
const ball = (p, r, sx = 1, sy = 1, sz = 1) => new T.SphereGeometry(r, 20, 14).scale(sx, sy, sz).translate(p.x, p.y, p.z);

const POSES = {
  field: { hip: v(0, .8, -.06), chest: v(0, 1.24, .13), head: v(0, 1.56, .22),
    knees: [v(-.25, .45, .16), v(.25, .45, .16)], feet: [v(-.3, .06, 0), v(.3, .06, 0)],
    elbows: [v(-.33, .97, .3), v(.33, .97, .3)], hands: [v(-.09, .8, .52), v(.09, .8, .52)] },
  bat: { hip: v(0, .93, 0), chest: v(0, 1.4, 0), head: v(0, 1.74, .03),
    knees: [v(-.13, .5, .04), v(.15, .5, .07)], feet: [v(-.15, .06, 0), v(.2, .06, .05)],
    elbows: [v(-.33, 1.12, .12), v(.33, 1.12, .12)], hands: [v(-.03, .95, .33), v(.04, .9, .34)], toe: v(.03, .05, .5) },
  bowl: { hip: v(0, .92, 0), chest: v(.03, 1.38, .06), head: v(.06, 1.71, .12),
    knees: [v(-.16, .52, -.2), v(.14, .55, .3)], feet: [v(-.2, .12, -.58), v(.16, .06, .46)],
    elbows: [v(-.27, 1.74, .02), v(.42, 1.3, .3)], hands: [v(-.24, 2.03, .06), v(.4, 1.5, .5)] },
  keep: { hip: v(0, .46, -.16), chest: v(0, .88, .06), head: v(0, 1.21, .14),
    knees: [v(-.32, .5, .22), v(.32, .5, .22)], feet: [v(-.25, .06, .02), v(.25, .06, .02)],
    elbows: [v(-.27, .64, .3), v(.27, .64, .3)], hands: [v(-.1, .5, .5), v(.1, .5, .5)] },
};
// In-between poses for the bowling action, the run and the drive. Facing +z, the right hand is at -x.
const RUN = { hip: v(0, .9, 0), chest: v(0, 1.36, .12), head: v(0, 1.69, .2),
  knees: [v(-.1, .56, .3), v(.1, .46, -.05)], feet: [v(-.1, .16, .4), v(.1, .3, -.46)],
  elbows: [v(-.3, 1.12, -.12), v(.3, 1.1, .2)], hands: [v(-.25, .98, .1), v(.2, 1.2, .42)] };
const flip = p => { const m = ([l, r]) => [r, l].map(q => v(-q.x, q.y, q.z)); return { ...p, knees: m(p.knees), feet: m(p.feet), elbows: m(p.elbows), hands: m(p.hands) }; };
const RUN2 = flip(RUN);
const GATHER = { hip: v(0, .96, 0), chest: v(0, 1.42, -.04), head: v(.03, 1.75, .04),
  knees: [v(-.12, .55, .02), v(.12, .78, .3)], feet: [v(-.14, .14, -.12), v(.12, .42, .2)],
  elbows: [v(-.3, 1.22, -.1), v(.24, 1.62, .22)], hands: [v(-.2, 1.2, .16), v(.14, 1.92, .26)] };
const LOAD = { hip: v(0, .92, 0), chest: v(0, 1.38, -.04), head: v(.05, 1.71, .03),
  knees: [v(-.14, .5, -.02), v(.13, .62, .34)], feet: [v(-.16, .08, -.3), v(.14, .2, .56)],
  elbows: [v(-.3, 1.38, -.3), v(.32, 1.42, .3)], hands: [v(-.3, 1.42, -.6), v(.24, 1.66, .5)] };
const FOLLOW = { hip: v(0, .84, .04), chest: v(.04, 1.18, .36), head: v(.06, 1.42, .58),
  knees: [v(-.08, .52, .3), v(.14, .46, .3)], feet: [v(-.1, .22, .04), v(.16, .06, .28)],
  elbows: [v(-.08, .98, .56), v(.36, 1.2, .02)], hands: [v(.14, .78, .56), v(.4, 1.12, -.24)] };
const LIFT = { ...POSES.bat, elbows: [v(-.4, 1.2, .02), v(.2, 1.1, .24)], hands: [v(-.16, 1.12, .2), v(-.08, 1.08, .24)], toe: v(-.72, 1.72, -.16) };
const STEP = { hip: v(.1, .84, .06), chest: v(.18, 1.28, .14), head: v(.24, 1.6, .2),
  knees: [v(-.08, .46, .06), v(.42, .48, .3)], feet: [v(-.18, .08, -.02), v(.5, .06, .34)] };
const HIT = { ...STEP, elbows: [v(.02, 1.02, .4), v(.46, 1.14, .34)], hands: [v(.26, .94, .46), v(.33, .98, .5)], toe: v(.42, .1, .62) };
const DRIVE = { ...STEP, elbows: [v(.1, 1.24, .46), v(.52, 1.34, .36)], hands: [v(.36, 1.36, .5), v(.42, 1.4, .54)], toe: v(1.0, 1.95, .86) };
const mix = (a, b, t) => Object.fromEntries(Object.keys(a).map(k => [k, Array.isArray(a[k]) ? a[k].map((p, i) => p.clone().lerp(b[k][i], t)) : a[k].clone().lerp(b[k], t)]));
// What the film in deliver() is cut from: a kind of figure, and the poses it moves between.
const CLIPS = {
  run: ['bowl', RUN, RUN2],
  gather: ['bowl', RUN, GATHER],
  load: ['bowl', GATHER, LOAD],
  over: ['bowl', LOAD, POSES.bowl],
  follow: ['field', POSES.bowl, FOLLOW],
  up: ['field', FOLLOW, POSES.field],
  lift: ['bat', POSES.bat, LIFT],
  hit: ['bat', LIFT, HIT],
  drive: ['bat', HIT, DRIVE],
  back: ['bat', DRIVE, POSES.bat],
  runAbout: ['field', RUN, RUN2],
};
const STILLS = 6;
/** A still from a clip, t from 0 to 1. Each is built once and kept, so replaying costs nothing. */
function still(name, t) {
  const i = Math.round(Math.min(1, Math.max(0, t)) * STILLS), key = name + i, [kind, a, b] = CLIPS[name];
  return shapes[key] ?? shape(key, kind, mix(a, b, i / STILLS));
}
/** Build every still while the browser is idle, so the first ball does not stutter. */
function prepare(list = Object.keys(CLIPS).flatMap(k => Array.from({ length: STILLS + 1 }, (_, i) => [k, i / STILLS])), spare) {
  if (!list.length) return;
  if (!(spare?.timeRemaining() < 9)) still(...list.pop());   // leave busy frames alone
  (window.requestIdleCallback ?? setTimeout)(d => prepare(list, d));
}
// A tapered limb with rounded ends.
function limb(a, b, r1, r2) {
  const d = b.clone().sub(a), g = new T.CylinderGeometry(r2, r1, d.length(), 14, 1, true);
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(UP, d.normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return [g, ball(a, r1), ball(b, r2)];
}
const TORSO = [[0, -.06], [.125, -.05], [.15, .03], [.148, .14], [.17, .3], [.192, .42], [.182, .49], [.13, .545], [.065, .575], [0, .58]];
const shapes = {};
function shape(key, pose = key, p = POSES[key]) {
  if (shapes[key]) return shapes[key];
  const g = { shirt: [], trousers: [], skin: [], white: [], wood: [], trim: [], hair: [] };
  const spine = p.chest.clone().sub(p.hip), lean = new T.Quaternion().setFromUnitVectors(UP, spine.clone().normalize());
  const k = spine.length() / .46, put = geo => geo.applyQuaternion(lean).translate(p.hip.x, p.hip.y, p.hip.z);
  g.shirt.push(put(new T.LatheGeometry(TORSO.map(([x, y]) => new T.Vector2(x, y * k)), 28).scale(1.08, 1, .68)));
  g.trim.push(put(new T.CylinderGeometry(.072, .088, .035, 20, 1).scale(1, 1, .85).translate(0, .572 * k, 0)));
  g.trousers.push(ball(p.hip.clone().add(v(0, -.05, 0)), .152, 1.02, .72, .74));
  const sh = [-.178, .178].map(x => p.chest.clone().add(v(x, .015, 0)));
  [0, 1].forEach(i => {
    const side = i ? 1 : -1, hip = p.hip.clone().add(v(side * .078, -.07, 0)), ankle = p.feet[i].clone().add(v(0, .05, 0));
    g.trousers.push(...limb(hip, p.knees[i], .092, .066), ...limb(p.knees[i], ankle, .066, .05));
    g.white.push(ball(p.feet[i].clone().add(v(0, -.005, .055)), .078, .82, .62, 1.75));
    const mid = sh[i].clone().lerp(p.elbows[i], .7), cuff = sh[i].clone().lerp(p.elbows[i], .6);
    g.shirt.push(...limb(sh[i], mid, .082, .066));
    g.trim.push(limb(cuff, mid, .0735, .0715)[0]);
    g.skin.push(...limb(sh[i].clone().lerp(p.elbows[i], .6), p.elbows[i], .046, .043), ...limb(p.elbows[i], p.hands[i], .043, .029));
    if (pose === 'field' || pose === 'bowl') {
      g.skin.push(ball(p.hands[i], .045, .85, 1.3, .6));
      g.skin.push(between(p.hands[i], p.hands[i].clone().add(v(-side * .045, .035, .02)), .014));
    }
    if (pose === 'bat') g.white.push(ball(p.hands[i], .062, 1, 1.1, .9), between(p.hands[i], p.hands[i].clone().add(v(side * .05, .07, -.05)), .048));
    if (pose === 'keep') g.wood.push(ball(p.hands[i], .1, .95, 1.25, .55), ball(p.hands[i].clone().add(v(-side * .06, .05, .01)), .045));
    if (pose === 'bat' || pose === 'keep') {
      const top = p.knees[i].clone().add(v(0, .07, .05)), low = p.feet[i].clone().add(v(0, .09, .07));
      g.white.push(...limb(low, top, .072, .09));
      for (const f of [.7, .8, .9]) { const c = low.clone().lerp(top, f).add(v(0, 0, .062)); g.white.push(between(c.clone().add(v(-.055, 0, 0)), c.clone().add(v(.055, 0, 0)), .03)); }
    }
  });
  const h = p.head;
  g.skin.push(...limb(p.chest.clone().add(v(0, .08, 0)), h.clone().add(v(0, -.05, -.015)), .056, .05),
    ball(h, .112, .86, 1.12, .98), ball(h.clone().add(v(0, -.012, .108)), .018, .8, 1.3, 1),
    ball(h.clone().add(v(-.098, -.01, -.005)), .024, .5, 1.2, .8), ball(h.clone().add(v(.098, -.01, -.005)), .024, .5, 1.2, .8));
  g.hair.push(ball(h.clone().add(v(0, .012, -.022)), .115, .9, 1.02, .95));
  const top = h.clone().add(v(0, .035, 0));
  if (pose === 'bat') {
    g.trim.push(new T.SphereGeometry(.14, 24, 14, 0, Math.PI * 2, 0, Math.PI * .56).scale(.94, 1, 1.06).translate(top.x, top.y, top.z - .01));
    g.trim.push(ball(v(0, 0, 0), .085, 1.15, .13, .8).rotateX(.4).translate(top.x, top.y + .02, top.z + .135));
    [-.045, -.075, -.105].forEach(y => g.white.push(between(h.clone().add(v(-.09, y, .095)), h.clone().add(v(0, y, .15)), .006), between(h.clone().add(v(0, y, .15)), h.clone().add(v(.09, y, .095)), .006)));
    const grip = p.hands[0].clone().add(v(.03, .1, 0)), dir = grip.clone().sub(p.toe).normalize(), toe = grip.clone().addScaledVector(dir, -1);
    g.hair.push(between(grip, grip.clone().lerp(toe, .43), .019));
    const blade = new T.BoxGeometry(.112, .6, .03).applyQuaternion(new T.Quaternion().setFromUnitVectors(UP, dir));
    const c = toe.clone().addScaledVector(dir, .3), spineAt = f => toe.clone().addScaledVector(dir, f).add(v(0, 0, -.018));
    g.wood.push(blade.translate(c.x, c.y, c.z), between(spineAt(.08), spineAt(.5), .026));
  } else {
    g.trim.push(new T.SphereGeometry(.122, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(.93, .95, 1.02).translate(top.x, top.y, top.z));
    g.trim.push(ball(v(0, 0, 0), .08, 1.05, .11, 1).rotateX(.4).translate(top.x, top.y - .004, top.z + .122));
  }
  if (pose === 'bowl') g.white.push(ball(p.hands[0].clone().add(v(0, .07, .02)), .04));
  const out = {};
  for (const s in g) if (g[s].length) out[s] = T.mergeGeometries(g[s].map(x => x.index ? x.toNonIndexed() : x));
  return (shapes[key] = { parts: out, height: h.y });
}

export function createStage(canvas, labels, { onPick }) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(44, 1, .5, 700);
  const controls = new T.OrbitControls(camera, canvas);
  Object.assign(controls, { enableZoom: false, enablePan: false, enableDamping: !calm.matches, dampingFactor: .08,
    minPolarAngle: .4, maxPolarAngle: 1.53, rotateSpeed: .45 });
  canvas.style.touchAction = 'pan-y';   // a vertical swipe still scrolls the page

  const mats = {}, std = (color, rough = .7, extra = {}) => new T.MeshStandardMaterial({ color, roughness: rough, ...extra });
  const shared = { skin: std('#9a7158', .75), white: std('#eceae4', .55), wood: std('#c79a5d', .6), hair: std('#1d1714', .8) };
  for (const t in KIT) mats[t] = { ...shared, shirt: std(KIT[t].shirt, .62), trousers: std(KIT[t].trousers, .68), trim: std(KIT[t].trim, .5) };

  /* ---------- ground ---------- */
  const add = (geo, mat, y = 0, flat = true) => {
    const m = new T.Mesh(geo, mat);
    if (flat) m.rotation.x = -Math.PI / 2;
    m.position.y = y; scene.add(m); return m;
  };
  const grass = canvasTexture(1024, 1024, (c, w) => {
    c.fillStyle = '#3c7f36'; c.fillRect(0, 0, w, w);
    const n = 26, s = w / n;
    for (let i = 0; i < n; i++) { c.fillStyle = i % 2 ? 'rgba(20,70,22,.34)' : 'rgba(150,205,95,.17)'; c.fillRect(i * s, 0, s, w); }
    for (let i = 0; i < n; i++) { c.fillStyle = i % 2 ? 'rgba(20,60,20,.13)' : 'rgba(170,215,110,.07)'; c.fillRect(0, i * s, w, s); }
  });
  grass.anisotropy = 8;
  const turf = add(new T.CircleGeometry(77, 96), std('#ffffff', .95, { map: grass }));
  turf.receiveShadow = true;
  const blades = canvasTexture(512, 512, (c, w) => {   // close-up grass, tiled every 2.4 m
    for (let i = 0; i < 15000; i++) {
      c.strokeStyle = Math.random() < .55 ? `rgba(8,36,10,${.1 + Math.random() * .24})` : `rgba(196,232,140,${.05 + Math.random() * .15})`;
      const x = Math.random() * w, y = Math.random() * w; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.random() * 5 - 2.5, y - 4 - Math.random() * 8); c.stroke();
    }
  });
  blades.wrapS = blades.wrapT = T.RepeatWrapping; blades.repeat.set(64, 64); blades.anisotropy = 8;
  add(new T.CircleGeometry(77, 96), std('#ffffff', 1, { map: blades, transparent: true, depthWrite: false }), .008).receiveShadow = true;
  const strip = canvasTexture(128, 512, (c, w, h) => {
    c.fillStyle = '#c3a878'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 1600; i++) { c.fillStyle = Math.random() < .5 ? 'rgba(110,84,48,.16)' : 'rgba(240,225,190,.16)'; c.fillRect(Math.random() * w, Math.random() * h, 2, 9); }
  });
  add(new T.PlaneGeometry(3.05, 22.6), std('#ffffff', .95, { map: strip }), .015).receiveShadow = true;
  const chalk = new T.MeshBasicMaterial({ color: '#f4f4ee' });
  const line = (w, d, x, z) => { const m = add(new T.PlaneGeometry(w, d), chalk, .03); m.position.x = x; m.position.z = z; };
  for (const e of [-1, 1]) {
    line(2.64, .05, 0, e * 10.06); line(3.66, .05, 0, e * 8.84);
    line(.05, 2.44, -1.32, e * 10.06); line(.05, 2.44, 1.32, e * 10.06);
    for (const x of [-.09, 0, .09]) {
      const s = add(new T.CylinderGeometry(.02, .02, .71, 10), shared.wood, .355, false);
      s.position.set(x, .355, e * 10.06); s.castShadow = true;
    }
  }
  const dots = new T.InstancedMesh(new T.CircleGeometry(.16, 12).rotateX(-Math.PI / 2), chalk, 96), m4 = new T.Matrix4();
  for (let i = 0; i < 96; i++) {   // 30-yard circle: two half circles centred on the middle stumps
    const a = i / 96 * Math.PI * 2;
    dots.setMatrixAt(i, m4.makeTranslation(Math.cos(a) * 27.43, .035, Math.sin(a) * 27.43 + Math.sign(Math.sin(a)) * 10.06));
  }
  scene.add(dots);
  const ringAt = (r, h, t, mat) => { const m = add(new T.CylinderGeometry(r, r, h, 96, 1, true), mat, h / 2, false); return m; };
  ringAt(ROPE, .22, 0, new T.MeshBasicMaterial({ color: '#f1efe6', side: T.DoubleSide }));
  const boards = std('#0b5cad', .5, { side: T.DoubleSide, emissiveIntensity: .55 });
  ringAt(73, 1.15, 0, boards);

  /* ---------- stands and crowd ---------- */
  const concrete = std('#39435a', .9, { side: T.DoubleSide });
  const tier = pts => add(new T.LatheGeometry(pts.map(p => new T.Vector2(...p)), 96), concrete, 0, false);
  tier([[76, 0], [76, 1.6], [96, 12.5], [96, 15.5], [99, 15.5], [116, 29], [116, 33]]);
  const roof = add(new T.LatheGeometry([[95, 37], [122, 33.4], [122, 32.8], [95, 36.4]].map(p => new T.Vector2(...p)), 96),
    std('#dfe5ee', .6, { side: T.DoubleSide }), 0, false);
  const seats = [];
  const rowsOf = (r0, y0, r1, y1, rows) => {
    for (let k = 0; k < rows; k++) {
      const f = (k + .5) / rows, r = r0 + (r1 - r0) * f, y = y0 + (y1 - y0) * f, n = Math.floor(r * 2 * Math.PI / .86);
      for (let i = 0; i < n; i++) if (i % Math.round(n / 24) > 1 && Math.random() < .93) seats.push([r, y, (i + Math.random() * .3) / n * Math.PI * 2]);
    }
  };
  rowsOf(76.5, 1.9, 95.5, 12.3, 19); rowsOf(99.5, 15.9, 115.5, 28.6, 17);
  const crowd = new T.InstancedMesh(new T.CapsuleGeometry(.3, .38, 2, 6), std('#ffffff', .9), seats.length);
  const o = new T.Object3D(), mood = seats.map(() => [Math.random(), Math.random()]);
  seats.forEach(([r, y, a], i) => {
    o.position.set(Math.cos(a) * r, y + .5, Math.sin(a) * r); o.scale.setScalar(mood[i][0] > .988 ? .42 : .85 + Math.random() * .35); o.updateMatrix();
    crowd.setMatrixAt(i, o.matrix);
  });
  scene.add(crowd);
  function paintCrowd(team) {
    const c = new T.Color(), kit = new T.Color(KIT[team].shirt), other = ['#e9e6df', '#39404f', '#b5403a', '#7d8797', '#e0a154'];
    mood.forEach(([a, b], i) => { c.copy(kit); if (a > .62) c.set(other[Math.floor(b * other.length)]); c.multiplyScalar(.35 + b * .65); if (a > .988) c.setRGB(9, 9, 8); crowd.setColorAt(i, c); });
    crowd.instanceColor.needsUpdate = true;
    boards.color.set(KIT[team].shirt); boards.emissive.set(KIT[team].shirt);
  }

  /* ---------- light ---------- */
  const glowMap = canvasTexture(128, 128, c => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.18, 'rgba(225,236,255,.5)'); g.addColorStop(1, 'rgba(160,190,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  });
  const lampMat = new T.MeshBasicMaterial({ color: '#ffffff' });
  const glows = [], bulbs = [];
  for (let i = 0; i < 44; i++) {   // lights along the inner edge of the roof
    const a = (i + .5) / 44 * Math.PI * 2, x = Math.cos(a) * 95, z = Math.sin(a) * 95;
    const head = new T.Group(); head.position.set(x, 36, z); head.lookAt(0, 20, 0); scene.add(head);
    for (let c = 0; c < 5; c++) bulbs.push([head, (c - 2) * 1.25, 0]);
    const s = new T.Sprite(new T.SpriteMaterial({ map: glowMap, blending: T.AdditiveBlending, depthWrite: false, fog: false, transparent: true, opacity: .75 }));
    s.position.set(x * .985, 36, z * .985); s.scale.set(21, 13, 1); scene.add(s); glows.push(s);
  }
  const shaft = canvasTexture(4, 256, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(205,222,255,.95)'); g.addColorStop(.35, 'rgba(190,212,255,.3)'); g.addColorStop(1, 'rgba(180,205,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
  const shaftMat = new T.MeshBasicMaterial({ map: shaft, blending: T.AdditiveBlending, transparent: true, opacity: .05, depthWrite: false, side: T.DoubleSide, fog: false });
  for (let i = 0; i < 10; i++) {   // haze under the lights
    const a = (i + .5) / 10 * Math.PI * 2, from = v(Math.cos(a) * 94, 36, Math.sin(a) * 94), to = v(Math.cos(a) * 34, 0, Math.sin(a) * 34);
    const d = from.clone().sub(to), cone = new T.Mesh(new T.CylinderGeometry(.1, 13, d.length(), 28, 1, true), shaftMat);
    cone.quaternion.setFromUnitVectors(UP, d.normalize()); cone.position.copy(from).add(to).multiplyScalar(.5);
    scene.add(cone); glows.push(cone);
  }
  scene.updateMatrixWorld();
  const lamps = new T.InstancedMesh(new T.SphereGeometry(.42, 10, 8), lampMat, bulbs.length);
  bulbs.forEach(([h, x, y], i) => lamps.setMatrixAt(i, m4.makeTranslation(...h.localToWorld(v(x, y, .5)).toArray())));
  scene.add(lamps);

  const hemi = new T.HemisphereLight('#bcd2ff', '#2f4a2c', 1);
  const key = new T.DirectionalLight('#ffffff', 2), rim = new T.DirectionalLight('#bcd3ff', 1.5), fill = new T.DirectionalLight('#fff1dc', 1);
  key.position.set(-24, 38, 46); rim.position.set(20, 30, -60); fill.position.set(40, 16, 40);
  key.target.position.set(0, 0, 14); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 4; key.shadow.normalBias = .06; key.shadow.bias = -.0006;
  Object.assign(key.shadow.camera, { left: -20, right: 20, top: 16, bottom: -16, near: 10, far: 110 });
  scene.add(hemi, key, key.target, rim, fill);
  const skies = {};
  for (const k in SKY) skies[k] = canvasTexture(4, 512, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, SKY[k].top); g.addColorStop(.36, SKY[k].mid); g.addColorStop(.5, SKY[k].low); g.addColorStop(1, SKY[k].fog);
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
  const dome = add(new T.SphereGeometry(400, 32, 24), new T.MeshBasicMaterial({ map: skies.night, side: T.BackSide, fog: false, toneMapped: false }), 0, false);
  scene.fog = new T.Fog(SKY.night.fog, 90, 420);
  function setTheme(day) {
    const s = SKY[day ? 'day' : 'night'];
    dome.material.map = skies[day ? 'day' : 'night'];
    scene.fog.color.set(s.fog);
    hemi.intensity = day ? 2.1 : .6; key.intensity = day ? 3.1 : 2.3; rim.intensity = day ? .5 : 2.6; fill.intensity = day ? .3 : .75;
    key.color.set(day ? '#fff3dc' : '#f1f5ff');
    roof.material.color.set(day ? '#eef2f6' : '#3a4560'); concrete.color.set(day ? '#8f9aad' : '#1b2233');
    crowd.material.color.set(day ? '#ffffff' : '#5d6785'); turf.material.color.set(day ? '#ffffff' : '#a9b8ae');
    boards.emissiveIntensity = day ? .1 : .5;
    smudgeMat.visible = !day; lampMat.color.set(day ? '#cfd6df' : '#ffffff'); glows.forEach(g => { g.visible = !day; });
    wake();
  }

  /* ---------- team ---------- */
  const people = new Map();       // player id -> figure
  let team = null, rival = null, slots = [], focus = null, bowler = null, middle = '', aerial = false, narrow = false;
  const disc = new T.CircleGeometry(.52, 40).rotateX(-Math.PI / 2), halo = new T.RingGeometry(.6, .7, 56).rotateX(-Math.PI / 2);

  // Floodlights throw several soft shadows, so each figure gets three beside its real one.
  const smudge = canvasTexture(64, 128, (c, w, h) => {
    const g = c.createRadialGradient(32, 64, 0, 32, 64, 32); g.addColorStop(0, 'rgba(0,0,0,.8)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.setTransform(1, 0, 0, 2, 0, -64); c.fillRect(0, 0, w, h);
  });
  const smudgeMat = new T.MeshBasicMaterial({ map: smudge, transparent: true, opacity: .42, depthWrite: false });
  const smudges = T.mergeGeometries([.9, 2.5, 4.1].map(a => new T.PlaneGeometry(.55, 1.9).rotateX(-Math.PI / 2).translate(0, 0, .8).rotateY(a)));
  const none = new T.CircleGeometry(.01, 3);   // stands in for a part this pose lacks
  function dress(f, s) {
    if (f.shape === s) return;
    f.shape = s; f.height = s.height * 1.12;
    for (const k in f.parts) { f.parts[k].geometry = s.parts[k] ?? none; f.parts[k].visible = !!s.parts[k]; }
  }
  function makePerson(p, kit = team, tag = 'button') {
    const g = new T.Group(), parts = {};
    for (const k in mats[kit]) { const m = parts[k] = new T.Mesh(none, mats[kit][k]); m.castShadow = true; g.add(m); }
    g.scale.setScalar(1.12);
    const base = new T.Mesh(disc, new T.MeshBasicMaterial({ color: '#08110a', transparent: true, opacity: .28, depthWrite: false }));
    const ring = new T.Mesh(halo, new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .9, depthWrite: false }));
    base.position.y = .04; ring.position.y = .05; ring.visible = false; const soft = new T.Mesh(smudges, smudgeMat); soft.position.y = .035; g.add(base, ring, soft);
    g.traverse(m => { m.userData.id = p.id; });
    const label = document.createElement(tag); label.className = 'tag';
    if (tag === 'button') { label.type = 'button'; label.addEventListener('click', () => onPick(p.id)); }
    labels.append(label); scene.add(g);
    const f = { g, ring, label, parts, pose: p.pose, move: null };
    dress(f, shape(p.pose)); return f;
  }
  function layout() {             // eleven places in batting order, then the place by the rope
    if (narrow) return Array.from({ length: 12 }, (_, i) => {
      const row = Math.floor(i / 4), col = i % 4;
      return v((col - 1.5) * [3.8, 2.9, 1.8][row], 0, [1, 10.5, 18][row]);
    });
    return Array.from({ length: 12 }, (_, i) => i === 11 ? v(11.2, 0, 13.6) : v((i - 5) * 1.75 - 1.1, 0, 15.6 - Math.abs(i - 5) ** 2 * .075));
  }
  function home() {
    const tan = Math.tan((narrow ? 60 : 44) * Math.PI / 360);
    if (narrow) { const d = Math.max(9.5, 3.55 / (tan * camera.aspect)); return { eye: v(0, d * .85, 18 + d), at: v(0, d * .85 - 6.2, 4 + d) }; }
    const d = Math.max(14, 12.9 / (tan * camera.aspect));
    return { eye: v(.6, 2.7 + d * .12, 14 + d), at: v(.6, 2.7 + d * .05, 14) };
  }
  function place(id, i, instant) { const p = people.get(id); p.at = i; send(p, slots[i], -slots[i].x * .02, instant); }
  function send(p, spot, face, instant, dur) {
    const to = spot.clone(), from = p.g.position.clone();
    if (instant || calm.matches || from.distanceTo(to) < .02) { p.g.position.copy(to); p.g.rotation.y = face; p.move = null; dress(p, shape(rest(p))); return; }
    p.move = { from, to, face, was: p.g.rotation.y, t: 0, dur: dur ?? Math.min(2.4, .7 + from.distanceTo(to) * .11) };
  }
  const rest = p => (middle === 'field' && p.at !== undefined && p.pose !== 'keep' ? 'field' : p.pose);
  /** list: 12 players {id, pose, label, title, dim}; place 12 is off the field */
  function setTeam(nextTeam, list) {
    if (nextTeam !== team) { [...people.keys()].forEach(drop); team = nextTeam; paintCrowd(team); }
    const ids = new Set(list.map(p => p.id));
    [...people.keys()].forEach(id => { if (!ids.has(id)) drop(id); });
    leave();
    list.forEach((p, i) => {
      const fresh = !people.has(p.id);
      if (fresh) people.set(p.id, makePerson(p));
      const f = people.get(p.id);
      if (f.pose !== p.pose) { f.pose = p.pose; dress(f, shape(p.pose)); }
      f.label.innerHTML = p.label; f.label.setAttribute('aria-label', p.title); f.label.classList.toggle('off', !!p.dim);
      labels.append(f.label);      // keep tab order = batting order
      place(p.id, i, fresh);
    });
    if (focus && !people.has(focus)) focus = null;
    mark(); wake();
  }
  function drop(id) {
    const p = people.get(id); scene.remove(p.g); p.label.remove(); people.delete(id);
  }
  const mark = () => people.forEach((p, id) => { p.ring.visible = id === focus || id === bowler; p.label.classList.toggle('on', id === focus); });

  /* ---------- out in the middle ---------- */
  // Bowling runs towards -z, away from the camera. Everyone is right-handed: poses, not portraits.
  const cast = new Map();         // the batters, and both players of a face-off
  const STRIKER = v(.1, 0, -8.75), MARK = v(-.75, 0, 20.5), CREASE = 9.35, KEEPER = v(-.5, 0, -17.5);
  // Ordinary fields that respect the 30-yard circle: two outside it in the powerplay, five after.
  const FIELD = {
    tight: [[-17, -8], [-16, 3], [17, 2], [18, -10], [-7.5, 14], [8.5, 14], [-3, -17.8], [-27, -42], [46, -24]],
    spread: [[-17, -10], [-15, 2], [16, 1], [14, -22], [-50, 6], [50, 4], [-22, 52], [22, 52], [44, -32]],
  };
  const posts = [];               // who stands where in FIELD
  let act = null, field = '', count = 0, wide = false, ringMen = [];
  const markOf = f => v(MARK.x * (f.arm ?? 1), 0, MARK.z);
  const seam = new T.Mesh(new T.SphereGeometry(.09, 16, 12), new T.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: .35, roughness: .4 }));
  seam.castShadow = true; seam.visible = false; scene.add(seam);
  const facing = p => Math.atan2(STRIKER.x - p.x, STRIKER.z - p.z);
  function join(id, pose, kit, spot, turn, name) {
    const f = makePerson({ id, pose }, kit, 'span');
    f.g.position.copy(spot); f.g.rotation.y = turn; f.label.innerHTML = name ? `<span>${name}</span>` : ''; f.quiet = !name;
    cast.set(id, f); return f;
  }
  function shadowAt(z) { key.target.position.z = z; key.position.z = z + 32; }
  const size = k => cast.forEach(({ g }) => g.scale.set(Math.sign(g.scale.x) * k, k, k));   // bigger figures when the whole field is in view
  function enterMiddle(mode, kit, batter, foe, set) {
    middle = mode; focus = null; aerial = false; shadowAt(3);
    const striker = join('striker', 'bat', kit, STRIKER, -.9, batter); join('partner', 'bat', kit, v(1.9, 0, 9.4), Math.PI - .5);
    if (mode === 'duel') { people.forEach(p => { p.g.visible = false; }); 
      const other = kit === team ? rival : team, f = join('foe', 'bowl', other, MARK, Math.PI, foe);
      if (set.leftArm) { f.arm = -1; f.g.scale.x *= -1; f.g.position.x *= -1; }
      if (set.leftBat) { striker.g.scale.x *= -1; striker.g.position.x *= -1; striker.g.rotation.y = .9; }
      set.spots.forEach((s, i) => { const at = v(s.x, 0, s.z); join('at' + i, 'field', other, at, facing(at), s.name); });
      const side = set.leftBat ? 1 : -1; join('keeper', 'keep', other, v(side * .5, 0, set.spin ? -11.6 : KEEPER.z), 0, 'keeper');
      cast.forEach((c, id) => { if (id === 'keeper' || id.startsWith('at')) { c.far = true; c.label.classList.add('spot', c.label.textContent.split(' ')[0]); } });
      striker.label.classList.add('duo'); f.label.classList.add('duo');
      ringMen = set.spots.filter(s => !s.out && Math.abs(s.z) < 22); wide = true; size(2.4);
    }
    frame(1.4);
  }
  function leave() {
    bowler = null; act = null; seam.visible = false;
    if (!middle) return;
    middle = ''; field = ''; posts.length = 0; shadowAt(14);
    cast.forEach(f => { scene.remove(f.g); f.label.remove(); }); cast.clear();
    people.forEach(p => { p.g.visible = true; dress(p, shape(p.pose)); });
  }
  function setField(name) {
    field = name;
    posts.forEach((id, i) => { const [x, z] = FIELD[name][i], to = v(x, 0, z); send(people.get(id), to, facing(to)); });
  }
  function deliver(f, target) {
    seam.visible = false; f.move = null; dress(cast.get('striker'), shape('bat'));
    if (calm.matches) { f.g.position.set(markOf(f).x, 0, CREASE); f.g.rotation.y = Math.PI; dress(f, shape('bowl')); act = null; wake(); return; }
    act = { f, t: -.55, from: f.g.position.clone(), was: f.g.rotation.y, target }; wake();
  }
  const part = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
  const REL = 1.62, BAT = 2.1, END = 3.05, bounce = v(-.05, .08, -3.6), contact = v(.05, .42, -7.9);
  function film(dt) {
    const a = act, f = a.f, g = f.g, striker = cast.get('striker'); a.t += dt; const t = a.t;
    if (t < 0) {                                   // back to the mark
      const e = ease(1 + t / .55); g.position.lerpVectors(a.from, markOf(f), e); g.rotation.y = turn(a.was, Math.PI, e);
      dress(f, still('run', Math.abs((t * 4) % 2) > 1 ? 2 - Math.abs((t * 4) % 2) : Math.abs((t * 4) % 2)));
      return true;
    }
    g.rotation.y = Math.PI;
    const run = part(t, 0, 1.25), z = t < 1.25 ? MARK.z + (10.6 - MARK.z) * (run * .55 + run * run * .45) : 10.6 + (CREASE - 10.6) * part(t, 1.25, REL) - 1.9 * part(t, REL, 2.3);
    g.position.set(markOf(f).x, t < 1.25 ? Math.abs(Math.sin(t * 13)) * .05 : Math.sin(part(t, 1.25, 1.5) * Math.PI) * .16, z);
    if (t < 1.25) { const c = (t * 4.4) % 2; dress(f, still('run', c > 1 ? 2 - c : c)); }
    else if (t < 1.4) dress(f, still('gather', part(t, 1.25, 1.4)));
    else if (t < 1.52) dress(f, still('load', part(t, 1.4, 1.52)));
    else if (t < REL) dress(f, still('over', part(t, 1.52, REL)));
    else if (t < 2) dress(f, still('follow', part(t, REL, 1.86)));
    else dress(f, still('up', part(t, 2, 2.5)));
    if (t < BAT - .16) dress(striker, still('lift', part(t, 1.2, 1.7)));
    else if (t < BAT) dress(striker, still('hit', part(t, BAT - .16, BAT)));
    else if (t < 2.75) dress(striker, still('drive', part(t, BAT, BAT + .2)));
    else dress(striker, still('back', part(t, 2.75, END)));
    seam.visible = t >= REL && t < END;
    if (t >= REL) {
      const hand = v((MARK.x + .27) * (f.arm ?? 1), 2.3, CREASE - .1), p = seam.position;
      if (t < 1.92) { const k = part(t, REL, 1.92); p.lerpVectors(hand, bounce, k); p.y += Math.sin(k * Math.PI) * .22; }
      else if (t < BAT) p.lerpVectors(bounce, contact, part(t, 1.92, BAT));
      else { const k = 1 - (1 - part(t, BAT, END)) ** 1.6; p.lerpVectors(contact, a.target, k); p.y = Math.max(.08, .42 * (1 - k * 5)) + Math.abs(Math.sin(k * 14)) * .22 * (1 - k); }
    }
    if (t >= END) { act = null; dress(striker, shape('bat')); return false; }
    return true;
  }
  const turn = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

  /* ---------- camera ---------- */
  let shot = null;
  const lens = f => { if (camera.fov !== f) { camera.fov = f; camera.updateProjectionMatrix(); } };
  function fly(eye, at, dur = 1.1, fov = narrow ? 60 : 44) {
    if (calm.matches) { lens(fov); camera.position.copy(eye); controls.target.copy(at); controls.update(); wake(); return; }
    shot = { e0: camera.position.clone(), a0: controls.target.clone(), eye, at, f0: camera.fov, fov, t: 0, dur }; controls.enabled = false; wake();
  }
  function frame(dur) {
    if (middle === 'duel' && wide) return narrow ? fly(v(0, 178, 122), v(0, 0, 20), dur, 75) : fly(v(0, 143, 106), v(0, 0, 6), dur, 44);
    if (middle === 'duel') return narrow ? fly(v(5, 7, 42), v(-.1, -2.4, 0), dur, 33) : fly(v(7.5, 4.6, 41), v(-.6, .2, 0), dur, 21);   // a long lens, as on television
    if (middle) return narrow ? fly(v(.5, 13, 46), v(0, -3.4, 0), dur, 36) : fly(v(4.5, 9.5, 46), v(-1.2, -.6, 0), dur, 27);
    if (aerial) return fly(v(48, 84, 100), v(0, 0, 0), dur ?? 2.2);
    const f = focus && people.get(focus);
    if (!f) { const h = home(); return fly(h.eye, h.at, dur); }
    const p = (f.move?.to ?? f.g.position).clone();
    // leave room for the card: beside the player on wide screens, below on narrow ones
    if (narrow) return fly(p.clone().add(v(0, 1.5, 6.8)), p.clone().add(v(0, -.5, 0)), dur);
    return fly(p.clone().add(v(1.05, 1.5, 5.3)), p.clone().add(v(1.05, 1.2, 0)), dur);
  }

  const ray = new T.Raycaster(), at = new T.Vector2();
  let down = null;
  canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', e => {
    if (middle === 'duel' || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const r = canvas.getBoundingClientRect();
    at.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2);
    ray.setFromCamera(at, camera);
    onPick(ray.intersectObjects([...people.values()].map(p => p.g))[0]?.object.userData.id ?? null);
  });

  /* ---------- loop ---------- */
  let last = 0, running = false, visible = true, idle = 0;
  const tmp = v(0, 0, 0);
  function wake() { idle = 0; if (!running && visible && !document.hidden) { running = true; last = performance.now(); requestAnimationFrame(tick); } }
  function tick(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    let busy = false;
    people.forEach(p => {
      if (!p.move) return;
      busy = true; const m = p.move; m.t = Math.min(1, m.t + dt / m.dur);
      const e = ease(m.t);
      p.g.position.lerpVectors(m.from, m.to, e);
      p.g.position.z += Math.sin(e * Math.PI) * Math.min(1.9, m.from.distanceTo(m.to) * .3);   // walk round team-mates
      p.g.position.y = Math.abs(Math.sin(m.t * m.dur * 9)) * .06 * Math.sin(m.t * Math.PI);
      const way = Math.atan2(m.to.x - m.from.x, m.to.z - m.from.z);
      p.g.rotation.y = m.t < .75 ? turn(m.was, way, part(m.t, 0, .15)) : turn(way, m.face, part(m.t, .75, 1));
      if (rest(p) !== 'bat' && rest(p) !== 'keep') { const c = (m.t * m.dur * 4.4) % 2; dress(p, still('runAbout', c > 1 ? 2 - c : c)); }
      if (m.t === 1) { p.move = null; p.g.position.copy(m.to); p.g.rotation.y = m.face; dress(p, shape(rest(p))); }
    });
    if (act) busy = film(dt) || busy;
    if (shot) {
      busy = true; shot.t = Math.min(1, shot.t + dt / shot.dur); const e = ease(shot.t);
      camera.position.lerpVectors(shot.e0, shot.eye, e); controls.target.lerpVectors(shot.a0, shot.at, e); camera.lookAt(controls.target); lens(shot.f0 + (shot.fov - shot.f0) * e);
      if (shot.t === 1) { shot = null; controls.enabled = true; controls.update(); }
    } else busy = controls.update() || busy;
    renderer.render(scene, camera);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    for (const [id, p] of [...people, ...cast]) {
      tmp.copy(p.g.position); tmp.y += p.height * p.g.scale.y + .42; tmp.project(camera);
      const hide = tmp.z > 1 || aerial || p.quiet || (p.far && !wide) || (focus && id !== focus) || (middle && !cast.has(id) && id !== bowler);
      p.label.style.visibility = hide ? 'hidden' : 'visible';
      let x = (tmp.x + 1) / 2 * w;
      if (p.far) { const half = (p.wide ??= p.label.offsetWidth) / 2 + 4; x = Math.max(half, Math.min(w - half, x)); }
      p.label.style.transform = `translate(${x.toFixed(1)}px, ${((1 - tmp.y) / 2 * h).toFixed(1)}px) translate(-50%, -100%)`;
    }
    idle = busy ? 0 : idle + 1;
    if (idle < 20 && visible && !document.hidden) requestAnimationFrame(tick); else running = false;
  }
  controls.addEventListener('change', wake); controls.addEventListener('start', wake);
  document.addEventListener('visibilitychange', wake);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); }).observe(canvas);

  let sized = false;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    const was = narrow; narrow = w / h < 1.05; camera.updateProjectionMatrix(); slots = layout();
    if (sized) {
      if (was !== narrow && !middle) people.forEach((p, id) => place(id, p.at, true));
      frame(.01);
    }
    sized = true; wake();
  }
  resize();
  new ResizeObserver(resize).observe(canvas);

  return {
    setTeam, setTheme,
    versus(other) { rival = other; },
    /** Over n of the plan: this player bowls one ball, the rest field. null brings the team back. */
    bowl(id, n) {
      if (!id) { if (middle) { leave(); people.forEach((p, k) => place(k, p.at, false)); mark(); frame(1.4); } return; }
      if (middle !== 'field') {
        leave(); enterMiddle('field', rival);
        people.forEach((p, k) => { if (p.at === 11) p.g.visible = false; else if (p.pose === 'keep') send(p, KEEPER, 0); else if (k !== id) posts.push(k); });
      } else if (id !== bowler) { const i = posts.indexOf(id); if (i >= 0) posts[i] = bowler; }
      const want = n <= 6 ? 'tight' : 'spread';
      if (want !== field) setField(want);
      else if (bowler && bowler !== id) { const [x, z] = FIELD[field][posts.indexOf(bowler)], to = v(x, 0, z); send(people.get(bowler), to, facing(to)); }
      bowler = id; const [x, z] = FIELD[field][count++ % 4];     // played to someone in the ring
      deliver(people.get(id), v(x, .08, z)); mark();
    },
    /** One batter against one bowler. set: {spots: [{name, x, z, out}], leftBat, leftArm, spin}. Call again to bowl again. */
    duel(kit, batter, foe, set) {
      leave(); enterMiddle('duel', kit, batter, foe, set); mark(); this.again();
    },
    whole(on) { wide = on; size(on ? 2.4 : 1.12); frame(1.4); },
    again() { const { x, z } = ringMen[count++ % ringMen.length]; deliver(cast.get('foe'), v(x, .08, z)); },
    endDuel() { if (middle !== 'duel') return; leave(); mark(); frame(1.4); },
    focus(id) { focus = id; aerial = false; mark(); frame(); },
    aerial(on) { aerial = on; if (on) focus = null; mark(); frame(); },
    enter() {
      setTimeout(() => prepare(), calm.matches ? 0 : 3500);   // after the opening camera move
      const h = home();
      if (calm.matches) { frame(); return; }
      camera.position.set(52, 62, 112); controls.target.set(0, 2, 0); fly(h.eye, h.at, 3.4);
    },
  };
}
