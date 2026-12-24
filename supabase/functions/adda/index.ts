// The authority for Auction Adda. One person sends one action; this replays the party, decides, and writes what happened. Nobody else can write.
// Predictions wait in adda_secrets, which no browser can read, and are published together when the player's predictions lock.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { authority, fold, newSecret } from '../../../src/adda/engine.js';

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
    if (!/^[A-Z]{6}$/.test(room) || !UUID.test(nonce) || !action || typeof action !== 'object') return say({ why: 'bad' }, 400);
    const { data: r } = await admin.from('adda_rooms').select('code, host').eq('code', room).maybeSingle();
    const { data: member } = await admin.from('adda_members').select('who').eq('room', room).eq('who', user.id).maybeSingle();
    if (!r || !member) return say({ why: 'not yours' }, 403);
    for (let i = 0; i < 6; i++) {                                              // several people act at once: decide again on what got in
      const { data: hidden } = await admin.from('adda_secrets').select('body, version').eq('room', room).maybeSingle();
      const events: { seq: number, by: string, at: number, b: Record<string, unknown> }[] = [];
      for (;;) {
        const { data: page, error } = await admin.from('adda_events').select('seq, by, at, b').eq('room', room).order('seq').range(events.length, events.length + 999);
        if (error) throw error; events.push(...page); if (page.length < 1000) break;
      }
      const state = fold(events), secret = hidden?.body ?? newSecret();
      if (!state.host && user.id !== r.host) return say({ no: 'The host has not opened the hall yet.' });
      const done = authority(state, secret, { by: user.id, at: Date.now(), b: action });
      if (done.no) return say({ no: done.no });
      const { data: how, error } = await admin.rpc('adda_add', { room_code: room, next_seq: events.length + 1, action: nonce, what: done.events, hidden: secret, was: hidden?.version ?? 0 });
      if (error) throw error;
      if (how !== 'late') return say({ no: '' });
    }
    return say({ why: 'busy' }, 503);
  } catch (e) { console.error(e instanceof Error ? e.message : 'failed'); return say({ why: 'failed' }, 500); }
});
