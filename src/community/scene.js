/* The 3D ground above a room. Match rooms have a side at each end of the pitch, player rooms have the player, groups have
   everyone in a row. It draws only while something moves. */
import * as T from '../engine/vendor/three.js';
import { POSES, calm, createGround, prepare, shape, still, v } from '../engine/ground.js';

const now = () => performance.now() / 1000, part = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const ARMS_UP = { ...POSES.bat, elbows: [v(-.36, 1.62, .06), v(.36, 1.62, .06)], hands: [v(-.4, 1.95, .1), v(.4, 1.95, .1)] };
const CONTACT = .75, END = { six: 3.6, four: 3, out: 2.6, howzat: 1.9, cheer: 1.3 };

/** onSeats gets where each named person stands, as shares of the picture's width and height. */
export function createScene(canvas, onSeats) {
  const { renderer, scene, camera, stumps, figure, dress, paintCrowd, setTheme } = createGround(canvas);
  const ball = new T.Mesh(new T.SphereGeometry(.13, 16, 12), new T.MeshStandardMaterial({ color: '#c0202a', roughness: .4 }));
  ball.visible = false; scene.add(ball);
  const eye = v(0, 0, 0), aim = v(0, 0, 0), look = v(0, 0, 0);
  let cast = [], kind = '', act = null, raf = 0, idle = 0, gone = false;

  const rest = p => { p.f.g.position.copy(p.at); p.f.g.rotation.y = p.face; dress(p.f, shape(p.pose)); };
  function frame() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    const aspect = camera.aspect = w / h, wide = aspect > 2.8;
    const span = (across, far) => Math.atan(across / aspect / 2 / far) * 360 / Math.PI;       // field of view that fits so many metres
    if (kind === 'match') {
      if (wide) { eye.set(25, 2.4, 0); aim.set(0, 2.2, 0); camera.fov = span(25, 25); }
      else { eye.set(3.4, 2.3, -15.2); aim.set(.35, 1.25, 0); camera.fov = 26; }              // over the shoulder: side on would be too small
    } else {
      const people = kind === 'group' ? cast.length * 1.7 + 1 : 3;
      eye.set(0, 1.7, 21); aim.set(kind === 'player' && wide ? -2.6 : 0, 1.35, 9); camera.fov = Math.max(span(people, 12), 15.5);
    }
    camera.updateProjectionMatrix(); look.copy(aim); draw();
    onSeats(cast.filter(p => p.name).map(p => { const q = p.at.clone().setY(0).project(camera); return { name: p.name, x: (q.x + 1) / 2, y: (1 - q.y) / 2 }; }));
  }
  function draw() { camera.position.copy(eye); camera.lookAt(look); renderer.render(scene, camera); }
  function reset() { cast.forEach(rest); stumps.forEach(s => { s.rotation.x = 0; }); ball.visible = false; look.copy(aim); }

  /** room: from roomFor(). people: [{name, team, pose}] for a player or group room. */
  function set(room, people) {
    act = null; cancelAnimationFrame(raf);
    cast.forEach(p => scene.remove(p.f.g));
    kind = room.kind;
    const make = (team, pose, x, z, face, rest = {}) => { const f = figure(team); scene.add(f.g); return { f, team, pose, at: v(x, 0, z), face, ...rest }; };
    cast = kind === 'match'
      ? room.teams.flatMap((t, i) => {
        const s = i ? -1 : 1, face = i ? 0 : Math.PI;
        return [make(t, i ? 'bat' : 'bowl', 0, 8.7 * s, face, { lead: true }), ...[[-6, 10], [-9, 7], [-7, 4.2]].map(([x, z]) => make(t, 'field', x, z * s, face + .5 * s))];
      })
      : people.map((p, i) => make(p.team, p.pose, (i - (people.length - 1) / 2) * 1.7, 9, 0, { name: p.name, lead: !i }));
    paintCrowd(room.teams[0]); reset(); frame();
  }

  /** six, four, out, howzat or cheer, by a supporter of team. */
  function play(name, team) {
    if (calm.matches || !cast.length) return;
    reset();
    const ours = cast.filter(p => p.team === team), leads = cast.filter(p => p.lead), mine = leads.find(p => p.team === team) ?? leads.at(-1);
    const other = leads.find(p => p !== mine), hits = name === 'six' || name === 'four', bowled = name === 'out' && other;
    const batter = hits ? mine : bowled ? other : null;
    act = { name: hits || bowled ? name : name === 'out' ? 'howzat' : name, t0: now(), batter, bowler: batter && (hits ? other : mine), crowd: ours.length ? ours : cast };
    act.dir = batter ? Math.cos(batter.face) : 1;                                             // the way the batter faces along the pitch
    cancelAnimationFrame(raf); tick();
  }
  function party(t, jump) {
    act.crowd.forEach((p, i) => {
      if (p === act.batter) return;
      dress(p.f, t < act.over ? shape('cheer', 'field', ARMS_UP) : shape(p.pose));
      p.f.g.position.y = t < act.over && jump ? Math.abs(Math.sin(t * 7 + i)) * .32 : 0;
    });
  }
  function tick() {
    if (!act || gone) return;
    const t = now() - act.t0, { batter, bowler, name, dir } = act, over = END[name];
    if (t > over) { act = null; reset(); draw(); return; }
    act.over = over - .3;
    if (batter) {
      const from = batter.at, start = from.z + dir * 17, end = name === 'out' ? from.z - dir * 1.36 : from.z + dir * .5, k = part(t, .1, CONTACT), s = t - CONTACT;
      if (bowler) dress(bowler.f, t < .25 ? still('over', part(t, 0, .2)) : still('follow', part(t, .25, .6)));
      ball.visible = t > .1;
      if (s < 0) ball.position.set(from.x + .3 * (1 - k), k < .7 ? 2.1 * (1 - (k / .7) ** 2) + .05 : .05 + Math.sin((k - .7) / .3 * 1.9) * .55, start + (end - start) * k);
      else if (name === 'six') ball.position.set(from.x - 19 * s, .7 + 17 * s - 4.9 * s * s, end + dir * 9 * s);
      else if (name === 'four') ball.position.set(from.x - 24 * s, .09 + Math.abs(Math.sin(s * 9)) * .5 / (1 + 3 * s), end + dir * 6 * s);
      else ball.position.set(from.x + .4 * s, Math.max(.09, .6 - 2 * s), end - dir * Math.min(4, 5 * s));
      dress(batter.f, t < .5 ? still('lift', t / .5) : s < 0 ? still('hit', part(t, .55, CONTACT)) : s < 1.5 ? still('drive', part(s, 0, .2)) : still('back', part(s, 1.5, 2)));
      if (name === 'out' && s > 0) stumps.forEach((p, i) => { if ((p.position.z < 0) === (from.z < 0)) p.rotation.x = -dir * part(s, 0, .18) * (.5 + .22 * (i % 3)); });
      if (s > .25) party(t - CONTACT - .25, true);
      if (kind === 'match' && name !== 'out' && s > 0) look.lerp(s < 2 ? ball.position : aim, s < 2 ? .07 : .12);
    } else party(t, name === 'cheer');
    draw(); raf = requestAnimationFrame(tick);
  }

  const watch = new ResizeObserver(() => { if (cast.length) frame(); });
  watch.observe(canvas);
  idle = setTimeout(() => { if (!gone) prepare(); }, 1500);
  return {
    set, play,
    light(day) { setTheme(day); if (cast.length && !act) draw(); },
    dispose() { gone = true; cancelAnimationFrame(raf); clearTimeout(idle); watch.disconnect(); renderer.dispose(); },
  };
}
