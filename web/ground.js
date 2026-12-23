// The stadium and the figures in it, shared by the analyst page (stage.js) and the game (game.js).
import * as T from './vendor/three.js';

export const KIT = {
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
export const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const v = (x, y, z) => new T.Vector3(x, y, z);
export const ease = t => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
function dataTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
}

/* ---------- procedural human & gear textures ---------- */
function makeSurfaceTextures() {
  const fabric = dataTexture(256, 256, (c, w, h) => {
    c.fillStyle = '#808080'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) {
      for (let x = 0; x < w; x += 4) {
        c.fillStyle = ((x + y) / 4) % 2 ? '#9a9a9a' : '#686868';
        c.fillRect(x, y, 3, 2);
      }
    }
    for (let i = 0; i < 40; i++) {
      c.fillStyle = i % 2 ? 'rgba(255,255,255,.10)' : 'rgba(0,0,0,.10)';
      c.fillRect(0, Math.random() * h, w, 1 + Math.random() * 2);
    }
  });
  fabric.repeat.set(3, 3);

  const skinBump = dataTexture(128, 128, (c, w, h) => {
    c.fillStyle = '#808080'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 2400; i++) {
      const lum = 112 + Math.floor(Math.random() * 32);
      c.fillStyle = `rgb(${lum},${lum},${lum})`;
      c.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
    }
  });

  const leather = dataTexture(128, 128, (c, w, h) => {
    c.fillStyle = '#868686'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 1600; i++) {
      const lum = 116 + Math.floor(Math.random() * 28);
      c.fillStyle = `rgb(${lum},${lum},${lum})`;
      c.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    c.strokeStyle = 'rgba(0,0,0,.18)';
    c.lineWidth = 1;
    for (let y = 0; y < h; y += 22) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
  });

  const willow = canvasTexture(128, 256, (c, w, h) => {
    c.fillStyle = '#d3a96d'; c.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 2) {
      const shade = Math.sin(x * 0.25) * 10 + (Math.random() - 0.5) * 14;
      c.fillStyle = shade > 0 ? `rgba(246,222,180,${0.12 + shade * 0.008})` : `rgba(128,88,42,${0.10 - shade * 0.008})`;
      c.fillRect(x, 0, 2, h);
    }
    c.fillStyle = 'rgba(92,58,24,.18)';
    c.fillRect(0, h * 0.72, w, 2);
  });

  const kitMaps = {};
  for (const t in KIT) {
    const { shirt, trim } = KIT[t];
    kitMaps[t] = canvasTexture(256, 256, (c, w, h) => {
      c.fillStyle = shirt; c.fillRect(0, 0, w, h);
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(255,255,255,.10)');
      g.addColorStop(0.5, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,.18)');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(255,255,255,.05)';
      for (let i = -h; i < w + h; i += 28) {
        c.beginPath(); c.moveTo(i, 0); c.lineTo(i + 10, 0); c.lineTo(i - 40, h); c.lineTo(i - 50, h); c.closePath(); c.fill();
      }
      c.fillStyle = trim;
      c.globalAlpha = 0.85;
      c.fillRect(0, 0, 12, h);
      c.fillRect(w - 12, 0, 12, h);
      c.fillRect(w / 2 - 12, 0, 24, 18);
      c.globalAlpha = 1;
      c.fillStyle = 'rgba(0,0,0,.04)';
      for (let y = 0; y < h; y += 6) for (let x = (y % 12 ? 3 : 0); x < w; x += 6) c.fillRect(x, y, 2, 2);
    });
  }
  return { fabric, skinBump, leather, willow, kitMaps };
}

/* ---------- figures ---------- */
// Every figure is a generic athletic human silhouette: poses come from the player's job, never from a real likeness.
const UP = v(0, 1, 0);
function orient(g, a, b) {
  const d = b.clone().sub(a);
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(UP, d.clone().normalize()));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
function between(a, b, r, seg = 10) {
  const d = b.clone().sub(a);
  const g = new T.CapsuleGeometry(r, d.length(), 4, seg);
  return orient(g, a, b);
}
const ball = (p, r, sx = 1, sy = 1, sz = 1, wSeg = 18, hSeg = 13) =>
  new T.SphereGeometry(r, wSeg, hSeg).scale(sx, sy, sz).translate(p.x, p.y, p.z);

