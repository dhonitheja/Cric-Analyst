// One action from one signed-in guest. The platform and the wrapper both check who is calling; act.js decides whether it may happen.
import { withSupabase } from 'npm:@supabase/server@1';
import { act } from './act.js';

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    try {
      const text = await req.text(); if (text.length > 8000) return Response.json({ how: 'no', why: 'That is too long.' });
      const { room, tab, request, body } = JSON.parse(text);
      return Response.json(await act(ctx.supabaseAdmin, { person: ctx.userClaims!.id, room, tab, request, body, address: req.headers.get('cf-connecting-ip') ?? '' }));
    } catch (e) { console.error(e instanceof Error ? e.message : 'failed'); return Response.json({ why: 'failed' }, { status: 500 }); }
  }),
};
