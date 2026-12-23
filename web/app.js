// Page logic. Everything shown comes from data.json, written by scripts/export_web.py.
import { fieldFor, phaseOf } from './fields.js';
import { pie } from './pie.js';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const signed = n => (n > 0 ? '+' : n < 0 ? '\u2212' : '') + Math.abs(n);
const PHASES = [['PP', 'Powerplay', 6], ['MID', 'Middle overs', 9], ['DEATH', 'Last five', 5]];
const TOSS = { BAT_FIRST: 'Bat first', BOWL_FIRST: 'Bowl first' };
const SHORT = { csk: 'Chennai', dc: 'Delhi', gt: 'Gujarat', kkr: 'Kolkata', lsg: 'Lucknow', mi: 'Mumbai', pbks: 'Punjab', rcb: 'Bengaluru', rr: 'Rajasthan', srh: 'Hyderabad' };
// What a scoreboard would call them, where the last name alone would not do.
const CALLED = { 'SA Yadav': 'Suryakumar', 'Tilak Varma': 'Tilak', 'Noor Ahmad': 'Noor', 'SN Khan': 'Sarfaraz', 'Ashwani Kumar': 'Ashwani', 'Naman Dhir': 'Naman', 'Arshdeep Singh': 'Arshdeep', 'Avesh Khan': 'Avesh', 'RA Bawa': 'Bawa',
  'AR Patel': 'Axar', 'Ashutosh Sharma': 'Ashutosh', 'Mukesh Kumar': 'Mukesh', 'V Nigam': 'Vipraj', 'Rashid Khan': 'Rashid', 'Washington Sundar': 'Washington',
  'M Prasidh Krishna': 'Prasidh', 'Ashok Sharma': 'Ashok', 'HV Patel': 'Harshal', 'Arshad Khan': 'Arshad', 'J Yadav': 'Jayant', 'RK Singh': 'Rinku',
  'Ramandeep Singh': 'Ramandeep', 'CV Varun': 'Varun', 'Harshit Rana': 'Harshit', 'Yudhvir Singh': 'Yudhvir', 'DS Rathi': 'Digvesh', 'Kuldeep Yadav': 'Kuldeep',
  'MP Yadav': 'Mayank', 'Prince Yadav': 'Prince', 'Mohsin Khan': 'Mohsin', 'Akash Singh': 'Akash', 'Shahbaz Ahmed': 'Shahbaz', 'MD Choudhary': 'Mukul',
  'Shashank Singh': 'Shashank', 'P Simran Singh': 'Prabhsimran', 'Priyansh Arya': 'Priyansh', 'HH Pandya': 'Hardik', 'Vijaykumar Vyshak': 'Vyshak', 'Musheer Khan': 'Musheer',
  'Aman Hakim Khan': 'Aman', 'Akash Deep': 'Akash Deep', 'Sandeep Sharma': 'Sandeep', 'Brijesh Sharma': 'Brijesh', 'Yash Raj Punja': 'Punja', 'KH Pandya': 'Krunal',
  'B Kumar': 'Bhuvneshwar', 'Rasikh Salam': 'Rasikh', 'Suyash Sharma': 'Suyash', 'JM Sharma': 'Jitesh', 'Abhinandan Singh': 'Abhinandan', 'M Shahrukh Khan': 'Shahrukh',
  'Abhishek Sharma': 'Abhishek', 'Nithish Kumar Reddy': 'Nitish', 'R Smaran': 'Smaran', 'Shivang Kumar': 'Shivang', 'KK Ahmed': 'Khaleel', 'R Ravindra': 'Rachin',
  'Ravi Singh': 'Ravi' };
const THIN = 60;   // recency-weighted balls; below this a rating is mostly assumption

const data = await fetch('data.json').then(r => { if (!r.ok) throw new Error(`data.json: ${r.status}`); return r.json(); });
const photos = await fetch('photos.json').then(r => (r.ok ? r.json() : {})).catch(() => ({}));
const TEAM_SHIRT = { csk: '#e0ac00', dc: '#2a62d6', gt: '#26375f', kkr: '#552f98', lsg: '#b3182c', mi: '#0b5cad', pbks: '#d8232a', rcb: '#c8102e', rr: '#e4458f', srh: '#f26a1b' };
const initials = name => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
const avatarSvg = (name, teamKey) => {
  const bg = TEAM_SHIRT[teamKey] ?? '#2a3548';
  return `<svg viewBox="0 0 64 64" aria-hidden="true">
    <rect width="64" height="64" rx="14" fill="${bg}"/>
    <circle cx="32" cy="21" r="9.5" fill="rgb(255 255 255 / .24)"/>
    <path d="M12 60c2-15 11-23 20-23s18 8 20 23z" fill="rgb(255 255 255 / .20)"/>
    <text x="32" y="42" text-anchor="middle" fill="#fff" font-family="Barlow, sans-serif" font-weight="700" font-size="22">${esc(initials(name))}</text>
  </svg>`;
};
/** A player's photo over their initials, so a missing or broken photo still leaves the initials. */
const avatar = (p, name, teamKey, cls) => `<span class="avatar ${cls}">${avatarSvg(name, teamKey)}${photos[p] ? `<img src="${esc(photos[p].file)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : ''}</span>`;
const link = (to, words) => to ? `<a href="${esc(to)}" target="_blank" rel="noopener noreferrer">${esc(words)}</a>` : esc(words);
const credit = ({ author, licence, terms, source }) => `${link(source, author)}, ${link(terms, licence)}`;
const photoCredit = p => photos[p] ? `<p class="photo-credit">Photo: ${credit(photos[p])}, cropped</p>` : '';
const state = {
  team: 'mi', toss: 'BAT_FIRST', out: '', swapped: false, picked: null,
  foe: 'csk', side: 'mi', phase: 'PP', plan: '', match: '',
  score: { over: 0, runs: 0, wickets: 0, target: 180, fresh: false },
  whole: true, aerial: false, over: 0, lastDuel: {}, venue: data.venues.most.mi, pieAt: '',
};
let stage = null;

const squad = () => data.teams[state.team].players;
const sheetFor = out => data.teams[state.team].sheets[out][state.toss];
const sheet = () => sheetFor(state.out);
const full = p => esc(squad()[p].name);
function surname(p, players = squad()) {
  if (CALLED[p]) return CALLED[p];
  const parts = players[p].name.split(' '), last = parts.slice(1).join(' ') || parts[0];
  const twins = Object.values(players).filter(q => q.name.endsWith(' ' + last)).length > 1;
  return esc(twins ? parts[0] : last);
}
function role(p) {
  const q = squad()[p];
  // under 30 balls with bat and ball together, the data cannot say what someone does
  const job = q.keeper ? 'Keeper' : q.faced + q.balls < 30 ? 'Little IPL data'
    : !q.bowls && q.balls > q.faced ? 'Bowler, little recent data' : q.bowls && q.slot < 8 ? 'All-rounder' : q.bowls ? 'Bowler' : 'Batter';
  return job + (q.overseas ? ', overseas' : '') + (q.captain ? ', captain' : '');
}

