/* Tries src/rooms on a test project. Never built: vite.config.js does not list it. */
import { createClient } from '@supabase/supabase-js';
import { guest, human } from '../src/rooms/guest.js';
import { invitationIn, invitationLink } from '../src/rooms/invite.js';
import { openRoom } from '../src/rooms/room.js';

const { VITE_ROOMS_URL: url, VITE_ROOMS_KEY: key, VITE_TURNSTILE_SITEKEY: sitekey } = import.meta.env, $ = id => document.getElementById(id);
const log = x => { $('log').textContent += `${new Date().toLocaleTimeString()}  ${typeof x === 'string' ? x : JSON.stringify(x)}\n`; };
if (!url || !key || !sitekey) { document.querySelectorAll('button').forEach(b => { b.disabled = true; }); log('Fill in VITE_ROOMS_URL, VITE_ROOMS_KEY and VITE_TURNSTILE_SITEKEY in .env.development.local and start again.'); }
else {
  const db = createClient(url, key); let me, room, id;
  const ask = async (name, args) => { const { data, error } = await db.rpc(name, args); if (error) throw error; log({ [name]: { ...data, invite: data.invite && 'made' } }); return data; };
  const link = invite => { if (invite) log(`Invitation, for a private window: ${invitationLink(location.href, invite)}`); };
  const go = f => async () => { try { me ??= await guest(db, () => human(sitekey, $('human'))); await f(); } catch (e) { log(`Did not work: ${e.message}`); } };
  const enter = got => { if (!got.room) return; room?.close(); id = got.room; link(got.invite); room = openRoom(db, id, { state: s => { $('state').textContent = s; }, members: () => log('somebody came or went'), entry: log }, { me, post: async () => ({ how: 'no' }) }); };
  $('make').onclick = go(async () => enter(await ask('create_room', { what_kind: $('kind').value, my_name: $('name').value })));
  $('join').onclick = go(async () => { const invitation = invitationIn(location.hash); if (!invitation) return log('No invitation in the address.'); history.replaceState(null, '', location.pathname); enter(await ask('join_room', { invitation, my_name: $('name').value })); });
  $('here').onclick = () => room?.here();
  $('invite').onclick = go(async () => link((await ask('change_invite', { to_room: id })).invite));
  $('leave').onclick = go(async () => { await ask('leave_room', { from_room: id }); room?.sync(); });
}
