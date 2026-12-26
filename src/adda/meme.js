/* Meme Dugout's rules: posts, reactions, comments and battles. They live on the party's own list of events (see engine.js) and go through
   the same authority, so the same people see them in the same order. No page code. */
import { safe } from './links.js';

/** [label, emoji, 1 when it is a roast] */
export const FUNNY = {
  cinema: ['Absolute Cinema', '🎬', 0], waste: ['Paisa Waste', '💸', 1], out: ['Management Out', '🚪', 1], damage: ['Emotional Damage', '💔', 1], finished: ['Bro Is Finished', '💀', 1], anna: ['Anna Please', '🙏', 0], over: ['Season Over', '⚰️', 1], scripted: ['Scripted', '📜', 1], master: ['Masterstroke', '🧠', 0], comedy: ['Peak Comedy', '😂', 0],
};
export const BATTLE = { send: 60e3, vote: 45e3, entries: 2 }, POINTS = { win: 10, vote: 2, enter: 2, laugh: 1 }, MOST = { memes: 400, comments: 100, words: 200 };
export const MEME_RULES = [`Post in a battle: ${POINTS.enter}`, `Each battle vote for your meme: ${POINTS.vote}`, `Win a battle: ${POINTS.win}. Level at the top: everybody level gets it. No votes, no winner.`, `Each friend who reacts to your meme: ${POINTS.laugh}`];
export const memeStart = { memes: [], battles: [], pop: null };
const clean = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : ''), has = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
const change = (s, id, f) => ({ ...s, memes: s.memes.map(m => (m.id === id ? f(m) : m)) });
const swap = (o, by, key) => { const { [by]: _, ...rest } = o; return key ? { ...rest, [by]: key } : rest; };

/** Whether a meme event, from any source, has the right types and sizes. */
export function memeFits(s, b, boss) {
  const words = v => typeof v === 'string' && v.length <= MOST.words, num = v => Number.isInteger(v) && v >= 0, names = v => Array.isArray(v) && v.length <= 40 && v.every(x => typeof x === 'string' && x.length <= 60), part = b.c === undefined || num(b.c);
  switch (b.k) {
    case 'meme': return !!safe(b.media) && words(b.text) && names(b.teams) && names(b.tags) && num(b.lot) && num(b.battle);
    case 'mreact': return num(b.id) && (b.key === '' || has(FUNNY, b.key));
    case 'mtalk': return num(b.id) && words(b.text) && num(b.to) && names(b.tags);
    case 'mlaugh': return num(b.id) && num(b.c) && typeof b.on === 'boolean';
    case 'mdel': case 'mflag': return num(b.id) && part;
    case 'mshare': return num(b.id) && words(b.text);
    case 'battle': return boss && num(b.lot);
    case 'bvote': return num(b.battle) && num(b.id);
    default: return false;
  }
}