// Sculpted multi-point lathe limb between a and b, profile is [[t (0..1), radius], ...]
function sculptedLimb(a, b, profile, sides = 14, capEnds = true) {
  const len = a.distanceTo(b);
  const pts = profile.map(([t, r]) => new T.Vector2(Math.max(0.002, r), (t - 0.5) * len));
  const g = new T.LatheGeometry(pts, sides);
  orient(g, a, b);
  if (!capEnds) return [g];
  return [g, ball(a, profile[0][1] * 0.96, 1, 1, 1, 12, 8), ball(b, profile[profile.length - 1][1] * 0.96, 1, 1, 1, 12, 8)];
}

export const POSES = {
  field: { hip: v(0, .8, -.06), chest: v(0, 1.24, .13), head: v(0, 1.56, .22),
    knees: [v(-.25, .45, .16), v(.25, .45, .16)], feet: [v(-.3, .06, 0), v(.3, .06, 0)],
    elbows: [v(-.33, .97, .3), v(.33, .97, .3)], hands: [v(-.09, .8, .52), v(.09, .8, .52)] },
  bat: { hip: v(0, .93, 0), chest: v(0, 1.4, 0), head: v(0, 1.74, .03),
    knees: [v(-.13, .5, .04), v(.15, .5, .07)], feet: [v(-.15, .06, 0), v(.2, .06, .05)],
    elbows: [v(-.33, 1.12, .12), v(.33, 1.12, .12)], hands: [v(-.02, .88, .34), v(.03, .98, .32)], toe: v(.03, .05, .5) },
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
  batRun: ['bat', { ...RUN, toe: v(-.2, .5, .7) }, { ...RUN2, toe: v(-.2, .7, .5) }],
};
const STILLS = 10;
/** A still from a clip, t from 0 to 1. Each is built once and kept, so replaying costs nothing. */
export function still(name, t) {
  const i = Math.round(Math.min(1, Math.max(0, t)) * STILLS), key = name + i, [kind, a, b] = CLIPS[name];
  return shapes[key] ?? shape(key, kind, mix(a, b, i / STILLS));
}
/** Build every still while the browser is idle, so the first ball does not stutter. */
export function prepare(list = Object.keys(CLIPS).flatMap(k => Array.from({ length: STILLS + 1 }, (_, i) => [k, i / STILLS])), spare) {
  if (!list.length) return;
  if (!(spare?.timeRemaining() < 9)) still(...list.pop());
  (window.requestIdleCallback ?? setTimeout)(d => prepare(list, d));
}

// Athletic V-tapered torso profile: hips -> waist -> ribs -> broad chest -> traps/neck base.
const TORSO = [
  [0, -.055], [.13, -.045], [.145, .03], [.138, .12], [.148, .22],
  [.174, .32], [.196, .41], [.188, .48], [.142, .535], [.072, .572], [0, .58]
];
const THIGH = [[0, .094], [.22, .091], [.52, .084], [.78, .073], [1, .064]];
const CALF = [[0, .062], [.28, .071], [.55, .063], [.82, .051], [1, .045]];
const UPPER_ARM = [[0, .078], [.28, .076], [.62, .069], [1, .061]];
const FOREARM = [[0, .044], [.25, .047], [.55, .041], [1, .029]];

/** How a batter holds the bat. Poses are right-handed: the left hand is at the top of the handle and the right below it.
    Mirroring the figure makes a left-hander, right hand on top. While running, the bat is in the right hand alone. */
