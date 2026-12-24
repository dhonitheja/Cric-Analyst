/* Which post is behind a pasted link. Only the kind and the post's own number are kept, and every address opened later is built here from
   those, so a message can never choose what gets framed. Anything else is an ordinary link: shown as a card, opened only by a click. */
const hostOf = u => u.hostname.toLowerCase().replace(/^(www|m|mobile|music)\./, '');
export const KINDS = {
  reel: ['Instagram Reel', 'Instagram'], insta: ['Instagram post', 'Instagram'], x: ['X post', 'X'], short: ['YouTube Short', 'YouTube'], video: ['YouTube video', 'YouTube'], giphy: ['GIF on GIPHY', 'GIPHY'], tenor: ['GIF on Tenor', 'Tenor'], link: ['Link', ''],
};
const ID = { reel: /^[\w-]{5,40}$/, insta: /^[\w-]{5,40}$/, x: /^\d{1,20}$/, short: /^[\w-]{11}$/, video: /^[\w-]{11}$/, giphy: /^[A-Za-z0-9]{5,40}$/, tenor: /^\d{1,20}$/ };
/** A link people may be sent to: a public https page, no user name or port tricks, no address inside somebody's own network. */
function open(raw) {
  let u; try { u = new URL(raw); } catch { return null; }
  if (u.protocol === 'http:') u.protocol = 'https:';
  if (u.protocol !== 'https:' || u.username || u.password || u.port || raw.length > 600) return null;
  return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z][a-z0-9-]*[a-z0-9]$/i.test(u.hostname) && !/\.(local|internal|localhost|lan|home|test|arpa)$/i.test(u.hostname) ? u : null;
}
/** {kind, id} for a supported post, {kind: 'link', url} for another page, or null. */
export function identify(raw) {
  const u = open(raw); if (!u) return null;
  const h = hostOf(u), p = u.pathname.split('/').filter(Boolean), yes = (kind, id, more) => (ID[kind].test(id ?? '') ? { kind, id, ...more } : null);
  let m = null;
  if (h === 'instagram.com') { const i = p.findIndex(x => ['reel', 'reels', 'p', 'tv'].includes(x)); if (i === 0 || i === 1) m = yes(p[i].startsWith('reel') ? 'reel' : 'insta', p[i + 1]); }
  else if (h === 'x.com' || h === 'twitter.com') { const i = p.indexOf('status'); if (i > 0) m = yes('x', p[i + 1]); }
  else if (h === 'youtu.be') m = yes('video', p[0]);
  else if (h === 'youtube.com' || h === 'youtube-nocookie.com') m = p[0] === 'shorts' ? yes('short', p[1]) : p[0] === 'watch' ? yes('video', u.searchParams.get('v')) : ['live', 'embed'].includes(p[0]) ? yes('video', p[1]) : null;
  else if (h === 'giphy.com' && ['gifs', 'embed', 'clips'].includes(p[0])) m = yes('giphy', p.at(-1).split('-').at(-1));
  else if (/^(media\d*|i)\.giphy\.com$/.test(h)) m = yes('giphy', p[0] === 'media' ? p.at(-2) : (p[0] ?? '').replace(/\.\w+$/, ''));
  else if (h === 'tenor.com') { const i = p.indexOf('view'); if (i >= 0) m = yes('tenor', (p[i + 1] ?? '').split('-').at(-1)); }
  if (m) return m;
  u.hash = ''; return u.href.length <= 500 ? { kind: 'link', url: u.href } : null;
}
const FIND = /https?:\/\/[^\s<>"']+/i;
/** The first link in some text, and the text without it. */
export function parse(text) {
  const found = FIND.exec(text ?? '')?.[0].replace(/[),.!?\]]+$/, ''), media = found ? identify(found) : null;
  return media ? { media, rest: text.replace(found, ' ').replace(/\s+/g, ' ').trim() } : null;
}
/** The same check for something that arrived from another browser. */
export function safe(m) {
  if (!m || typeof m !== 'object' || typeof m.kind !== 'string') return null;
  if (Object.hasOwn(ID, m.kind)) return typeof m.id === 'string' && ID[m.kind].test(m.id) ? { kind: m.kind, id: m.id } : null;
  if (m.kind === 'link' && typeof m.url === 'string') { const got = identify(m.url); return got?.kind === 'link' ? got : null; }
  if (m.kind === 'pic') return /^[0-9a-f]{64}$/.test(m.id ?? '') && [m.w, m.h].every(n => Number.isInteger(n) && n > 0 && n <= 2000) ? { kind: 'pic', id: m.id, w: m.w, h: m.h } : null;
  return null;
}
export const original = m => ({ reel: `https://www.instagram.com/reel/${m.id}/`, insta: `https://www.instagram.com/p/${m.id}/`, x: `https://x.com/i/status/${m.id}`, short: `https://www.youtube.com/shorts/${m.id}`, video: `https://www.youtube.com/watch?v=${m.id}`, giphy: `https://giphy.com/gifs/${m.id}`, tenor: `https://tenor.com/view/gif-${m.id}`, link: m.url })[m.kind];
/** Each platform's own embedded player. autoplay only follows a press of Play, and only where the player allows it. */
export const frame = m => ({ reel: `https://www.instagram.com/reel/${m.id}/embed/captioned/`, insta: `https://www.instagram.com/p/${m.id}/embed/captioned/`, x: `https://platform.twitter.com/embed/Tweet.html?id=${m.id}&dnt=true&theme=dark&hideThread=true`, short: `https://www.youtube-nocookie.com/embed/${m.id}?autoplay=1&playsinline=1&rel=0`, video: `https://www.youtube-nocookie.com/embed/${m.id}?autoplay=1&playsinline=1&rel=0`, giphy: `https://giphy.com/embed/${m.id}`, tenor: `https://tenor.com/embed/${m.id}` })[m.kind] ?? '';
/** Who made it, and whether it is still there, from the platform's official oEmbed answer. Instagram names the creator only inside its own frame. */
const meta = m => `https://graph.facebook.com/v25.0/instagram_oembed?omitscript=true&url=${encodeURIComponent(original(m))}`;
export const about = m => ({ reel: meta(m), insta: meta(m), short: `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(original(m))}`, video: `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(original(m))}`, x: `https://publish.x.com/oembed?omit_script=1&dnt=true&url=${encodeURIComponent(original(m))}` })[m.kind] ?? '';
export const isReel = m => m.kind === 'reel' || m.kind === 'short';
