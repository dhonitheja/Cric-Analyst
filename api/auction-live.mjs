/* The same function on Vercel, which wants it wrapped like this. The work is done in netlify/functions/auction-live.mjs. */
import run from '../netlify/functions/auction-live.mjs';
import { onVercel } from './_vercel.mjs';
export default { fetch: onVercel(run) };
