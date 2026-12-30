/* The mock auction: play money only. Prices are in lakh, whole numbers. Every browser folds the same entries, so all see the same sale.
   The auctioneer's browser brings out the lots and drops the hammer. No page code, so tests run it in Node. */
import { roleOf } from '../analyst/helpers.js';

export const COLOURS = ['#c53524', '#1f5fae', '#0f7a4f', '#7a3fa0', '#d98200', '#0f8a94', '#b0306f', '#37474f', '#8a5a2b', '#2f3e9e'];
const SPARE = { bat: 28, bowl: 14 };          // how far below average, per 100 balls, a player is before a squad would not miss them
const PURSE = 10000, mid = r => (r[0] + 2 * r[1] + 2 * r[2]) / 5;
export const crore = n => (n < 100 ? `\u20b9${n} lakh` : `\u20b9${+(n / 100).toFixed(2)} crore`);
export const step = n => (n < 200 ? 20 : n < 1000 ? 50 : 100);
/** Every player with a rating, and a base price from the model: the better the rating, the higher it starts. */
export function pool(data) {
  const all = Object.entries(data.teams).flatMap(([team, t]) => Object.entries(t.players).filter(([, p]) => p.rated).map(([id, p]) => ({ id, team, p, role: roleOf(p).split(',')[0], worth: Math.max(mid(p.bat) + SPARE.bat, 0) * (p.slot <= 7 ? 1 : .2) + (p.bowls ? Math.max(mid(p.bowl) + SPARE.bowl, 0) * 1.2 : 0) })));
  const sorted = [...all].sort((a, b) => b.worth - a.worth), base = i => { const q = i / sorted.length; return q < .08 ? 200 : q < .2 ? 150 : q < .35 ? 100 : q < .55 ? 50 : 20; };
  return new Map(sorted.map((x, i) => [x.id, { ...x, base: base(i) }]));
}
const clampTo = (v, list, or) => (list.includes(v) ? v : or);
export const CHOICES = { size: [8, 11, 15], secs: [8, 12, 20], purse: [5000, 10000, 12000] };
export const open = (id, by, cfg = {}) => ({ id, by, phase: 'open', cfg: { purse: clampTo(cfg.purse, CHOICES.purse, PURSE), size: clampTo(cfg.size, CHOICES.size, 11), secs: clampTo(cfg.secs, CHOICES.secs, 12), overseas: clampTo(cfg.size, CHOICES.size, 11) > 11 ? 6 : 4 }, sides: {}, lot: null, sold: [], unsold: [], n: 0 });

const spent = (a, who) => a.sold.filter(s => s.to === who).reduce((n, s) => n + s.price, 0);
export const purseOf = (a, who) => a.cfg.purse - spent(a, who);
export const squadOf = (a, who) => a.sold.filter(s => s.to === who).map(s => s.player);
/** Why this side cannot bid that much, or '' if it can. It must keep a base price back for each place it still has to fill. */
export function cannot(a, who, amount, players) {
  const p = players.get(a.lot?.player);
  if (a.phase !== 'live' || !a.lot || a.lot.gone || !a.sides[who] || !p) return 'No player is up for sale';
  if (a.lot.bid?.by === who) return 'You have the top bid';
  if (!Number.isInteger(amount) || amount < (a.lot.bid ? a.lot.bid.amount + step(a.lot.bid.amount) : p.base)) return 'That bid is too low';
  return over(a, who, amount, players);
}
/** Why this side cannot pay that much for the player on the stage, whatever others have bid. */
function over(a, who, amount, players) {
  const squad = squadOf(a, who), p = players.get(a.lot.player);
  if (squad.length >= a.cfg.size) return 'Your squad is full';
  if (p.p.overseas && squad.filter(x => players.get(x).p.overseas).length >= a.cfg.overseas) return 'No overseas places left';
  return purseOf(a, who) - amount < (a.cfg.size - squad.length - 1) * 20 ? 'Your purse has to cover the places left' : '';
}
/** One entry from the club's notebook. by: its author. sure: it comes from the server's list, where it was checked before it was written. Then prices are
    not checked again: this page may have a newer list of players than the server had. */
