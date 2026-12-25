/* A live party through Supabase: the same shape as openParty() in room.js, but the server function "adda" is the authority, so predictions are
   sealed from everyone, the host included, and the party goes on while the host is away. Used only when the site is built with both values. */
import { PIC, album, genuine, hash } from './pics.js';
import { fold, step } from './engine.js';
import { keep, kept } from './room.js';
import { PAUSED } from '../shared/paused.js';

const URL_ = import.meta.env?.VITE_SUPABASE_URL, KEY = import.meta.env?.VITE_SUPABASE_ANON_KEY;
export const cloudOn = Boolean(URL_ && KEY);
let client;
const open = () => (PAUSED ? Promise.reject(new Error('paused')) : client ??= import('@supabase/supabase-js').then(async ({ createClient }) => {
  const db = createClient(URL_, KEY), { data } = await db.auth.getSession();
  if (!data.session) { const { error } = await db.auth.signInAnonymously(); if (error) throw error; }
  return db;
}).catch(e => { client = null; throw e; }));
const WHY = { none: 'No party has that code.', full: 'This hall is full.', taken: 'That code is in use. Try again.', removed: 'The host removed you from this party.', slow: 'Too many tries. Wait a few minutes.' };

export function openCloudParty(code, on, { hosting = false, start = open } = {}) {
  let db, channel, stopped = false, log = [], state = fold([]), reading = Promise.resolve(), nudge, id = '';
  const read = () => (reading = reading.then(async () => {
    for (; !stopped;) {
      const { data, error } = await db.from('adda_events').select('seq, by, at, b').eq('room', code).gt('seq', log.length).order('seq').limit(1000);
      if (error || !data) { on.status('away'); return; }
      on.status('live'); for (const e of data) if (e.seq === log.length + 1) { log.push(e); state = step(state, e); }
      if (data.length) { on.state(state); keep(code, { log, hosting, at: Date.now(), cloud: true }); }
      if (data.length < 1000) return;
    }
  }).catch(() => on.status('away')));
  const ready = start().then(async got => {
    db = got; const { data: { user } } = await db.auth.getUser(); id = user.id;
    const { data, error } = await db.rpc('adda_enter', { room_code: code, make: hosting });
    if (error || data?.why) { on.note(WHY[data?.why] ?? 'Could not open the party. Try again.'); on.status(data?.why === 'none' ? 'none' : 'off'); return false; }
    on.me?.(id); if (typeof data?.now === 'number') on.clock(data.now - Date.now());
    channel = db.channel(`adda:${code}`, { config: { private: true, presence: { key: id } } })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'adda_events', filter: `room=eq.${code}` }, read)
      .on('presence', { event: 'sync' }, () => on.online(Object.keys(channel.presenceState())))
      .on('broadcast', { event: 'cheer' }, ({ payload }) => on.cheer(payload?.e, payload?.by))
      .subscribe(async s => { if (s === 'SUBSCRIBED') { await channel.track({}); read(); } });
    await read(); nudge = setInterval(read, 5000); return true;
  }).catch(() => { on.status('off'); return false; });
  on.state(state); on.status('joining');
  return {
    async send(b) {
      if (!await ready) return 'Could not reach the party server.';
      const nonce = crypto.randomUUID();
      for (let i = 0; i < 6; i++) {                                              // the same number each time, so it counts once
        const { data, error } = await db.functions.invoke('adda', { body: { room: code, nonce, action: b } }).catch(error => ({ error }));
        if (data) { await read(); return data.no ?? ''; }
        const status = error?.context?.status; if (status && status < 429) return 'That was not accepted.';
        await new Promise(r => setTimeout(r, 700 * (i + 1)));
      }
      return 'Could not reach the party server.';
    },
    async pic(id) {
      const old = await album.get(id); if (old) return old; if (!await ready) return null;
      const { data } = await db.storage.from('adda').download(`${code}/${id}.jpg`), b = data && data.size <= PIC.bytes ? new Uint8Array(await data.arrayBuffer()) : null;
      if (!b || !await genuine(id, b)) return null; await album.put(id, b); return b;
    },
    async put(bytes) {
      if (!await ready) throw new Error('Could not reach the party server.');
      const id = await hash(bytes), { error } = await db.storage.from('adda').upload(`${code}/${id}.jpg`, new Blob([bytes], { type: 'image/jpeg' }), { contentType: 'image/jpeg' });
      if (error && !/exist|duplicate/i.test(error.message)) throw new Error('The picture could not be uploaded. Try again.'); await album.put(id, bytes); return id;
    },
    async cheer(e) { if (await ready) { channel.send({ type: 'broadcast', event: 'cheer', payload: { e, by: id } }); on.cheer(e, id); } },
    close() { stopped = true; clearInterval(nudge); if (channel) db.removeChannel(channel); }, kept,
  };
}
