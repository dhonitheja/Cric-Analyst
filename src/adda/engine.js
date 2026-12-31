/* Auction Adda's rules. A party is one ordered list of events, and every screen folds the same list, so all see the same room.
   One place decides what goes on the list: the host's browser, or the server function when Supabase is connected (see authority below).
   Predictions stay with that authority until they are locked, then are published together. No page code, so tests run it in Node. */
import { memeFits, memeRules, memeStart, memeStep } from './meme.js';
import { time } from '../shared/safe.js';

export const TEAMS = { csk: 'Chennai Super Kings', dc: 'Delhi Capitals', gt: 'Gujarat Titans', kkr: 'Kolkata Knight Riders', lsg: 'Lucknow Super Giants', mi: 'Mumbai Indians', pbks: 'Punjab Kings', rcb: 'Royal Challengers Bengaluru', rr: 'Rajasthan Royals', srh: 'Sunrisers Hyderabad' };
export const ROLES = { bat: 'Batter', bowl: 'Bowler', all: 'All-rounder', keep: 'Wicketkeeper' };
/** [label, emoji, how it counts towards approval: 1 good, -1 bad, 0 neither] */
export const REACTIONS = {
  steal: ['Steal Deal', '🤑', 1], master: ['Masterstroke', '🧠', 1], cinema: ['Absolute Cinema', '🎬', 1], trust: ['Trust the Process', '🙏', 1], wanted: ['We Wanted Him', '😭', 0], scripted: ['Scripted Auction', '📜', 0],
  waste: ['Paisa Waste', '💸', -1], clown: ['Clown Management', '🤡', -1], panic: ['Panic Buy', '😱', -1], over: ['Season Over', '⚰️', -1], out: ['Management Out', '🚪', -1], biryani: ['Biryani Money Wasted', '🍗', -1],
};
/** [label, emoji, how happy from 2 to -2] */
export const MOODS = {
  excited: ['Excited', '🤩', 2], confident: ['Confident', '😎', 2], trust: ['Trust the Process', '🙏', 1], nervous: ['Nervous', '😬', 0], panic: ['Panic Mode', '😱', -1], heart: ['Heartbroken', '💔', -2], out: ['Management Out', '📢', -2], over: ['Season Over', '⚰️', -2], changed: ['Changed My Team', '🏃', -2],
};
export const CLAIMS = { max: 'is not worth more than', never: 'will never be bought by', change: 'I change teams if he goes to', unsold: 'will go unsold', sure: 'is definitely going to' };
export const CHEERS = ['🔥', '😂', '👏', '😭', '🤡', '💰', '🍿', '🔨'];
export const VOTED = { troll: 'Professional Troller', voice: 'Best Commentator', delusion: 'Most Delusional Fan' };
export const LIMIT = { people: 20, events: 20000, desk: 2000, bytes: 5e6, text: 600, name: 18, room: 40, words: 140, price: 10000, purse: 40000 };
export const LOCKS = [0, 30, 60, 90];

const clean = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : ''), has = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
export const price = v => (Number.isInteger(v) && v > 0 && v <= LIMIT.price ? v : null);          // in lakh: 100 lakh is a crore
export const purseOk = v => Number.isInteger(v) && v >= 0 && v <= LIMIT.purse;
const whole = (v, max) => (Number.isInteger(v) && v >= 0 && v <= max ? v : 0);
export const spent = (s, team) => s.lots.reduce((n, l) => (l.team === team ? n + l.price : n), 0);
export const purseAt = (s, team) => s.purses[team] ?? s.purse;
/** What a franchise can still pay, or null when no purse is kept for it. */
export const left = (s, team) => (purseAt(s, team) ? purseAt(s, team) - spent(s, team) : null);
/** The same person, however the name was typed. */
export const keyOf = p => (p?.id ? `#${p.id}` : (p?.name ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''));
export const samePlayer = (a, b) => !!a && !!b && (keyOf(a) === keyOf(b) || keyOf({ name: a.name }) === keyOf({ name: b.name }));
function player(p) {
  const name = clean(p?.name, 40); if (!name) return null;
  return { name, ...(clean(p.id, 60) && { id: clean(p.id, 60) }), role: has(ROLES, p.role) ? p.role : 'bat', overseas: p.overseas === true, seasons: whole(p.seasons, 30) };
}

