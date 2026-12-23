export const PHASES = [['PP', 'Powerplay', 6], ['MID', 'Middle overs', 9], ['DEATH', 'Last five', 5]];
export const TOSS = { BAT_FIRST: 'Bat first', BOWL_FIRST: 'Bowl first' };
export const SHORT = { csk: 'Chennai', dc: 'Delhi', gt: 'Gujarat', kkr: 'Kolkata', lsg: 'Lucknow', mi: 'Mumbai', pbks: 'Punjab', rcb: 'Bengaluru', rr: 'Rajasthan', srh: 'Hyderabad' };
export const PLAN = { '': 'Normal', yorkers: 'Yorkers', short: 'Short balls', wide: 'Wide outside off', slower: 'Slower balls' };
export const START = { PP: 0, MID: 6, DEATH: 15 };
export const KINDS = { 'right pace': 'Right-arm pace', 'left pace': 'Left-arm pace', off: 'Off-spin and left-arm wrist-spin', leg: 'Leg-spin and left-arm spin' };
export const KIND_LABELS = [['caught', 'Caught'], ['bowled', 'Bowled'], ['lbw', 'LBW'], ['stumped', 'Stumped'], ['caught and bowled', 'C&B'], ['run out', 'Run out'], ['hit wicket', 'Hit wkt']];
export const THIN = 60;

// What a scoreboard would call them, where the last name alone would not do.
export const CALLED = {
  'SA Yadav': 'Suryakumar', 'Tilak Varma': 'Tilak', 'Noor Ahmad': 'Noor', 'SN Khan': 'Sarfaraz', 'Ashwani Kumar': 'Ashwani', 'Naman Dhir': 'Naman', 'Arshdeep Singh': 'Arshdeep', 'Avesh Khan': 'Avesh', 'RA Bawa': 'Bawa',
  'AR Patel': 'Axar', 'Ashutosh Sharma': 'Ashutosh', 'Mukesh Kumar': 'Mukesh', 'V Nigam': 'Vipraj', 'Rashid Khan': 'Rashid', 'Washington Sundar': 'Washington',
  'M Prasidh Krishna': 'Prasidh', 'Ashok Sharma': 'Ashok', 'HV Patel': 'Harshal', 'Arshad Khan': 'Arshad', 'J Yadav': 'Jayant', 'RK Singh': 'Rinku',
  'Ramandeep Singh': 'Ramandeep', 'CV Varun': 'Varun', 'Harshit Rana': 'Harshit', 'Yudhvir Singh': 'Yudhvir', 'DS Rathi': 'Digvesh', 'Kuldeep Yadav': 'Kuldeep',
  'MP Yadav': 'Mayank', 'Prince Yadav': 'Prince', 'Mohsin Khan': 'Mohsin', 'Akash Singh': 'Akash', 'Shahbaz Ahmed': 'Shahbaz', 'MD Choudhary': 'Mukul',
  'Shashank Singh': 'Shashank', 'P Simran Singh': 'Prabhsimran', 'Priyansh Arya': 'Priyansh', 'HH Pandya': 'Hardik', 'Vijaykumar Vyshak': 'Vyshak', 'Musheer Khan': 'Musheer',
  'Aman Hakim Khan': 'Aman', 'Akash Deep': 'Akash Deep', 'Sandeep Sharma': 'Sandeep', 'Brijesh Sharma': 'Brijesh', 'Yash Raj Punja': 'Punja', 'KH Pandya': 'Krunal',
  'B Kumar': 'Bhuvneshwar', 'Rasikh Salam': 'Rasikh', 'Suyash Sharma': 'Suyash', 'JM Sharma': 'Jitesh', 'Abhinandan Singh': 'Abhinandan', 'M Shahrukh Khan': 'Shahrukh',
  'Abhishek Sharma': 'Abhishek', 'Nithish Kumar Reddy': 'Nitish', 'R Smaran': 'Smaran', 'Shivang Kumar': 'Shivang', 'KK Ahmed': 'Khaleel', 'R Ravindra': 'Rachin',
  'Ravi Singh': 'Ravi',
};

export const signed = n => (n > 0 ? '+' : n < 0 ? '\u2212' : '') + Math.abs(n);
export const fmtSigned = (n, d = 1) => `${n > 0 ? '+' : n < 0 ? '\u2212' : ''}${Math.abs(n).toFixed(d)}`;
export const oversFmt = balls => `${Math.floor(balls / 6)}.${balls % 6}`;
export const outsideCircle = (x, z) => Math.hypot(x, Math.max(Math.abs(z) - 10.06, 0)) > 27.43;

export const escHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function surname(p, players) {
  if (CALLED[p]) return CALLED[p];
  const parts = players[p].name.split(' ');
  const last = parts.slice(1).join(' ') || parts[0];
  const twins = Object.values(players).filter(q => q.name.endsWith(' ' + last)).length > 1;
  return twins ? parts[0] : last;
}

export function roleOf(q) {
  const job = q.keeper ? 'Keeper' : q.faced + q.balls < 30 ? 'Little IPL data'
    : !q.bowls && q.balls > q.faced ? 'Bowler, little recent data' : q.bowls && q.slot < 8 ? 'All-rounder' : q.bowls ? 'Bowler' : 'Batter';
  return job + (q.overseas ? ', overseas' : '') + (q.captain ? ', captain' : '');
}

