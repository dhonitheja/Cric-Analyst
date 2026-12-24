/* A link sent here from another app's share menu. The phone opens this page with it in the address; it is taken out of the address at once. */
import { parse } from './links.js';
function read() {
  const q = new URLSearchParams(location.search), text = ['url', 'text', 'title'].map(k => q.get(k) ?? '').join(' ').slice(0, 1500); if (!q.has('share') && !text.trim()) return null;
  history.replaceState(null, '', location.pathname + location.hash);
  const got = parse(text); return got ? { media: got.media, text: '' } : { bad: true };
}
export const incoming = read();

/* The browser offers to install the page once; keep the offer until somebody presses the button. */
let offer = null; const waiting = new Set(), tell = () => waiting.forEach(f => f(!!offer));
addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e; tell(); }); addEventListener('appinstalled', () => { offer = null; tell(); });
export const watchInstall = f => { waiting.add(f); f(!!offer); return () => waiting.delete(f); };
export const install = async () => { const o = offer; if (!o) return; offer = null; tell(); await o.prompt(); };