/* The eleven on the field in batting-order places, then whoever is off it. */
function lineup() {
  const s = sheet(), eleven = [...s.order];
  const batsAsImpact = state.toss === 'BOWL_FIRST';       // then the order already holds the Impact Player
  const at = eleven.indexOf(batsAsImpact ? s.impact : s.replaced);
  eleven[at] = state.swapped ? s.impact : s.replaced;
  return { eleven, off: state.swapped ? s.replaced : s.impact, at, number: i => (i === at && batsAsImpact !== state.swapped ? '' : i + 1) };
}

function segment(el, items, current, pick, disabled = false) {
  el.replaceChildren(...items.map(([key, text, title]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = text; b.dataset.key = key; b.disabled = disabled;
    if (title) { b.title = title; b.setAttribute('aria-label', title); }
    b.setAttribute('aria-pressed', key === current);
    b.onclick = () => { if (!disabled) { pick(key); el.querySelector(`[data-key="${key}"]`)?.focus(); } };
    return b;
  }));
}

const otherSide = k => (k === state.team ? state.foe : state.team);
function dropdown(el, keys, current, pick) {
  el.innerHTML = keys.map(k => `<option value="${k}">${esc(data.teams[k].name)}</option>`).join('');
  el.value = current; el.onchange = () => pick(el.value);
}
function chooseTeam(k) {
  if (k === state.team) return;
  if (k === state.foe) state.foe = state.team;
  Object.assign(state, { team: k, side: k, venue: data.venues.most[k], out: '', swapped: false, picked: null });
  draw(); drawDuels(); stage?.focus(null);
}

const leagueAvg = toss => {
  const keys = Object.keys(data.teams);
  return keys.reduce((sum, k) => sum + data.teams[k].sheets[''][toss].score, 0) / keys.length;
};
const fmtSigned = (n, d = 1) => `${n > 0 ? '+' : n < 0 ? '\u2212' : ''}${Math.abs(n).toFixed(d)}`;
function drawStage() {
  const s = sheet(), l = lineup(), P = squad();
  const osCount = [...new Set([...s.xi, s.impact])].filter(p => P[p].overseas).length;
  const avg = leagueAvg(state.toss), rel = s.score - avg;
  $('lede').textContent = `${data.teams[state.team].name}, IPL ${data.teams[state.team].season}, if they ${state.toss === 'BAT_FIRST' ? 'bat' : 'bowl'} first.${document.body.classList.contains('flat') ? '' : ' Tap a player to see why they are in, or drag to look around.'}`;
  $('hero-kpis').innerHTML = [
    ['Team', state.team.toUpperCase(), data.teams[state.team].name],
    ['Vs avg', `${fmtSigned(rel)} runs`, `Relative to the 10-team average (${fmtSigned(avg)}). Raw shrunk score: ${fmtSigned(s.score)}.`],
    ['Overseas', `${osCount} / 4`, 'Overseas players across XI + Impact Player'],
    ['Bowlers', `${Object.keys(s.overs).length}`, 'Bowlers used across 20 overs'],
  ].map(([k, v, title]) => `<span class="hero-kpi" title="${esc(title)}"><small>${k}</small><b>${v}</b></span>`).join('');
  $('swap').textContent = state.swapped ? 'Undo swap' : `Send on ${CALLED[s.impact] ?? P[s.impact].name.split(' ').at(-1)}`;
  if (!stage) return;
  stage.versus(state.foe);
  const keeper = l.eleven.find(p => P[p].keeper);
  const pose = p => (p === keeper ? 'keep' : role(p).startsWith('Bowler') ? 'bowl' : P[p].bowls ? 'field' : 'bat');
  stage.setTeam(state.team, [...l.eleven, l.off].map((p, i) => {
    const off = i === 11, n = off ? '' : l.number(i);
    const tail = off ? (state.swapped ? 'Replaced' : 'Impact Player') : '';
    return { id: p, pose: pose(p), dim: off, title: `${P[p].name}, ${off ? tail : n ? `bats ${n}` : 'in the eleven'}`,
      label: `${n ? `<b>${n}</b>` : ''}<span>${surname(p)}${P[p].captain ? ' (c)' : ''}</span>${tail ? `<i>${tail}</i>` : ''}` };
  }));
}

function bars(title, vals, n) {
  const max = 40;
  return `<h4>${title}</h4>${n < THIN ? `<p class="thin">Little recent IPL data, so this is mostly a cautious guess.</p>` : ''}
    <div class="bars">${PHASES.map(([, name], i) => {
      const x = vals[i], w = Math.min(Math.abs(x), max) / max * 50;
      return `<span>${name}</span><div class="axis"><i class="${x < 0 ? 'neg' : 'pos'}" style="width:${w}%"></i></div><b>${signed(x)}</b>`;
    }).join('')}</div>`;
}
const t20 = w => [w.faced ? `${w.runs.toLocaleString()} runs at a strike rate of ${(100 * w.runs / w.faced).toFixed(1)}` : '',
  w.balls >= 30 ? `${w.wickets} wickets at ${(6 * w.conceded / w.balls).toFixed(2)} an over` : ''].filter(Boolean).join(' and ');
