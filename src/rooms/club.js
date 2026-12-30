/* Starting and joining a club or an auction party on the new server (supabase/migrations). Nothing is sent while ROOMS in src/shared/paused.js is empty.
   db: a Supabase client. human(): resolves with a Turnstile token, asked for only when this browser has no guest account yet.
   They answer { room, seat, topic }, and the first two also { invite }, or { say } with what to tell the person. A lost connection throws: joining may be asked again.
   The name of a club or a party is not kept here. It is the first thing written on its list, by the server function "act". */
import { ROOMS } from '../shared/paused.js';
import { guest } from './guest.js';
import { invitationIn } from './invite.js';

const SAY = {
  slow: 'Too many tries. Wait a little, then try again.', busy: 'There is no space for anything new right now. Try again tomorrow.', full: 'Every seat is taken: a club has ten and an auction party twenty.',
  gone: 'This invitation has expired or was cancelled. Ask your friend for a new link.', removed: 'You were removed from it, and this browser cannot come back in.', bad: 'That did not work. Load the page again and try once more.',
};
async function ask(db, human, call, args, paused) {
  if (paused) throw new Error('paused');            // before anything is sent, also if a page forgets to ask
  await guest(db, human);
  const { data, error } = await db.rpc(call, args); if (error) throw error;
  return data.why ? { say: SAY[data.why] ?? SAY.bad } : data;
}
export const createClub = (db, human, { name }, paused = !ROOMS) => ask(db, human, 'create_room', { what_kind: 'club', my_name: name }, paused);
export const createParty = (db, human, { name }, paused = !ROOMS) => ask(db, human, 'create_room', { what_kind: 'party', my_name: name }, paused);
/** link: the whole invitation, as a friend sent it. */
export async function joinClub(db, human, { link, name }, paused = !ROOMS) {
  const invitation = invitationIn(link.trim().replace(/^[^#]*/, ''));
  return invitation ? ask(db, human, 'join_room', { invitation, my_name: name }, paused) : { say: 'That is not an invitation. Paste the whole link, including the part after the # sign.' };
}