export const START = { name: '', source: 'manual', purse: 0, squads: false, lock: 0, host: '', people: {}, order: [], banned: [], purses: {}, paused: false, ended: false, lot: null, n: 0, lots: [], tips: {}, edits: {}, tops: {}, chat: [], claims: [], flags: [], votes: {}, ...memeStart, last: 0, seq: 0 };

/* ---------- one check for every event, wherever it came from: this browser's own copy, the host or a server ---------- */
const words = (v, max) => typeof v === 'string' && v.length <= max, named = (v, max) => words(v, max) && v !== '', yes = v => typeof v === 'boolean', num = (v, max = 1e6) => Number.isInteger(v) && v >= 0 && v <= max, maybe = (v, max) => v === undefined || num(v, max), side = v => v === '' || has(TEAMS, v);
const known = p => !!p && named(p.name, 40) && has(ROLES, p.role) && (p.id === undefined || words(p.id, 60)), choice = v => v === null || yes(v);
export const tipsFit = t => !!t && typeof t === 'object' && !Array.isArray(t) && Object.values(t).every(x => !!x && choice(x.sold) && side(x.team) && num(x.price) && choice(x.over) && choice(x.buy) && num(x.max));
/** Its outside: a place in the list, a sender, a real date and a kind. */
export const readable = e => Number.isInteger(e?.seq) && e.seq > 0 && named(e.by, 60) && time(e.at) > 0 && typeof e.b?.k === 'string';
const FITS = {
  room: (s, b, boss) => (!s.host || boss) && named(b.name, LIMIT.room) && words(b.source, 10) && purseOk(b.purse) && yes(b.squads) && LOCKS.includes(b.lock),
  me: (s, b) => named(b.name, LIMIT.name) && side(b.team) && maybe(b.look, 3) && maybe(b.number, 999) && maybe(b.face, 7),
  leave: () => true, kick: (s, b, boss) => boss && has(s.people, b.who), mute: (s, b, boss) => boss && has(s.people, b.who) && yes(b.on),
  say: (s, b) => words(b.text, LIMIT.text) && maybe(b.receipt), del: (s, b) => num(b.id), flag: (s, b) => num(b.id),
  pause: (s, b, boss) => boss && yes(b.on), end: (s, b, boss) => boss && yes(b.on), purse: (s, b, boss) => boss && has(TEAMS, b.team) && purseOk(b.amount),
  lot: (s, b, boss) => boss && !s.lot && known(b.player) && !!price(b.base) && num(b.line), cancel: (s, b, boss) => boss && !!s.lot,
  bid: (s, b, boss) => boss && !!s.lot && !!price(b.amount) && has(TEAMS, b.team), in: s => !!s.lot, open: (s, b, boss, e) => (boss || locked(s.lot, e.at)) && s.lot?.n === b.n && tipsFit(b.tips),
  sold: (s, b, boss) => boss && !!s.lot && !!price(b.amount) && has(TEAMS, b.team), unsold: (s, b, boss) => boss && !!s.lot,
  fix: (s, b, boss) => boss && num(b.n) && (b.team === '' || (has(TEAMS, b.team) && !!price(b.amount))), drop: (s, b, boss) => boss && num(b.n),
  react: (s, b) => num(b.n) && (b.key === '' || has(REACTIONS, b.key)), mood: (s, b) => has(MOODS, b.mood), top: (s, b) => known(b.player), vote: (s, b) => has(VOTED, b.award) && has(s.people, b.who),
  claim: (s, b) => has(CLAIMS, b.kind) && known(b.player) && side(b.team) && num(b.max) && words(b.words, LIMIT.words),
};
/** Whether an event belongs in this room as it stands now. The same answer in every browser.
    host: only on a list kept by the server, which wrote down whether the sender was the host at that moment. */