function drawCard() {
  const card = $('card'), p = state.picked;
  card.hidden = !p; document.body.classList.toggle('reading', !!p);
  if (!p) return;
  const q = squad()[p], s = sheet(), o = s.overs[p];
  const job = [s.order.includes(p) ? `Bats at ${s.order.indexOf(p) + 1}` : '', o ? `bowls ${o.PP + o.MID + o.DEATH} overs` : ''].filter(Boolean).join(', ');
  const why = p === s.impact ? `Comes on for ${full(s.replaced)}.` : p === s.replaced ? `Goes off for ${full(s.impact)}.` : '';
  const line = [
    q.faced ? `<div><dt>Runs</dt><dd>${q.runs.toLocaleString()}</dd></div><div><dt>Strike rate</dt><dd>${(100 * q.runs / q.faced).toFixed(1)}</dd></div>` : '',
    q.balls >= 30 ? `<div><dt>Wickets</dt><dd>${q.wickets}</dd></div><div><dt>Economy</dt><dd>${(6 * q.conceded / q.balls).toFixed(2)}</dd></div>` : ''].join('');
  const places = Object.entries(data.venues.grounds).filter(([, g]) => g.records[p]?.bat?.[0]).sort(([, a], [, b]) => b.records[p].bat[1] - a.records[p].bat[1]);
  card.innerHTML = `<button class="close" type="button" aria-label="Close player">Close</button>
    <div class="card-head">${avatar(p, q.name, state.team, 'lg')}<div><h2>${full(p)}</h2><p class="role">${role(p)}</p></div></div>
    ${photoCredit(p)}
    <p>${job ? job[0].toUpperCase() + job.slice(1) + '. ' : ''}${why}</p>
    ${line ? `<dl class="career">${line}</dl>` : '<p>No IPL matches with bat or ball yet.</p>'}
    ${q.world && t20(q.world) ? `<p>In all T20s we have: ${t20(q.world)}, in ${q.world.matches} matches.</p>` : ''}
    ${q.world?.split ? `<h4>Where the runs come from</h4>${places.length ? `<select class="pie-at" aria-label="Which matches"><option value="">All T20s, every ground</option>${places.map(([k, g]) => `<option value="${k}">IPL at ${esc(g.city)} (${g.records[p].bat[0]} runs)</option>`).join('')}</select>` : ''}<div class="pie-box"></div>` : ''}
    ${bars('Batting', q.bat, q.batN)}${q.bowls ? bars('Bowling', q.bowl, q.bowlN) : ''}
    <p class="note">Runs per 100 balls better (+) or worse (\u2212) than the IPL average. Recent matches count more.</p>
    <button class="quiet rule" type="button">Rule out ${surname(p)}</button>`;
  const box = card.querySelector('.pie-box'), menu = card.querySelector('.pie-at');
  const drawPie = () => {
    const at = data.venues.grounds[state.pieAt]?.records[p]?.bat;
    box.innerHTML = at?.[0] ? pie(at.slice(3), at[1]) + `<p class="thin">Strike rate ${(100 * at[0] / at[1]).toFixed(1)}, out ${at[2]} ${at[2] === 1 ? 'time' : 'times'}.</p>` : pie(q.world.split, q.world.faced);
  };
  if (box) drawPie();
  if (menu) {                                       // the ground stays chosen from one batter to the next
    menu.value = places.some(([k]) => k === state.pieAt) ? state.pieAt : '';
    menu.onchange = e => { state.pieAt = e.target.value; drawPie(); };
  }
  card.querySelector('.close').onclick = () => pick(null);
  card.querySelector('.rule').onclick = () => { ruleOut(p); $('sheet').scrollIntoView(); };
}
/* Play the bowling plan: each over's bowler steps out of the line. */
let clock = 0;
function showOver(n) {
  const s = sheet(), p = s.sequence[n - 1], nth = s.sequence.slice(0, n).filter(b => b === p).length;
  const total = s.sequence.filter(b => b === p).length;
  state.over = n; $('over').value = n; $('over').setAttribute('aria-valuetext', `Over ${n}, ${squad()[p].name}`);
  $('over-text').innerHTML = `<b>Over ${n}: ${full(p)}</b> ${nth === total ? (total === 1 ? 'Their only over' : 'Their last over') : `Over ${nth} of their ${total}`}`;
  stage?.bowl(p, n);
}
function run(on) {
  clearInterval(clock); clock = 0;
  if (on) clock = setInterval(() => (state.over < 20 ? showOver(state.over + 1) : run(false)), 3900);
  $('pause').textContent = on ? 'Pause' : state.over === 20 ? 'Play again' : 'Play';
}
let before = false;
function startInnings() {
  stopDuel(); before = state.swapped;
  Object.assign(state, { picked: null, aerial: false, swapped: state.toss === 'BAT_FIRST' });   // the side that bowls
  drawStage(); drawCard(); drawFly(); stage?.focus(null);
  document.body.classList.add('playing'); $('innings').hidden = false;
  showOver(1); run(!matchMedia('(prefers-reduced-motion: reduce)').matches); $('pause').focus({ preventScroll: true });
}
/* One match-up from the table, acted out in the middle. */
function startDuel() {
  const [b, w] = state.duel, bats = state.side, foe = otherSide(bats);
  stopInnings(); Object.assign(state, { picked: null, aerial: false, acting: true }); drawCard(); drawFly();
  $('ground').scrollIntoView(); document.body.classList.add('playing'); $('faceoff').hidden = false;
  const A = data.teams[bats].players, B = data.teams[foe].players;
  $('faceoff-text').innerHTML = `<b>${esc(A[b].name)} against ${esc(B[w].name)}</b> ${[state.match ? `${state.score.runs}/${state.score.wickets} after ${state.score.over}${state.match === 'chase' ? `, chasing ${state.score.target}` : ''}` : PHASES.find(p => p[0] === state.phase)[1], state.plan && PLAN[state.plan].toLowerCase()].filter(Boolean).join(', ')}`;
  state.whole = true; $('whole').textContent = 'Close-up';
  stage.duel(bats, surname(b, A), surname(w, B), { ...theField(A[b], B[w]), leftBat: A[b].hand === 'L', leftArm: /left/i.test(B[w].style), spin: B[w].kind !== 'pace' });
  $('again').focus({ preventScroll: true });
}
function stopDuel() {
  if (!state.acting) return;
  state.acting = false; stage?.endDuel(); document.body.classList.remove('playing'); $('faceoff').hidden = true;
}
function stopInnings() {
  if (!state.over) return;
  run(false); state.over = 0; state.swapped = before; stage?.bowl(null); drawStage();
  document.body.classList.remove('playing'); $('innings').hidden = true;
}
function pick(p) {
  stopInnings(); stopDuel();
  if (p === state.picked && p) p = null;
  const back = state.picked;
  state.picked = p; state.aerial = false; drawFly(); drawCard(); stage?.focus(p);
  if (!p && back && document.activeElement === document.body) $('swap').focus({ preventScroll: true });
}
function drawFly() {
  $('fly').textContent = state.aerial ? 'Back to the team' : 'Whole ground';
  $('fly').setAttribute('aria-pressed', state.aerial);
  document.body.classList.toggle('aerial', state.aerial);
}

