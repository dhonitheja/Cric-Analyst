/* The two-player match: screens, controls and the 3D replay. Physics and rules are in sim.js, the connection in link.js. */
import * as T from './vendor/three.js';
import { KIT, calm, createGround, prepare, shape, still, v } from './ground.js';
import { MODES, spotsFor } from './fields.js';
import * as C from './sim.js';
import { pie } from './pie.js';
import { connect, joinMatch, newMatch } from './link.js';

const $ = id => document.getElementById(id), now = () => performance.now() / 1000;
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const SHORT = { attack: 'Attack', standard: 'Balanced', defend: 'Defend' };
const part = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const data = await (await fetch('data.json')).json();

/* ---------- talking to the other player ---------- */
const loadMatch = () => { try { return JSON.parse(sessionStorage.getItem('match') || 'null'); } catch { return null; } };
const saveMatch = m => { try { sessionStorage.setItem('match', JSON.stringify(m)); } catch {} };
const clearMatch = () => { try { sessionStorage.removeItem('match'); } catch {} };
let me = loadMatch(), S = null, who = [0, false, false], ready = false, link = null, early = [];
const send = m => (link ? link.send(m) : early.push(m));
function enter(match) {
  me = match; ready = false; link = null; early = []; who = [0, false, false]; let old = 0, seen = 0;
  const save = () => saveMatch(me);
  save();
  const on = {
    start(seed, n) { S = C.fresh(seed); old = n; send({ k: 'name', name: $('name').value }); if (!old) draw(); },
    say(m) { seen++; take(m, seen <= old); if (seen === old) resume(); },
    who(w) { who = w; draw(); },
    ready() { ready = true; draw(); },
    fail(text) { clearMatch(); me = S = act = link = null; $('error').textContent = text; draw(); },
  };
  link = connect(me, on, save); early.splice(0).forEach(send); draw();
}

/* ---------- who is who ---------- */
const batting = () => S.bat === me.seat, club = i => data.teams[S.teams[i]], inn = () => S.score[S.bat];
const order = i => club(i).sheets[''].BAT_FIRST.order, bowlersOf = i => [...new Set(club(i).sheets[''].BAT_FIRST.sequence)];
const batter = k => club(S.bat).players[order(S.bat)[k]], bowlerNow = () => club(1 - S.bat).players[inn().bowlers.at(-1)];
const rightSide = () => (batter(inn().striker).hand === 'L' ? -1 : 1);
let mode = 'standard', kind = 'straight', aim = { x: -.2, z: -4 }, aimSide = 1, shot = { type: 'ground', angle: 0 }, act = null, shown = 0;
function fieldNow() {
  const r = bowlerNow(), at = spotsFor(data.fields, batter(inn().striker), r, inn().balls < 6 ? 'MID' : 'DEATH', mode).map(p => [p.x, p.z, '']);
  return [...at, [(/left/i.test(r.style) ? 1 : -1) * .75, 6.6, 'bowler'], [-.5 * rightSide(), r.kind === 'pace' ? -17.5 : -11.8, 'keeper']];
}

