/* Draws a Gully Days match: people, ball and camera, from what game.js says is happening. It decides nothing about the cricket. */
import * as T from '../engine/vendor/three.js';
import * as C from '../engine/sim.js';
import * as F from './figure.js';
import * as L from './lane.js';
import { COLOURS, KIDS, LOOKS, RULES, fielders, pair, squad } from './match.js';
import { buildScene } from './scene.js';

const part = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a))), ease = k => k * k * (3 - 2 * k), mix = (a, b, k) => a + (b - a) * k;
const CRISP = 1.75, SEATS = [[3.52, -5.72, -1.75, .22], [3.52, -4.35, -1.35, .22], [3.1, -7.4, -1.9], [3.35, -8.7, -1.6]], AMMA = { ...LOOKS[4], cut: 'tail', top: '#b23a6b', trim: '#f0c24a', legs: '#5a2f62', stripe: '', number: false }, UNCLE = { ...LOOKS[1], top: '#e9e2cf', trim: '#c9bfa6', legs: '#e6dfcc', cut: 'side', hair: '#6d6a66' };
/** hud: {names, cue, meter}: elements this moves about. on: {sound(name), lost(), ready()}. */
export function createView(canvas, { quality = 'auto', hud, on = {}, clock }) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), coarse = matchMedia('(pointer: coarse)').matches, weak = quality === 'low' || (quality === 'auto' && ((navigator.hardwareConcurrency ?? 8) <= 4 && coarse || (navigator.deviceMemory ?? 8) <= 3));
  let level = weak ? 'low' : 'high', sharp = Math.min(devicePixelRatio, level === 'low' ? 1 : coarse ? 1.5 : CRISP);
  const renderer = new T.WebGLRenderer({ canvas, antialias: level === 'high', powerPreference: 'high-performance' }); renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02; renderer.shadowMap.enabled = level === 'high'; renderer.shadowMap.type = T.PCFShadowMap; renderer.setPixelRatio(sharp);
  const W = buildScene(level), { scene } = W, camera = new T.PerspectiveCamera(46, 1, .1, 320), v = (x, y, z) => new T.Vector3(x, y, z);

  /* ball, its mark on the road, its trail, dust, the aim */
  const ballMap = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#cbe63a'; x.fillRect(0, 0, 64, 64); x.strokeStyle = '#f7fbe6'; x.lineWidth = 5; x.beginPath(); x.moveTo(0, 14); x.bezierCurveTo(20, 60, 44, -10, 64, 44); x.stroke(); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; })();
  const ball = new T.Mesh(new T.SphereGeometry(1, 16, 12), new T.MeshStandardMaterial({ map: ballMap, emissive: '#a7c91e', emissiveIntensity: .55, roughness: .9 })), rim = new T.Mesh(new T.SphereGeometry(1.22, 14, 10), new T.MeshBasicMaterial({ color: '#1d2a08', side: T.BackSide, transparent: true, opacity: .55, fog: false })); ball.castShadow = true; ball.add(rim); scene.add(ball);
  const flat = (geometry, colour, opacity, order = 1) => { const m = new T.Mesh(geometry.rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: colour, transparent: true, opacity, depthWrite: false })); m.renderOrder = order; m.visible = false; scene.add(m); return m; };
  const under = flat(new T.CircleGeometry(1, 18), '#1a130c', .5), spot = flat(new T.RingGeometry(.15, .22, 28), '#ffd23f', .95), dust = flat(new T.RingGeometry(.4, 1, 20), '#e9dcc0', .5), BEADS = 16, trail = new T.InstancedMesh(new T.SphereGeometry(1, 8, 6), new T.MeshBasicMaterial({ color: '#e4f56a', transparent: true, opacity: .4, depthWrite: false }), BEADS); trail.frustumCulled = false; trail.visible = false; scene.add(trail);
  const arrow = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 512; const x = c.getContext('2d'); x.fillStyle = '#fff'; for (let i = 0; i < 6; i++) { x.globalAlpha = .35 + i * .11; const y = 500 - i * 82; x.beginPath(); x.moveTo(6, y); x.lineTo(32, y - 40); x.lineTo(58, y); x.lineTo(58, y - 26); x.lineTo(32, y - 66); x.lineTo(6, y - 26); x.fill(); } const t = new T.CanvasTexture(c), g = new T.PlaneGeometry(.46, 3.6).translate(0, 1.8, 0).rotateX(-Math.PI / 2).rotateY(Math.PI), m = new T.Mesh(g, new T.MeshBasicMaterial({ map: t, color: '#ffd23f', transparent: true, opacity: .95, depthWrite: false })); m.position.set(0, .03, L.BAT + .35); m.renderOrder = 2; m.visible = false; scene.add(m); return m; })();
  const mat = new T.Matrix4(), blobs = [];
  const amma = F.figure(AMMA, { kind: 21, tall: .96 }), uncle = F.figure(UNCLE, { kind: 22 }); amma.g.position.set(3.72, 3.15, 2.9); amma.g.rotation.y = -Math.PI / 2 - .5; amma.set(F.RAIL); uncle.g.position.set(3.75, 0, 9.2); uncle.g.rotation.y = -Math.PI / 2 - .5; uncle.set(F.HIPSHOT); scene.add(amma.g, uncle.g);

  let game = null, ui = { aim: 0, spot: null, labels: true, idle: true }, crew = [], roster = '', raf = 0, dead = false, frames = 0, times = [], last = 0, heard = '', camKey = '', cut = true, cheer = null, beads = [];
  const eye = v(-5, 5, -11), look = v(0, 1, 4), to = v(0, 0, 0), aimAt = v(0, 0, 0);

  /** People are made once for a match and keep their places in the squads. */
  function people() {
    const list = [0, 1].flatMap(side => squad(game.match, side).map((p, k) => ({ p, side, k }))).concat(KIDS.slice(0, Math.max(0, 4 - game.match.setup.size)).map((p, i) => ({ p, side: -1, k: 10 + i }))), { teams, play } = game.match.setup, key = JSON.stringify([list.map(x => x.p), teams, play]); if (key === roster) return; roster = key;
    for (const c of crew) { scene.remove(c.f.g); c.f.free(); c.tag.remove(); }
    crew = list.map(({ p, side, k }, i) => { const f = F.figure(LOOKS[p.look], { number: p.number, name: p.name, kind: i + 1, bat: true, tall: side < 0 ? .84 : [1, .97, 1.03, .94, .99][k % 5] * (side ? 1 : 1.01) }), tag = document.createElement('span'); tag.textContent = p.bot && play !== 'solo' ? `${p.name} (computer)` : p.name; if (side >= 0) tag.style.borderColor = COLOURS[teams[side].colour]; tag.hidden = true; hud.names.append(tag); scene.add(f.g); return { p, side, k, f, tag, left: p.hand === 'L', skip: i % 3 }; });
    if (level === 'low') { while (blobs.length < 15) { const m = flat(new T.CircleGeometry(.34, 16), '#1a130c', .38); blobs.push(m); } }
  }
  const at = (side, k) => crew.find(c => c.k === k && (c.side === side || k > 9)), stand = (c, x, z, ry, pose, y = 0) => { c.f.g.position.set(x, y, z); c.f.g.rotation.y = ry; c.pose = pose; c.f.g.visible = true; }, facing = (x, z, X, Z) => Math.atan2(X - x, Z - z), hand = (c, p) => (c.left ? F.mirror(p) : p);

  /* ---------- one frame of a ball ---------- */
  const HOME = L.WICKET;
  function ballPlace(act, t) {
    if (!act?.d) return null;
    const real = (t - act.rel) * L.slow(act.d), f = act.f, tl = t - act.hit, { out } = act; if (real < 0) return null;
    if (tl < 0 || !out?.path.length) { const how = out?.how, stop = how === 'lbw' || how === 'pads' ? f.bat : ['bowled', 'played on'].includes(how) ? f.stumps : f.stumps + .19; const p = L.place(f.at(Math.min(real, stop))); if (real > stop) p[1] = Math.max(L.R, p[1] - (real - stop) * 6); return p; }
    const n = out.path.length - 1, k = Math.min(n, tl * 30), i = Math.floor(k), a = out.path[i], b = out.path[Math.min(n, i + 1)], p = a.map((q, j) => mix(q, b[j], k - i));
    if (tl > out.at) {
      if (out.throwTo) { const e = out.path.at(-1), far = Math.hypot(e[0], e[2] - out.throwTo) / 17, from = out.end - far, h = part(tl, from, out.end); if (h > 0) return [mix(e[0], 0, h), mix(1.5, .5, h) + Math.sin(h * Math.PI) * far * 1.4, mix(e[2], out.throwTo, h)]; }
      const c = out.who !== undefined && crew.length && game ? holder(act, out.who) : null; if (c && (out.wicket || out.throwTo)) { const h = c.f.hand(c.left ? 0 : 1); return [h.x, h.y, h.z]; }
      if (out.boundary) { const q = tl - out.at, e = out.path.at(-1); if (out.mark === 'roof' && e[1] < L.LANE.roofTop) return [e[0] - .25, Math.max(L.LANE.balcony.y + .06, e[1] - 4.9 * q * q), e[2] + .5 * Math.min(q, 1)]; if (/^(gate-(over|hop)|house|roof|behind)/.test(out.why)) { const z = out.path.at(-2) ?? e, w = e.map((m, j) => (m - z[j]) * 30); return [e[0] + w[0] * q, Math.max(L.R, e[1] + w[1] * q - 4.9 * q * q), e[2] + w[2] * q]; } if (out.mark === 'gap') return [e[0], Math.max(L.R, e[1] - 4.9 * q * q), e[2] + 6 * Math.min(q, 1)]; if (out.mark === 'drain') return [e[0], e[1] - Math.min(.3, q), e[2]]; const dir = out.mark === 'gate' ? [e[0] * .3, -4 * q] : [2.2 * q, 0]; return out.why === 'window' ? [e[0] - q * 3, Math.max(.5, e[1] - q), e[2]] : [e[0] + dir[0] * q * .2, Math.max(L.R, e[1] - 4.9 * q * q), Math.min(e[2], L.LANE.gate - .1) + dir[1] * .5]; }
    }
    return p;
  }
  let men = []; const holder = (act, i) => men[i];
  function field(act, t, s, matchNow) {
    const list = fielders(matchNow, s), side = 1 - s.bat, tl = act?.hit ? t - act.hit : -9, out = act?.out, bp = act ? ballPlace.last : null;
    men = list.map(f => at(side, f.k));
    list.forEach(({ at: [x, z] }, i) => {
      const c = men[i], first = i === 0; let X = x, Z = z, ry = facing(x, z, 0, L.BAT), pose = F.READY;
      if (first && (!act || tl < .1 && !(act.d && t > act.rel + 1.1))) {                 // the bowler: walking back, running in, letting go
        const arm = c.left ? 1 : -1, bx = arm * .62, run = act ? Math.min(t - act.t0, act.rel ? Infinity : C.RELEASE - .005) : -1, after = act?.rel ? t - act.rel : -1, k = after >= 0 ? C.RELEASE + after : run;
        X = bx; ry = Math.PI; if (k < 0) { Z = 12.6; pose = F.STAND; ry = facing(bx, 12.6, 0, L.BAT); } else { const g = part(k, 0, 1.3); Z = k < 1.3 ? mix(12.6, 7.55, g * .5 + g * g * .5) : mix(7.55, 6.35, part(k, 1.3, C.RELEASE)) - 1.6 * part(k, C.RELEASE, 2.6); pose = k < 1.3 ? F.stride((12.6 - Z) / 2.3, .9) : hand(c, F.play(F.BOWL, k)); if (k < .2) pose = F.blend(F.STAND, pose, part(k, 0, .2)); }
      } else if (first) { const k = ease(part(t, act.rel + 1, act.rel + 1.5)); X = mix(c.f.g.position.x, x, .15); Z = mix(c.f.g.position.z, z, .15); pose = F.blend(c.pose ?? F.READY, F.READY, k > .5 ? 1 : .5); }
      if (out && tl > 0) {
        const ev = out.marks.find(m => (m[1] === 'drop' || m[1] === 'past') && m[5] === i), mine = out.who === i, when = mine ? out.at : ev?.[0], place = mine ? out.path.at(-1) : ev?.slice(2, 5);
        if (when !== undefined) {
          const wait = first ? .5 : .3, dx = place[0] - x, dz = place[2] - z, far = Math.hypot(dx, dz), go = Math.max(0, 1 - .42 / (far || 1)), k = part(tl, Math.min(wait, when * .5), Math.max(.12, when - .06)), kk = k * go; X = x + dx * kk; Z = z + dz * kk; const moving = k > 0 && k < 1 && far * go > .7, h = place[1];
          ry = far > .5 && k < 1 && moving ? facing(x, z, place[0], place[2]) : bp ? facing(X, Z, bp[0], bp[2]) : ry; const near = part(tl, when - .3, when - .02), grab = h > 1.15 ? F.REACH : h > .45 ? F.LOW : F.PICK;
          pose = moving ? F.stride(far * go * k / 2.1, 1) : F.READY; if (near > 0) pose = F.blend(pose, grab, near);
          if (tl > when) {
            const q = tl - when; pose = grab;
            if (mine && out.wicket) pose = F.blend(grab, F.CHEER, ease(part(q, .25, .6)));
            else if (mine && out.throwTo) { const far2 = Math.hypot(place[0], place[2] - out.throwTo) / 17, let_ = out.end - far2; ry = facing(X, Z, 0, out.throwTo); pose = hand(c, F.play(F.THROW, Math.max(0, tl - let_ + .38))); if (tl < let_ - .38) pose = F.blend(grab, F.PICK, part(q, 0, .15)); }
            else if (ev && !mine) pose = F.blend(grab, ev[1] === 'drop' ? F.SORRY : F.READY, ease(part(q, .15, .5)));
          }
        } else if (bp) { ry = facing(X, Z, bp[0], bp[2]); if (bp[1] > 2.5) pose = F.STAND; }
      }
      if (act?.done && act.result) { const q = t - act.done; if (act.result.wicket && !(out.who === i && out.wicket)) pose = F.blend(F.READY, F.CHEER, ease(part(q - i * .12, 0, .35))); else if (act.result.runs >= 4) pose = F.blend(F.READY, F.SORRY, ease(part(q - i * .1, .1, .5))); }
      if (cheer && !act) pose = cheer.side === side ? F.CHEER : cheer.side === null ? F.STAND : F.SORRY;
      stand(c, X, Z, ry, pose, pose === F.CHEER && cheer && !act ? Math.abs(Math.sin(t * 5 + i)) * .12 : 0);
    });
  }
  function batters(act, t, s) {
    const tl = act?.hit ? t - act.hit : -9, out = act?.out, two = pair(game.match, s), a = at(s.bat, two[0]), b = two[1] >= 0 ? at(s.bat, two[1]) : null, side = a.left ? -1 : 1, line = act?.f ? L.place(act.f.at(act.f.bat))[0] : 0, arm = men[0]?.left ? 1 : -1;
    const want = act?.f ? Math.max(-.75, Math.min(.5, line * side)) : -.12, shuffle = act?.f ? ease(part(tl, -.55, -.12)) : 0, X = (mix(-.12, want, shuffle) + .46) * side;
    let pose = F.GUARD; if (act) { const since = tl + C.SWING; pose = act.shot && since > 0 ? F.play(out && ['missed', 'bowled', 'pads', 'lbw', 'wide'].includes(out.how) ? F.AIR : act.shot.type === 'loft' ? F.LOFT : F.DRIVE, since) : t - act.t0 > 1.15 && !(out && !act.shot && tl > .5) ? F.play(F.BACKLIFT, part(t, act.t0 + 1.15, act.t0 + 1.7)) : F.GUARD; }
    const turn = act?.shot && tl > -.16 ? act.shot.angle * Math.PI / 180 * .5 * side * ease(part(tl, -.16, .12)) : 0; stand(a, X, L.BAT - .02, -Math.PI / 2 * side + turn, hand(a, pose));
    if (b) stand(b, -arm * 1.15, L.WICKET - 1.05, Math.PI + arm * .35, hand(b, F.blend(F.HIPSHOT, F.GUARD, .25)), 0);
    /* running: up and down, as often as it was called */
    if (out && act.calls.length && tl > 0) {
      let free = 0, trip = -1, k = 0; for (const c of act.calls) { const st = Math.max(c, free); if (tl < st) break; trip++; k = Math.min(1, (Math.min(tl, out.end) - st) / L.RUN); free = st + L.RUN; }
      if (trip >= 0) [a, b].forEach((p, i) => { if (!p) return; const from = (i + trip) % 2 ? L.WICKET - 1.05 : L.BAT, goal = (i + trip) % 2 ? L.BAT : L.WICKET - 1.05, z = mix(from, goal, k), x = (i ? -arm * 1.15 : arm * 1.15); stand(p, trip ? x : mix(i ? x : X, x, part(k, 0, .15)), z, goal > from ? 0 : Math.PI, k < 1 ? F.stride(k * 13.4 / 2.4, 1, true) : hand(p, F.GUARD)); });
    }
    if (act?.done && act.result) { const q = t - act.done; if (act.result.wicket) { a.pose = F.blend(hand(a, F.GUARD), F.SORRY, ease(part(q, .1, .5))); } else if (act.result.runs === 6 && b) b.pose = F.blend(F.HIPSHOT, F.CHEER, ease(part(q, 0, .4))); }
    if (cheer && !act) for (const p of [a, b]) if (p) p.pose = cheer.side === s.bat ? F.CHEER : F.SORRY;
    let i = -1; squad(game.match, s.bat).forEach((_, k) => { if (two.includes(k) || k === game.match.setup.size) return; const c = at(s.bat, k), seat = SEATS[++i % 4]; const clap = act?.done && act.result?.runs >= 4 || cheer?.side === s.bat; if (!seat[3]) stand(c, seat[0], seat[1], seat[2], clap ? F.CHEER : F.HIPSHOT); else stand(c, seat[0], seat[1], seat[2], clap ? F.blend(F.SIT, F.CLAP, .5 + .5 * Math.sin(t * 14 + i)) : F.SIT, seat[3]); });
  }

  /* ---------- the ball, sounds and marks ---------- */
  function toss(act, t, s) {
    let p = ballPlace(act, t); const holdHand = act && !p; if (holdHand && men[0]) { const c = men[0], h = c.f.hand(c.left ? 0 : 1); p = [h.x, h.y, h.z]; } ballPlace.last = p; ball.visible = under.visible = !!p; if (!p) { trail.visible = false; return; }
    const far = Math.hypot(camera.position.x - p[0], camera.position.y - p[1], camera.position.z - p[2]), size = holdHand ? .042 : Math.max(.045, Math.min(.17, far * .0062 * camera.fov / 46)); ball.position.set(...p); ball.scale.setScalar(size); ball.rotation.set(t * 9, t * 5, 0);
    under.position.set(p[0], .02, p[2]); under.scale.setScalar(size * (1.1 + p[1] * .12)); under.material.opacity = Math.max(.12, .55 - p[1] * .07); under.visible = Math.abs(p[0]) < 4.2 && p[2] < 14;
    const { out } = act ?? {}, tl = act?.hit ? t - act.hit : -9; if (!holdHand) beads.unshift(p.concat(size)); beads.length = Math.min(beads.length, BEADS); trail.visible = !holdHand && !(tl > (out?.at ?? 9)) && !calm.matches; if (trail.visible) { beads.forEach((b, i) => { const k = b[3] * .8 * (1 - i / BEADS); trail.setMatrixAt(i, mat.makeScale(k, k, k).setPosition(b[0], b[1], b[2])); }); trail.count = beads.length; trail.instanceMatrix.needsUpdate = true; }
    if (!act.d) return;
    /* what is heard and shown the moment it happens */
    const ev = act.ev ??= events(act); while (ev.length && t >= ev[0][0]) { const [, name, q] = ev.shift(); if (name === 'window') { W.smash(q[2], q[1], clock()); on.sound?.('window'); } else on.sound?.(name); if (name === 'ground' && q) { dust.position.set(q[0], .03, q[2]); act.dust = t; } if (name === 'gate') act.gate = t; }
    if (act.out && !act.evOut) { act.evOut = true; act.ev = events(act).filter(e => e[0] > t - .12); }
    dust.visible = act.dust !== undefined && t - act.dust < .35; if (dust.visible) { const k = (t - act.dust) / .35; dust.scale.setScalar(.05 + k * .3); dust.material.opacity = .5 * (1 - k); }
    W.rattle(act.gate !== undefined ? t - act.gate : -1); const id = out?.mark === 'gate' && out.why === 'gate-over' ? 'six' : out?.mark === 'back' ? '' : out?.mark; if (id && tl > out.at) W.pulse(id, Math.max(0, 1 - (tl - out.at) / 1.2)); else for (const k of ['gate', 'six', 'gap', 'window', 'house', 'roof', 'scooter', 'drain']) W.pulse(k, 0);
    const struck = out && ['bowled', 'played on'].includes(out.how); W.topple(0, struck ? t - (act.rel + act.f.stumps / L.slow(act.d)) : act.done && act.result?.wicket === 'run out' && out.throwTo < 0 ? t - out.end - act.hit : -1); W.topple(1, act.done && act.result?.wicket === 'run out' && out.throwTo > 0 ? t - out.end - act.hit : -1, 1);
  }
  function events(act) {
    const l = [[act.rel + act.f.bounce / L.slow(act.d), 'ground', L.place(act.f.at(act.f.bounce))]], o = act.out; if (!o) return l;
    if (act.shot) l.push([act.hit - C.SWING, 'swing']); if (o.path.length) l.push([act.hit, o.how === 'edge' ? 'edge' : 'bat']); if (['bowled', 'played on'].includes(o.how)) l.push([act.rel + act.f.stumps / L.slow(act.d), 'bricks']); if (o.how === 'pads' || o.how === 'lbw') l.push([act.hit, 'ground']);
    for (const [q, what, ...p] of o.marks) if (what !== 'past') l.push([act.hit + q, what === 'drop' ? 'hands' : what, p]); if (o.who !== undefined) l.push([act.hit + o.at, 'hands']); if (o.throwTo) l.push([act.hit + o.end - Math.hypot(o.path.at(-1)[0], o.path.at(-1)[2] - o.throwTo) / 17, 'throw']); return l.sort((a, b) => a[0] - b[0]);
  }

  /* ---------- the camera ---------- */
  function shoot(act, t, dt, s) {
    const tall = camera.aspect < .85, wide = camera.aspect > 1.9, bats = game?.bats, tl = act?.hit ? t - act.hit : -9, out = act?.out, p = ballPlace.last, side = s && at(s.bat, pair(game.match, s)[0])?.left ? -1 : 1; let fov = 46, quick = 3, key;
    if (!game || ui.idle) { key = 'idle'; const a = calm.matches ? 0 : Math.sin(clock() * .06) * .9; to.set(-1.6 + a * 1.2, 2.5, -10.9 + Math.abs(a) * .8); aimAt.set(1.1 - a * .5, tall ? 2.5 : 1.9, 5); fov = tall ? 74 : 54; }
    else if (out?.path.length && tl > 0 || (cheer && !act)) {
      key = 'chase'; const q = p ?? [0, 1.4, 4]; to.set(-.5 * side * (bats ? 1 : .6), bats ? 2.15 : 3.3, bats ? -10.9 : -11.7); if (cheer && !act) { to.set(-1.2, 2.3, -9.4); aimAt.set(.4, 1.1, 3); fov = tall ? 70 : 50; }
      else { const d = Math.hypot(q[0] - to.x, q[2] - to.z); aimAt.set(q[0] * .75, mix(1.3, q[1], .55), Math.max(2, q[2])); fov = Math.max(tall ? 44 : 32, Math.min(tall ? 72 : 48, 560 / Math.max(8, d) - 4 + (tall ? 18 : 0))); } quick = 5;
    } else if (bats) { key = 'bat'; to.set(-.72 * side, tall ? 2.05 : 1.82, tall ? -11.7 : -10.75); aimAt.set((tall ? .05 : .22) * side, tall ? .55 : 1.32, 4); fov = tall ? 62 : wide ? 40 : 46; quick = 4; }
    else { key = 'bowl'; const arm = men[0]?.left ? 1 : -1; to.set(arm * -1.05, tall ? 2.9 : 2.55, 13.7); aimAt.set(arm * -.25, tall ? .1 : .7, -5); fov = tall ? 50 : wide ? 28 : 33; quick = 4; }
    if (key === 'chase' && camKey === 'bowl') cut = true; if (key !== camKey) { if (key === 'bowl' || camKey === 'bowl') cut = true; camKey = key; }
    const k = cut || calm.matches && key !== 'chase' ? 1 : 1 - Math.exp(-dt * quick); cut = false; eye.lerp(to, k); look.lerp(aimAt, k); camera.position.copy(eye); camera.lookAt(look); camera.fov += (fov - camera.fov) * k; camera.updateProjectionMatrix();
    for (const c of crew) if (c.f.g.visible) { const g = c.f.g.position; if (Math.hypot(g.x - eye.x, g.z - eye.z) < (key === 'bowl' ? 2.3 : 1.2)) c.f.g.visible = false; }
  }
  const proj = v(0, 0, 0), onScreen = (x, y, z) => { proj.set(x, y, z).project(camera); return proj.z < 1 ? [(proj.x + 1) / 2 * canvas.clientWidth, (1 - proj.y) / 2 * canvas.clientHeight] : null; };
  function names(act, t) {
    const taken = [], striker = game && at(game.s.bat, pair(game.match, game.s)[0]), after = act?.out && t > act.hit, w = canvas.clientWidth;
    const order = [...crew].sort((a, b) => (b === striker) - (a === striker) || a.f.g.position.distanceTo(camera.position) - b.f.g.position.distanceTo(camera.position));
    for (const c of order) {
      const g = c.f.g.position, sit = c.pose === F.SIT; let show = !!game && !ui.idle && c.side >= 0 && c.f.g.visible && (!after || men[act.out.who] === c || c === striker); const p = show && onScreen(g.x - (c === striker ? (c.left ? -.32 : .32) : 0), g.y + (sit ? 1.45 : c === striker && !after ? 1.68 : 1.84), g.z);
      if (p) { const wd = c.wide ??= c.tag.offsetWidth || c.p.name.length * 8 + 12, x = Math.max(wd / 2 + 4, Math.min(w - wd / 2 - 4, p[0])), box = [x - wd / 2 - 3, p[1] - 22, x + wd / 2 + 3, p[1] + 2]; show = p[0] > -20 && p[0] < w + 20 && p[1] > (ui.top ?? 60) && p[1] < canvas.clientHeight - 30 && !taken.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]); if (show) { taken.push(box); c.tag.style.transform = `translate(${(x - wd / 2).toFixed(1)}px,${(p[1] - 22).toFixed(1)}px)`; } }
      if (c.tag.hidden === !!(show && p)) { c.tag.hidden = !(show && p); if (show && p) c.wide = 0; if (!c.wide) c.wide = c.tag.offsetWidth || undefined; }
    }
  }
  function cue(act, t) {
    const el = hud.cue; if (!el) return; const left = act?.d && game.bats && !act.out && !act.d.pro ? act.hit - C.SWING - t : null; el.hidden = left === null || left < -.14; if (el.hidden) return;
    const p = L.place(act.f.at(act.f.bat)), q = onScreen(p[0], p[1], L.BAT + .12); if (!q) { el.hidden = true; return; } el.style.left = `${q[0]}px`; el.style.top = `${q[1]}px`; el.classList.toggle('now', Math.abs(left) < .07); el.firstChild.style.scale = String(1 + Math.max(0, left) * 2.6);
  }

  /* ---------- every frame ---------- */
  function draw() {
    if (dead) return; try { frame(); } catch (e) { dead = true; console.error(e); on.lost?.(); return; } if (!dead) raf = requestAnimationFrame(draw);
  }
  function frame() {
    const real = performance.now() / 1000, dt = Math.min(.05, real - last); times.push(real - last); last = real; frames++;
    const t = clock(); game?.tick(t); const act = game?.act;
    if (game && crew.length) {
      const now = act?.trial ? act.trial.s : game.s, s = act?.out && act.done && !act.trial ? act.was ?? now : now; if (act && !act.done) act.was = now; const m = act?.trial ? act.trial.match : game.match;
      if (s.score[s.bat].bowlers.length || s.phase !== 'toss') { ballPlace.last = act ? ballPlace(act, t) : null; for (const c of crew) c.f.g.visible = false; field(act, t, s, m); batters(act, t, s); }
      for (const c of crew) { if (!c.pose) continue; const far = c.f.g.position.distanceTo(camera.position) > 13; if (c.drawn === c.pose && c.still) continue; if ((far || level === 'low') && (frames + c.skip) % (level === 'low' ? 2 : 2) && act?.out?.who === undefined) continue; c.f.set(c.pose); c.drawn = c.pose; }
      toss(act, t, s); shoot(act, t, dt, s); names(act, t); cue(act, t);
      const bats = game.bats, wait = game.s.phase === 'ready' && !act, spotOn = act?.d ? t < act.hit && !act.d.pro : game.bowls && (wait || act) && !game.pass && ui.spot; spot.visible = !!spotOn; if (spotOn) { const [x, z] = act?.d ? [act.d.x, act.d.z * L.K] : [ui.spot.x, ui.spot.z * L.K]; spot.position.set(x, .035, z); spot.scale.setScalar((bats ? 1 : 2.1) * (calm.matches ? 1 : 1 + Math.sin(real * 6) * .08)); }
      arrow.visible = !ui.idle && bats && !game.pass && (wait || act && !act.out); if (arrow.visible) { const left = at(game.s.bat, pair(game.match, game.s)[0])?.left; arrow.rotation.y = ui.aim * Math.PI / 180 * (left ? -1 : 1); }
      if (blobs.length) crew.forEach((c, i) => { const b = blobs[i]; b.visible = c.f.g.visible && c.f.g.position.y < .1; b.position.set(c.f.g.position.x, .015, c.f.g.position.z); });
      if (hud.meter) hud.meter.style.width = `${(act && !act.d) || game.sealing ? part(t - (game.sealing ?? act).t0, ...C.METER) * 100 : 0}%`;
    } else { ball.visible = trail.visible = spot.visible = arrow.visible = under.visible = false; shoot(null, t, dt, null); }
    if (frames % 3 === 0) { const q = real * .9; amma.set(F.blend(F.RAIL, F.WAVE, act?.done && act.result?.runs === 6 ? 1 : 0)); uncle.g.rotation.y = -Math.PI / 2 - .5 + Math.sin(q * .3) * .15; }
    W.tick(real, calm.matches); renderer.render(scene, camera);
    if (frames === 2) on.ready?.();
    /* on a slow device: fewer pixels first, then no shadows */
    if (times.length >= 90) { const slow = [...times].sort((a, b) => a - b)[45]; times = []; if (quality !== 'high' && slow > .03 && !document.hidden) { if (sharp > .75) { sharp = Math.max(.75, sharp - .25); renderer.setPixelRatio(sharp); size(); } else if (renderer.shadowMap.enabled) { renderer.shadowMap.enabled = false; W.sun.castShadow = false; level = 'low'; while (blobs.length < 15) blobs.push(flat(new T.CircleGeometry(.34, 16), '#1a130c', .38)); } } }
  }
  function size() { const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); cut = true; }
  const watch = new ResizeObserver(size); watch.observe(canvas); size();
  const lost = e => { e.preventDefault(); dead = true; cancelAnimationFrame(raf); on.lost?.(); }; canvas.addEventListener('webglcontextlost', lost); W.setTags(RULES); raf = requestAnimationFrame(draw); last = performance.now() / 1000;

  const ray = new T.Raycaster(), pt = new T.Vector2();
  return {
    set(next) { ui = { ...ui, ...next }; if (next.labels !== undefined) W.labels(next.labels); }, get level() { return level; }, get sharp() { return sharp; }, camera,
    play(g) { game = g; cheer = null; beads = []; cut = true; W.mend(); W.topple(0, -1); W.topple(1, -1); if (g) { people(); W.setTags(g.match.setup.rules); W.labels(ui.labels); } else { for (const c of crew) { c.f.g.visible = false; c.tag.hidden = true; } } },
    /** Another setup before the match: the same street with its own worth of walls. */
    rules(r) { W.setTags(r); W.labels(ui.labels); },
    /** After the last ball. side: who won, or null. */
    end(side) { cheer = { side }; }, again() { cheer = null; W.topple(0, -1); W.topple(1, -1); },
    /** Where on the road, or on the gate, a finger points: [x, z]. */
    point(e) { const b = canvas.getBoundingClientRect(); pt.set((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2); ray.setFromCamera(pt, camera); const { origin: o, direction: d } = ray.ray, ground = d.y < -1e-4 ? -o.y / d.y : Infinity, gate = d.z > 1e-4 ? (L.LANE.gate - o.z) / d.z : Infinity, k = Math.min(ground, gate); return Number.isFinite(k) ? [o.x + d.x * k, o.z + d.z * k] : null; },
    /** For measuring: how long the last frames took, and what was drawn. */
    stats: () => ({ frames, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, level, sharp }),
    dispose() { dead = true; cancelAnimationFrame(raf); watch.disconnect(); canvas.removeEventListener('webglcontextlost', lost); for (const c of crew) { c.f.free(); c.tag.remove(); } W.dispose(); renderer.dispose(); },
  };
}
