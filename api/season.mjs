/* The same function on Vercel, which wants it wrapped like this. The work is done in netlify/functions/season.mjs. */
import run from '../netlify/functions/season.mjs';
export default { fetch: request => run(request) };