export function reduce(a, by, b, players, sure = false) {
  const boss = by === a.by, who = typeof b.as === 'string' && boss && b.as.startsWith('cpu') ? b.as : by;
  switch (b.k) {
    case 'enter': {
      const name = String(b.name ?? '').trim().slice(0, 24);
      if (a.phase !== 'open' || !name) return a;
      const list = Object.keys(a.sides).length < 10 ? 'sides' : 'bench';          // bench: too many. The auctioneer may have seen them in another order, see open-sale
      return { ...a, [list]: { ...a[list], [who]: { name, colour: COLOURS.includes(b.colour) ? b.colour : COLOURS[0], jersey: ['plain', 'hoops', 'sash'].includes(b.jersey) ? b.jersey : 'plain', computer: who !== by } } };
    }
    case 'open-sale': {
      if (!boss || a.phase !== 'open') return a;
      // It names who takes part. Somebody who entered while offline can still arrive later, and must not push out a side that has bought players.
      const all = { ...a.bench, ...a.sides }, sides = Array.isArray(b.sides) ? Object.fromEntries(b.sides.slice(0, 10).filter(w => typeof w === 'string' && Object.hasOwn(all, w)).map(w => [w, all[w]])) : a.sides;
      return Object.keys(sides).length >= 2 ? { ...a, sides, phase: 'live' } : a;
    }
    case 'lot': return boss && a.phase === 'live' && (!a.lot || a.lot.gone) && (sure || players.has(b.player)) && !a.sold.some(s => s.player === b.player) ? { ...a, n: a.n + 1, lot: { n: a.n + 1, player: b.player, bid: null, bids: [], tried: [], gone: false } } : a;
    // tried: every bid for this player, the refused ones too. It is filled in place, because a refused bid changes nothing that is shown.
    case 'bid': if (sure) return { ...a, lot: { ...a.lot, bid: { by: who, amount: b.amount }, bids: [...a.lot.bids, { by: who, amount: b.amount }] } }; if (b.lot === a.lot?.n && !a.lot.gone && a.sides[who]) a.lot.tried.push({ by: who, amount: b.amount }); return b.lot === a.lot?.n && !cannot(a, who, b.amount, players) ? { ...a, lot: { ...a.lot, bid: { by: who, amount: b.amount }, bids: [...a.lot.bids, { by: who, amount: b.amount }] } } : a;
    case 'gone': {
      if (!boss || b.lot !== a.lot?.n || a.lot.gone) return a;
      // The hammer names the bid it fell on. Another one, made earlier by somebody who was offline, can still arrive and must not change the sale.
      // Sales from before this was written down go to the top bid. A named bid that is not here yet is on its way: until then nobody has the player.
      const named = b.to !== undefined, real = named && sure ? !!b.to : named && b.amount >= players.get(a.lot.player).base && a.lot.tried.some(x => x.by === b.to && x.amount === b.amount) && !over(a, b.to, b.amount, players);
      const top = !named ? a.lot.bid : real ? { by: b.to, amount: b.amount } : null, lot = { ...a.lot, bid: top, gone: true };
      return top ? { ...a, lot, sold: [...a.sold, { player: lot.player, to: top.by, price: top.amount, bids: named && Number.isInteger(b.bids) && b.bids > 0 ? b.bids : Math.max(1, lot.bids.length) }] } : { ...a, lot, unsold: [...a.unsold, lot.player] };
    }
    case 'chair': return sure && a.phase !== 'done' ? { ...a, by } : a;       // somebody else runs the sale from here. The server decides who may
    case 'close-sale': return boss && a.phase === 'live' && (!a.lot || a.lot.gone) ? { ...a, phase: 'done' } : a;
    default: return a;
  }
}
/** What the auctioneer writes to start, and when the hammer falls on the bid that was on the screen (L). Both are worked out from everything
    that has been read by then. Null if a newer bid has come in: then the count starts again. */
export const start = a => (a?.phase === 'open' ? { auction: a.id, k: 'open-sale', sides: Object.keys(a.sides) } : null);
export const hammer = (a, L) => (a?.lot?.n === L.n && !a.lot.gone && a.lot.bids.length === L.bids.length ? { auction: a.id, k: 'gone', lot: L.n, to: a.lot.bid?.by ?? '', amount: a.lot.bid?.amount ?? 0, bids: L.bids.length } : null);
export const full = a => Object.keys(a.sides).every(w => squadOf(a, w).length >= a.cfg.size);

