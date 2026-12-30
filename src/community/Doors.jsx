/* Create Club and Join Club, ready for the new server and shut. onSend: what to do with a filled form, as the club client in src/rooms expects it. Nobody passes one yet,
   and while playing with friends is paused it would not be used either. */
import { PAUSED } from '../shared/paused.js';
import { CLUB_NAME, NAME, invitationIn } from '../rooms/invite.js';

const FACTS = {
  create: ['Up to ten people in one club.', 'You get one private link to send to your friends. It works for seven days, and you can make a new one that cancels the old one.', 'No email and no password: this browser is your ticket.', 'A club is kept for twelve months after anybody last used it.'],
  join: ['Open the link your friend sent, choose a name, and you are in.', 'No email and no password: this browser is your ticket.', 'A link can be used until the club has ten people, for seven days.', 'Old six-letter club codes stay with the old clubs. They will not open new ones.'],
};
export function Door({ kind, me, hash = '', onSend }) {
  const shut = PAUSED || !onSend, create = kind === 'create', title = create ? 'Create Club' : 'Join Club', link = invitationIn(`#${hash}`) ? location.href : '';
  const send = e => { e.preventDefault(); if (!shut) onSend(Object.fromEntries(new FormData(e.currentTarget))); };
  return (
    <div className="clubdoor">
      <form className="pass" onSubmit={send} aria-describedby="door-state">
        <p id="door-state" className="pass-state"><b>Coming soon.</b> {link ? 'Your invitation is fine, but the door is shut for now. ' : ''}You can look at the form. Nothing can be sent yet.</p>
        <fieldset disabled={shut}>
          <legend className="sr-only">{title}</legend>
          {create ? <label>Club name<input name="club" required maxLength={CLUB_NAME} placeholder="Block C Cricket Board" autoComplete="off" /></label> : <label>Invitation link<input name="link" required placeholder="Paste the whole link" autoComplete="off" defaultValue={link} /></label>}
          <label>Your name<input name="name" required maxLength={NAME} placeholder="As it goes on the shirt" autoComplete="nickname" defaultValue={me.name} /></label>
          <button type="submit" className="btn red">{title}</button>
        </fieldset>
      </form>
      <section aria-labelledby="door-facts"><h2 id="door-facts">How it will work</h2><ul>{FACTS[kind].map(f => <li key={f}>{f}</li>)}</ul></section>
    </div>
  );
}