function drawSheet() {
  const s = sheet(), P = squad();
  const osCount = [...new Set([...s.xi, s.impact])].filter(p => P[p].overseas).length;
  $('paper-team').textContent = data.teams[state.team].name;
  $('paper-toss').textContent = `IPL ${data.teams[state.team].season}, ${TOSS[state.toss].toLowerCase()}, starting eleven`;
  $('paper-os').textContent = `Overseas ${osCount} / 4`;
  const batsAsImpact = state.toss === 'BOWL_FIRST';
  const eleven = [...s.order]; if (batsAsImpact) eleven[eleven.indexOf(s.impact)] = s.replaced;
  const usual = new Set([...sheetFor('').xi, sheetFor('').impact]);
  $('paper-list').innerHTML = eleven.map((p, i) =>
    `<li class="${p === s.replaced ? 'goes' : ''}${usual.has(p) ? '' : ' fresh'}"><b>${batsAsImpact && p === s.replaced ? '' : i + 1}</b>${avatar(p, P[p].name, state.team, 'sm')}<span>${full(p)}</span><small>${usual.has(p) ? role(p) : 'Comes in'}</small></li>`).join('');
  $('paper-impact').innerHTML = `<b>Impact Player</b> ${full(s.impact)} on for ${full(s.replaced)}, to ${batsAsImpact ? `bat at ${s.order.indexOf(s.impact) + 1}` : 'bowl'}`;
  const avg = leagueAvg(state.toss), rel = s.score - avg;
  $('paper-score').textContent = `${fmtSigned(rel)} runs vs the 10-team average (raw shrunk score ${fmtSigned(s.score)}, average ${fmtSigned(avg)}). All teams score negative on the raw scale because ratings shrink toward replacement-level priors. Use this to compare teams, not to predict a result.`;
  const thin = [...new Set([...s.xi, s.impact])].filter(p => P[p].batN < THIN && P[p].bowlN < THIN);
  $('paper-confidence').textContent = thin.length
    ? `${thin.length} of the 12 picks have fewer than ${THIN} recent weighted balls with both bat and ball. Treat their ratings and this lineup as uncertain: ${new Intl.ListFormat('en-GB').format(thin.map(p => P[p].name))}.`
    : `All 12 picks have at least ${THIN} recent weighted balls with bat or ball. Ratings still do not account for injuries, pitch or opposition.`;
  $('briefing').innerHTML = s.briefing.map(b => `<li>${esc(b)}</li>`).join('');
  $('squad').replaceChildren(...Object.keys(P).filter(p => P[p].rated).map(p => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = P[p].name; b.dataset.p = p;
    b.setAttribute('aria-pressed', p === state.out);
    b.className = [...s.xi, s.impact].includes(p) ? 'in' : '';
    b.onclick = () => { ruleOut(p); $('squad').querySelector(`[data-p="${p}"]`)?.focus({ preventScroll: true }); };
    return b;
  }));
  const list = new Intl.ListFormat('en-GB'), raw = Object.values(P).filter(q => !q.rated).map(q => q.name);
  $('unrated').textContent = raw.length ? `Also in the squad: ${list.format(raw)}. They have never played in the IPL, so there is nothing to rate them on and the model does not pick them.` : '';
  const base = sheetFor(''), was = new Set([...base.xi, base.impact]), now = new Set([...s.xi, s.impact]);
  if (!state.out) { $('diff').textContent = 'Nobody is ruled out. Highlighted names are in the twelve.'; return; }
  const inn = [...now].filter(p => !was.has(p)).map(full), lost = [...was].filter(p => !now.has(p) && p !== state.out).map(full);
  const cost = Math.round((base.score - s.score) * 10) / 10;
  $('diff').innerHTML = !was.has(state.out) ? `${full(state.out)} was not in the twelve, so nothing changes.`
    : `Without ${full(state.out)}: ${inn.join(' and ')} ${inn.length > 1 ? 'come' : 'comes'} in${lost.length ? `, and ${lost.join(' and ')} ${lost.length > 1 ? 'drop' : 'drops'} out` : ''}. `
    + (cost >= .1 ? `That costs about ${cost} runs.` : cost <= -.1 ? `The model scores this team ${-cost} runs higher, because a captain no longer has to start.` : 'The model rates the two teams level.')
    + (P[state.out].captain ? ' No captain is fixed in this version.' : '');
}
function drawMoves() {
  const t = data.teams[state.team], P = Object.values(t.players), how = { auction: 'bought at the auction', trade: 'came in a trade', 'bought back': 'released, then bought back' };
  const row = (name, what) => `<li><b>${esc(name)}</b> <span>${esc(what)}</span></li>`;
  const base = sheetFor(''), picked = new Set([...base.xi, base.impact]);
  const joined = P.filter(q => q.joined), left = Object.entries(t.left);
  const fresh = Object.keys(t.players).filter(p => t.players[p].joined && t.players[p].joined !== 'bought back'), inn = fresh.filter(p => picked.has(p)).map(full);
  $('moves-text').innerHTML = `${esc(t.name)} have ${P.length} players, ${P.filter(q => q.overseas).length} of them from overseas. ${esc(P.find(q => q.captain).name)} is captain. `
    + (inn.length ? `Of the ${fresh.length} newcomers, the model picks ${new Intl.ListFormat('en-GB').format(inn)}.` : `The model picks none of the ${fresh.length} newcomers.`);
  $('moves-kpis').innerHTML = [
    ['Squad', P.length],
    ['Overseas', P.filter(q => q.overseas).length],
    ['New picks', inn.length],
  ].map(([k, v]) => `<div class="kpi-pill"><small>${k}</small><b>${v}</b></div>`).join('');
  $('joined-count').textContent = `${joined.length} in`;
  $('left-count').textContent = `${left.length} out`;
  $('joined').innerHTML = joined.map(q => row(q.name, how[q.joined])).join('');
  $('left').innerHTML = left.map(([n, w]) => row(n, w)).join('');
}
function ruleOut(p) {
  Object.assign(state, { out: state.out === p ? '' : p, picked: null, swapped: false }); draw(); stage?.focus(null);
}

function drawBowling() {
  const s = sheet(), who = [...new Set(s.sequence)];
  const top = Object.entries(s.overs).sort((a, b) => b[1].DEATH - a[1].DEATH)[0];
  $('bowl-text').innerHTML = `${who.length} bowlers share the innings. ${full(top[0])} gets the most of the last five overs, with ${top[1].DEATH}. Nobody can bowl more than four.`;
  let html = `<thead><tr><th scope="col">Bowler</th>${PHASES.map(([, n, k]) => `<th scope="colgroup" colspan="${k}">${n}</th>`).join('')}<th scope="col">Overs</th></tr></thead><tbody>`;
  for (const p of who) {
    html += `<tr><th scope="row">${full(p)}</th>` + s.sequence.map((b, i) =>
      `<td${i === 6 || i === 15 ? ' class="edge"' : ''}>${b === p ? `<span class="ov">${i + 1}</span>` : ''}</td>`).join('')
      + `<td class="sum">${s.sequence.filter(b => b === p).length}</td></tr>`;
  }
  $('overs').innerHTML = html + '</tbody>';
  $('options').innerHTML = s.options.map(o => {
    const move = o.best !== o.usual;
    return `<div class="${move ? 'move' : ''}"><dt>${o.wickets} down after ${o.overs} overs</dt><dd><b>${move ? `Send ${full(o.best)} early` : `Stick with ${full(o.usual)}`}</b> `
      + (move ? `Worth about ${o.gain} runs over ${full(o.usual)}.${o.balls < THIN ? ' Based on little batting data.' : ''}`
        : o.cost >= 1 ? `Sending ${full(o.closest)} instead costs about ${o.cost} runs.` : `Sending ${full(o.closest)} instead makes no real difference.`) + '</dd></div>';
  }).join('');
}

