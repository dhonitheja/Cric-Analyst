/* 50 people join one room at the same moment, on a real Supabase TEST project. Run by the project's owner, on their own computer:
     node --env-file=.env.race scripts/seat_race.mjs <project ref>
   .env.race (Git ignores it) holds SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY. The secret key stays on that computer and is never printed.
   Nothing is switched off for this: guest sign-in, Turnstile and all limits stay as they are. The secret key makes 51 test accounts and a one-time sign-in for
   each. Signing in is limited to 30 at once and then 6 a minute, so getting ready takes about four minutes. The accounts and rooms are deleted at the end. */
const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: open, SUPABASE_SECRET_KEY: secret } = process.env, N = 50, run = Date.now().toString(36);
if (!url || !open || !secret) throw new Error('Set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY.');
if (process.argv[2] !== new URL(url).hostname.split('.')[0]) throw new Error('Name the test project: its ref must be the first part of SUPABASE_URL.');
const nap = ms => new Promise(r => setTimeout(r, ms));
async function ask(method, path, body, key = secret, token) {
  for (let i = 0; ; i++) {
    const r = await fetch(url + path, { method, headers: { apikey: key, 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) }), text = await r.text();
    if (r.ok) return text ? JSON.parse(text) : null;
    if (r.status !== 429 || i > 40) throw new Error(`${method} ${path.split('?')[0]}: ${r.status} ${text.slice(0, 200)}`);
    await nap((Number(r.headers.get('retry-after')) || 10) * 1000);          // the limit is respected, not raised
  }
}
const rpc = (token, name, body) => ask('POST', `/rest/v1/rpc/${name}`, body, open, token), people = [], rooms = [];
let failed = false;
try {
  for (let i = 0; i <= N; i++) {
    const email = `race-${run}-${i}@example.com`, { id } = await ask('POST', '/auth/v1/admin/users', { email, email_confirm: true }); people.push({ id });
    const link = await ask('POST', '/auth/v1/admin/generate_link', { type: 'magiclink', email });
    people[i].token = (await ask('POST', '/auth/v1/verify', { type: 'magiclink', token_hash: link.hashed_token ?? link.properties?.hashed_token }, open)).access_token;
  }
  const [host, ...guests] = people;
  for (const [kind, free] of [['match', 1], ['party', 19]]) {
    const { room, invite } = await rpc(host.token, 'create_room', { what_kind: kind }); rooms.push(room);
    const from = performance.now(), got = await Promise.all(guests.map(g => rpc(g.token, 'join_room', { invitation: invite }))), ms = Math.round(performance.now() - from);
    const seats = (await ask('GET', `/rest/v1/members?room=eq.${room}&seat=not.is.null&select=seat`, null, open, host.token)).map(x => x.seat).sort((a, b) => a - b);
    const right = got.filter(x => x.seat > 0).length === free && got.filter(x => x.why === 'full').length === N - free && seats.join() === Array.from({ length: free + 1 }, (_, i) => i).join();
    failed ||= !right; console.log(`${kind}: ${N} people, ${free} free: ${got.filter(x => x.seat > 0).length} got in, ${got.filter(x => x.why === 'full').length} were told it is full, seats ${seats.join(' ')}, ${ms} ms. ${right ? 'PASS' : 'FAIL'}`);
  }
} finally {
  const left = []; for (const r of rooms) await ask('DELETE', `/rest/v1/rooms?id=eq.${r}`).catch(() => left.push(`room ${r}`)); for (const p of people) await ask('DELETE', `/auth/v1/admin/users/${p.id}`).catch(() => left.push(`account ${p.id}`));
  console.log(left.length ? `Delete these by hand: ${left.join(', ')}` : `Cleaned up: ${people.length} test accounts, ${rooms.length} rooms.`);
}
process.exitCode = failed ? 1 : 0;
