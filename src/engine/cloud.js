/* A match through Supabase, used only when the site is built with VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY. The same shape as connect() in
   link.js, but the server scores every ball and keeps the match. The anon key is meant to be public; the database rules protect the data. */
import { PAUSED } from '../shared/paused.js';

const URL_ = import.meta.env?.VITE_SUPABASE_URL, KEY = import.meta.env?.VITE_SUPABASE_ANON_KEY;
export const cloudOn = Boolean(URL_ && KEY);
const WHY = { none: 'No match found. Check the code with your friend.', full: 'That match is full.', taken: 'That code is in use. Start a new match.', slow: 'Too many tries. Wait a few minutes.' };
let client;
const open = () => (PAUSED ? Promise.reject(new Error('paused')) : client ??= import('@supabase/supabase-js').then(async ({ createClient }) => {
  const db = createClient(URL_, KEY), { data } = await db.auth.getSession();
  if (!data.session) { const { error } = await db.auth.signInAnonymously(); if (error) throw error; }
  return db;
}).catch(e => { client = null; throw e; }));

export function connectCloud(match, on, save, { start = open } = {}) {
  const wait = []; let db, channel, stopped = false, began = false, last = 0, busy = false, reading = Promise.resolve(), nudge;
  const later = new Map();
  const fail = text => { if (!stopped) { close(); on.fail(text); } };
  const close = () => { stopped = true; clearInterval(nudge); if (channel) db.removeChannel(channel); };
  const drain = () => { while (later.has(last + 1)) { const e = later.get(last + 1); later.delete(++last); on.say(e); } };
  /** Reads what is missing. The first time it also starts the match on this screen. */
  const catchUp = () => (reading = reading.then(async () => {
    if (stopped) return;
    const { data, error } = await db.from('room_events').select('seq, body').eq('room', match.room).gt('seq', last).order('seq').limit(1000);
    if (error || stopped) return;
    if (!began) { began = true; on.start(match.seed, data.length); }
    data.forEach(e => { if (e.seq > last) later.set(e.seq, e.body); }); drain();
    if (data.length === 1000) catchUp();
  }).catch(() => {}));
  async function push() {
    if (busy || !db || !began) return;
    busy = true;
    while (wait.length && !stopped) {
      const { nonce, m } = wait[0], { data, error } = await db.functions.invoke('referee', { body: { room: match.room, nonce, action: m } }).catch(error => ({ error }));
      const status = error?.context?.status;
      if (error && (!status || status >= 429)) { await new Promise(r => setTimeout(r, 1500)); continue; }     // sent again with the same number, so it counts once
      wait.shift(); if (data?.ok) catchUp();
    }
    busy = false;
  }
  start().then(async got => {
    if (stopped) return;
    db = got;
    const { data, error } = await (match.seat === 0 ? db.rpc('make_room', { room_code: match.room }) : db.rpc('join_room', { room_code: match.room, only_watch: match.seat === 2 }));
    if (error || !data || data.why) return fail(WHY[data?.why] ?? 'Could not open the match. Try again.');
    match.seed = data.seed; match.joined = true; save?.();
    const { data: { user } } = await db.auth.getUser();
    channel = db.channel(`match:${match.room}`, { config: { private: true, presence: { key: `${match.seat}:${user.id}` } } })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_events', filter: `room=eq.${match.room}` }, ({ new: e }) => { if (e.seq > last) later.set(e.seq, e.body); if (e.seq > last + 1) catchUp(); else if (began) drain(); })
      .on('presence', { event: 'sync' }, () => { const here = Object.keys(channel.presenceState()).map(k => +k[0]), two = here.includes(1) || match.guest; if (here.includes(1)) match.guest = '1'; on.who([match.seat || two ? 2 : 1, here.includes(0), here.includes(1)]); })
      .on('broadcast', { event: 'cheer' }, ({ payload }) => on.cheer?.(payload?.e, payload?.by))
      .subscribe(async state => { if (state === 'SUBSCRIBED') { on.ready?.(); await channel.track({}); await catchUp(); push(); } });
    nudge = setInterval(catchUp, 5000);                                        // in case a live message was lost
  }).catch(() => fail('Could not reach the match server. Check the connection and try again.'));
  return {
    send(m) {
      if (m.k === 'cheer') { channel?.send({ type: 'broadcast', event: 'cheer', payload: { e: m.e, by: match.seat } }); on.cheer?.(m.e, match.seat); return; }
      if (match.seat > 1) return;
      wait.push({ nonce: crypto.randomUUID(), m }); push();
    },
    close,
  };
}
