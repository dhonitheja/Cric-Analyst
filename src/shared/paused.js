/* Playing and talking with friends is paused. This one switch turns off every way to reach another browser: parties, clubs and
   friends' matches. The code behind them stays, and so does everything people saved. Set it to false to open them again, and change
   tests/test_containment.py with it: those tests hold it shut, and a failed test stops a deploy. The security policy in vercel.json and netlify.toml allows none of the servers this needs: add them first. */
export const PAUSED = true;