export function leagueAvg(data, toss) {
  const keys = Object.keys(data.teams);
  return keys.reduce((sum, k) => sum + data.teams[k].sheets[''][toss].score, 0) / keys.length;
}

export const ordinal = n => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');

/** Where this score stands among the ten teams, the others at full strength. */
export const rankOf = (data, toss, team, score) =>
  1 + Object.keys(data.teams).filter(k => k !== team && data.teams[k].sheets[''][toss].score > score).length;

/** Why a player is not in the full-strength twelve, from the re-pick that had to include them. A list of sentences. */
export function whyNot(data, team, toss, p) {
  const T = data.teams[team], P = T.players, q = P[p], list = new Intl.ListFormat('en-GB');
  if (!q.rated) return [`${q.name} has never played in the IPL, so there is nothing to rate them on and the model does not pick them.`];
  const found = T.whyNot[toss][p], base = T.sheets[''][toss], twelve = [...base.xi, base.impact], names = ids => list.format(ids.map(x => P[x].name));
  if (!found) return [`No legal team can include ${q.name}: the rules on overseas players, bowlers and the captain rule it out.`];
  const others = found.in.filter(x => x !== p), places = twelve.filter(x => P[x].overseas);
  return [
    found.cost < 0.1 ? `It is as good as level: picking ${q.name} changes the model's score by less than 0.1 runs.`
      : `Picking ${q.name} would cost about ${found.cost.toFixed(1)} runs on the model's estimate${found.cost < 1 ? ', which is very close' : ''}.`,
    `The best team with them leaves out ${names(found.out)}${others.length ? ` and also brings in ${names(others)}` : ''}.`,
    q.overseas && places.length === 4 ? `They are an overseas player, and the four overseas places go to ${names(places)}.` : '',
    q.batN < THIN && q.bowlN < THIN ? 'They have little recent IPL data, so the model rates them cautiously.' : '',
    'The model does not know auction prices, fitness or form outside the IPL.',
  ].filter(Boolean);
}

export function lineupFor(sheet, toss, swapped) {
  const eleven = [...sheet.order];
  const batsAsImpact = toss === 'BOWL_FIRST';
  const at = eleven.indexOf(batsAsImpact ? sheet.impact : sheet.replaced);
  eleven[at] = swapped ? sheet.impact : sheet.replaced;
  return {
    eleven,
    off: swapped ? sheet.replaced : sheet.impact,
    at,
    number: i => (i === at && batsAsImpact !== swapped ? '' : i + 1),
  };
}

export function auditField(spots, left, phase, slowPenalty) {
  const maxOut = phase === 'PP' ? 2 : slowPenalty ? 4 : 5;
  let out = 0, leg = 0, behindLeg = 0;
  const rows = spots.map(s => {
    const isOut = outsideCircle(s.x, s.z);
    const isLeg = left ? s.x < 0 : s.x > 0;
    const isBehindLeg = isLeg && s.z < -8.75;
    if (isOut) out++;
    if (isLeg) leg++;
    if (isBehindLeg) behindLeg++;
    return { ...s, out: isOut, leg: isLeg, behindLeg: isBehindLeg, dist: Math.hypot(s.x, s.z) };
  });
  const violations = [];
  if (out > maxOut) violations.push(`30-yard circle: ${out} outside (max ${maxOut}${slowPenalty && phase !== 'PP' ? ' under slow over-rate penalty' : ''}).`);
  if (leg > 5) violations.push(`Leg side: ${leg} fielders (max 5 allowed).`);
  if (behindLeg > 2) violations.push(`MCC Law 28.4 behind square on leg side: ${behindLeg} fielders (max 2 allowed).`);
  return { rows, out, maxOut, leg, behindLeg, violations, isLegal: !violations.length };
}

export function computeInnings(data, team, foe, out, toss, bats) {
  const bowls = bats === team ? foe : team;
  const other = { BAT_FIRST: 'BOWL_FIRST', BOWL_FIRST: 'BAT_FIRST' };
  const of = k => data.teams[k].sheets[k === team ? out : ''][k === team ? toss : other[toss]];
  const A = data.teams[bats].players, B = data.teams[bowls].players;
  const { order } = of(bats), { sequence } = of(bowls);
  const raw = sequence.map((w, o) => {
    const ph = o < 6 ? 0 : o < 15 ? 1 : 2;
    const share = data.plan.share[o];
    return 0.063 * order.reduce((sum, b, i) => sum + share[i] * (A[b].bat[ph] - B[w].bowl[ph]), 0);
  });
  const mean = raw.reduce((x, y) => x + y) / 20;
  const rows = [...new Set(sequence)].map(w => {
    const overs = sequence.flatMap((x, o) => (x === w ? [o] : []));
    return { w, overs, edge: overs.reduce((x, o) => x + raw[o] - mean, 0) / overs.length, thin: B[w].bowlN < THIN };
  });
  return { bowls, A, B, order, rows: rows.sort((x, y) => y.edge - x.edge) };
}
