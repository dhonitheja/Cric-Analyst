// The 3D ground and the team standing on it. Draws only when something changes.
import * as T from './vendor/three.js';
import { calm, createGround, ease, prepare, shape, still, v } from './ground.js';

/** Name tags of a row that would touch move apart sideways, away from the middle, by 45 pixels at most, so each stays near its player.
    tags: [{ x: middle, y: foot, w, h }]. Their x is changed. Players outside the picture are left out. */
export function spread(tags, width) {
  const l = tags.filter(t => t.x >= 0 && t.x <= width).sort((a, b) => a.x - b.x), m = l.reduce((k, t, i) => (Math.abs(t.x - width / 2) < Math.abs(l[k].x - width / 2) ? i : k), 0);
  const push = (i, others, way) => { const a = l[i], was = a.x;
    for (const b of others) if (a.y - a.h < b.y && b.y - b.h < a.y) a.x = way < 0 ? Math.min(a.x, b.x - (a.w + b.w) / 2 - 2) : Math.max(a.x, b.x + (a.w + b.w) / 2 + 2);
    a.x = Math.max(a.w / 2 + 2, Math.min(width - a.w / 2 - 2, Math.max(was - 45, Math.min(was + 45, a.x)))); };
  for (let i = m - 1; i >= 0; i--) push(i, l.slice(i + 1, m + 1), -1);
  for (let i = m + 1; i < l.length; i++) push(i, l.slice(m, i), 1);
}

