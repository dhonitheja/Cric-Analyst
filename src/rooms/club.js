/* Starting and joining a club on the new server (supabase/migrations). No form can call this yet: playing with friends is paused.
   db: a Supabase client. human(): resolves with a Turnstile token, asked for only when this browser has no guest account yet.
   Both answer { room, seat, topic } and createClub also { invite }, or { say } with what to tell the person. A lost connection throws: joining may be asked again.
   The club's own name is not kept by these two functions. It is the first thing written on the club's list, once the server function for clubs exists. */
import { PAUSED } from '../shared/paused.js';
import { guest } from './guest.js';
import { invitationIn } from './invite.js';

const SAY = {
  slow: 'Too many tries. Wait a little, then try again.', busy: 'The clubhouse is full. No new clubs can be started for now.', full: 'This club already has ten people.',
  gone: 'This invitation has expired or was cancelled. Ask your friend for a new link.', removed: 'You were removed from this club.', bad: 'That did not work. Load the page again and try once more.',
};
async function ask(db, human, call, args, paused) {
  if (paused) throw new Error('paused');            // before anything is sent, also if a page forgets to ask
  await guest(db, human);
  const { data, error } = await db.rpc(call, args); if (error) throw error;
  return data.why ? { say: SAY[data.why] ?? SAY.bad } : data;
}
export const createClub = (db, human, { name }, paused = PAUSED) => ask(db, human, 'create_room', { what_kind: 'club', my_name: name }, paused);
/** link: the whole invitation, as a friend sent it. */
export async function joinClub(db, human, { link, name }, paused = PAUSED) {
  const invitation = invitationIn(link.trim().replace(/^[^#]*/, ''));
  return invitation ? ask(db, human, 'join_room', { invitation, my_name: name }, paused) : { say: 'That is not a club invitation. Paste the whole link, including the part after the # sign.' };
}