const PLAN = { '': 'Normal', yorkers: 'Yorkers', short: 'Short balls', wide: 'Wide outside off', slower: 'Slower balls' };
const START = { PP: 0, MID: 6, DEATH: 15 };
const theField = (q, r) => fieldFor(data.fields, q, r, { phase: state.phase, plan: state.plan, match: state.match && { ...state.score, chase: state.match === 'chase' } });
function drawField(q, r) {
  const S = state.score, redraw = () => drawField(q, r);
  const lockedPhase = !!state.match;
  $('phase-hint').hidden = !lockedPhase;
  segment($('phase'), PHASES.map(([k, n]) => [k, n]), state.phase, k => {
    state.phase = k; S.over = $('s-over').value = START[k]; redraw();
  }, lockedPhase);
  const plans = Object.keys(PLAN).filter(k => r.kind === 'pace' || k === '' || k === 'wide');
  if (!plans.includes(state.plan)) state.plan = '';
  $('plan').innerHTML = plans.map(k => `<option value="${k}">${PLAN[k]}</option>`).join(''); $('plan').value = state.plan;
  $('plan').onchange = e => { state.plan = e.target.value; redraw(); };
  $('match').value = state.match;
  $('match').onchange = e => {
    if (!state.match) { S.over = START[state.phase]; S.runs = 8 * S.over; S.wickets = Math.round(S.over / 5); }   // an ordinary score to start from
    state.match = e.target.value; $('s-error').hidden = true; show(); redraw();
  };
  const show = () => { ['over', 'runs', 'wickets', 'target'].forEach(k => { $('s-' + k).value = S[k]; }); $('s-fresh').checked = S.fresh; };
  $('score').hidden = !state.match; $('s-target-box').hidden = state.match !== 'chase';
  $('score').oninput = () => {                           // half-typed numbers keep the last good value, with feedback
    const bad = [];
    ['over', 'runs', 'wickets', 'target'].forEach(k => {
      if (k === 'target' && state.match !== 'chase') return;
      const x = $('s-' + k);
      if (x.value !== '' && x.validity.valid) S[k] = +x.value;
      else if (x.value !== '') bad.push(`${k} (${x.min}\u2013${x.max})`);
    });
    $('s-error').hidden = !bad.length;
    $('s-error').textContent = bad.length ? `Using the last valid value for: ${bad.join(', ')}.` : '';
    S.fresh = $('s-fresh').checked; state.phase = phaseOf(S.over); redraw();
  };
  $('score').onchange = () => { $('s-error').hidden = true; show(); };
  const { move, mode, rated, why, spots } = theField(q, r), left = q.hand === 'L', list = s => s.map(p => p.name).join(', ');
  const thin = [(q.world ?? q).batN < THIN && q.name, (r.world ?? r).bowlN < THIN && r.name].filter(Boolean);
  const turnNote = state.plan || move === 'pace' ? '' : `, so the ball mostly turns ${move === 'in' ? 'in to' : 'away from'} the bat`;
  const ratingNote = {
    attack: 'The ratings favour the bowler more than most pairings.',
    standard: 'The ratings are close to a typical pairing.',
    defend: 'The ratings favour the batter more than most pairings.',
  }[rated];
  const situationNote = why.length ? (mode !== rated ? ` However, ${why.join(' ')}` : ` ${why.join(' ')}`) : '';
  $('why').innerHTML = `<b>${{ attack: 'Attacking field', standard: 'Balanced field', defend: 'Defensive field' }[mode]}</b> ${esc(r.style)} to a ${left ? 'left' : 'right'}-hander${turnNote}. `
    + ratingNote + situationNote
    + ` ` + { attack: 'This field looks for wickets.', standard: 'This field balances wickets and runs.', defend: 'This field saves boundaries.' }[mode]
    + { '': '', yorkers: ' Yorkers get hit straight or squeezed behind the wicket, so fielders cover those areas.', short: ' Short balls get pulled, hooked or top-edged, so fielders go deep on the leg side.', wide: ' With the ball wide outside off, most fielders are on the off side.', slower: ' Slower balls get mistimed high, straight or to the leg side, so fielders wait there.' }[state.plan]
    + (thin.length ? ` There is little recent T20 data on ${thin.map(esc).join(' or ')}, so treat this as a starting point.` : '');
  const out = spots.filter(p => p.out), ring = spots.filter(p => !p.out);
  $('places').innerHTML = `<div><dt>Inside the circle</dt><dd>${list(ring)}, plus the bowler and wicketkeeper</dd></div><div><dt>On the boundary</dt><dd>${list(out)} <small>(${out.length} of the ${state.phase === 'PP' ? 2 : 5} allowed)</small></dd></div>`;
  const keep = r.kind === 'pace' ? -17.5 : -12.2, catcher = p => data.fields.catchers.includes(p.name);
  const leg = left ? -1 : 1, beside = { keeper: leg, bowler: leg, 'extra cover': -leg, 'short leg': leg };
  const dot = (x, z, name, c = '') => {                 // words keep clear of each other and of the edge (verified desktop + mobile)
    const s = Math.sign(x), out = Math.abs(x) > 40, back = name === 'slip' || name === 'short third' || name === 'short fine leg';
    const [tx, tz, end] = name === 'slip' ? [x, z - 3.3, 0]
      : name === 'gully' ? [x - leg * 2.4, z + 2.0, -leg]
      : back ? [x - 4 * s, z - 3.2, s]
      : name === 'square leg' ? [x + leg * 2.9, z + 1.2, leg]
      : name === 'cover' ? [x - leg * 3.0, z + 1.2, -leg]
      : name === 'midwicket' ? [x + leg * 0.5, z + 6.0, 0]
      : name === 'bowler' ? [x + leg * 3.1, z + 3.4, leg]
      : name in beside ? [x + 3.1 * beside[name], z + (name === 'keeper' ? 1.4 : name === 'short leg' ? 1.2 : 3.2), beside[name]]
      : out ? [71.5 * s, z + 6.4, -s]
      : [x, z + (z < -45 ? 7 : 6.4), 0];
    return `<g class="${c}"><circle cx="${x}" cy="${z}" r="2"/><text x="${tx}" y="${tz}" text-anchor="${end ? end > 0 ? 'start' : 'end' : 'middle'}">${esc(name)}</text></g>`;
  };
  $('map').innerHTML = `<title id="map-title">Field for ${esc(q.name)} against ${esc(r.name)}: ${esc(list(spots))}</title>
    <circle class="grass" r="70"/><circle class="rope" r="66"/>
    <rect class="mow" x="-66" y="-56" width="132" height="14" clip-path="url(#ground-clip)"/>
    <defs><clipPath id="ground-clip"><circle r="66"/></clipPath></defs>
    <path class="mow" d="M-66 -30H66V-16H-66ZM-66 -2H66V12H-66ZM-66 26H66V40H-66Z" clip-path="url(#ground-clip)"/>
    <path class="circle" d="M-27.43 -10.06A27.43 27.43 0 0 1 27.43 -10.06V10.06A27.43 27.43 0 0 1 -27.43 10.06Z"/>
    <rect class="strip" x="-1.52" y="-10.6" width="3.04" height="21.2"/>
    <line class="crease" x1="-1.9" y1="-8.8" x2="1.9" y2="-8.8"/><line class="crease" x1="-1.9" y1="8.8" x2="1.9" y2="8.8"/>
    <rect class="stump" x="-.36" y="-10.1" width=".72" height=".3"/><rect class="stump" x="-.36" y="9.8" width=".72" height=".3"/>
    <text class="side" x="${left ? 40 : -40}" y="-26" text-anchor="middle">Off side</text><text class="side" x="${left ? -40 : 40}" y="-26" text-anchor="middle">Leg side</text>`
    + spots.map(p => dot(p.x, p.z, p.name, catcher(p) ? 'catch' : '')).join('') + dot(left ? .5 : -.5, keep, 'keeper', 'keep') + dot(0, 13, 'bowler')
    + `<g class="bat"><rect x="-1.6" y="-10.4" width="3.2" height="3.2" rx=".6"/></g>`;
}
const chooseFoe = k => { stopDuel(); Object.assign(state, { foe: k, side: state.side === state.team ? state.side : k }); stage?.versus(k); drawPlan(); drawDuels(); };
const chooseSide = k => { state.side = k; drawPlan(); drawDuels(); };
const sideItems = () => [state.team, state.foe].map(k => [k, `${SHORT[k]} batting`]);