/** n: the next room, already carrying the event's number and time. Gives null for an event that is not about memes. */
export function memeStep(s, n, { by, at, b }) {
  const id = n.seq, talk = (m, f) => ({ ...m, talk: m.talk.map(c => (c.id === b.c ? f(c) : c)) });
  switch (b.k) {
    case 'meme': return { ...n, memes: [...s.memes, { id, by, at, media: b.media, text: b.text, teams: b.teams, tags: b.tags, lot: b.lot, battle: b.battle, fan: s.people[by].team, reacts: {}, talk: [] }], ...(b.chat && { chat: [...s.chat, { id, by, at, text: '', meme: id }] }) };
    case 'mreact': return { ...change(n, b.id, m => ({ ...m, reacts: swap(m.reacts, by, b.key) })), pop: b.key ? { id, at, by, e: FUNNY[b.key][1] } : s.pop };
    case 'mtalk': return change(n, b.id, m => ({ ...m, talk: [...m.talk, { id, by, at, text: b.text, to: b.to, tags: b.tags, laughs: {} }] }));
    case 'mlaugh': return change(n, b.id, m => talk(m, c => ({ ...c, laughs: swap(c.laughs, by, b.on) })));
    case 'mdel': return b.c ? change(n, b.id, m => ({ ...m, talk: m.talk.filter(c => c.id !== b.c && c.to !== b.c) })) : { ...n, memes: s.memes.filter(m => m.id !== b.id), chat: s.chat.filter(c => c.meme !== b.id), battles: s.battles.map(x => ({ ...x, votes: Object.fromEntries(Object.entries(x.votes).filter(([, v]) => v !== b.id)) })) };
    case 'mflag': return { ...n, flags: [...s.flags, { id: b.c || b.id, by }] };
    case 'mshare': return { ...n, chat: [...s.chat, { id, by, at, text: b.text, meme: b.id }] };
    case 'battle': return { ...n, battles: [...s.battles, { id, at, lot: b.lot, until: at + BATTLE.send, ends: at + BATTLE.send + BATTLE.vote, votes: {} }] };
    case 'bvote': return { ...n, battles: s.battles.map(x => (x.id === b.battle ? { ...x, votes: { ...x.votes, [by]: b.id } } : x)) };
    default: return null;
  }
}
export const phase = (x, at) => (!x ? '' : at < x.until ? 'send' : at < x.ends ? 'vote' : 'over');
/** Friends named with an @ in some text. */
export const tagged = (s, text) => s.order.filter(id => !s.people[id].left && text.toLowerCase().includes(`@${s.people[id].name.toLowerCase()}`));

/** Decides on one meme action. ok and no come from the authority in engine.js. Null: not about memes. */
export function memeRules(s, { by, at, b, me, boss, teams, ok, no }) {
  const m = s.memes.find(x => x.id === b.id), c = b.c ? m?.talk.find(x => x.id === b.c) : null, k = b.k;
  if (['meme', 'mtalk', 'mshare'].includes(k) && me.muted) return no('The host has muted you.');
  if (['mreact', 'mtalk', 'mlaugh', 'mdel', 'mflag', 'mshare', 'bvote'].includes(k) && (!m || (b.c && !c))) return no('That meme is gone.');
  switch (k) {
    case 'meme': {
      const media = safe(b.media), text = clean(b.text, MOST.words), battle = b.battle ? s.battles.find(x => x.id === b.battle) : null;
      if (!media) return no('That link or picture cannot be shared here.');
      if (s.memes.length >= MOST.memes) return no('The wall is full. Delete an old meme first.');
      if (b.battle && phase(battle, at) !== 'send') return no('Time is up for this battle.');
      if (battle && s.memes.filter(x => x.battle === battle.id && x.by === by).length >= BATTLE.entries) return no(`${BATTLE.entries} memes each per battle.`);
      if (s.memes.some(x => x.by === by && at - x.at < 6e5 && x.media.kind === media.kind && (x.media.id ?? x.media.url) === (media.id ?? media.url) && x.battle === (battle?.id ?? 0))) return no('You just posted that one.');
      return ok({ k, media, text, teams: [...new Set(Array.isArray(b.teams) ? b.teams : [])].filter(t => has(teams, t)).slice(0, 10), tags: tagged(s, text), lot: battle ? battle.lot : s.lots.some(l => l.n === b.lot) ? b.lot : 0, battle: battle?.id ?? 0, chat: b.chat === true });
    }
    case 'mreact': return b.key === '' || has(FUNNY, b.key) ? ok({ k, id: m.id, key: b.key }) : no('That reaction does not exist.');
    case 'mtalk': { const text = clean(b.text, MOST.words), to = b.to ? m.talk.find(x => x.id === b.to) : null; if (!text) return no('Write something first.'); if (m.talk.length >= MOST.comments) return no('This one has enough comments.'); if (b.to && !to) return no('That comment is gone.'); return ok({ k, id: m.id, text, to: to ? to.to || to.id : 0, tags: tagged(s, text) }); }
    case 'mlaugh': return !c ? no('That comment is gone.') : c.by === by ? no('Laughing at your own comment does not count.') : ok({ k, id: m.id, c: c.id, on: b.on === true });
    case 'mdel': return boss || (c ?? m).by === by ? ok({ k, id: m.id, ...(c && { c: c.id }) }) : no('Only its author or the host can delete that.');
    case 'mflag': return s.flags.some(f => f.id === (c ?? m).id && f.by === by) ? no('Already reported.') : ok({ k, id: m.id, ...(c && { c: c.id }) });
    case 'mshare': return ok({ k, id: m.id, text: clean(b.text, MOST.words) });
    case 'battle': return !boss ? no('Only the host can start a battle.') : s.battles.length && phase(s.battles.at(-1), at) !== 'over' ? no('A battle is already running.') : !s.lots.some(l => l.n === b.lot) ? no('Start a battle after a player is done.') : ok({ k, lot: b.lot });
    case 'bvote': {
      const x = s.battles.find(y => y.id === m.battle);
      if (!x) return no('That meme is not in a battle.'); if (phase(x, at) !== 'vote') return no(at < x.until ? 'Voting starts when the minute is up.' : 'Voting is over.');
      return m.by === by ? no('You cannot vote for your own meme.') : has(x.votes, by) ? no('You have voted. One vote each.') : ok({ k, battle: x.id, id: m.id });
    }
    default: return null;
  }
}

