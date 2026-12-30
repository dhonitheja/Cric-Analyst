/* The rooms a club can talk in, and which messages are fit to keep. The club itself is in club.js. No page code, so tests run it in Node. */
import { SHORT } from '../analyst/helpers.js';

export const LIMIT = { text: 500, name: 18, title: 40, option: 40, sticker: 16, members: 10 };
export const STICKERS = ['six', 'four', 'out', 'howzat', 'duck', 'trophy', 'rain', 'drinks', 'review', 'shot'];
const EMOJI = ['👏', '🔥', '😮', '😂'];
export { EMOJI as REACTIONS };

export const matchRoom = (a, b) => 'm-' + [a, b].sort().join('-');
export const playerRoom = p => 'p-' + p;
export const teamOf = (data, p) => Object.keys(data.teams).find(t => Object.hasOwn(data.teams[t].players, p));

/** What a room is, worked out from its id. Null if there is no such match or player. */
export function roomFor(data, id) {
  if (id === 'pavilion') return { id, kind: 'group', title: 'The pavilion', teams: [] };
  if (id.startsWith('m-')) {
    const [a, b, more] = id.slice(2).split('-');
    if (more || a === b || !Object.hasOwn(SHORT, a) || !Object.hasOwn(SHORT, b ?? '') || matchRoom(a, b) !== id) return null;
    return { id, kind: 'match', title: `${SHORT[a]} v ${SHORT[b]}`, teams: [a, b] };
  }
  if (id.startsWith('p-')) {
    const player = id.slice(2), team = teamOf(data, player);
    return team ? { id, kind: 'player', title: data.teams[team].players[player].name, teams: [team], player } : null;
  }
  return null;
}

const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
/** A message fit to keep, or null: it needs words, a card or a complete poll. */
export function tidy(m) {
  const text = clean(m.text, LIMIT.text), card = m.card && typeof m.card.kind === 'string' ? m.card : null;
  if (card?.kind === 'sticker') {
    const words = clean(card.text, LIMIT.sticker);
    if (card.name === 'words' ? !words : !STICKERS.includes(card.name)) return null;
    m = { ...m, card: { kind: 'sticker', name: card.name, ...(card.name === 'words' && { text: words }) } };
  }
  else if (card) {                                          // a player, a playing XI or a field plan: names only, looked up again when it is shown
    if (!['player', 'xi', 'field', 'toss'].includes(card.kind) || (card.kind === 'toss' && !['heads', 'tails'].includes(card.side))) return null;
    m = { ...m, card: { kind: card.kind, ...Object.fromEntries(['player', 'team', 'toss', 'batter', 'bowler', 'phase', 'side'].filter(k => typeof card[k] === 'string').map(k => [k, card[k].slice(0, 40)])) } };
  }
  let poll = null;
  if (Array.isArray(m.poll?.options)) {
    const options = [...new Set(m.poll.options.map(o => clean(o, LIMIT.option)).filter(Boolean))].slice(0, 4), question = clean(m.poll.question, 120);
    if (!question || options.length < 2) return null;
    poll = { question, options, votes: {} };
  }
  return text || card || poll ? { id: m.id, by: m.by, at: m.at, ...(text && { text }), ...(card && { card: m.card }), ...(poll && { poll }) } : null;
}

/** Whether a shared card names real teams and players, so it can be drawn. */
export const drawable = (data, c) => c.kind === 'sticker' || c.kind === 'toss' || (c.kind === 'player' && !!teamOf(data, c.player)) || (c.kind === 'xi' && Object.hasOwn(SHORT, c.team ?? '') && ['BAT_FIRST', 'BOWL_FIRST'].includes(c.toss))
  || (c.kind === 'field' && !!teamOf(data, c.batter) && !!teamOf(data, c.bowler) && ['PP', 'MID', 'DEATH'].includes(c.phase));