/* ---------- messages ---------- */
function take(m, old) {
  if (m.k === 'team' && !Object.hasOwn(data.teams, m.team)) return;
  if (m.k === 'bowler' && !(S.teams[0] && bowlersOf(1 - S.bat).includes(m.id))) return;
  const was = S; S = C.next(S, m);
  if (m.k === 'field' && MODES.includes(m.mode) && m.by !== S.bat && S.phase === 'ready') { mode = m.mode; if (!old) { place(); draw(); } return; }
  if (m.k === 'run' && act?.out && m.by === S.bat && !batting()) act.calls.push(m.t);
  if (S === was || old) return;
  if (m.k === 'runup') act = { t0: now(), calls: [], mine: batting() };
  if (m.k === 'ball') { act ??= { t0: now() - C.RELEASE, calls: [], mine: batting() }; act.d = m.d; if (MODES.includes(m.d.mode)) mode = m.d.mode; act.field = fieldNow(); }
  if (m.k === 'hit' && act && !act.out) { act.out = m.out; act.angle = m.angle; }
  if (m.k === 'done') finish(m.r);
  else if (m.k === 'bowler') { act = null; place(); }
  draw();
}
/** After a refreshed page has caught up, finish whatever was going on. */
function resume() {
  if (S.phase !== 'teams' && S.phase !== 'toss' && S.phase !== 'over' && inn().bowlers.length) place();
  if (S.phase === 'runup' && !batting()) bowlIt(null);
  if (S.phase === 'ball') { act = { t0: now() - C.RELEASE, d: S.ball, calls: [], mine: batting() }; if (MODES.includes(S.ball.mode)) mode = S.ball.mode; act.field = fieldNow(); }
  if (S.phase === 'live' && batting()) send({ k: 'done', r: C.verdict(S.ball, batter(inn().striker), S.out, [], S.freeHit) });
  draw();
}
const WORDS = { 0: 'No run', 1: 'One run', 2: 'Two runs', 3: 'Three runs', 4: 'Four', 5: 'Five runs', 6: 'Six' };
function finish(r) {
  const big = r.wicket ? `Out, ${r.wicket}` : r.extra === 'wide' ? 'Wide' : r.extra ? (r.runs ? `No-ball and ${r.runs}` : 'No-ball') : r.boundary ? WORDS[r.runs] : r.dropped ? `Dropped. ${WORDS[r.runs]}` : WORDS[r.runs];
  $('call').innerHTML = esc(big) + (S.freeHit ? '<small>Free hit next</small>' : act?.err !== undefined && r.how !== 'left' ? `<small>${timing(act.err)}</small>` : '');
  const mine = shown = Math.random();
  setTimeout(() => { if (shown !== mine) return; $('call').textContent = ''; act = null; if (S.phase !== 'over' && S.phase !== 'bowler') place(); draw(); }, 1900);
}
const timing = e => (Math.abs(e) < .045 ? 'Timed perfectly' : `${Math.abs(e).toFixed(2)} s too ${e < 0 ? 'early' : 'late'}`);

