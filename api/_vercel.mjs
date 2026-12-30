/* Runs one of the Netlify functions on Vercel, so both hosts share the code and the rules about keys. Only the name of the shared-cache header
   differs, and a failed answer is never kept. The underscore keeps this file from becoming an address of its own. */
const NETLIFY = 'Netlify-CDN-Cache-Control';
const VERCEL = 'Vercel-CDN-Cache-Control';

function vercelPolicy(value) {
  // These feeds use simple directives. Avoid splitting a quoted value on a comma.
  if (value.includes('"')) return 'no-store';
  return value.split(',')
    .map(part => part.trim())
    .filter(part => part && part.toLowerCase() !== 'durable')
    .join(', ') || 'no-store';
}

export const onVercel = handler => async request => {
  const response = await handler(request);
  const shared = response.headers.get(NETLIFY);
  const failed = response.status >= 400;
  if (!failed && shared === null) return response;

  // Fetch responses may have immutable headers. Reuse the stream without reading it.
  const headers = new Headers(response.headers);
  headers.delete(NETLIFY);
  if (failed) {
    headers.delete('CDN-Cache-Control');
    headers.set('Cache-Control', 'no-store');
    headers.set(VERCEL, 'no-store');
  } else if (!headers.has(VERCEL)) {
    headers.set(VERCEL, vercelPolicy(shared));
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
};