const KINDS = { 'right pace': 'Right-arm pace', 'left pace': 'Left-arm pace', off: 'Off-spin and left-arm wrist-spin', leg: 'Leg-spin and left-arm spin' };
/* The model's own overs for one side against the other side's batting order. Edge: runs per over the batters gain, against this attack's average over. */
function innings(bats) {
  const bowls = otherSide(bats), other = { BAT_FIRST: 'BOWL_FIRST', BOWL_FIRST: 'BAT_FIRST' };
  const of = k => data.teams[k].sheets[k === state.team ? state.out : ''][k === state.team ? state.toss : other[state.toss]];
  const A = data.teams[bats].players, B = data.teams[bowls].players, { order } = of(bats), { sequence } = of(bowls);
  const raw = sequence.map((w, o) => {
    const ph = o < 6 ? 0 : o < 15 ? 1 : 2, share = data.plan.share[o];
    return .063 * order.reduce((sum, b, i) => sum + share[i] * (A[b].bat[ph] - B[w].bowl[ph]), 0);   // 6.3 balls an over, ratings per 100
  });
  const mean = raw.reduce((x, y) => x + y) / 20, rows = [...new Set(sequence)].map(w => {
    const overs = sequence.flatMap((x, o) => (x === w ? [o] : []));
    return { w, overs, edge: overs.reduce((x, o) => x + raw[o] - mean, 0) / overs.length, thin: B[w].bowlN < THIN };
  });
  return { bowls, A, B, order, rows: rows.sort((x, y) => y.edge - x.edge) };
}
function drawVenue() {
  const V = data.venues.grounds, g = V[state.venue], s = sheet(), P = squad(), list = names => new Intl.ListFormat('en-GB').format(names.map(full));
  $('v-ground').innerHTML = Object.entries(V).map(([k, x]) => `<option value="${k}">${esc(x.city)}, ${esc(x.name)}</option>`).join('');
  $('v-ground').value = state.venue; $('v-ground').onchange = e => { state.venue = e.target.value; drawVenue(); };
  $('v-kpis').innerHTML = [['Matches since 2023', g.matches], ['Average first innings', g.first], ['Chases won', `${g.chased} of ${g.decided}`]]
    .map(([k, v]) => `<div class="kpi-pill"><small>${k}</small><b>${v}</b></div>`).join('');
  const size = Math.abs(g.edge), c = g.change[state.team][state.toss], [was, now] = c.spin;
  const helps = size < .1 ? 'No clear lean to spin or pace' : `Helps ${g.edge > 0 ? 'spin' : 'pace'}${size < .3 ? ' a little' : ''}`;
  $('v-text').innerHTML = `<b>${helps}</b> <span>${size < .1 ? 'Neither has done better here than usual.' : `${g.edge > 0 ? 'Spin' : 'Pace'} has been about ${size.toFixed(1)} runs an over better here than usual, measured against ${g.edge > 0 ? 'pace' : 'spin'}, with wickets counted.`}${g.matches < 15 ? ` Only ${g.matches} matches since 2023, so treat this with care.` : ''}</span>`
    + `<span><i>For ${esc(data.teams[state.team].name)}</i> ${state.out ? 'Worked out with everyone fit, so clear the ruled-out player to see it.'
      : (c.in.length ? `Bring in ${list(c.in)} for ${list(c.out)}. ${c.gain < .05 ? 'That makes almost no difference.' : `Worth about ${c.gain} runs, if you trust the ground.`}` : 'Keep the same twelve.')
        + (was === now ? ` Spin still bowls ${now} of the 20 overs.` : ` Spin bowls ${now} of the 20 overs, not ${was}.`)}</span>`;
  const row = p => { const { bat: b, bowl: w } = g.records[p] ?? {};
    return `<tr><th scope="row">${full(p)}</th><td>${b?.[1] ? `${b[0]} off ${b[1]}, out ${b[2]}` : 'None'}</td><td>${w?.[0] ? `${w[2]} for ${w[1]} in ${Math.floor(w[0] / 6)}${w[0] % 6 ? '.' + w[0] % 6 : ''} overs` : P[p].bowls ? 'None' : ''}</td></tr>`; };
  $('v-players').innerHTML = `<thead><tr><th scope="col">Player</th><th scope="col">Batting</th><th scope="col">Bowling</th></tr></thead><tbody>${[...new Set([...s.order, ...s.xi, s.impact])].map(row).join('')}</tbody>`;
}
function drawPlan() {
  const teams = Object.keys(data.teams);
  dropdown($('mp-team'), teams, state.team, chooseTeam);
  dropdown($('mp-foe'), teams.filter(k => k !== state.team), state.foe, chooseFoe);
  segment($('mp-side'), sideItems(), state.side, chooseSide);
  const { bowls, A, B, order, rows } = innings(state.side), known = rows.filter(r => !r.thin), name = r => esc(B[r.w].name);
  const nums = r => new Intl.ListFormat('en-GB').format(r.overs.map(o => `${o + 1}`)), top = Math.max(...rows.map(r => Math.abs(r.edge)), .1);
  const runs = x => `${Math.abs(x).toFixed(1)} runs an over ${x < 0 ? 'fewer' : 'more'}`;
  $('mp-title').textContent = `${SHORT[state.side]} batting, ${SHORT[bowls]} bowling`;
  $('mp-text').innerHTML = known.length > 1 ? `${SHORT[state.side]} should take on <b>${name(known[0])}</b>, planned for ${known[0].overs.length > 1 ? 'overs' : 'over'} ${nums(known[0])}, and play <b>${name(known.at(-1))}</b> with more care. ${SHORT[bowls]} should keep ${name(known.at(-1))} for ${known.at(-1).overs.length > 1 ? 'overs' : 'over'} ${nums(known.at(-1))}.`
    : 'There is too little data on these bowlers to say whom to attack.';
  $('mp-bowlers').innerHTML = '<thead><tr><th scope="col">Bowler</th><th scope="col">Overs</th><th scope="col">Runs an over for the batters</th></tr></thead><tbody>'
    + rows.map(r => `<tr class="${r.thin ? 'thin' : ''}"><th scope="row">${name(r)}${r.thin ? '<small>Little recent IPL data</small>' : ''}</th><td>${r.overs.map(o => o + 1).join(', ')}</td>`
      + `<td><div><span class="mp-bar" aria-hidden="true"><i class="${r.edge < 0 ? 'less' : 'more'}" style="width:${(Math.abs(r.edge) / top * 50).toFixed(1)}%"></i></span><b title="${runs(r.edge)} than this attack's average">${signed(+r.edge.toFixed(1))}</b></div></td></tr>`).join('') + '</tbody>';
  $('mp-types').innerHTML = `<thead><tr><td></td>${data.plan.types.map(t => `<th scope="col">${KINDS[t]}</th>`).join('')}</tr></thead><tbody>`
    + order.map(b => `<tr><th scope="row">${esc(A[b].name)}</th>` + (data.plan.records[b] ?? data.plan.types.map(() => [0])).map(([n, r, out]) =>
      (n ? `<td class="${n < 60 ? 'faint' : 'firm'}">${Math.round(100 * r / n)} <small>(${n})</small> <small>out ${out}</small></td>` : '<td class="faint">None</td>')).join('') + '</tr>').join('') + '</tbody>';
  drawCost();
}
function drawCost() {
  const o = +$('mp-over').value, w = +$('mp-down').value, now = data.plan.runs[o][w], cost = w < 9 ? now - data.plan.runs[o][w + 1] : now;
  $('mp-over-n').textContent = o; $('mp-down-n').textContent = w;
  $('mp-cost').innerHTML = `<b>${cost < .5 ? 'A wicket costs almost nothing here' : `A wicket costs about ${Math.round(cost)} ${Math.round(cost) === 1 ? 'run' : 'runs'}`}</b><span>Teams went on to add about ${Math.round(now)} more from ${w} down after ${o} ${o === 1 ? 'over' : 'overs'}. `
    + (cost < 3 ? 'Attack: wickets are cheap.' : cost < 9 ? 'Pick your moments: attack the weaker bowlers, and let the better ones go.' : 'Be careful: losing a wicket hurts more than a quiet over.')
    + (cost < .5 ? '' : ` A shot that adds a 10% chance of getting out needs to bring about ${(cost / 10).toFixed(1)} extra runs to be worth it.`) + '</span>';
}
$('mp-over').oninput = $('mp-down').oninput = drawCost;
function drawDuels() {
  const side = state.side, other = otherSide(side), teams = Object.keys(data.teams);
  const A = data.teams[side].players, B = data.teams[other].players;
  dropdown($('duel-team'), teams, state.team, chooseTeam);
  dropdown($('foe'), teams.filter(k => k !== state.team), state.foe, chooseFoe);
  segment($('side'), sideItems(), side, chooseSide);
  const ipl = (b, w) => data.h2h[`${b}|${w}`], all = (b, w) => data.h2hAll[`${b}|${w}`] ?? ipl(b, w);   // all includes the IPL
  const can = [data.teams[side].batters.filter(p => A[p].hand), Object.keys(B).filter(p => B[p].kind).sort((x, y) => (B[y].world ?? B[y]).bowlN - (B[x].world ?? B[x]).bowlN)];
  const bowlers = can[1].filter(w => can[0].some(b => all(b, w))), met = can[0].filter(b => bowlers.some(w => all(b, w)));
  const cell = (name, r) => `<span><small>${name}</small> ${r[1]} <small>(${r[0]})</small>${r[2] ? `<em aria-label="out ${r[2]}">${r[2] > 3 ? `${r[2]}\u00d7` : '\u00d7'.repeat(r[2])}</em>` : ''}</span>`;
  $('matrix').innerHTML = `<thead><tr><td></td>${bowlers.map(w => `<th scope="col">${surname(w, B)}</th>`).join('')}</tr></thead><tbody>`
    + met.map(b => `<tr><th scope="row">${esc(A[b].name)}</th>` + bowlers.map(w => {
      const i = ipl(b, w), t = all(b, w);
      if (!t) return '<td></td>';
      return `<td><button type="button" class="${t[0] >= 20 ? 'firm' : 'faint'}" data-b="${esc(b)}" data-w="${esc(w)}">${i ? cell('IPL', i) : ''}${i && i[0] === t[0] ? '' : cell('All', t)}</button></td>`;
    }).join('') + '</tr>').join('') + '</tbody>';
  [['batter', A, can[0]], ['bowler', B, can[1]]].forEach(([id, P, names]) => {
    $(id).innerHTML = names.map(p => `<option value="${esc(p)}">${esc(P[p].name)}</option>`).join('');
    $(id).onchange = () => show($('batter').value, $('bowler').value);
  });
  const missingHand = [...Object.values(A), ...Object.values(B)].filter(q => !q.hand).map(q => q.name);
  const missingBowl = Object.values(B).filter(q => !q.kind && (q.bowls || q.balls >= 30 || (q.world?.balls ?? 0) >= 60)).map(q => q.name);
  const parts = [];
  if (missingHand.length) parts.push(`no batting hand on file: ${new Intl.ListFormat('en-GB').format(missingHand)}`);
  if (missingBowl.length) parts.push(`no bowling style on file: ${new Intl.ListFormat('en-GB').format(missingBowl)}`);
  $('no-style').textContent = parts.length ? `Omitted from one or both lists — ${parts.join('; ')}.` : '';
  const pairKey = `${side}|${other}`;
  const show = (b, w) => {
    const i = ipl(b, w), t = all(b, w); state.duel = [b, w]; state.lastDuel[pairKey] = [b, w];
    const line = (name, r) => `<span><i>${name}</i> ${r[1]} runs off ${r[0]} ${r[0] === 1 ? 'ball' : 'balls'}, strike rate ${(100 * r[1] / r[0]).toFixed(1)}, out ${r[2] === 0 ? 'never' : r[2] === 1 ? 'once' : r[2] + ' times'}.${r[0] < 20 ? ' Low sample.' : ''}</span>`;
    $('duel').innerHTML = `<div class="duel-heads">${avatar(b, A[b].name, side, 'md')}<span class="duel-vs" aria-hidden="true">vs</span>${avatar(w, B[w].name, other, 'md')}</div><b>${esc(A[b].name)} against ${esc(B[w].name)}</b>` + (!t ? '<span>They have not met in the IPL or any other T20 we have.</span>'
      : (i ? line('IPL', i) : '<span><i>IPL</i> They have not met.</span>') + (i && i[0] === t[0] ? '<span><i>All T20s</i> The same: they have met only in the IPL.</span>' : line('All T20s', t)));
    $('batter').value = b; $('bowler').value = w; drawField(A[b], B[w]);
    $('matrix').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x.dataset.b === b && x.dataset.w === w));
  };
  $('matrix').onclick = e => { const x = e.target.closest('button'); if (x) { show(x.dataset.b, x.dataset.w); $('batter').closest('.field-grid').scrollIntoView(); } };
  const saved = state.lastDuel[pairKey];
  const validSaved = saved && can[0].includes(saved[0]) && can[1].includes(saved[1]) ? saved : null;
  const most = met.flatMap(b => bowlers.filter(w => all(b, w)).map(w => [b, w])).sort((x, y) => all(...y)[0] - all(...x)[0])[0];
  show(...(validSaved ?? most));
}

