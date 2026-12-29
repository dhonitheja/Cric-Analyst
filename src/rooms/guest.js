/* Signing in as a guest, and invitation links. Not used by any page yet: playing with friends is paused. */

/** This browser's guest account. A new one is made only once, also when two tabs open together. human(): resolves with a Turnstile token. */
export async function guest(db, human) {
  const once = globalThis.navigator?.locks ? f => navigator.locks.request('guest', f) : f => f();
  return once(async () => {
    // An error here means "could not ask", not "nobody". A new account now would replace the old one, and its place in every room would be lost.
    // If the old sign-in has really ended, the client forgets it, and the next try makes a new account.
    const { data: { session }, error: unsure } = await db.auth.getSession(); if (unsure) throw unsure; if (session) return session.user.id;
    const { data, error } = await db.auth.signInAnonymously({ options: { captchaToken: await human() } });
    if (error) throw error; return data.user.id;
  });
}

/** Cloudflare's check that a person is there, drawn into an element. The token works once and for five minutes; Supabase checks it. */
export async function human(sitekey, box) {
  if (!globalThis.turnstile) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('turnstile')); }; document.head.append(s); });
  let id;
  try { return await new Promise((ok, no) => { id = turnstile.render(box, { sitekey, callback: ok, 'error-callback': code => { no(new Error(`turnstile ${code}`)); return true; } }); }); }
  finally { if (id !== undefined) turnstile.remove(id); }
}

/* An invitation stands after the #, a part of the address that browsers do not send to web servers. */
export const invitationLink = (page, invite) => `${page.split('#')[0]}#invite=${invite}`;
export const invitationIn = hash => /^#invite=([0-9a-f]{32})$/.exec(hash)?.[1] ?? null;