export function createStage(canvas, labels, { onPick }) {
  const { renderer, scene, camera, key, figure, dress, paintCrowd, setTheme: light } = createGround(canvas);
  const setTheme = day => { light(day); wake(); };
  const controls = new T.OrbitControls(camera, canvas);
  Object.assign(controls, { enableZoom: false, enablePan: false, enableDamping: !calm.matches, dampingFactor: .08,
    minPolarAngle: .4, maxPolarAngle: 1.53, rotateSpeed: .45 });
  canvas.style.touchAction = 'pan-y';   // a vertical swipe still scrolls the page

  /* ---------- team ---------- */
  const people = new Map();       // player id -> figure
  let team = null, rival = null, slots = [], focus = null, bowler = null, middle = '', aerial = false, narrow = false, landing = false;
  const disc = new T.CircleGeometry(.52, 40).rotateX(-Math.PI / 2), halo = new T.RingGeometry(.6, .7, 56).rotateX(-Math.PI / 2);

  function makePerson(p, kit = team, tag = 'button') {
    const { g, parts } = figure(kit);
    const base = new T.Mesh(disc, new T.MeshBasicMaterial({ color: '#08110a', transparent: true, opacity: .28, depthWrite: false }));
    const ring = new T.Mesh(halo, new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .9, depthWrite: false }));
    base.position.y = .04; ring.position.y = .05; ring.visible = false; g.add(base, ring);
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
  function runOn(id, i) {         // a new team jogs out from the far side of the pitch
    const p = people.get(id), to = slots[i]; p.at = i;
    p.g.position.set(to.x * 1.5, 0, to.z - 23 - Math.abs(i - 5) * .7); p.g.rotation.y = 0;
    send(p, to, -to.x * .02, false, 2.9 + i * .06); if (p.move) { p.move.jog = true; landing = true; }
  }
  function send(p, spot, face, instant, dur) {
    const to = spot.clone(), from = p.g.position.clone();
    if (instant || calm.matches || from.distanceTo(to) < .02) { p.g.position.copy(to); p.g.rotation.y = face; p.move = null; dress(p, shape(rest(p))); return; }
    p.move = { from, to, face, was: p.g.rotation.y, t: 0, dur: dur ?? Math.min(2.4, .7 + from.distanceTo(to) * .11) };
  }
  const rest = p => (middle === 'field' && p.at !== undefined && p.pose !== 'keep' ? 'field' : p.pose);
  /** list: 12 players {id, pose, label, title, dim}; place 12 is off the field */
  function setTeam(nextTeam, list, opening) {
    opener = opening;
    const arriving = nextTeam !== team && !touring && !calm.matches;
    if (nextTeam !== team) { [...people.keys()].forEach(drop); team = nextTeam; paintCrowd(team); }
    const ids = new Set(list.map(p => p.id));
    [...people.keys()].forEach(id => { if (!ids.has(id)) drop(id); });
    leave();
    list.forEach((p, i) => {
      const fresh = !people.has(p.id);
      if (fresh) people.set(p.id, makePerson(p));
      const f = people.get(p.id);
      if (f.pose !== p.pose) { f.pose = p.pose; dress(f, shape(p.pose)); }
      f.label.innerHTML = p.label; delete f.box; f.label.setAttribute('aria-label', p.title); f.label.classList.toggle('off', !!p.dim);
      labels.append(f.label);      // keep tab order = batting order
      if (fresh && arriving) runOn(p.id, i); else place(p.id, i, fresh);
    });
    if (focus && !people.has(focus)) focus = null;
    mark(); shown = 0;
    if (live?.id && people.has(live.id)) bowlOver(live.id, live.n); else { live = null; settle(); }
    wake();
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
      const side = set.leftBat ? 1 : -1; join('keeper', 'keep', other, v(side * .5, 0, set.spin ? -12.2 : KEEPER.z), 0, 'keeper');
      cast.forEach((c, id) => { if (id === 'keeper' || id.startsWith('at')) { c.far = true; c.label.classList.add('spot', c.label.textContent.split(' ')[0]); } });
      striker.label.classList.add('duo'); f.label.classList.add('duo');
      ringMen = set.spots.filter(s => !s.out && Math.abs(s.z) < 22); if (!ringMen.length) ringMen = set.spots; wide = true; size(2.4);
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

  /** Over n of the plan: this player bowls one ball, the rest field. */
  function bowlOver(id, n) {
    if (middle !== 'field') {
      leave(); enterMiddle('field', rival);
      people.forEach((p, k) => { if (p.at === 11) p.g.visible = false; else if (p.pose === 'keep') send(p, KEEPER, 0); else if (k !== id) posts.push(k); });
    } else if (id !== bowler) { const i = posts.indexOf(id); if (i >= 0) posts[i] = bowler; }
    const want = n <= 6 ? 'tight' : 'spread';
    if (want !== field) setField(want);
    else if (bowler && bowler !== id) { const [x, z] = FIELD[field][posts.indexOf(bowler)], to = v(x, 0, z); send(people.get(bowler), to, facing(to)); }
    bowler = id; const [x, z] = FIELD[field][count++ % 4];     // played to someone in the ring
    deliver(people.get(id), v(x, .08, z)); mark();
  }
  function lineUp() { if (middle) { leave(); people.forEach((p, k) => place(k, p.at, false)); mark(); } }

  /* ---------- camera ---------- */
  // Where the camera stands for each section of the page, in page order: [eye, target, field of view].
  const TOUR = [null,
    [v(-15, 2.3, 23.5), v(1, 1.1, 13.5), 40],      // team sheet: along the line of players
    [v(17.5, 1.5, 21), v(8, 1.5, 12.5), 42],       // squad changes: beside the Impact Player
    [v(3.4, 2.5, 27), v(-1.2, 1.1, 0), 36],        // bowling: over the bowler's shoulder
    [v(46, 66, 84), v(0, 0, 0), 46],               // grounds: the whole ground
    [v(3.1, 1.9, -15.5), v(-1.1, 1.3, 6), 46],     // match plan: from behind the batter
    [v(0, 50, 52), v(0, 0, 3), 50],                // fields: a tactical view
    [v(22, 4, -34), v(-52, 16, 34), 52],           // records: the stands
    [v(1.5, .75, -13.2), v(-.25, .75, 0), 40],     // does it work: stump height
    [v(-50, 27, 50), v(6, 0, -4), 52],             // how it works: under the lights
  ];
  const BALL_AT = new Set([3, 5, 8]);              // sections that bowl one ball on arrival
  let touring = false, step = 0, mix = 0, shown = 0, opener = null, live = null;   // live: the reader is running an innings or a face-off
  function settle() {
    if (live) return;
    const at = Math.round(step + mix);
    if (!touring || at < 3) { lineUp(); shown = at; return; }
    if (at === shown || !people.has(opener)) return;
    if (middle !== 'field' || BALL_AT.has(at)) bowlOver(opener, at < 4 ? 1 : 16);
    shown = at;
  }
  const eyeTo = v(0, 0, 0), lookTo = v(0, 0, 0);
  function glide(dt) {            // follow the scroll position, a little behind it
    const h = home(), of = i => TOUR[i] ?? [h.eye, h.at, narrow ? 60 : 44], a = of(step), b = of(Math.min(step + 1, TOUR.length - 1));
    const t = calm.matches ? Math.round(mix) : ease(mix), k = calm.matches ? 1 : 1 - Math.exp(-dt * 5.5), wider = i => (narrow && i ? 16 : 0);
    eyeTo.lerpVectors(a[0], b[0], t); lookTo.lerpVectors(a[1], b[1], t);
    const fov = a[2] + wider(step) + (b[2] + wider(step + 1) - a[2] - wider(step)) * t;
    const far = camera.position.distanceTo(eyeTo) + controls.target.distanceTo(lookTo) + Math.abs(camera.fov - fov);
    camera.position.lerp(eyeTo, k); controls.target.lerp(lookTo, k); camera.lookAt(controls.target); lens(camera.fov + (fov - camera.fov) * k);
    return far > .01;
  }
  let shot = null;
  const lens = f => { if (camera.fov !== f) { camera.fov = f; camera.updateProjectionMatrix(); } };
  function fly(eye, at, dur = 1.1, fov = narrow ? 60 : 44) {
    if (calm.matches) { lens(fov); camera.position.copy(eye); controls.target.copy(at); controls.update(); wake(); return; }
    shot = { e0: camera.position.clone(), a0: controls.target.clone(), eye, at, f0: camera.fov, fov, t: 0, dur }; controls.enabled = false; wake();
  }
  function frame(dur) {
    if (touring && !live) return wake();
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

  /** Give the camera back: to the scroll position further down the page, or to the team at the top. */
  function release() { if (touring) { shot = null; controls.enabled = false; wake(); } else { controls.enabled = true; frame(1.4); } }

  const ray = new T.Raycaster(), at = new T.Vector2();
  let down = null, rafId = 0, enterTimer = 0, disposed = false, ready = false;
  const onPointerDown = e => { down = [e.clientX, e.clientY]; };
  const onPointerUp = e => {
    if (touring || middle === 'duel' || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const r = canvas.getBoundingClientRect();
    at.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2);
    ray.setFromCamera(at, camera);
    onPick(ray.intersectObjects([...people.values()].map(p => p.g))[0]?.object.userData.id ?? null);
  };
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);

  /* ---------- loop ---------- */
  let last = 0, running = false, visible = true, idle = 0;
  const tmp = v(0, 0, 0);
  function wake() { idle = 0; if (ready && !disposed && !running && visible && !document.hidden) { running = true; last = performance.now(); rafId = requestAnimationFrame(tick); } }
  function tick(now) {
    if (disposed) { running = false; return; }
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
      if (m.jog && p.pose === 'bat') { const c = (m.t * m.dur * 4.4) % 2; dress(p, still('batRun', c > 1 ? 2 - c : c)); }
      else if (m.jog || (rest(p) !== 'bat' && rest(p) !== 'keep')) { const c = (m.t * m.dur * 4.4) % 2; dress(p, still('runAbout', c > 1 ? 2 - c : c)); }
      if (m.t === 1) { p.move = null; p.g.position.copy(m.to); p.g.rotation.y = m.face; dress(p, shape(rest(p))); }
    });
    if (act) busy = film(dt) || busy;
    if (touring && !live) busy = glide(dt) || busy;
    else if (shot) {
      busy = true; shot.t = Math.min(1, shot.t + dt / shot.dur); const e = ease(shot.t);
      camera.position.lerpVectors(shot.e0, shot.eye, e); controls.target.lerpVectors(shot.a0, shot.at, e); camera.lookAt(controls.target); lens(shot.f0 + (shot.fov - shot.f0) * e);
      if (shot.t === 1) { shot = null; controls.enabled = true; controls.update(); }
    } else busy = controls.update() || busy;
    renderer.render(scene, camera);
    const w = canvas.clientWidth, h = canvas.clientHeight, row = [];
    // The names appear when a new team has nearly reached its places, not on top of the heading on the way there.
    if (landing && !(shot && shot.t < .6) && ![...people.values()].some(p => p.move && p.move.t < .7)) landing = false;
    labels.classList.toggle('arriving', landing && !middle);
    for (const [id, p] of [...people, ...cast]) {
      tmp.copy(p.g.position); tmp.y += (h < 480 && !focus ? Math.max(p.height, 1.9) : p.height) * p.g.scale.y + .42; tmp.project(camera);
      const hide = tmp.z > 1 || aerial || p.quiet || (p.far && !wide) || (focus && id !== focus) || (middle && !cast.has(id) && id !== bowler);
      p.label.style.visibility = hide ? 'hidden' : 'visible';
      let x = (tmp.x + 1) / 2 * w;
      if (p.far) { const half = (p.wide ||= p.label.offsetWidth) / 2 + 4; x = Math.max(half, Math.min(w - half, x)); }
      const y = (1 - tmp.y) / 2 * h, apart = !hide && !middle && h >= 480; if (apart && !p.box?.[0]) p.box = [p.label.offsetWidth, p.label.offsetHeight];   // 0 while the names are hidden
      row.push({ p, x, y, apart, w: p.box?.[0], h: p.box?.[1] });
    }
    spread(row.filter(t => t.apart), w);              // on a sideways phone the names stand in two rows instead, see style.css
    for (const { p, x, y } of row) p.label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    idle = busy ? 0 : idle + 1;
    if (idle < 20 && visible && !document.hidden && !disposed) rafId = requestAnimationFrame(tick); else running = false;
  }
  controls.addEventListener('change', wake); controls.addEventListener('start', wake);
  document.addEventListener('visibilitychange', wake);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); });
  io.observe(canvas);

  let sized = false;
  function resize() {
    if (disposed) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    const was = narrow; narrow = w / h < 1.05; camera.updateProjectionMatrix(); slots = layout();
    people.forEach(p => { delete p.box; });
    if (sized) {
      cast.forEach(c => { delete c.wide; });
      if (was !== narrow && !middle) people.forEach((p, id) => place(id, p.at, true));
      frame(.01);
    }
    sized = true; wake();
  }
  resize();
  document.fonts?.ready.then(() => { people.forEach(p => { delete p.box; }); if (!disposed) wake(); });   // the tags' own letters make them wider or narrower
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  return {
    setTeam, setTheme,
    versus(other) { rival = other; },
    /** Bowl over n of the plan. null brings the team back. */
    bowl(id, n) {
      if (!id) { live = null; if (touring) { shown = 0; settle(); } else lineUp(); release(); return; }
      const fresh = !live; live = { id, n }; controls.enabled = true; bowlOver(id, n); if (fresh) frame(1.4);
    },
    /** How far the reader has scrolled: section i, and how much of the way (0 to 1) to the next one. */
    tour(i, t) {
      step = i; mix = t;
      const on = i + t > .02;
      if (on !== touring) { touring = on; if (!live) { shot = null; if (on) controls.enabled = false; else { lineUp(); release(); } } }
      settle(); wake();
    },
    /** One batter against one bowler. set: {spots: [{name, x, z, out}], leftBat, leftArm, spin}. Call again to bowl again. */
    duel(kit, batter, foe, set) {
      live = { duel: true }; controls.enabled = true; leave(); enterMiddle('duel', kit, batter, foe, set); mark(); this.again();
    },
    whole(on) { wide = on; size(on ? 2.4 : 1.12); frame(1.4); },
    again() { const { x, z } = ringMen[count++ % ringMen.length]; deliver(cast.get('foe'), v(x, .08, z)); },
    endDuel() { if (middle !== 'duel') return; live = null; leave(); mark(); shown = 0; settle(); release(); },
    focus(id) { focus = id; aerial = false; mark(); frame(); },
    aerial(on) { aerial = on; if (on) focus = null; mark(); frame(); },
    enter() {
      // The graphics programs are built in the background first. Drawing at once would freeze a weak phone while it waits for them.
      labels.style.display = 'none';                                                     // the names have no place until the first frame
      renderer.compileAsync(scene, camera).catch(() => {}).then(() => { ready = true; labels.style.display = ''; wake(); });
      enterTimer = setTimeout(() => { if (!disposed) prepare(); }, calm.matches ? 0 : 3500);   // after the opening camera move
      const h = home();
      if (calm.matches || touring) { frame(); return; }
      camera.position.set(52, 62, 112); controls.target.set(0, 2, 0); fly(h.eye, h.at, 3.4); landing = true;
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(enterTimer);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', wake);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      controls.removeEventListener('change', wake);
      controls.removeEventListener('start', wake);
      controls.dispose();
      [...people.values(), ...cast.values()].forEach(p => { scene.remove(p.g); p.label.remove(); });
      people.clear(); cast.clear();
      renderer.dispose();
    },
  };
}