/* ---------- counting ---------- */
export const laughs = m => Object.entries(m.reacts).filter(([id]) => id !== m.by).length;
export const roasts = m => Object.entries(m.reacts).filter(([id, k]) => id !== m.by && FUNNY[k][2]).length;
/** A finished battle: entries with their votes, best first, and who won. */
export function result(s, x) {
  const list = s.memes.filter(m => m.battle === x.id).map(m => ({ m, votes: Object.values(x.votes).filter(v => v === m.id).length })).sort((a, b) => b.votes - a.votes || a.m.at - b.m.at), top = list[0]?.votes ?? 0;
  return { list, winners: top ? list.filter(e => e.votes === top) : [] };
}
/** Everybody's meme points. Battles count when their voting is over. */
export function lords(s, at) {
  const rows = Object.fromEntries(s.order.filter(id => !s.banned.includes(id)).map(id => [id, { id, points: 0, wins: 0, votes: 0, posts: 0, laughs: 0 }]));
  for (const m of s.memes) { const r = rows[m.by]; if (r) { r.posts++; r.laughs += laughs(m); r.points += laughs(m) * POINTS.laugh; } }
  for (const x of s.battles) {
    if (phase(x, at) !== 'over') continue; const { list, winners } = result(s, x);
    for (const id of new Set(list.map(e => e.m.by))) if (rows[id]) rows[id].points += POINTS.enter;
    for (const e of list) { const r = rows[e.m.by]; if (r) { r.votes += e.votes; r.points += e.votes * POINTS.vote; } }
    for (const id of new Set(winners.map(e => e.m.by))) if (rows[id]) { rows[id].wins++; rows[id].points += POINTS.win; }
  }
  const list = Object.values(rows).filter(r => r.posts || r.points).sort((a, b) => b.points - a.points || b.wins - a.wins || b.laughs - a.laughs);
  return list.map(r => ({ ...r, place: 1 + list.filter(o => o.points > r.points).length }));
}
export const WALLS = { all: 'All memes', reels: 'Reels', x: 'X posts', hot: 'Trending', mine: 'My franchise', roast: 'Most roasted', saved: 'Saved' };
/** One tab of the wall. Trending: reactions and comments, fading by half every twenty minutes. */
export function wall(s, tab, { team, saved, hidden, at }) {
  const list = s.memes.filter(m => !hidden.includes(m.by)).reverse(), heat = m => (laughs(m) + new Set(m.talk.filter(c => c.by !== m.by).map(c => c.by)).size) * 0.5 ** ((at - m.at) / 12e5), about = m => [...m.teams, s.lots.find(l => l.n === m.lot)?.team];
  return { all: () => list, reels: () => list.filter(m => m.media.kind === 'reel' || m.media.kind === 'short'), x: () => list.filter(m => m.media.kind === 'x'), hot: () => list.filter(m => heat(m) > 0).sort((a, b) => heat(b) - heat(a)), mine: () => list.filter(m => team && about(m).includes(team)), roast: () => list.filter(m => roasts(m)).sort((a, b) => roasts(b) - roasts(a)), saved: () => list.filter(m => saved.includes(m.id)) }[tab]();
}
/** Meme awards: [id, name, how it is decided, winners [{id, why}]]. Ones nobody earned, or shared by more than three, are left out by awards(). */
export function memeAwards(s, at, badVotes) {
  const best = (list, f) => { const m = Math.max(0, ...list.map(f)); return m ? list.filter(x => f(x) === m) : []; }, n = (v, one, many = `${one}s`) => `${v} ${v === 1 ? one : many}`, ok = id => !s.banned.includes(id);
  const memes = s.memes.filter(m => ok(m.by)), talk = memes.flatMap(m => m.talk.map(c => ({ ...c, n: Object.keys(c.laughs).length, own: m.talk.find(x => x.id === c.to)?.by === c.by }))).filter(c => ok(c.by));
  const quick = {}; for (const m of memes) { const from = m.battle ? s.battles.find(x => x.id === m.battle)?.at : s.lots.find(l => l.n === m.lot)?.at; if (from !== undefined && m.at >= from) quick[m.by] = Math.min(quick[m.by] ?? Infinity, m.at - from); }
  const fast = Math.min(...Object.values(quick)), busy = {}, add = id => { if (ok(id)) busy[id] = (busy[id] ?? 0) + 1; };
  s.chat.forEach(m => add(m.by)); s.memes.forEach(m => { add(m.by); Object.keys(m.reacts).forEach(add); m.talk.forEach(c => add(c.by)); }); s.lots.forEach(l => Object.keys(l.reacts).forEach(add));
  const heat = {}; for (const m of memes) for (const t of new Set([...m.teams, s.lots.find(l => l.n === m.lot)?.team].filter(Boolean))) heat[t] = (heat[t] ?? 0) + roasts(m); for (const [t, v] of Object.entries(badVotes)) heat[t] = (heat[t] ?? 0) + v;
  return [
    ['lord', 'Meme Lord', 'Most meme points', 'friend', best(lords(s, at), r => r.points).map(r => ({ id: r.id, why: `${n(r.points, 'point')}, ${n(r.wins, 'battle')} won` }))],
    ['reel', 'Best Reel', 'Most reactions to a Reel or Short', 'friend', best(memes.filter(m => m.media.kind === 'reel' || m.media.kind === 'short'), laughs).map(m => ({ id: m.by, why: n(laughs(m), 'reaction') }))],
    ['comment', 'Funniest Comment', 'Most laughs on a comment', 'friend', best(talk.filter(c => !c.to), c => c.n).map(c => ({ id: c.by, why: `\u201c${c.text}\u201d` }))],
    ['comeback', 'Best Comeback', 'Most laughs on a reply to somebody else', 'friend', best(talk.filter(c => c.to && !c.own), c => c.n).map(c => ({ id: c.by, why: `\u201c${c.text}\u201d` }))],
    ['roasted', 'Most Roasted Franchise', 'Roast reactions on its memes and its purchases', 'team', best(Object.entries(heat).map(([id, v]) => ({ id, v })), x => x.v).map(x => ({ id: x.id, why: n(x.v, 'roast') }))],
    ['fast', 'Fastest Meme Creator', 'Quickest meme after a sale or the start of a battle', 'friend', Object.entries(quick).filter(([, v]) => v === fast).map(([id]) => ({ id, why: `${n(Math.max(1, Math.round(fast / 1000)), 'second')} after it happened` }))],
    ['active', 'Most Active Supporter', 'Messages, memes, comments and reactions together', 'friend', best(Object.entries(busy).map(([id, v]) => ({ id, v })), x => x.v).map(x => ({ id: x.id, why: n(x.v, 'contribution') }))],
  ];
}
