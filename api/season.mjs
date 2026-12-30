/* The same function on Vercel, which wants it wrapped like this. The work is done in netlify/functions/season.mjs. */
import run from '../netlify/functions/season.mjs';
import { onVercel } from './_vercel.mjs';
export default { fetch: onVercel(run) };