/* ---------- screens ---------- */
function draw() {
  const step = !me ? 'start' : !S ? 'joining' : who[0] < 2 ? 'invite' : { teams: 'squads', toss: 'toss', bowler: 'attack', over: 'finish' }[S.phase];
  const hold = act && (S?.phase === 'bowler' || S?.phase === 'over'), playing = S && !['teams', 'toss'].includes(S.phase) && who[0] === 2;
  for (const id of ['start', 'joining', 'invite', 'squads', 'toss', 'attack', 'finish']) $(id).hidden = id !== step;
  $('card').hidden = !step || !!hold;
  if (S) document.body.dataset.team = S.teams[me.seat] ?? 'mi';
  const gone = S && who[0] === 2 && !who[2 - me.seat];
  $('away').hidden = !gone; if (gone) $('away').textContent = `${S.names[1 - me.seat]} has lost the connection. The match waits for them.`;
  $('board').hidden = !playing; if (playing) drawBoard();
  $('bowling').hidden = !(playing && !batting() && ['ready', 'runup'].includes(S.phase) && (!act || S.phase === 'runup'));
  $('batting').hidden = !(playing && batting() && ['ready', 'runup', 'ball', 'live'].includes(S.phase) && inn().bowlers.length);
  if (step === 'invite') { $('link').textContent = invitation(); $('room').textContent = me.room; $('waiting').textContent = ready ? 'Waiting for them to join. Keep this page open.' : 'Getting the match ready.'; $('share').disabled = !ready; }
  if (step === 'squads') {
    const mine = S.teams[me.seat], theirs = S.teams[1 - me.seat], other = S.names[1 - me.seat];
    $('picked').textContent = theirs ? `${other} picked ${data.teams[theirs].name}.` : mine ? `Waiting for ${other} to pick.` : '';
    $('sides').innerHTML = Object.entries(data.teams).map(([k, t]) => `<button type="button" data-k="${k}" aria-pressed="${k === mine}" ${k === theirs ? 'disabled' : ''}><i style="background:${KIT[k].shirt}"></i>${esc(t.name)}</button>`).join('');
  }
  if (step === 'toss') { const won = S.tossWon === me.seat; $('tosshead').textContent = won ? 'You won the toss' : `${S.names[S.tossWon]} won the toss and is choosing`; $('choose').hidden = !won; }
  if (step === 'attack') {
    const last = inn().bowlers.at(-1), all = club(1 - S.bat).players;
    $('attackhead').textContent = batting() ? `${S.names[1 - S.bat]} is choosing a bowler` : 'Who bowls this over?';
    $('attacknote').textContent = S.innings && !inn().balls ? `Innings break. ${club(S.bat).name} need ${S.score[1 - S.bat].runs + 1} to win.` : last ? 'The same bowler cannot bowl twice in a row.' : `${club(S.bat).name} are batting.`;
    $('crease').innerHTML = [inn().striker, inn().partner].map(batter).filter(Boolean).map(p => `<div><h3>${esc(p.name)}</h3>${pie(p.world?.split, p.world?.faced)}</div>`).join('');
    $('bowlers').innerHTML = batting() ? '' : bowlersOf(1 - S.bat).filter(p => p !== last).map(p => `<button type="button" data-p="${esc(p)}">${esc(all[p].name)}<small>${esc(all[p].style)}</small></button>`).join('');
  }
  if (step === 'finish') drawResult();
  if (playing && S.phase !== 'bowler' && S.phase !== 'over') { if (batting()) drawMap(); else drawBowling(); }
}
const mark = b => (b.w ? 'W' : b.x === 'wide' ? (b.r ? `${b.r + 1}wd` : 'wd') : b.x ? (b.r ? `${b.r + 1}nb` : 'nb') : b.r || '0');
function drawBoard() {
  const s = inn(), left = C.OVERS * 6 - s.balls, target = S.innings ? S.score[1 - S.bat].runs + 1 : 0;
  $('team').textContent = club(S.bat).name; $('runs').textContent = `${s.runs}/${s.wickets}`; $('overs').textContent = `${C.overText(s.balls)} of ${C.OVERS} overs`;
  $('need').textContent = S.phase === 'over' ? 'Match over' : target ? `Need ${Math.max(0, target - s.runs)} off ${left}${S.freeHit ? '. Free hit' : ''}` : S.freeHit ? 'Free hit' : `${S.names[S.bat]} batting`;
  let n = 0, from = s.log.length; const full = Math.max(0, Math.ceil(s.balls / 6) - 1) * 6;
  for (let i = s.log.length - 1, legal = s.balls; i >= 0; i--) { if (!s.log[i].x) legal--; if (legal < full) break; from = i; n++; }
  $('balls').innerHTML = s.log.slice(from).map(b => `<li class="${b.w ? 'out' : b.r >= 4 ? 'big' : ''}">${mark(b)}</li>`).join('');
  const name = k => { const p = batter(k), c = s.cards[k]; return p ? [`${p.name.split(' ').at(-1)} ${c?.runs ?? 0} (${c?.balls ?? 0})${k === s.striker ? '*' : ''}`, p.hand === 'L' ? '<abbr title="Left-hand bat">LHB</abbr>' : '<abbr title="Right-hand bat">RHB</abbr>'] : ['', '']; };
  $('pair').innerHTML = [name(s.striker), name(s.partner), s.bowlers.length ? [`v ${bowlerNow().name.split(' ').at(-1)}`, /left/i.test(bowlerNow().style) ? 'left-arm' : 'right-arm'] : ['', '']].map(([a, b]) => `<span>${esc(a)} <small>${b}</small></span>`).join(' ');
}
function drawResult() {
  const w = S.result.winner; $('winner').textContent = w === null ? S.result.text : `${w === me.seat ? 'You win' : `${S.names[w]} wins`} ${S.result.text}`;
  $('cards').innerHTML = [1 - S.bat, S.bat].map(i => { const s = S.score[i];
    return `<table><caption>${esc(club(i).name)} ${s.runs}/${s.wickets} <small>(${C.overText(s.balls)})</small></caption>${Object.entries(s.cards).map(([k, c]) => `<tr><td>${esc(club(i).players[order(i)[k]].name)} <small>${esc(c.out ?? 'not out')}</small></td><td>${c.runs} (${c.balls})</td></tr>`).join('')}<tr><td>Extras</td><td>${s.extras}</td></tr></table>`; }).join('');
}

