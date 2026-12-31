/* Runs by itself after every "npm run build", wherever that happens, and stops the build if playing with friends is not switched off in it.
   Vercel publishes what it builds without running the tests, so the build itself looks.   node scripts/check_paused.mjs [folder of the repository] */
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2] ?? path.join(import.meta.dirname, '..'), dist = path.join(root, 'dist'), wrong = [];
const switches = fs.readFileSync(path.join(root, 'src/shared/paused.js'), 'utf8');
if (!/^export const PAUSED = true;/m.test(switches)) wrong.push('PAUSED is not true in src/shared/paused.js');
if (!/^export const ROOMS = null;/m.test(switches)) wrong.push('ROOMS is not null in src/shared/paused.js');
const pages = fs.readdirSync(dist, { recursive: true }).filter(f => /\.(js|html)$/.test(f)); if (!pages.length) wrong.push('there are no pages in dist');
for (const f of pages) {
  const found = /enter_room|create_room|leave_room|pass_host|what_kind|rooms-invites|sb_secret_|sb_publishable_|https:\/\/[a-z]{20}\.supabase\.co/.exec(fs.readFileSync(path.join(dist, f), 'utf8'));
  if (found) wrong.push(`${f} has a way to the server in it: ${found[0].slice(0, 20)}`);
}
if (wrong.length) { console.error(`Not fit to publish while friends are paused:\n- ${wrong.join('\n- ')}`); process.exit(1); }
console.log(`Paused, as it should be: ${pages.length} pages and scripts looked at.`);