function drawProof() {
  const rows = Object.entries(data.backtest), max = Math.max(...rows.map(r => r[1]));
  $('hist').innerHTML = [[7.2, 'Random', ''], [9.1, 'Model', 'us'], [10.5, 'Last team', '']].map(([x, name, c]) => `<p class="mean ${c}" style="left:${((x - rows[0][0] + .5) / rows.length * 100).toFixed(2)}%">${name}<b>${x}</b></p>`).join('')
    + rows.map(([k, n]) => `<div><b>${n}</b><i style="height:${(n / max * 13.5).toFixed(2)}rem"></i><span>${k}</span></div>`).join('');
  const m = data.meta, day = new Date(m.last).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  $('source').innerHTML = `Built on ${m.balls.toLocaleString()} balls from ${m.matches.toLocaleString()} IPL matches up to ${day}. Ball-by-ball data from <a href="https://cricsheet.org">Cricsheet</a>, used under the Open Data Commons Attribution License.`;
}

function draw() {
  stopInnings(); stopDuel();
  document.documentElement.dataset.team = state.team;
  segment($('teams'), Object.keys(data.teams).map(k => [k, k.toUpperCase(), data.teams[k].name]), state.team, chooseTeam);
  dropdown($('team-pick'), Object.keys(data.teams), state.team, chooseTeam);   // the same choice on small screens
  segment($('toss'), Object.entries(TOSS), state.toss, k => { if (k !== state.toss) { Object.assign(state, { toss: k, swapped: false, picked: null }); draw(); stage?.focus(null); } });
  drawStage(); drawCard(); drawFly(); drawSheet(); drawMoves(); drawBowling(); drawVenue(); drawPlan();
}

