/* The 3D ground, ball flight replay, camera, timing cue, and release meter for the two-player match.
   Runs outside React so 60fps animation never triggers component re-renders. */
import * as T from './vendor/three.js';
import { calm, createGround, prepare, shape, still, v } from './ground.js';
import * as C from './sim.js';

const now = () => performance.now() / 1000;
const part = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const swingLegs = t => { const c = (t * 4.4) % 2; return c > 1 ? 2 - c : c; };

export function createGameController(canvas, { getCueEl, getMeterEl, getState, onAutoBowl, onAutoLeave, onBallDone }) {
  const G = createGround(canvas);
  const { renderer, scene, camera, key, figure, dress } = G;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  G.setTheme(false);
  G.paintCrowd('mi');
  key.target.position.z = -2;
  key.position.z = 30;

  const ball = new T.Mesh(
    new T.SphereGeometry(1, 16, 12),
    new T.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.45, roughness: 0.4 })
  );
  const spot = new T.Mesh(
    new T.RingGeometry(0.13, 0.2, 32).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color: '#d32f1e', transparent: true, opacity: 0.9, depthWrite: false })
  );
  ball.castShadow = true;
  ball.visible = spot.visible = false;
  scene.add(ball, spot);

  let men = [], pair = [], kits = '', rafId = 0, prepTimer = 0, disposed = false;

  const eye = v(40, 26, 74), look = v(0, 0, 0), to = v(0, 0, 0), aimAt = v(0, 0, 0);

  function place() {
    const st = getState();
    if (!st.S || !st.fieldNow) return;
    const { S, inn, batter, fieldNow } = st;
    const want = S.teams[1 - S.bat] + S.teams[S.bat];
    if (want !== kits) {
      [...men, ...pair].forEach(f => scene.remove(f.g));
      kits = want;
      G.paintCrowd(S.teams[S.bat]);
      const make = (kit, pose) => { const f = figure(kit); f.rest = pose; dress(f, shape(pose)); scene.add(f.g); return f; };
      men = Array.from({ length: 11 }, (_, i) => make(S.teams[1 - S.bat], i === 10 ? 'keep' : 'field'));
      pair = [0, 1].map(() => make(S.teams[S.bat], 'bat'));
    }
    const at = fieldNow();
    men.forEach((f, i) => {
      const [x, z] = at[i];
      f.g.position.set(x, 0, z);
      f.g.rotation.y = Math.atan2(-x, -8.75 - z);
      dress(f, shape(f.rest));
      f.home = v(x, 0, z);
    });
    men[9].arm = at[9][0] < 0 ? 1 : -1;
    men[9].g.scale.x = 1.12 * men[9].arm;
    men[9].g.position.z = 20.5;
    men[9].g.rotation.y = Math.PI;
    G.stumps.forEach(s => { s.rotation.x = 0; });
    pair.forEach((f, i) => {
      const s = batter(i ? inn().partner : inn().striker)?.hand === 'L' ? -1 : 1;
      f.side = s;
      f.g.scale.x = 1.12 * s;
      dress(f, shape('bat'));
    });
    pair[0].g.position.set(0.3 * pair[0].side, 0, -8.75);
    pair[0].g.rotation.y = -0.9 * pair[0].side;
    pair[1].g.position.set(1.9 * men[9].arm, 0, 9.4);
    pair[1].g.rotation.y = Math.PI - 0.5 * men[9].arm;   // clear of the bowler's run-up
  }

  function bowler(act, t) {
    const f = men[9], g = f.g, x = -0.75 * f.arm;
    const held = !act.rel && t > C.RELEASE ? C.RELEASE : act.rel ? C.RELEASE + now() - act.rel : t;
    const run = part(held, 0, 1.25);
    g.rotation.y = Math.PI;
    g.position.set(
      x,
      held < 1.25 ? Math.abs(Math.sin(held * 13)) * 0.05 : Math.sin(part(held, 1.25, 1.5) * Math.PI) * 0.16,
      held < 1.25 ? 20.5 - 9.9 * (run * 0.55 + run * run * 0.45) : 10.6 - 1.25 * part(held, 1.25, C.RELEASE) - 2.75 * part(held, C.RELEASE, 2.5)
    );
    dress(
      f,
      held < 1.25 ? still('run', swingLegs(held))
        : held < 1.4 ? still('gather', part(held, 1.25, 1.4))
          : held < 1.52 ? still('load', part(held, 1.4, 1.52))
            : held < C.RELEASE ? still('over', part(held, 1.52, C.RELEASE))
              : held < 2 ? still('follow', part(held, C.RELEASE, 1.86))
                : still('up', part(held, 2, 2.5))
    );
  }

  function ballAt(out, tl) {
    const n = out.path.length - 1, k = Math.min(n, tl * 30), i = Math.floor(k);
    const a = out.path[i], b = out.path[Math.min(n, i + 1)];
    const p = v(...a).lerp(v(...b), k - i);
    if (out.throwTo && tl > out.at) {
      p.lerp(v(0, 0.7, out.throwTo), part(tl, out.end - Math.hypot(a[0], a[2] - out.throwTo) / 27, out.end));
    }
    return p;
  }

  function rally(act, tl) {
    const { out } = act;
    if (out.who !== undefined && tl < out.end) {
      const f = men[out.who], e = out.path.at(-1), toPos = v(e[0], 0, e[2]), from = f.home;
      const far = from.distanceTo(toPos), k = part(tl, 0.3, Math.max(0.35, out.at));
      const reach = out.boundary ? Math.min(1, out.at * 6.6 / far) : Math.max(0, 1 - 0.45 / (far || 1));
      if (far > 0.6) {
        f.g.position.lerpVectors(from, toPos, k * reach);
        f.g.rotation.y = Math.atan2(toPos.x - from.x, toPos.z - from.z);
        dress(f, k > 0 && k < 1 && far * reach > 0.8 ? still('runAbout', swingLegs(tl)) : shape(f.rest));
      }
      if (out.throwTo && tl > out.at) f.g.rotation.y = Math.atan2(-toPos.x, out.throwTo - toPos.z);
    }
    let free = 0, trip = -1, k = 0;
    for (const c of act.calls) {
      const s = Math.max(c, free);
      if (tl < s) break;
      trip++;
      k = Math.min(1, (Math.min(tl, out.end) - s) / C.RUN);
      free = s + C.RUN;
    }
    if (trip < 0) return;
    pair.forEach((f, i) => {
      const from = (i + trip) % 2 ? 9.2 : -8.75, x = (i ? 1.7 : -1.7) * men[9].arm;
      f.g.position.set(x, 0, from + (-from * 2) * k);
      if (k < 1) { f.g.rotation.y = from < 0 ? 0 : Math.PI; dress(f, still('batRun', swingLegs(tl))); }
      else dress(f, shape('bat'));
    });
  }

  function film(act, S) {
    const t = now() - act.t0;
    if (act.d && !act.rel && t >= C.RELEASE) act.rel = now();
    if (!act.sent && !act.d && !act.mine && S.phase === 'runup' && t > C.CUE + 0.2) onAutoBowl();
    bowler(act, t);
    if (!act.rel) { dress(pair[0], still('lift', part(t, 1.2, 1.62))); return null; }
    const f = act.f ??= C.flight(act.d);
    const hit = act.rel + f.bat / C.SLOW, tl = now() - hit;
    const stroke = act.out && act.angle !== undefined, side = pair[0].side;
    if (act.mine && !act.out && tl > 0.02) onAutoLeave();
    ball.visible = true;
    spot.visible = tl < 0;
    spot.position.set(act.d.x, 0.04, act.d.z);
    const line = f.at(f.bat)[0];
    if (tl < 0 || !act.calls.length) {
      pair[0].g.position.x = 0.3 * side + (Math.max(-0.9, Math.min(0.6, line * side)) * side) * part(tl, -0.5, -0.05);
      pair[0].g.rotation.y = -0.9 * side + (stroke ? act.angle * Math.PI / 360 * side * part(tl, -0.16, 0.1) : 0);
      if (!stroke) dress(pair[0], tl > 0.4 ? shape('bat') : still('lift', 1));
      else dress(pair[0], tl < 0 ? still('hit', part(tl, -C.SWING, 0)) : tl < 1 ? still('drive', part(tl, 0, 0.2)) : still('back', part(tl, 1, 1.4)));
    }
    let p;
    if (tl < 0 || !act.out?.path.length) {
      const real = Math.max(0, now() - act.rel) * C.SLOW;
      const stop = act.out?.wicket ? f.stumps : f.bat + (Math.abs(men[10].home.z - C.BAT_Z) - 0.5) / act.d.speed;
      p = v(...f.at(Math.min(real, stop)));
      if (act.out?.wicket && real >= f.stumps) {
        G.stumps.slice(0, 3).forEach((s, i) => { s.rotation.x = -part(real, f.stumps, f.stumps + 0.15) * (0.5 + i * 0.25); });
      }
    } else {
      p = ballAt(act.out, tl);
      rally(act, tl);
    }
    ball.position.copy(p);
    ball.scale.setScalar(Math.max(0.05, Math.min(0.4, camera.position.distanceTo(p) * 0.0045 * camera.fov / 40)));
    if (act.mine && act.out && tl > act.out.end && !act.done) {
      act.done = true;
      onBallDone(act);
    }
    return act.out?.path.length && tl > 0 ? p : null;
  }

  function updateCue(act) {
    const el = getCueEl();
    if (!el) return;
    const f = act?.d ? (act.f ??= C.flight(act.d)) : null;
    const left = act?.rel && act.mine && !act.out && f ? (act.rel + f.bat / C.SLOW) - C.SWING - now() : null;
    el.hidden = left === null || left < -0.15;
    if (el.hidden) return;
    const p = v(...f.at(f.bat)).project(camera);
    el.style.left = `${(p.x + 1) * 50}%`;
    el.style.top = `${(1 - p.y) * 50}%`;
    el.classList.toggle('now', Math.abs(left) < 0.09);
    el.firstChild.style.scale = String(1 + Math.max(0, left) * 3);
  }

  function shootFrom(st, chased, dt) {
    const { S, act, batting } = st;
    const bat = act ? act.mine : S && batting();
    const tall = camera.aspect < 1;
    const live = S && S.teams[0] && men.length && !['teams', 'toss', 'over'].includes(S.phase);
    let fov = 40, quick = 2.2;
    if (!live) {
      const a = calm.matches ? 0.6 : now() * 0.03;
      to.set(Math.sin(a) * 62, 24, Math.cos(a) * 62);
      aimAt.set(0, 2, 0);
    } else if (chased) {
      to.set(0, 9, bat ? -24 : 32);
      aimAt.copy(chased);
      fov = Math.max(16, Math.min(46, 900 / to.distanceTo(chased)));
      quick = 5;
      if (tall) fov *= 1.3;
    } else if (bat) {
      to.set(-0.6 * (pair[0].side ?? 1), 2.6, -14.8);
      aimAt.set(0, tall ? -0.3 : 0.8, 4);
      fov = tall ? 52 : 40;
      quick = 4;
    } else {
      to.set(0, 4.2, 27);
      aimAt.set(0, tall ? -1.5 : 0, -6);
      fov = tall ? 26 : 20;
      quick = 4;
    }
    const k = calm.matches && !chased ? 1 : 1 - Math.exp(-dt * quick);
    eye.lerp(to, k);
    look.lerp(aimAt, k);
    camera.position.copy(eye);
    camera.lookAt(look);
    camera.fov += (fov - camera.fov) * k;
    camera.updateProjectionMatrix();
    if (men.length) men[10].g.visible = !(live && bat && !chased && men[10].g.position.z > -14);
  }

  let last = now();
  function tick() {
    if (disposed) return;
    const dt = Math.min(0.05, now() - last);
    last = now();
    const st = getState();
    const { S, act, aim, batting } = st;
    let chased = null;
    if (act && men.length) chased = film(act, S);
    else ball.visible = false;
    if (!act && S?.phase === 'ready' && men.length && !batting()) {
      spot.visible = true;
      spot.position.set(aim.x, 0.04, aim.z);
    } else if (!act) {
      spot.visible = false;
    }
    const meter = getMeterEl();
    if (meter) {
      meter.style.width = `${act && S?.phase === 'runup' ? part(now() - act.t0, 0.3, C.CUE + 0.2) * 100 : 0}%`;
    }
    shootFrom(st, chased, dt);
    updateCue(act);
    renderer.render(scene, camera);
    rafId = requestAnimationFrame(tick);
  }

  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  resize();
  prepTimer = setTimeout(() => { if (!disposed) prepare(); }, 1500);
  tick();

  return {
    place,
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(prepTimer);
      removeEventListener('resize', resize);
      renderer.dispose();
    },
  };
}