export function grip(p) {
  const both = p.hands[0].distanceTo(p.hands[1]) < .25, top = p.hands[both ? 1 : 0], dir = top.clone().sub(p.toe).normalize();
  return { both, dir, end: top.clone().addScaledVector(dir, .06), hands: both ? [top.clone().addScaledVector(dir, -.1), top] : p.hands };
}
const shapes = {};
export function shape(key, pose = key, p = POSES[key]) {
  if (shapes[key]) return shapes[key];
  const bat = pose === 'bat' && grip(p); if (bat) p = { ...p, hands: bat.hands };
  const g = { shirt: [], trousers: [], skin: [], white: [], wood: [], trim: [], hair: [], helmet: [], metal: [], dark: [] };
  const spine = p.chest.clone().sub(p.hip), lean = new T.Quaternion().setFromUnitVectors(UP, spine.clone().normalize());
  const k = spine.length() / .46, put = geo => geo.applyQuaternion(lean).translate(p.hip.x, p.hip.y, p.hip.z);

  // Athletic jersey torso + collar + waistband/belt + buckle
  g.shirt.push(put(new T.LatheGeometry(TORSO.map(([x, y]) => new T.Vector2(x, y * k)), 28).scale(1.10, 1, .69)));
  g.trim.push(put(new T.CylinderGeometry(.073, .088, .032, 22, 1).scale(1.04, 1, .88).translate(0, .572 * k, 0)));
  g.dark.push(put(new T.CylinderGeometry(.146, .148, .026, 22, 1).scale(1.05, 1, .70).translate(0, -.018 * k, 0)));
  g.metal.push(put(new T.BoxGeometry(.032, .024, .016).translate(0, -.018 * k, .106)));

  // Pelvis / seat
  g.trousers.push(ball(p.hip.clone().add(v(0, -.052, -.01)), .152, 1.04, .74, .76, 18, 12));

  const sh = [-.182, .182].map(x => p.chest.clone().add(v(x, .015, 0)));
  [0, 1].forEach(i => {
    const side = i ? 1 : -1;
    const hip = p.hip.clone().add(v(side * .082, -.068, 0));
    const ankle = p.feet[i].clone().add(v(0, .052, 0));
    const f = p.feet[i];

    // Sculpted thigh + calf
    g.trousers.push(...sculptedLimb(hip, p.knees[i], THIGH, 14), ...sculptedLimb(p.knees[i], ankle, CALF, 14));

    // Cricket boot: shaped upper, dark rubber sole, toe cap, side trim stripe
    g.white.push(ball(f.clone().add(v(0, .006, .045)), .074, .82, .60, 1.62, 14, 10));
    g.white.push(ball(f.clone().add(v(0, -.002, .11)), .056, .88, .48, .92, 12, 8));
    g.dark.push(ball(f.clone().add(v(0, -.032, .056)), .072, .84, .22, 1.72, 12, 8));
    g.trim.push(new T.BoxGeometry(.016, .022, .12).translate(f.x + side * .055, f.y + .004, f.z + .05));

    // Sculpted sleeve + cuff + bicep/forearm
    const sleeveEnd = sh[i].clone().lerp(p.elbows[i], .68);
    const cuffAt = sh[i].clone().lerp(p.elbows[i], .58);
    g.shirt.push(ball(sh[i], .082, 1.05, .96, .95, 14, 10));
    g.shirt.push(...sculptedLimb(sh[i], sleeveEnd, UPPER_ARM, 14));
    g.trim.push(orient(new T.CylinderGeometry(.069, .073, .034, 16), cuffAt, sleeveEnd));
    g.skin.push(...sculptedLimb(cuffAt, p.elbows[i], [[0, .047], [.5, .046], [1, .042]], 12));
    g.skin.push(...sculptedLimb(p.elbows[i], p.hands[i], FOREARM, 12));

    // Realistic hand block (palm + thumb + curled fingers)
    if (pose === 'field' || pose === 'bowl') {
      const h = p.hands[i];
      g.skin.push(ball(h, .042, .82, 1.18, .56, 12, 8));
      g.skin.push(between(h, h.clone().add(v(-side * .042, .034, .022)), .013, 8));
      g.skin.push(between(h.clone().add(v(0, .032, 0)), h.clone().add(v(0, .055, .026)), .018, 8));
    }
    // Padded batting gloves with wrist cuff and knuckle rolls
    if (pose === 'bat') {
      const h = p.hands[i];
      g.white.push(ball(h, .056, .98, 1.06, .90, 12, 10));
      g.white.push(between(h, h.clone().add(v(side * .046, .062, -.045)), .044, 10));
      g.trim.push(ball(h.clone().add(v(-side * .022, .016, .038)), .026, 1.1, .55, .5, 10, 6));
      g.dark.push(between(h.clone().add(v(side * .025, .058, -.035)), h.clone().add(v(side * .05, .072, -.05)), .042, 10));
    }
    // Larger cupped wicketkeeper gloves
    if (pose === 'keep') {
      const h = p.hands[i];
      g.wood.push(ball(h, .092, .94, 1.24, .54, 12, 10), ball(h.clone().add(v(-side * .058, .046, .012)), .044, 1, 1, 1, 10, 8));
      g.white.push(ball(h.clone().add(v(0, -.018, .025)), .068, .75, .92, .35, 10, 8));
      g.dark.push(ball(h.clone().add(v(0, -.088, -.01)), .048, 1.0, .6, .75, 10, 6));
    }
    // Contoured batting/keeping pads with knee rolls and calf straps
    if (pose === 'bat' || pose === 'keep') {
      const top = p.knees[i].clone().add(v(0, .075, .052)), low = f.clone().add(v(0, .095, .072));
      g.white.push(...sculptedLimb(low, top, [[0, .066], [.35, .076], [.75, .086], [1, .082]], 12));
      for (const frac of [.66, .77, .88]) {
        const c = low.clone().lerp(top, frac).add(v(0, 0, .06));
        g.white.push(between(c.clone().add(v(-.056, 0, 0)), c.clone().add(v(.056, 0, 0)), .028, 8));
      }
      for (const frac of [.22, .62]) {
        const c = low.clone().lerp(top, frac).add(v(0, 0, -.07));
        g.dark.push(between(c.clone().add(v(-.062, 0, -.035)), c.clone().add(v(.062, 0, -.035)), .014, 8));
      }
    }
  });

  // Human head, jaw, neck, nose, brow & ears (generic neutral features, never likeness)
  const h = p.head;
  g.skin.push(...sculptedLimb(p.chest.clone().add(v(0, .075, 0)), h.clone().add(v(0, -.058, -.012)), [[0, .062], [.45, .052], [1, .051]], 14));
  g.skin.push(ball(h, .106, .84, 1.08, .96, 20, 14));
  g.skin.push(ball(h.clone().add(v(0, -.052, .036)), .068, .76, .72, .80, 14, 10));
  g.skin.push(ball(h.clone().add(v(0, -.010, .102)), .017, .74, 1.35, 1.05, 10, 8));
  g.skin.push(ball(h.clone().add(v(-.092, -.008, -.004)), .022, .48, 1.15, .78, 10, 8));
  g.skin.push(ball(h.clone().add(v(.092, -.008, -.004)), .022, .48, 1.15, .78, 10, 8));
  g.dark.push(between(h.clone().add(v(-.048, .016, .086)), h.clone().add(v(-.016, .018, .092)), .007, 6));
  g.dark.push(between(h.clone().add(v(.016, .018, .092)), h.clone().add(v(.048, .016, .086)), .007, 6));
  g.dark.push(ball(h.clone().add(v(-.031, .003, .089)), .008, 1, .8, .6, 8, 6));
  g.dark.push(ball(h.clone().add(v(.031, .003, .089)), .008, 1, .8, .6, 8, 6));

  // Hair volume around temples and back of neck
  g.hair.push(ball(h.clone().add(v(0, .012, -.026)), .110, .89, 1.00, .94, 18, 12));
  g.hair.push(ball(h.clone().add(v(0, -.045, -.072)), .068, .92, .72, .52, 12, 8));

  const top = h.clone().add(v(0, .036, 0));
  if (pose === 'bat') {
    g.helmet.push(new T.SphereGeometry(.134, 26, 16, 0, Math.PI * 2, 0, Math.PI * .58).scale(.93, 1.0, 1.06).translate(top.x, top.y, top.z - .01));
    g.helmet.push(ball(v(0, 0, 0), .088, 1.12, .14, .82, 16, 8).rotateX(.36).translate(top.x, top.y + .018, top.z + .128));
    g.helmet.push(ball(h.clone().add(v(-.108, -.03, -.018)), .046, .42, 1.15, 1.12, 10, 8));
    g.helmet.push(ball(h.clone().add(v(.108, -.03, -.018)), .046, .42, 1.15, 1.12, 10, 8));
    g.dark.push(new T.CylinderGeometry(.12, .118, .022, 22, 1, true).translate(top.x, top.y - .01, top.z - .005));
    [-.038, -.068, -.098].forEach(y => {
      g.metal.push(
        between(h.clone().add(v(-.092, y, .090)), h.clone().add(v(0, y, .148)), .0055, 6),
        between(h.clone().add(v(0, y, .148)), h.clone().add(v(.092, y, .090)), .0055, 6)
      );
    });
    [-.048, .048].forEach(x => {
      g.metal.push(between(h.clone().add(v(x, -.018, .122)), h.clone().add(v(x, -.102, .118)), .0048, 6));
    });
    g.dark.push(between(h.clone().add(v(-.095, -.05, .04)), h.clone().add(v(0, -.112, .055)), .006, 6));
    g.dark.push(between(h.clone().add(v(.095, -.05, .04)), h.clone().add(v(0, -.112, .055)), .006, 6));

    // English willow bat: rubber grip, contoured shoulders, curved blade + spine
    const { dir, end } = bat, toe = end.clone().addScaledVector(dir, -1);
    g.dark.push(between(end, end.clone().lerp(toe, .42), .019, 10));
    const batQ = new T.Quaternion().setFromUnitVectors(UP, dir);
    const blade = new T.BoxGeometry(.112, .60, .032).applyQuaternion(batQ);
    const shoulders = ball(v(0, 0, 0), .054, 1.05, .7, .42, 12, 8).applyQuaternion(batQ);
    const sc = end.clone().lerp(toe, .43);
    const c = toe.clone().addScaledVector(dir, .30), spineAt = f => toe.clone().addScaledVector(dir, f).add(v(0, 0, -.018));
    g.wood.push(blade.translate(c.x, c.y, c.z), shoulders.translate(sc.x, sc.y, sc.z), between(spineAt(.06), spineAt(.52), .027, 10));
    g.trim.push(between(end.clone().lerp(toe, .37), end.clone().lerp(toe, .43), .021, 10));
  } else {
    g.trim.push(new T.SphereGeometry(.118, 24, 12, 0, Math.PI * 2, 0, Math.PI * .52).scale(.92, .94, 1.02).translate(top.x, top.y, top.z));
    g.trim.push(ball(v(0, 0, 0), .082, 1.08, .12, 1.02, 16, 8).rotateX(.36).translate(top.x, top.y - .004, top.z + .118));
    g.dark.push(ball(v(0, 0, 0), .012, 1, .6, 1, 8, 6).translate(top.x, top.y + .112, top.z));
  }
  if (pose === 'bowl') g.white.push(ball(p.hands[0].clone().add(v(0, .07, .02)), .04, 1, 1, 1, 12, 10));

  const out = {};
  for (const s in g) if (g[s].length) out[s] = T.mergeGeometries(g[s].map(x => x.index ? x.toNonIndexed() : x));
  return (shapes[key] = { parts: out, height: h.y });
}

