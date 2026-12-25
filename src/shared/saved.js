/* Old parties and clubs, read only. Everything here comes out as plain words and numbers that can be shown, whatever state the record is
   in: what cannot be read is counted and passed over. Nothing is written, removed or sent. No page code, so tests run it in Node. */
import { START, TEAMS, act } from '../adda/engine.js';
import { claimText, crore } from '../adda/lines.js';
import { KINDS, original, safe } from '../adda/links.js';
import { table as addaTable } from '../adda/score.js';
import { SHORT } from '../analyst/helpers.js';
import { byFixture, fold } from '../community/club.js';
import { season } from '../community/league.js';
import { PARTS, callOf, face, isOpen, matches, points, table } from '../community/predict.js';
import { sound } from '../community/results.js';
import { roomFor } from '../community/store.js';
import { Notebook } from '../engine/clubLink.js';
import { verdictLine } from './record.js';
import { attempt, str, time } from './safe.js';

const list = v => (Array.isArray(v) ? v : []);
/** Every record of one sort, the newest first: {ok: [what read() made], broken: [codes that could not be opened at all]}.
    When the newest copy cannot be opened, or is empty, its spare (code:good) is read instead, with back: true.
    read() gives null for a damaged record and undefined for one with nothing in it yet, such as a party nobody answered. */
function shelf(kind, read) {
  const ok = [], broken = [], codes = attempt(() => Object.keys(localStorage), []).map(k => new RegExp(`^${kind}:([A-Z]{6})(:good)?$`).exec(k)?.[1]).filter(Boolean);
  const at = (code, key) => attempt(() => read(code, JSON.parse(localStorage.getItem(key))), null);
  for (const code of new Set(codes)) { const main = at(code, `${kind}:${code}`), spare = main == null && at(code, `${kind}:${code}:good`), got = spare ? { ...spare, back: true } : main; if (got) ok.push(got); else if (got === null) broken.push(code); }
  return { ok: ok.sort((a, b) => b.at - a.at), broken };
}

/* ---------- Auction Adda ---------- */
const ON_STAGE = ['bid', 'in', 'open', 'sold', 'unsold'];
const readable = (s, e) => Number.isInteger(e?.seq) && typeof e.by === 'string' && time(e.at) > 0 && typeof e.b?.k === 'string' && (s.lot || !ON_STAGE.includes(e.b.k));
export function party(code, p) {
  if (!Array.isArray(p?.log)) return null;
  if (!p.log.length) return undefined;
  let s = START, lost = 0;
  for (const e of p.log) { if (!readable(s, e)) { lost++; continue; } const next = attempt(() => act(s, e), null); if (next) s = next; else lost++; }
  if (s === START) return null;
  const hidden = attempt(() => list(JSON.parse(localStorage.getItem(`adda-hide:${code}`))), []), name = id => str(s.people[id]?.name, 40) || 'Someone', seen = x => !hidden.includes(x?.by);
  const said = (l, f) => list(l).filter(seen).map(m => attempt(() => ({ id: m.id, who: name(m.by), at: time(m.at), ...f(m) }), null)).filter(Boolean);
  return {
    code, name: str(s.name, 40) || code, at: time(s.last), hosted: p.hosting === true, demo: s.source === 'demo', lost,
    people: s.order.map(id => ({ id, name: name(id), team: TEAMS[s.people[id]?.team] ?? 'Neutral' })),
    sales: s.lots.map(l => ({ id: l.n, player: str(l.player?.name, 40) || 'Unknown player', team: Object.hasOwn(TEAMS, l.team || '-') ? l.team : '', price: l.team && Number.isFinite(l.price) ? crore(l.price) : '' })),
    chat: said(s.chat, m => ({ text: str(m.text) || (m.meme ? 'Shared a meme' : m.receipt ? 'Showed a receipt' : '') })),
    claims: said(s.claims, c => ({ who: str(c.name, 40) || name(c.by), text: str(claimText(c)) })),
    memes: said(s.memes, m => { const media = safe(m.media); return { text: str(m.text), what: media ? (KINDS[media.kind]?.[0] ?? 'Picture') : 'A meme that can no longer be shown', link: media && media.kind !== 'pic' ? original(media) : '', pic: media?.kind === 'pic' ? media.id : '' }; }),
    table: attempt(() => addaTable(s).filter(r => r.lots).map(r => ({ id: r.id, place: r.place, name: name(r.id), points: r.points })), []),
  };
}
export const savedParties = () => shelf('adda', party);

