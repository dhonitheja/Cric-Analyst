/* Clubs and Auction Adda on this computer, to try with two browsers: node dev/friends.mjs [folder with node_modules/embedded-postgres]
   Two addresses, because one browser is one person: open the first in one browser, and the second in another, or in a private window. Nothing leaves this computer.
   The site itself is the real one from src. Only here, the switch ROOMS in src/shared/paused.js points at the local server: a build never sees this file. */
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { start } from './server.mjs';

const REPO = fileURLToPath(new URL('..', import.meta.url)), modules = `${process.argv[2] ?? process.env.REALPG_HOME ?? `${REPO}.preview`}/node_modules`;
/** Puts the local server's address into the page, and nowhere else. */
export const opened = rooms => ({ name: 'rooms-on-this-computer', enforce: 'pre', transform: (code, id) => (id.replaceAll('\\', '/').split('?')[0].endsWith('/src/shared/paused.js') ? code.replace('export const ROOMS = null;', `export const ROOMS = ${JSON.stringify(rooms)};`) : undefined) });
export async function pages(rooms, port) { const s = await createServer({ root: REPO, configFile: `${REPO}vite.config.js`, logLevel: 'warn', plugins: [opened(rooms)], cacheDir: `${REPO}node_modules/.vite-friends-${port % 2}`, server: { port, strictPort: true, host: '127.0.0.1', hmr: false, watch: null } }); await s.listen(); return s; }

if (process.argv[1]?.replaceAll('\\', '/').endsWith('dev/friends.mjs')) {
  const server = await start({ modules, dir: `${REPO}.preview/data`, port: 5400 }), rooms = { url: server.url, key: server.key, sitekey: '' };
  const sites = [await pages(rooms, 5201), await pages(rooms, 5202)];
  console.log('First friend:  http://127.0.0.1:5201/community.html\nSecond friend: http://127.0.0.1:5202/community.html\nAuction Adda:  http://127.0.0.1:5201/auction-adda.html\nStop with Ctrl+C. Clubs are kept in the folder .preview until you delete it.');
  const stop = async () => { await Promise.all(sites.map(s => s.close())); await server.stop(); process.exit(); }; process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
