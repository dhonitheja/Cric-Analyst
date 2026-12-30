/* Invitation links and the lengths of names. It only reads and writes text, so pages may use it while playing with friends is paused.
   An invitation stands after the #, a part of the address that browsers do not send to web servers. */
export const NAME = 24, CLUB_NAME = 40;             // letters. The server cuts a longer player name
/** A name without line breaks, invisible signs or signs that turn the text around: the same rule as private.name in the database. */
export const plain = (v, max = NAME) => (typeof v === 'string' ? v : '').replace(/[\u0001-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u180b-\u180e\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\u2800\u3164\ufeff\uffa0\u{e0000}-\u{e0fff}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, max).trim();
export const invitationLink = (page, invite) => `${page.split('#')[0]}#invite=${invite}`;
export const invitationIn = hash => /^#invite=([0-9a-f]{32})$/.exec(hash)?.[1] ?? null;
/** The invitation in what a friend sent: a link, or a whole message around it. */
export const invitationFrom = text => invitationIn(text.match(/#invite=[0-9a-z]*/)?.[0] ?? '');
export const CUT = 'This link is not whole: its end is missing. Ask your friend to send it again, and open it from their message.';
/** An address that was meant as an invitation and is none. */
export const cutOff = hash => /^#invite=/.test(hash) && !invitationIn(hash);