/* ---------- bowling controls ---------- */
function drawBowling() {
  const balls = C.BALLS[bowlerNow().kind]; if (!balls[kind]) kind = Object.keys(balls)[0];
  const busy = S.phase !== 'ready';
  $('kinds').innerHTML = Object.entries(balls).map(([k, b]) => `<button type="button" data-k="${k}" aria-pressed="${k === kind}" ${busy ? 'disabled' : ''}>${b.name}</button>`).join('');
  $('modes').innerHTML = MODES.map(k => `<button type="button" data-k="${k}" aria-pressed="${k === mode}" ${busy ? 'disabled' : ''}>${SHORT[k]}</button>`).join('');
  $('bowl').textContent = busy ? 'Release' : 'Bowl';
  const s = rightSide(), b = balls[kind], f = C.flight({ ...b, ...aim, arm: /left/i.test(bowlerNow().style) ? 1 : -1 });
  const line = Array.from({ length: 21 }, (_, i) => f.at(f.stumps * i / 20)).map(p => `${p[0].toFixed(2)} ${p[2].toFixed(2)}`).join('L');
  $('pitch').innerHTML = `<rect x="-1.5" y="-11" width="3" height="13.5" fill="#c3a878"/><path d="M-1.32-8.84H1.32M-1.32-10.06H1.32" stroke="#fff" stroke-width=".06"/><path d="M-.11-10.06V-10.5M0-10.06V-10.5M.11-10.06V-10.5" stroke="#5a3b1c" stroke-width=".06"/>`
    + `<path d="M${line}" fill="none" stroke="#a3180f" stroke-width=".07" stroke-dasharray=".25 .2"/><ellipse cx="${.42 * s}" cy="-8.9" rx=".2" ry=".34" fill="${KIT[S.teams[S.bat]].shirt}"/><g fill="none" stroke="#a3180f" stroke-width=".09"><circle cx="${aim.x}" cy="${aim.z}" r=".3"/><path d="M${aim.x - .5} ${aim.z}h1M${aim.x} ${aim.z - .5}v1"/></g>`;
}
function setAim(x, z) { aim = { x: Math.max(C.AIM.x[0], Math.min(C.AIM.x[1], x)), z: Math.max(C.AIM.z[0], Math.min(C.AIM.z[1], z)) }; drawBowling(); }
function point(svg, e) { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); return [p.x, p.y]; }
const aiming = e => { if (S?.phase === 'ready' && (e.type === 'pointerdown' || e.buttons)) setAim(...point($('pitch'), e)); };
$('pitch').addEventListener('pointerdown', aiming); $('pitch').addEventListener('pointermove', aiming);
$('kinds').onclick = e => { const b = e.target.closest('button'); if (b) { kind = b.dataset.k; drawBowling(); } };
$('modes').onclick = e => { const b = e.target.closest('button'); if (b && S.phase === 'ready') send({ k: 'field', mode: b.dataset.k }); };
function bowlIt(tap) {
  if (act) { if (act.sent) return; act.sent = true; }
  send({ k: 'ball', d: { ...C.delivery(bowlerNow(), kind in C.BALLS[bowlerNow().kind] ? kind : Object.keys(C.BALLS[bowlerNow().kind])[0], aim, tap, Math.floor(Math.random() * 2 ** 31)), mode } });
}
let asked = 0;
function pressBowl() {
  if (batting() || !S) return;
  if (S.phase === 'ready' && !act && now() - asked > .6) { asked = now(); send({ k: 'runup' }); }
  else if (S.phase === 'runup' && act && now() - act.t0 > .5) bowlIt(now() - act.t0 - C.CUE);
}
$('bowl').addEventListener('pointerdown', e => { e.preventDefault(); pressBowl(); });      // on press, not on release: timing matters
$('bowl').addEventListener('click', e => { if (!e.detail) pressBowl(); });

