/* Playing and talking with friends is paused. This one switch turns off every way to reach another browser: parties, clubs and
   friends' matches. The code behind them stays, and so does everything people saved. Set it to false to open them again, and change
   tests/test_containment.py with it: those tests hold it shut, and a failed test stops a deploy. The security policy in vercel.json and netlify.toml allows none of the servers this needs: add them first. */
export const PAUSED = true;

/* The new rooms, kept by a server: clubs and Auction Adda (src/rooms). { url, key, sitekey, region } of the project to use (region: where its database is, so the server function runs beside it), or null: then no page asks any server
   and the code for it is not even in the built site. dev/friends.mjs fills it in for a server on this computer. Nothing in an address can.
   Friends' matches stay with PAUSED: they still need the old way of connecting. */
export const ROOMS = null;
