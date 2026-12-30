/* The same function on Vercel, which wants it wrapped like this. The work is done in netlify/functions/auction-live.mjs. */
import run from '../netlify/functions/auction-live.mjs';
export default { fetch: request => run(request) };