/* ---------- batting controls ---------- */
function drawMap() {
  const at = act?.field ?? fieldNow(), a = shot.angle * Math.PI / 180, s = rightSide(), r = shot.type === 'block' ? 5 : shot.type === 'loft' ? 58 : 24;
  const tx = -Math.sin(a) * r * s, ty = 8.75 - Math.cos(a) * r;
  $('map').innerHTML = '<circle r="69" fill="#1f5a26"/><circle r="66" fill="#2f7a34" stroke="#fff" stroke-width=".8"/>'
    + '<path d="M-27.43-10.06A27.43 27.43 0 0 1 27.43-10.06V10.06A27.43 27.43 0 0 1-27.43 10.06Z" fill="rgb(255 255 255/.07)" stroke="#fff" stroke-width=".6" stroke-dasharray="2.5 2.5"/><path d="M-1.5-11h3v22h-3z" fill="#c3a878"/>'
    + at.map(([x, z]) => `<circle cx="${-x}" cy="${-z}" r="2.6" fill="#fff" stroke="#12240f" stroke-width=".8"/>`).join('')
    + `<circle cx="0" cy="8.75" r="7" fill="none" stroke="#ffd23f" stroke-width=".6"/><path d="M0 8.75L${tx.toFixed(1)} ${ty.toFixed(1)}" stroke="#ffd23f" stroke-width="2" stroke-dasharray="${shot.type === 'loft' ? '4 3' : 'none'}"/><circle cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="3" fill="#ffd23f"/>`;
  $('aimed').textContent = act?.out ? (act.out.path.length ? 'Run?' : '') : `${{ ground: 'Along the ground', loft: 'In the air', block: 'Block' }[shot.type]}. Hit when the rings meet.`;
  $('aimed').hidden = !$('aimed').textContent;
  $('run').hidden = !(act?.out?.path.length && S.phase !== 'ready'); $('hit').hidden = !!act?.out;
}
function setShot(x, y) {
  const dx = -x * rightSide(), dz = 8.75 - y, far = Math.hypot(x, Math.max(0, Math.abs(y) - 10.06)) > 27.43;
  shot = Math.hypot(dx, dz) < 7 ? { type: 'block', angle: 0 } : { type: far ? 'loft' : 'ground', angle: Math.atan2(dx, dz) * 180 / Math.PI };
  drawMap();
}
const pointing = e => { e.preventDefault(); if (S && !act?.out && (e.type === 'pointerdown' || e.buttons)) setShot(...point($('map'), e)); };   // the map only aims: aiming must never use up the swing
$('map').addEventListener('pointerdown', pointing); $('map').addEventListener('pointermove', pointing);
for (const id of ['hit', 'ground']) $(id).addEventListener('pointerdown', e => { e.preventDefault(); if (S) swing(); });
$('hit').addEventListener('click', e => { if (!e.detail) swing(); });
const contact = () => act.rel + C.flight(act.d).bat / C.SLOW;
function swing(leave) {
  if (!batting() || !act?.d || act.out || (!leave && !act.rel)) return;
  const err = leave ? undefined : now() - (contact() - C.SWING);
  if (err < -.5) return;                                                         // a stray early tap does not count as the shot
  const out = C.play(act.d, batter(inn().striker), leave ? null : { ...shot, err }, act.field);
  Object.assign(act, { out, err, angle: leave ? undefined : shot.angle, pressed: now() });
  send({ k: 'hit', out, angle: act.angle }); drawMap();
}
function callRun() {
  if (!batting() || !act?.out?.path.length || act.done) return;
  const t = now() - contact(), made = C.running({ ...act.out, end: t, boundary: false, wicket: false }, act.calls);
  if (t < 0 || t > act.out.end || act.calls.length > made.runs + 1) return;      // at most one run waiting
  act.calls.push(t); send({ k: 'run', t });
}
$('run').addEventListener('pointerdown', e => { e.preventDefault(); callRun(); }); $('run').addEventListener('click', e => { if (!e.detail) callRun(); });

const held = new Set();
addEventListener('keyup', e => held.delete(e.key));
addEventListener('blur', () => held.clear());
addEventListener('keydown', e => {
  if (!S || !$('card').hidden || e.ctrlKey || e.metaKey || e.altKey) return;
  const arrow = e.key.startsWith('Arrow'), k = e.key.toLowerCase();
  if (batting()) {
    if (arrow) {
      held.add(e.key); const x = held.has('ArrowRight') - held.has('ArrowLeft'), y = held.has('ArrowUp') - held.has('ArrowDown');
      if ((x || y) && !act?.out) { shot = { type: shot.type === 'block' ? 'ground' : shot.type, angle: Math.atan2(-x * rightSide(), y) * 180 / Math.PI }; drawMap(); }
    } else if (e.repeat) { if (k === ' ') e.preventDefault(); return; }
    else if (k === ' ') swing(); else if (k === 'r') callRun();
    else if (k === 'l' && !act?.out) { shot = { ...shot, type: shot.type === 'loft' ? 'ground' : 'loft' }; drawMap(); }
    else if (k === 'b' && !act?.out) { shot = { type: 'block', angle: 0 }; drawMap(); } else return;
  } else if (arrow && S.phase === 'ready') setAim(aim.x + .1 * ((e.key === 'ArrowRight') - (e.key === 'ArrowLeft')), aim.z + .5 * ((e.key === 'ArrowDown') - (e.key === 'ArrowUp')));
  else if (k === ' ') { if (!e.repeat) pressBowl(); }
  else if (/^[1-4]$/.test(k) && S.phase === 'ready') { const all = Object.keys(C.BALLS[bowlerNow().kind]); if (all[k - 1]) { kind = all[k - 1]; drawBowling(); } } else return;
  e.preventDefault();
});