function setTheme(day) {
  document.documentElement.dataset.theme = day ? 'day' : 'night';
  $('theme').textContent = day ? 'Night match' : 'Day match';
  stage?.setTheme(day);
}
$('theme').onclick = () => setTheme(document.documentElement.dataset.theme === 'night');
$('swap').onclick = () => { state.swapped = !state.swapped; state.picked = null; drawStage(); drawCard(); state.aerial = false; drawFly(); stage?.focus(null); };
$('play').onclick = startInnings;
$('watch').onclick = () => { $('ground').scrollIntoView(); startInnings(); };
$('stop').onclick = () => { stopInnings(); $('play').focus({ preventScroll: true }); };
$('faceoff-start').onclick = startDuel;
$('again').onclick = () => { if (state.whole) $('whole').click(); stage?.again(); };
$('whole').onclick = () => { state.whole = !state.whole; $('whole').textContent = state.whole ? 'Close-up' : 'Whole field'; stage?.whole(state.whole); };
$('faceoff-stop').onclick = () => { stopDuel(); $('duels').scrollIntoView(); $('faceoff-start').focus({ preventScroll: true }); };
$('pause').onclick = () => { if (!clock && state.over === 20) showOver(1); run(!clock); };
$('over').oninput = e => { run(false); showOver(+e.target.value); };
$('fly').onclick = () => { state.aerial = !state.aerial; state.picked = null; drawCard(); drawFly(); stage?.aerial(state.aerial); };
addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (state.over) $('stop').click(); else if (state.acting) $('faceoff-stop').click(); else if (state.picked) pick(null); });

draw(); drawDuels(); drawProof();
const named = Object.fromEntries(Object.values(data.teams).flatMap(t => Object.entries(t.players)).map(([p, q]) => [p, q.name]));
$('credits').innerHTML = Object.entries(photos).map(([p, ph]) => `<li>${esc(named[p] ?? p)}: ${credit(ph)}</li>`).join('');
addEventListener('scroll', () => document.body.classList.toggle('scrolled', scrollY > 24), { passive: true });
document.body.classList.toggle('scrolled', scrollY > 24);
new IntersectionObserver(([e]) => {
  document.body.classList.toggle('over-ground', e.isIntersecting);
  if (e.isIntersecting) navLinks.forEach(a => a.classList.remove('active'));
  if (!e.isIntersecting && clock) run(false);
}, { rootMargin: '-70px 0px 0px' }).observe($('ground'));
new IntersectionObserver(([e]) => document.body.classList.toggle('no-dock', e.boundingClientRect.top < innerHeight * .6), { rootMargin: '0px 0px -40% 0px' }).observe($('duels'));

const navLinks = [...document.querySelectorAll('.top nav a[href^="#"]')];
const secObserver = new IntersectionObserver(entries => {
  if (document.body.classList.contains('over-ground') && scrollY < 200) return;
  const hit = entries.filter(e => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
  if (!hit) return;
  navLinks.forEach(a => a.classList.toggle('active', a.getAttribute('href') === `#${hit.target.id}`));
}, { rootMargin: '-30% 0px -55% 0px', threshold: [0, .1, .5] });
navLinks.forEach(a => { const s = document.querySelector(a.getAttribute('href')); if (s) secObserver.observe(s); });

try {
  const { createStage } = await import('./stage.js');
  stage = createStage($('stage'), $('labels'), { onPick: p => (p || state.picked) && pick(p) });
  stage.setTheme(false); drawStage(); stage.enter();
} catch (e) {
  console.warn('3D ground unavailable:', e);
  document.body.classList.add('flat'); $('watch').hidden = $('faceoff-start').hidden = true; $('no3d').hidden = false; stage = null; drawStage();
}
