// Run once a day by the project's own scheduler. Only a caller with a secret key gets in.
import { withSupabase } from 'npm:@supabase/server@1';
import { tidy } from './tidy.js';

export default {
  fetch: withSupabase({ auth: 'secret' }, async (_req, ctx) => {
    try { return Response.json(await tidy(ctx.supabaseAdmin)); } catch (e) { console.error(e instanceof Error ? e.message : 'failed'); return Response.json({ why: 'failed' }, { status: 500 }); }
  }),
};
