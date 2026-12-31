/* The server's judge. A browser hands in one action. This reads the room, asks the rules of its kind whether the action may happen now, and writes it.
   Nothing else writes entries, so what is on the list was allowed at the moment it was written. The rules are the ones the pages use: src/adda/engine.js
   for a party, src/community/club.js for a club.
   db: a client with the service role. Everything here may be asked twice: an action has a number of its own and counts once. */
import { attend as inHall, authority, START as HALL, step as hallStep } from '../../../src/adda/engine.js';
import { attend as inClub, fold, judge, step as clubStep } from '../../../src/community/club.js';
import { publish, seal } from '../../../src/community/predict.js';
import { plain } from '../../../src/rooms/invite.js';
import { LOTS } from './lots.js';

const PLAYERS = new Map(Object.entries(LOTS).map(([id, [base, overseas]]) => [id, { id, base, p: { overseas: !!overseas } }]));
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, MOST = 3600, LITTLE = 700, FEW = ['me', 'club', 'hall', 'vote', 'react', 'del', 'match', 'match-off', 'enter', 'lot', 'bid', 'gone', 'chair', 'auction', 'open-sale', 'close-sale'];      // bytes of one entry. The table takes 4,000. These kinds are a few words.
// ponytail: one member can still fill a club in about five days, two million bytes a day. The captain can remove them. A share for each member would stop it
/** Without what PostgreSQL cannot keep: the sign with number zero, and half of an emoji that was cut in two. */
const sound = x => JSON.parse(JSON.stringify(x).replace(/(\\\\)|\\u(?:0000|d[89a-f][0-9a-f]{2})/g, (_, slash) => slash ?? ''));
const GONE = 'You are not in this room any more.';

/** Each kind of room: its empty state, one entry applied, and the decision: {no: why} or {list: entries, hidden: what nobody may see yet}. rpc: asks the database. */
const KINDS = {
  party: {
    start: HALL, step: (s, e) => hallStep(s, { seq: e.seq, by: e.who, at: e.at, b: e.body, host: e.body.boss === true }),
    decide(s, { by, at, b, view }) {
      if (['leave', 'kick'].includes(b.k)) return { no: 'That is not done here.' };       // seats are the database's: leave_room and remove_member
      const secret = { tips: view.hidden?.tips ?? {}, rate: {} }, hall = inHall(s, view);   // how fast somebody may act is the database's too
      const got = authority(hall, secret, { by, at, b }); if (got.no) return got;
      // Only the calls for the player on the stage are kept back. After the lock everybody has them.
      const L = hall.lot, open = L && got.events.every(e => !['open', 'cancel'].includes(e.b.k)) && !L.locked;
      return { list: got.events.map(e => e.b), hidden: { tips: open && secret.tips[L.n] ? { [L.n]: secret.tips[L.n] } : {} } };
    },
  },
  club: {
    start: fold([]), step: (c, e) => { try { return clubStep(c, { a: e.who, n: e.seq, at: e.at, b: e.body, host: e.body.boss === true }, null); } catch { return c; } },
    async decide(c, { by, at, b, view, room, rpc }) {
      const no = judge(inClub(c, view), { a: by, b, at }, PLAYERS, view.here); if (no) return { no };
      if (b.k === 'match-off') return { list: [b], hidden: { match: b.match } };      // its calls go with it
      if (!['tip', 'reveal'].includes(b.k)) return { list: [b] };
      // A call is kept apart, where only its owner can read it. The list says that there is one. When it closes, the first page that asks has all of them published.
      const calls = await rpc('calls_of', { in_room: room, in_match: b.match });
      if (b.k === 'tip') return { list: [{ k: 'called', match: b.match }], hidden: { match: b.match, body: { ...calls[by], ...seal(c, b, at).call } } };
      const { list, done } = publish(c, b.match, at, Object.fromEntries([...view.seated, ...Object.keys(calls).filter(p => !view.seated.includes(p) && !view.banned.includes(p))].filter(p => calls[p]).slice(0, 15).map(p => [p, calls[p]])));      // also of those who left and may come back. Fifteen always fit in five entries
      return { list, ...(done && { hidden: { match: b.match } }) };
    },
  },
};

const folded = new Map();                       // rooms this copy of the function has read, so that it reads only what is new. Losing it costs one longer look
export const forget = () => folded.clear();
const remember = (room, x) => { folded.delete(room); folded.set(room, x); if (folded.size > 40) folded.delete(folded.keys().next().value); return x; };

export async function act(db, { person, room, tab, request, body, address = '' }) {
  if (![person, room, tab, request].every(x => UUID.test(x)) || typeof body?.k !== 'string') return { how: 'no', why: 'That was not understood.' };
  const rpc = async (name, args) => { const { data, error } = await db.rpc(name, args); if (error) throw Object.assign(new Error(error.message), { code: error.code }); return data; };
  for (let i = 0; i < 12; i++) {
    if (i > 1) await new Promise(r => setTimeout(r, Math.random() * 15 * i));      // several at once: not all of them again at the same moment
    let was = folded.get(room), view;
    for (;;) {
      view = await rpc('act_view', { in_room: room, person, action: request, after: was?.seq ?? 0 });
      if (!view) return { how: 'no', why: GONE };
      if (view.done) return { how: 'again', seq: view.done };
      const kind = KINDS[view.kind]; if (!kind) return { how: 'no', why: 'That is not open yet.' };
      was ??= { seq: 0, state: kind.start };
      for (const e of view.events) if (e.seq === was.seq + 1) was = { seq: e.seq, state: kind.step(was.state, { ...e, who: e.who ?? e.body.was ?? '', at: Date.parse(e.at) }) };
      remember(room, was); if (was.seq >= view.last || !view.events.length) break;
    }
    const { boss: _, was: __, ...b } = sound(body); if ('name' in b) b.name = plain(b.name, 40);
    const host = view.host === person, got = await KINDS[view.kind].decide(was.state, { by: person, at: view.now, b, view, room, rpc });
    if (got.no) return { how: 'no', why: got.no };
    const list = sound(got.list).map(x => (host ? { ...x, boss: true } : x)); if (list.some(x => new TextEncoder().encode(JSON.stringify(x)).length > (FEW.includes(x.k) ? LITTLE : MOST))) return { how: 'no', why: 'That is too long.' };
    try {
      const put = await rpc('add_events', { in_room: room, person, from_tab: tab, action: request, at_seq: was.seq + 1, what: list, hidden: sound(got.hidden ?? null), as_host: host, address });
      if (put.how === 'no') return { how: 'no', why: GONE }; if (put.how === 'long') return { how: 'no', why: 'That is too long.' }; if (put.how !== 'late') return put;      // late: somebody else was first. Judge again on what is there now
    } catch (e) { if (e.code !== '40P01') throw e; }                                                  // two calls waited for each other: the database let this one go
  }
  return { how: 'slow' };
}
