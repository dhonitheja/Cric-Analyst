// Scores matches. A player sends one action; this replays the match, judges the action and writes the outcome. Nobody else can write.
// Supabase provides SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY to functions: never put the service key in the site.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { rule } from '../../../src/engine/referee.js';
import data from '../../../public/data.json' with { type: 'json' };

const env = (k: string) => Deno.env.get(k)!, admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };   // callers are checked by their session, not by origin
const say = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const { data: { user } } = await admin.auth.getUser((req.headers.get('Authorization') ?? '').replace('Bearer ', ''));
    if (!user) return say({ why: 'sign in' }, 401);
    const text = await req.text(); if (text.length > 4000) return say({ why: 'too long' }, 413);
    const { room, nonce, action } = JSON.parse(text);
    if (!/^[A-Z]{6}$/.test(room) || !UUID.test(nonce)) return say({ why: 'bad' }, 400);
    const { data: r } = await admin.from('rooms').select('code, seed, host, guest').eq('code', room).maybeSingle();
    const seat = r?.host === user.id ? 0 : r?.guest === user.id ? 1 : -1;
    if (!r || seat < 0) return say({ why: 'not yours' }, 403);
    for (let i = 0; i < 4; i++) {                                              // both players may act at once: judge again on what got in
      const events: { body: unknown }[] = [];
      for (;;) {
        const { data: page, error } = await admin.from('room_events').select('body').eq('room', room).order('seq').range(events.length, events.length + 999);
        if (error) throw error; events.push(...page); if (page.length < 1000) break;
      }
      const { event, card } = rule(data, { room, seed: r.seed }, events.map(e => e.body), seat, action, Date.now());
      if (!event) return say({ no: 1 });
      const { data: how, error } = await admin.rpc('add_event', { room_code: room, next_seq: events.length + 1, action: nonce, what: event });
      if (error) throw error;
      if (how === 'slow') return say({ why: 'slow' }, 429);
      if (how === 'late') continue;
      if (card && how === 'ok') await admin.from('results').upsert({ id: card.id, host: r.host, guest: r.guest, card });
      return say({ ok: 1 });
    }
    return say({ why: 'busy' }, 503);
  } catch (e) { console.error(e instanceof Error ? e.message : 'failed'); return say({ why: 'failed' }, 500); }
});
