import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import test from 'node:test';
import { onVercel } from '../api/_vercel.mjs';

const NETLIFY = 'Netlify-CDN-Cache-Control';
const VERCEL = 'Vercel-CDN-Cache-Control';
const request = () => new Request('https://site.test/api/season?team=srh', {
  headers: { 'Accept-Language': 'te' }
});

test('passes the original Request, including the query and headers, exactly once', async () => {
  const input = request();
  const calls = [];
  const GET = onVercel(async req => {
    calls.push(req);
    return Response.json({ ok: true });
  });
  await GET(input);
  assert.equal(calls.length, 1);
  assert.equal(calls[0], input);
});

test('translates cache policy without mutating the source or buffering the body', async () => {
  const source = new Response('score', {
    status: 201, statusText: 'Created',
    headers: { [NETLIFY]: 'durable, public, s-maxage=120, stale-while-revalidate=120',
               'Cache-Control': 'max-age=0', 'X-Feed': 'test' }
  });
  const before = [...source.headers];
  const result = await onVercel(() => source)(request());
  assert.deepEqual([...source.headers], before);
  assert.equal(result.headers.get(VERCEL), 'public, s-maxage=120, stale-while-revalidate=120');
  assert.equal(result.headers.has(NETLIFY), false);
  assert.equal(result.headers.get('Cache-Control'), 'max-age=0');
  assert.equal(result.headers.get('X-Feed'), 'test');
  assert.equal(result.status, 201);
  assert.equal(result.statusText, 'Created');
  assert.equal(result.body, source.body);
  assert.equal(await result.text(), 'score');
});

test('handles a fetch Response with read-only headers from a loopback server', async t => {
  const server = createServer((_, res) => {
    res.setHeader(NETLIFY, 'public, durable, s-maxage=300');
    res.end('season');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const url = `http://127.0.0.1:${server.address().port}/`;
  const result = await onVercel(() => fetch(url))(request());
  assert.equal(result.headers.get(VERCEL), 'public, s-maxage=300');
  assert.equal(result.headers.has(NETLIFY), false);
  assert.equal(await result.text(), 'season');
});

test('strips only standalone durable directives regardless of case, position or spacing', async () => {
  for (const header of [
    'DURABLE,public,s-maxage=60',
    'public,  DuRaBlE  ,s-maxage=60',
    'public, s-maxage=60, durable',
    'durable, public, durable, s-maxage=60, durable'
  ]) {
    const out = await onVercel(() => new Response(null, { headers: { [NETLIFY]: header } }))(request());
    assert.equal(out.headers.get(VERCEL), 'public, s-maxage=60', header);
  }
  const out = await onVercel(() => new Response(null, {
    headers: { [NETLIFY]: 'durable, x-durable, s-maxage=60' }
  }))(request());
  assert.equal(out.headers.get(VERCEL), 'x-durable, s-maxage=60');
});

test('keeps no-store for disabled feeds and defaults to no-store for empty policies', async () => {
  for (const header of ['no-store', 'durable, no-store', 'durable', '']) {
    const out = await onVercel(() => new Response(null, {
      status: 204, headers: { [NETLIFY]: header }
    }))(request());
    assert.equal(out.status, 204);
    assert.equal(out.body, null);
    assert.equal(out.headers.has(NETLIFY), false);
    assert.equal(out.headers.get(VERCEL), 'no-store');
  }
});

test('respects an explicit Vercel no-store policy', async () => {
  const out = await onVercel(() => new Response('ok', {
    headers: { [NETLIFY]: 'public, durable, s-maxage=60', [VERCEL]: 'no-store' }
  }))(request());
  assert.equal(out.headers.has(NETLIFY), false);
  assert.equal(out.headers.get(VERCEL), 'no-store');
});

test('passes responses with no host-specific policy through unchanged', async () => {
  const source = Response.json({ connected: false }, { headers: { 'Cache-Control': 'no-store' } });
  assert.equal(await onVercel(() => source)(request()), source);
});

test('does not cache failed upstream replies and preserves their status and body', async () => {
  for (const status of [429, 502]) {
    const out = await onVercel(() => new Response('unavailable', {
      status, headers: { [NETLIFY]: 'public, s-maxage=60', 'Cache-Control': 'public, max-age=60',
                         'CDN-Cache-Control': 'public, s-maxage=60', 'Retry-After': '15' }
    }))(request());
    assert.equal(out.status, status);
    assert.equal(out.headers.get('Retry-After'), '15');
    assert.equal(out.headers.has(NETLIFY), false);
    assert.equal(out.headers.has('CDN-Cache-Control'), false);
    assert.equal(out.headers.get(VERCEL), 'no-store');
    assert.equal(out.headers.get('Cache-Control'), 'no-store');
    assert.equal(await out.text(), 'unavailable');
  }
});

test('treats unfamiliar quoted policies conservatively', async () => {
  const out = await onVercel(() => new Response('ok', {
    headers: { [NETLIFY]: 'private="field-a,field-b", durable' }
  }))(request());
  assert.equal(out.headers.get(VERCEL), 'no-store');
});

test('does not require a Netlify header to stop caching an error', async () => {
  const out = await onVercel(() => new Response('unavailable', { status: 503 }))(request());
  assert.equal(out.headers.get(VERCEL), 'no-store');
  assert.equal(out.headers.get('Cache-Control'), 'no-store');
});