/* ---------- other buttons ---------- */
$('name').value = localStorage.getItem('name') ?? '';
$('name').onchange = () => localStorage.setItem('name', $('name').value);
const invitation = () => `${location.origin}${location.pathname}?room=${me.room}`;
const leave = () => { link?.close(); clearMatch(); location.href = location.pathname; };
$('cancel').onclick = $('leave').onclick = leave;
$('create').onclick = () => { $('error').textContent = ''; enter(newMatch()); };
$('join').onsubmit = e => { e.preventDefault(); $('error').textContent = ''; enter(joinMatch($('code').value.toUpperCase())); };
$('share').onclick = async () => {
  try { if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'Two-over match', url: invitation() }); else { await navigator.clipboard.writeText(invitation()); $('share').textContent = 'Link copied'; } } catch { /* they closed the share sheet, or can select the link by hand */ }
};
$('sides').onclick = e => { const b = e.target.closest('button'); if (b) send({ k: 'team', team: b.dataset.k }); };
$('choose').onclick = e => { const b = e.target.closest('button'); if (b) send({ k: 'choose', bat: !!b.dataset.bat }); };
$('bowlers').onclick = e => { const b = e.target.closest('button'); if (b) send({ k: 'bowler', id: b.dataset.p }); };
$('again').onclick = () => send({ k: 'again' });