/* ---------- clubs ---------- */
const CARD = { player: 'Shared a player', xi: 'Shared a playing eleven', field: 'Shared a field setting', toss: 'Flipped a coin' };
const call = (part, v) => (part === 'score' ? String(v) : part === 'xi' ? `${SHORT[v?.team] ?? 'An'} eleven` : SHORT[v] ?? '');
/** data: the teams file, for player rooms and auctions. Without it the rest still shows. players: pool(data). */
export function club(code, entries, { data = null, players, now = Date.now() } = {}) {
  if (!Array.isArray(entries)) return null;
  if (!entries.length) return undefined;
  const good = entries.filter(sound); if (!good.length) return null;
  const c = fold(new Notebook(code, good).all, players), name = id => str(c.members[id]?.name, 40) || 'Someone';
  const title = id => (id === 'pavilion' ? 'The pavilion' : attempt(() => roomFor(data ?? { teams: {} }, id)?.title, '') || str(id, 40).replace(/^p-/, ''));
  const hidden = attempt(() => list(JSON.parse(localStorage.getItem('hidden'))), []);   // people this browser chose not to hear from
  const words = m => [str(m.text), m.card && (m.card.kind === 'sticker' ? `Sticker: ${str(m.card.text, 20) || str(m.card.name, 20)}` : `${CARD[m.card.kind] ?? 'Shared a card'}${m.card.player ? `: ${str(m.card.player, 40)}` : ''}`),
    m.poll && `${str(m.poll.question)} ${m.poll.options.map((o, i) => `${str(o, 40)}: ${Object.values(m.poll.votes).filter(v => v === i).length}`).join(', ')}`].filter(Boolean).join(' ');
  const calls = attempt(() => matches(c), []);
  return {
    code, name: str(c.name, 40) || code, at: Math.max(...good.map(e => time(e.at))), lost: entries.length - good.length,
    people: c.order.map(id => ({ id, name: name(id), team: SHORT[c.members[id].team] ?? '', left: c.members[id].left })),
    rooms: Object.entries(c.rooms).map(([id, l]) => [id, l.filter(m => !hidden.includes(m.by))]).filter(([, l]) => l.length).map(([id, l]) => ({ id, title: title(id), chat: l.map(m => ({ id: m.id, who: name(m.by), at: time(m.at), text: words(m) })) })),
    results: Object.values(c.results).map(r => attempt(() => ({ id: r.card.id, at: time(r.at), text: str(verdictLine(r.card)), agreed: r.agreed }), null)).filter(Boolean).sort((a, b) => b.at - a.at),
    leagues: Object.values(c.leagues).map(l => attempt(() => { const s = season(l, byFixture(c)); return { id: l.id, name: s.name, champion: s.champion ? name(s.champion) : '', rows: s.table.map(r => ({ id: r.id, name: name(r.id), played: r.played, won: r.won, points: r.points })) }; }, null)).filter(Boolean),
    tips: attempt(() => table(c, calls).filter(r => r.calls).map(r => ({ id: r.id, place: r.place, name: r.name, points: r.points })), []),
    // A call on a match that has not started stays sealed, as it does in an open club.
    calls: calls.map(m => ({ id: m.id, title: m.teams.map(t => SHORT[t]).join(' v '), at: time(m.starts), by: c.order.map(id => ({ id, name: name(id), text: Object.entries(PARTS).map(([part, { name: label }]) => {
      const v = isOpen(m, part, now) ? undefined : callOf(c, m, id, part); return v === undefined ? '' : `${label}: ${call(part, v)} ${m.result ? face(part, points(part, v, m.result)) : ''}`.trim(); }).filter(Boolean).join(', ') })).filter(x => x.text) })).filter(m => m.by.length).reverse(),
    auctions: Object.values(c.auctions).map(a => ({ id: a.id, at: time(a.at), sides: Object.entries(a.sides).map(([id, s]) => ({ id, name: str(s.name, 40), bought: a.sold.filter(x => x.to === id).map(x => ({ id: x.player, text: `${str(players?.get(x.player)?.p.name, 40) || str(x.player, 40)}, ${crore(x.price)}` })) })) })).filter(a => a.sides.length),
  };
}
export const savedClubs = more => shelf('club', (code, l) => club(code, l, more));