export function fits(s, e) {
  if (!readable(e)) return false;
  const { by, b } = e; if (b.k !== 'room' && b.k !== 'me' && !has(s.people, by)) return false;
  const boss = e.host ?? by === s.host;
  return has(FITS, b.k) ? FITS[b.k](s, b, boss, e) : memeFits(s, b, boss);
}
/** The room after one event. One that does not fit takes its number in the list and changes nothing else, so every browser stays in step. */
export const step = (s, e) => (fits(s, e) ? act(s, e) : { ...s, seq: Number.isInteger(e?.seq) ? e.seq : s.seq + 1 });
/** The change itself, unchecked. Used on its own only to show what is left of an old, damaged party (shared/saved.js). */
export function act(s, e) {
  const { by, at, b } = e, id = e.seq, n = { ...s, last: at, seq: id }, me = s.people[by], edit = (who, part) => ({ ...s.people, [who]: { ...s.people[who], ...part } });
  switch (b.k) {
    case 'room': return { ...n, name: b.name, source: b.source, purse: b.purse, squads: b.squads, lock: b.lock, host: s.host || by };
    case 'me': return { ...n, order: me ? s.order : [...s.order, by], people: { ...s.people, [by]: { moods: [], ...me, name: b.name, team: b.team, look: b.look, number: b.number, face: b.face, noRoast: b.noRoast === true, left: false, joined: me?.joined ?? at } } };
    case 'leave': return { ...n, people: edit(by, { left: true }) };
    case 'kick': return { ...n, banned: [...s.banned, b.who], people: edit(b.who, { left: true }) };
    case 'mute': return { ...n, people: edit(b.who, { muted: b.on }) };
    case 'say': return { ...n, chat: [...s.chat, { id, by, at, text: b.text, ...(b.receipt && { receipt: b.receipt }) }] };
    case 'del': return { ...n, chat: s.chat.filter(m => m.id !== b.id), claims: s.claims.filter(m => m.id !== b.id), flags: s.flags.filter(f => f.id !== b.id) };
    case 'flag': return { ...n, flags: [...s.flags, { id: b.id, by }] };
    case 'pause': return { ...n, paused: b.on };
    case 'end': return { ...n, ended: b.on };
    case 'purse': return { ...n, purses: { ...s.purses, [b.team]: b.amount } };
    case 'lot': return { ...n, n: s.n + 1, lot: { n: s.n + 1, player: b.player, base: b.base, line: b.line, bid: 0, team: '', at, locks: s.lock ? at + s.lock * 1000 : 0, locked: false, in: [] } };
    case 'cancel': return { ...n, lot: null };
    case 'bid': return { ...n, lot: { ...s.lot, bid: b.amount, team: b.team } };
    case 'in': return { ...n, lot: { ...s.lot, in: s.lot.in.includes(by) ? s.lot.in : [...s.lot.in, by] }, edits: { ...s.edits, [by]: (s.edits[by] ?? 0) + (s.lot.in.includes(by) ? 1 : 0) } };
    case 'open': return { ...n, tips: { ...s.tips, [b.n]: b.tips }, lot: { ...s.lot, locked: true } };
    case 'sold': case 'unsold': return { ...n, lot: null, lots: [...s.lots, { n: s.lot.n, player: s.lot.player, base: s.lot.base, line: s.lot.line, price: b.k === 'sold' ? b.amount : 0, team: b.k === 'sold' ? b.team : '', at, reacts: {} }] };
    case 'fix': return { ...n, lots: s.lots.map(l => (l.n === b.n ? { ...l, price: b.team ? b.amount : 0, team: b.team, fixed: true } : l)) };
    case 'drop': return { ...n, lots: s.lots.filter(l => l.n !== b.n), memes: s.memes.map(m => (m.lot === b.n ? { ...m, lot: 0 } : m)) };
    case 'react': return { ...n, lots: s.lots.map(l => { if (l.n !== b.n) return l; const { [by]: _, ...rest } = l.reacts; return { ...l, reacts: b.key ? { ...rest, [by]: b.key } : rest }; }) };
    case 'mood': return { ...n, people: edit(by, { moods: [...me.moods, { mood: b.mood, at, n: s.lots.length, team: me.team }] }) };
    case 'claim': return { ...n, claims: [...s.claims, { id, by, at, kind: b.kind, player: b.player, team: b.team, max: b.max, words: b.words, fan: me.team, name: me.name }] };
    case 'top': return { ...n, tops: { ...s.tops, [by]: b.player } };
    case 'vote': return { ...n, votes: { ...s.votes, [b.award]: { ...s.votes[b.award], [by]: b.who } } };
    default: return memeStep(s, n, e) ?? n;
  }
}
export const fold = (events, from = START) => events.reduce(step, from);
/** The room as the server's seats have it: who left, who was removed and who is the host. who: {host, seated, banned}. */
export const attend = (s, { host, seated, banned = [] }) => ({ ...s, host, banned, people: Object.fromEntries(Object.entries(s.people).map(([id, p]) => [id, { ...p, left: !seated.includes(id) }])) });
export const locked = (lot, at) => !lot || lot.locked || (lot.locks > 0 && at >= lot.locks);