/* ---------- the ground ---------- */
let G; try { G = createGround($('ground')); } catch { $('error').textContent = 'This browser cannot show 3D graphics, which the match needs. Try another browser.'; $('create').disabled = $('join').querySelector('button').disabled = true; throw Error('No WebGL'); }
const { renderer, scene, camera, key, figure, dress } = G;
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); G.setTheme(false); G.paintCrowd('mi');
key.target.position.z = -2; key.position.z = 30;
const ball = new T.Mesh(new T.SphereGeometry(1, 16, 12), new T.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: .45, roughness: .4 }));
const spot = new T.Mesh(new T.RingGeometry(.13, .2, 32).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#d32f1e', transparent: true, opacity: .9, depthWrite: false }));
ball.castShadow = true; ball.visible = spot.visible = false; scene.add(ball, spot);
let men = [], pair = [], kits = '';                          // men: nine fielders, bowler, keeper. pair: striker, partner
function place() {
  const want = S.teams[1 - S.bat] + S.teams[S.bat];
  if (want !== kits) {
    [...men, ...pair].forEach(f => scene.remove(f.g)); kits = want; G.paintCrowd(S.teams[S.bat]);
    const make = (kit, pose) => { const f = figure(kit); f.rest = pose; dress(f, shape(pose)); scene.add(f.g); return f; };
    men = Array.from({ length: 11 }, (_, i) => make(S.teams[1 - S.bat], i === 10 ? 'keep' : 'field')); pair = [0, 1].map(() => make(S.teams[S.bat], 'bat'));
  }
  if (rightSide() !== aimSide) { aimSide = -aimSide; aim.x = Math.max(C.AIM.x[0], Math.min(C.AIM.x[1], -aim.x)); }   // same line to the other hand
  const at = fieldNow();
  men.forEach((f, i) => { const [x, z] = at[i]; f.g.position.set(x, 0, z); f.g.rotation.y = Math.atan2(-x, -8.75 - z); dress(f, shape(f.rest)); f.home = v(x, 0, z); });
  men[9].arm = at[9][0] < 0 ? 1 : -1; men[9].g.scale.x = 1.12 * men[9].arm; men[9].g.position.z = 20.5; men[9].g.rotation.y = Math.PI;
  G.stumps.forEach(s => { s.rotation.x = 0; });
  pair.forEach((f, i) => { const s = batter(i ? inn().partner : inn().striker)?.hand === 'L' ? -1 : 1; f.side = s; f.g.scale.x = 1.12 * s; dress(f, shape('bat')); });
  pair[0].g.position.set(.3 * pair[0].side, 0, -8.75); pair[0].g.rotation.y = -.9 * pair[0].side;
  pair[1].g.position.set(1.9 * men[9].arm, 0, 9.4); pair[1].g.rotation.y = Math.PI - .5 * men[9].arm;   // clear of the bowler's run-up
}
const swingLegs = t => { const c = (t * 4.4) % 2; return c > 1 ? 2 - c : c; };
function bowler(t) {
  const f = men[9], g = f.g, x = -.75 * f.arm, held = !act.rel && t > C.RELEASE ? C.RELEASE : act.rel ? C.RELEASE + now() - act.rel : t, run = part(held, 0, 1.25);
  g.rotation.y = Math.PI;
  g.position.set(x, held < 1.25 ? Math.abs(Math.sin(held * 13)) * .05 : Math.sin(part(held, 1.25, 1.5) * Math.PI) * .16,
    held < 1.25 ? 20.5 - 9.9 * (run * .55 + run * run * .45) : 10.6 - 1.25 * part(held, 1.25, C.RELEASE) - 2.75 * part(held, C.RELEASE, 2.5));
  dress(f, held < 1.25 ? still('run', swingLegs(held)) : held < 1.4 ? still('gather', part(held, 1.25, 1.4)) : held < 1.52 ? still('load', part(held, 1.4, 1.52))
    : held < C.RELEASE ? still('over', part(held, 1.52, C.RELEASE)) : held < 2 ? still('follow', part(held, C.RELEASE, 1.86)) : still('up', part(held, 2, 2.5)));
}
/** Where the ball is, tl seconds after it met the bat. */
function ballAt(out, tl) {
  const n = out.path.length - 1, k = Math.min(n, tl * 30), i = Math.floor(k), a = out.path[i], b = out.path[Math.min(n, i + 1)], p = v(...a).lerp(v(...b), k - i);
  if (out.throwTo && tl > out.at) p.lerp(v(0, .7, out.throwTo), part(tl, out.end - Math.hypot(a[0], a[2] - out.throwTo) / 27, out.end));
  return p;
}
function rally(tl) {                                         // fielders and runners after the ball is hit
  const { out } = act;
  if (out.who !== undefined && tl < out.end) {
    const f = men[out.who], e = out.path.at(-1), to = v(e[0], 0, e[2]), from = f.home, far = from.distanceTo(to), k = part(tl, .3, Math.max(.35, out.at));
    const reach = out.boundary ? Math.min(1, out.at * 6.6 / far) : Math.max(0, 1 - .45 / (far || 1));
    if (far > .6) {
      f.g.position.lerpVectors(from, to, k * reach); f.g.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
      dress(f, k > 0 && k < 1 && far * reach > .8 ? still('runAbout', swingLegs(tl)) : shape(f.rest));
    }
    if (out.throwTo && tl > out.at) f.g.rotation.y = Math.atan2(-to.x, out.throwTo - to.z);
  }
  let free = 0, trip = -1, k = 0;
  for (const c of act.calls) { const s = Math.max(c, free); if (tl < s) break; trip++; k = Math.min(1, (Math.min(tl, out.end) - s) / C.RUN); free = s + C.RUN; }
  if (trip < 0) return;
  pair.forEach((f, i) => {
    const from = (i + trip) % 2 ? 9.2 : -8.75, x = (i ? 1.7 : -1.7) * men[9].arm; f.g.position.set(x, 0, from + (-from * 2) * k);
    if (k < 1) { f.g.rotation.y = from < 0 ? 0 : Math.PI; dress(f, still('batRun', swingLegs(tl))); } else dress(f, shape('bat'));
  });
}
function film() {
  const t = now() - act.t0;
  if (act.d && !act.rel && t >= C.RELEASE) act.rel = now();
  if (!act.sent && !act.d && !act.mine && S.phase === 'runup' && t > C.CUE + .2) bowlIt(null);
  bowler(t);
  if (!act.rel) { dress(pair[0], still('lift', part(t, 1.2, 1.62))); return null; }
  const f = act.f ??= C.flight(act.d), hit = contact(), tl = now() - hit, stroke = act.out && act.angle !== undefined, side = pair[0].side;
  if (act.mine && !act.out && tl > .02) swing(true);
  ball.visible = true; spot.visible = tl < 0; spot.position.set(act.d.x, .04, act.d.z);
  const line = f.at(f.bat)[0];
  if (tl < 0 || !act.calls.length) {
    pair[0].g.position.x = .3 * side + (Math.max(-.9, Math.min(.6, line * side)) * side) * part(tl, -.5, -.05);
    pair[0].g.rotation.y = -.9 * side + (stroke ? act.angle * Math.PI / 360 * side * part(tl, -.16, .1) : 0);
    if (!stroke) dress(pair[0], tl > .4 ? shape('bat') : still('lift', 1));
    else dress(pair[0], tl < 0 ? still('hit', part(tl, -C.SWING, 0)) : tl < 1 ? still('drive', part(tl, 0, .2)) : still('back', part(tl, 1, 1.4)));
  }
  let p;
  if (tl < 0 || !act.out?.path.length) {
    const real = Math.max(0, now() - act.rel) * C.SLOW, stop = act.out?.wicket ? f.stumps : f.bat + (Math.abs(men[10].home.z - C.BAT_Z) - .5) / act.d.speed;
    p = v(...f.at(Math.min(real, stop)));
    if (act.out?.wicket && real >= f.stumps) G.stumps.slice(0, 3).forEach((s, i) => { s.rotation.x = -part(real, f.stumps, f.stumps + .15) * (.5 + i * .25); });
  } else { p = ballAt(act.out, tl); rally(tl); }
  ball.position.copy(p); ball.scale.setScalar(Math.max(.05, Math.min(.4, camera.position.distanceTo(p) * .0045 * camera.fov / 40)));
  if (act.mine && act.out && tl > act.out.end && !act.done) { act.done = true; send({ k: 'done', r: C.verdict(act.d, batter(inn().striker), act.out, act.calls, S.freeHit) }); }
  return act.out?.path.length && tl > 0 ? p : null;
}
/** Two rings where bat meets ball: the outer one closes, and they meet at the moment to press. */
function cue() {
  const left = act?.rel && act.mine && !act.out ? contact() - C.SWING - now() : null, el = $('cue');
  el.hidden = left === null || left < -.15; if (el.hidden) return;
  const p = v(...(act.f ??= C.flight(act.d)).at(act.f.bat)).project(camera);
  el.style.left = `${(p.x + 1) * 50}%`; el.style.top = `${(1 - p.y) * 50}%`; el.classList.toggle('now', Math.abs(left) < .09);
  el.firstChild.style.scale = 1 + Math.max(0, left) * 3;
}
const eye = v(40, 26, 74), look = v(0, 0, 0), to = v(0, 0, 0), aimAt = v(0, 0, 0);
function shootFrom(chased, dt) {
  const bat = act ? act.mine : S && batting();              // the innings can change while the last ball is still on screen
  const tall = camera.aspect < 1, live = S && S.teams[0] && men.length && !['teams', 'toss', 'over'].includes(S.phase);
  let fov = 40, quick = 2.2;
  if (!live) { const a = calm.matches ? .6 : now() * .03; to.set(Math.sin(a) * 62, 24, Math.cos(a) * 62); aimAt.set(0, 2, 0); }
  else if (chased) { to.set(0, 9, bat ? -24 : 32); aimAt.copy(chased); fov = Math.max(16, Math.min(46, 900 / to.distanceTo(chased))); quick = 5; if (tall) fov *= 1.3; }
  else if (bat) { to.set(-.6 * (pair[0].side ?? 1), 2.6, -14.8); aimAt.set(0, tall ? -.3 : .8, 4); fov = tall ? 52 : 40; quick = 4; }
  else { to.set(0, 4.2, 27); aimAt.set(0, tall ? -1.5 : 0, -6); fov = tall ? 26 : 20; quick = 4; }
  const k = calm.matches && !chased ? 1 : 1 - Math.exp(-dt * quick);
  eye.lerp(to, k); look.lerp(aimAt, k); camera.position.copy(eye); camera.lookAt(look);
  camera.fov += (fov - camera.fov) * k; camera.updateProjectionMatrix();
  if (men.length) men[10].g.visible = !(live && bat && !chased && men[10].g.position.z > -14);   // a keeper standing up would block the view
}
let last = now();
function tick() {
  const dt = Math.min(.05, now() - last); last = now();
  let chased = null;
  if (act && men.length) chased = film(); else ball.visible = false;
  if (!act && S?.phase === 'ready' && men.length && !batting()) { spot.visible = true; spot.position.set(aim.x, .04, aim.z); } else if (!act) spot.visible = false;
  $('meter').firstChild.style.width = `${act && S?.phase === 'runup' ? part(now() - act.t0, .3, C.CUE + .2) * 100 : 0}%`;
  shootFrom(chased, dt); cue(); renderer.render(scene, camera); requestAnimationFrame(tick);
}
const zone = t => part(t, .3, C.CUE + .2) * 100; Object.assign($('meter').lastChild.style, { left: `${zone(C.CUE - .05)}%`, width: `${zone(C.CUE + .05) - zone(C.CUE - .05)}%` });
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize(); setTimeout(() => prepare(), 1500);
document.body.dataset.team = 'mi';
const invited = new URLSearchParams(location.search).get('room'); if (invited) $('code').value = invited.slice(0, 6).toUpperCase();
const code = invited && /^[A-Za-z]{6}$/.test(invited) ? invited.toUpperCase() : '';
if (code && me && me.room !== code && me.seat === 0 && !me.guest) { clearMatch(); me = null; }
if (me) enter(me); else draw();
tick();

for (const b of [$('create'), $('join').querySelector('button')]) b.disabled = false;   // they do nothing until this file has loaded
$('create').textContent = 'Start a match';