/* ---------- how strong is it? ---------- */
/** The best legal eleven from a squad on the model's own ratings, and what it is worth in runs a match against an average side. */
export function strength(data, players, ids) {
  const P = ids.map(id => players.get(id)).filter(Boolean), share = data.plan.share, ph = o => (o < 6 ? 0 : o < 15 ? 1 : 2);
  const bowlers = xi => xi.filter(x => x.p.bowls).sort((a, b) => mid(b.p.bowl) - mid(a.p.bowl)).slice(0, 5);
  const value = xi => {
    const order = [...xi].sort((a, b) => a.p.slot - b.p.slot), bat = share.reduce((n, row, o) => n + 6 * order.reduce((m, x, i) => m + (row[i] ?? 0) * x.p.bat[ph(o)], 0) / 100, 0);
    return { bat, bowl: bowlers(xi).reduce((n, x) => n + 24 * mid(x.p.bowl) / 100, 0) };
  };
  const gaps = xi => [[11 - xi.length, `${11 - xi.length} short of an eleven`], [xi.filter(x => x.p.overseas).length - 4, 'too many overseas players'], [xi.some(x => x.p.keeper) ? 0 : 1, 'no wicketkeeper'], [5 - xi.filter(x => x.p.bowls).length, 'fewer than five bowlers']].filter(g => g[0] > 0);
  const faults = xi => gaps(xi).map(g => g[1]), mark = xi => { const v = value(xi); return v.bat + v.bowl - gaps(xi).reduce((n, g) => n + g[0], 0) * 100; };
  let xi = [...P].sort((a, b) => b.worth - a.worth).slice(0, 11), best = mark(xi);
  for (let better = true; better;) {
    better = false;
    for (const out of xi) for (const x of P) {
      if (xi.includes(x) || !xi.includes(out)) continue;
      const next = xi.map(y => (y === out ? x : y)), m = mark(next);
      if (m > best + 1e-9) { xi = next; best = m; better = true; }
    }
  }
  const v = value(xi);
  return { xi: xi.map(x => x.id), bat: +v.bat.toFixed(1), bowl: +v.bowl.toFixed(1), total: +(v.bat + v.bowl).toFixed(1), faults: faults(xi) };
}
/** A computer side's top price: near what the model thinks, less when its squad is nearly full of that kind of player. */
export function limitOf(a, who, players, roll) {
  const p = players.get(a.lot.player), squad = squadOf(a, who).map(id => players.get(id)), same = squad.filter(x => x.p.bowls === p.p.bowls).length;
  return Math.round(p.base * (1 + p.worth / 9) * (.6 + roll() * .8) * (same > a.cfg.size * .6 ? .4 : 1) * a.cfg.purse / PURSE / 10) * 10;
}
export const MEGAPHONE = {
  huge: ['\u20b915 crore? His agent is celebrating.', 'Financial decisions have left the chat.', 'The accountant has asked to sit down.'],
  opener: ['Congratulations, you have purchased another opener.', 'Six openers. Who is batting at seven, the bus driver?'],
  cheap: ['A bargain. Do not say it out loud.', 'Base price. Even the parking costs more.'],
  unsold: ['Unsold. The phone will ring in April.', 'No bids. The paddle has cobwebs.'], war: ['This is no longer about cricket.', 'Two captains, one ego, no budget.'], sold: ['Sold. No refunds, no exchange.', 'Hammer down. Regret starts in five minutes.'],
};
export function banter(a, players, roll = Math.random) {
  const s = a.sold.at(-1), pick = l => l[Math.floor(roll() * l.length)];
  if (!s || s.player !== a.lot?.player) return pick(MEGAPHONE.unsold);
  const openers = squadOf(a, s.to).filter(id => players.get(id).p.slot <= 2).length;
  return pick(MEGAPHONE[s.price >= 1200 ? 'huge' : openers > 2 && players.get(s.player).p.slot <= 2 ? 'opener' : s.bids > 7 ? 'war' : s.bids === 1 ? 'cheap' : 'sold']);
}