const HOST = ['room', 'kick', 'mute', 'pause', 'end', 'purse', 'lot', 'cancel', 'bid', 'lock', 'sold', 'unsold', 'fix', 'drop', 'battle'];
/* A long party can always be finished. The last LIMIT.desk places on the list are kept for the auction itself, and what ends a sale or the day has no limit here.
   The database keeps space in the same way: private.desk in supabase/migrations. */
const DESK = HOST.filter(k => !['kick', 'battle'].includes(k)), ENDS = ['lock', 'cancel', 'sold', 'unsold'];
/** How often one person may do things: [how many, in how many milliseconds]. */
const RATE = { say: [6, 1e4], claim: [4, 3e4], meme: [5, 3e4], mtalk: [6, 1e4], mshare: [3, 1e4], mood: [4, 1e4], other: [25, 1e4] };
export const SLOW = 'Slow down a little.';
export const newSecret = () => ({ tips: {}, rate: {} });

/** Decides on one action. Gives {events} to add to the list, or {no: why}. secret is the authority's own memory (sealed predictions
    and counters): it is changed here, and must never be sent to anyone. */
export function authority(s, secret, { by, at, b }) {
  const no = why => ({ no: why }), ok = (...list) => ({ events: list.map(x => ({ by, at, b: x })) }), me = s.people[by], boss = by === s.host, k = b?.k;
  if (typeof k !== 'string' || typeof by !== 'string' || !by) return no('That was not understood.');
  const ends = ENDS.includes(k) || (k === 'end' && b.on === true), kept = (boss && DESK.includes(k)) || (k === 'me' && !me);
  if (!ends && s.seq >= LIMIT.events - (kept ? 0 : LIMIT.desk)) return no(kept ? 'This hall is full. Finish this player, end the day and open a new hall.' : 'This hall is full. The host can still finish the auction, and you can watch.');
  if (s.banned.includes(by)) return no('The host removed you from this party.');
  if (!boss || !HOST.includes(k)) {                                    // the host's desk is never slowed down
    const kind = has(RATE, k) ? k : 'other', [most, span] = RATE[kind], slot = `${by}/${kind}`, recent = (secret.rate[slot] ?? []).filter(t => Math.abs(at - t) < span);
    if (recent.length >= most) return no(SLOW);
    secret.rate[slot] = [...recent, at];
  }
  if (k === 'room') {
    if (s.host && !boss) return no('Only the host can change the room.');
    const name = clean(b.name, LIMIT.room); if (!name) return no('The room needs a name.');
    const source = ['manual', 'demo', 'live'].includes(b.source) ? b.source : 'manual';
    if (s.name && source !== s.source && (source === 'demo' || s.source === 'demo')) return no('A demonstration stays a demonstration.');
    const over = b.purse && Object.keys(TEAMS).find(t => !(t in s.purses) && spent(s, t) > b.purse); if (over) return no(`${TEAMS[over]} have already spent ${spent(s, over) / 100} crore.`);
    return ok({ k, name, source, purse: purseOk(b.purse) ? b.purse : 0, squads: b.squads === true, lock: LOCKS.includes(b.lock) ? b.lock : 0 });
  }
  if (k === 'me') {
    const name = clean(b.name, LIMIT.name); if (!name) return no('Enter a nickname.');
    if (!me && s.order.filter(x => !s.people[x].left).length >= LIMIT.people) return no(`This hall holds ${LIMIT.people} people.`);
    if (s.order.some(x => x !== by && !s.people[x].left && s.people[x].name.toLowerCase() === name.toLowerCase())) return no('Somebody here already has that name.');
    return ok({ k, name, team: has(TEAMS, b.team) ? b.team : '', look: whole(b.look, 3), number: whole(b.number, 999), face: whole(b.face, 7), noRoast: b.noRoast === true });
  }
  if (!me) return no('Join the party first.');
  const L = s.lot; if (HOST.includes(k) && !boss && !(k === 'lock' && L && locked(L, at))) return no('Only the host can do that.');      // once the time is up, anybody's page may open the predictions
  const done = n => s.lots.find(l => l.n === n), team = has(TEAMS, b.team) ? b.team : '';
  const poor = (amount, room) => (room !== null && amount > room ? no(`${TEAMS[team]} have ${Math.max(0, room) / 100} crore left. Check the price, or correct the purse first.`) : null);
  const opened = () => (L && !L.locked ? [{ k: 'open', n: L.n, tips: secret.tips[L.n] ?? {} }] : []);
  switch (k) {
    case 'leave': return ok({ k });
    case 'kick': return has(s.people, b.who) && b.who !== by ? ok({ k, who: b.who }) : no('Nobody to remove.');
    case 'mute': return has(s.people, b.who) && b.who !== by ? ok({ k, who: b.who, on: b.on === true }) : no('Nobody to mute.');
    case 'pause': case 'end': return k === 'end' && b.on === true && L ? no('Finish or cancel this player first.') : ok({ k, on: b.on === true });
    case 'purse': return !team || !purseOk(b.amount) ? no('Enter a purse in crore.') : b.amount && b.amount < spent(s, team) ? no(`${TEAMS[team]} have already spent ${spent(s, team) / 100} crore.`) : ok({ k, team, amount: b.amount });
    case 'say': {
      if (me.muted) return no('The host has muted you.');
      const text = clean(b.text, LIMIT.text), receipt = Number.isInteger(b.receipt) && s.claims.some(c => c.id === b.receipt) ? b.receipt : 0;
      return text || receipt ? ok({ k, text, ...(receipt && { receipt }) }) : no('Write something first.');
    }
    case 'del': { const m = [...s.chat, ...s.claims].find(x => x.id === b.id); return !m ? no('Already gone.') : boss || (m.by === by && s.chat.includes(m)) ? ok({ k, id: b.id }) : no('A statement stays on the record. Only the host can remove it.'); }
    case 'flag': return s.chat.some(m => m.id === b.id) && !s.flags.some(f => f.id === b.id && f.by === by) ? ok({ k, id: b.id }) : no('Already reported.');
    case 'mood': return has(MOODS, b.mood) && me.moods.at(-1)?.mood !== b.mood ? ok({ k, mood: b.mood }) : no('That is already your mood.');
    case 'vote': return has(VOTED, b.award) && has(s.people, b.who) && b.who !== by ? ok({ k, award: b.award, who: b.who }) : no('Vote for somebody else.');
    case 'react': return done(b.n) && (b.key === '' || has(REACTIONS, b.key)) ? ok({ k, n: b.n, key: b.key }) : no('That sale is not here.');
    case 'fix': return !done(b.n) ? no('That sale is not here.') : team && (samePlayer(L?.player, done(b.n).player) || s.lots.some(l => l.n !== b.n && l.team && samePlayer(l.player, done(b.n).player))) ? no(`${done(b.n).player.name} is on the stage or sold in another record. Settle that one first.`) : !team ? ok({ k, n: b.n, team: '', amount: 0 }) : !price(b.amount) ? no('Enter the price in crore.') : poor(b.amount, left(s, team) === null ? null : left(s, team) + (done(b.n).team === team ? done(b.n).price : 0)) ?? ok({ k, n: b.n, team, amount: b.amount });
    case 'drop': return done(b.n) ? ok({ k, n: b.n }) : no('That sale is not here.');
    default: { const got = memeRules(s, { by, at, b, me, boss, teams: TEAMS, ok, no }); if (got) return got; }
  }
  if (s.ended) return no('The auction day is over.');
  if (k === 'top') { const p = player(b.player); return !p ? no('Choose a player.') : s.lots.some(l => l.team) ? no('That closed when the first player was sold.') : ok({ k, player: p }); }
  if (k === 'claim') {
    const p = player(b.player), kind = b.kind; if (!p || !has(CLAIMS, kind)) return no('Choose a player and a statement.');
    if (s.lots.some(l => samePlayer(l.player, p))) return no('That player\u2019s auction is over. No statements after the result.');
    if (L && samePlayer(L.player, p) && locked(L, at)) return no('Statements on this player are locked.');
    if (kind === 'max' ? !price(b.max) : ['never', 'change', 'sure'].includes(kind) && !team) return no(kind === 'max' ? 'Enter a price in crore.' : 'Choose a franchise.');
    if (s.claims.some(c => c.by === by && c.kind === kind && samePlayer(c.player, p))) return no('You are already on record about that.');
    return ok({ k, kind, player: p, team: kind === 'max' || kind === 'unsold' ? '' : team, max: kind === 'max' ? b.max : 0, words: clean(b.words, LIMIT.words) });
  }
  if (k === 'lot') {
    const p = player(b.player); if (L) return no('Finish or cancel the current player first.'); if (s.paused) return no('The party is paused.');
    if (!p) return no('Choose a player.'); if (s.lots.some(l => l.team && samePlayer(l.player, p))) return no(`${p.name} is already sold. Correct that sale instead.`); if (!price(b.base)) return no('Enter the base price.');
    return ok({ k, player: p, base: b.base, line: price(b.line) ?? 0 });
  }
  if (!L) return no('No player is on the stage.');
  if (k === 'cancel') { delete secret.tips[L.n]; return ok({ k }); }
  if (k === 'tip') {
    if (b.n !== undefined && b.n !== L.n) return no('That prediction was for an earlier player, whose sale is over.');     // it waited while the sender was cut off
    if (s.paused) return no('The party is paused.'); if (locked(L, at)) return no('Predictions are locked for this player.');
    const t = b.tip ?? {}, sold = t.sold === true ? true : t.sold === false ? false : null, put = { ...(secret.tips[L.n] ?? {}) };
    const tip = { sold, team: sold === false ? '' : has(TEAMS, t.team) ? t.team : '', price: sold === false ? 0 : price(t.price) ?? 0, over: L.line && typeof t.over === 'boolean' ? t.over : null, buy: typeof t.buy === 'boolean' ? t.buy : null, max: price(t.max) ?? 0 };
    if (tip.sold === null && (tip.team || tip.price)) tip.sold = true;
    if (tip.sold === null && tip.over === null && tip.buy === null) return no('Choose something first.');
    put[by] = tip; secret.tips[L.n] = put;
    return ok({ k: 'in', n: L.n });
  }
  if (k === 'lock') return L.locked ? no('Already locked.') : ok(...opened());
  if (s.paused) return no('The party is paused.');
  if (k === 'bid') return !price(b.amount) || b.amount < L.base ? no('The bid must be at least the base price.') : !team ? no('Choose the leading franchise.') : poor(b.amount, left(s, team)) ?? ok({ k, amount: b.amount, team });
  if (k === 'sold') return !price(b.amount) || b.amount < L.base ? no('The price must be at least the base price.') : !team ? no('Choose who bought the player.') : poor(b.amount, left(s, team)) ?? ok(...opened(), { k, amount: b.amount, team });
  if (k === 'unsold') return ok(...opened(), { k });
  return no('That was not understood.');
}
