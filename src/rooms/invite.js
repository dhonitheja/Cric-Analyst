/* Invitation links and the lengths of names. It only reads and writes text, so pages may use it while playing with friends is paused.
   An invitation stands after the #, a part of the address that browsers do not send to web servers. */
export const NAME = 24, CLUB_NAME = 40;             // letters. The server cuts a longer player name
export const invitationLink = (page, invite) => `${page.split('#')[0]}#invite=${invite}`;
export const invitationIn = hash => /^#invite=([0-9a-f]{32})$/.exec(hash)?.[1] ?? null;