export function createGround(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(44, 1, .5, 700);

  const tex = makeSurfaceTextures();
  const mats = {}, std = (color, rough = .7, extra = {}) => new T.MeshStandardMaterial({ color, roughness: rough, ...extra });

  // Generic athletic skin & hair variation so a team of 11 doesn't look like identical clones
  // (assigned strictly by round-robin counter, never tied to any real player).
  const skinPalette = ['#b88a68', '#a07254', '#8b5e42', '#c89b78'].map(c => std(c, .66, { bumpMap: tex.skinBump, bumpScale: .006 }));
  const hairPalette = ['#1a1412', '#261d17'].map(c => std(c, .84));
  let figCount = 0;

  const shared = {
    white: std('#eceae4', .52, { bumpMap: tex.leather, bumpScale: .008 }),
    wood: std('#ffffff', .48, { map: tex.willow }),
    metal: std('#d6dee8', .22, { metalness: .88 }),
    dark: std('#1c2028', .74),
  };
  for (const t in KIT) {
    mats[t] = {
      ...shared,
      shirt: std('#ffffff', .68, { map: tex.kitMaps[t], bumpMap: tex.fabric, bumpScale: .012 }),
      trousers: std(KIT[t].trousers, .72, { bumpMap: tex.fabric, bumpScale: .009 }),
      trim: std(KIT[t].trim, .46),
      helmet: std(KIT[t].trim, .28, { metalness: .16 }),
    };
  }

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
  const blades = canvasTexture(512, 512, (c, w) => {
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
  const stumps = [];
  const stumpMat = std('#d5b176', .58);
  for (const e of [-1, 1]) {
    line(2.64, .05, 0, e * 10.06); line(3.66, .05, 0, e * 8.84);
    line(.05, 2.44, -1.32, e * 10.06); line(.05, 2.44, 1.32, e * 10.06);
    for (const x of [-.09, 0, .09]) {
      const s = add(new T.CylinderGeometry(.02, .02, .71, 10), stumpMat, .355, false);
      s.position.set(x, .355, e * 10.06); s.castShadow = true; stumps.push(s);
    }
  }
  const dots = new T.InstancedMesh(new T.CircleGeometry(.16, 12).rotateX(-Math.PI / 2), chalk, 96), m4 = new T.Matrix4();
  for (let i = 0; i < 96; i++) {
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
  for (let i = 0; i < 44; i++) {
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
  for (let i = 0; i < 10; i++) {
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
  const key = new T.DirectionalLight('#ffffff', 2), rim = new T.DirectionalLight('#bcd3ff', 1.6), fill = new T.DirectionalLight('#fff1dc', 1);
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
    hemi.intensity = day ? 2.15 : .68; key.intensity = day ? 3.1 : 2.35; rim.intensity = day ? .55 : 2.75; fill.intensity = day ? .35 : .85;
    key.color.set(day ? '#fff3dc' : '#f1f5ff');
    roof.material.color.set(day ? '#eef2f6' : '#3a4560'); concrete.color.set(day ? '#8f9aad' : '#1b2233');
    crowd.material.color.set(day ? '#ffffff' : '#5d6785'); turf.material.color.set(day ? '#ffffff' : '#a9b8ae');
    boards.emissiveIntensity = day ? .1 : .5;
    smudgeMat.visible = !day; lampMat.color.set(day ? '#cfd6df' : '#ffffff'); glows.forEach(g => { g.visible = !day; });
  }

  // Floodlights throw several soft shadows, so each figure gets three beside its real one.
  const smudge = canvasTexture(64, 128, (c, w, h) => {
    const g = c.createRadialGradient(32, 64, 0, 32, 64, 32); g.addColorStop(0, 'rgba(0,0,0,.8)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.setTransform(1, 0, 0, 2, 0, -64); c.fillRect(0, 0, w, h);
  });
  const smudgeMat = new T.MeshBasicMaterial({ map: smudge, transparent: true, opacity: .42, depthWrite: false });
  const smudges = T.mergeGeometries([.9, 2.5, 4.1].map(a => new T.PlaneGeometry(.55, 1.9).rotateX(-Math.PI / 2).translate(0, 0, .8).rotateY(a)));
  const none = new T.CircleGeometry(.01, 3);
  function dress(f, s) {
    if (f.shape === s) return;
    f.shape = s; f.height = s.height * 1.12;
    for (const k in f.parts) { f.parts[k].geometry = s.parts[k] ?? none; f.parts[k].visible = !!s.parts[k]; }
  }
  /** A bare generic human figure in a team's kit. dress() gives it a pose. */
  function figure(kit) {
    const g = new T.Group(), parts = {};
    const idx = figCount++;
    const matSet = { ...mats[kit], skin: skinPalette[idx % skinPalette.length], hair: hairPalette[idx % hairPalette.length] };
    for (const k in matSet) { const m = parts[k] = new T.Mesh(none, matSet[k]); m.castShadow = true; g.add(m); }
    g.scale.setScalar(1.12);
    const soft = new T.Mesh(smudges, smudgeMat); soft.position.y = .035; g.add(soft);
    return { g, parts };
  }
  return { renderer, scene, camera, key, stumps, figure, dress, paintCrowd, setTheme };
}
