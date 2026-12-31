/* Writes the players of the mock auction for the server function: base price, and whether from overseas. Run it after public/data.json has changed: node scripts/lots.mjs */
import fs from 'node:fs';
import { pool } from '../src/community/auction.js';

export const lots = data => Object.fromEntries([...pool(data)].map(([id, x]) => [id, x.p.overseas ? [x.base, 1] : [x.base]]).sort(([a], [b]) => (a < b ? -1 : 1)));
if (process.argv[1]?.endsWith('lots.mjs')) {
  const list = Object.entries(lots(JSON.parse(fs.readFileSync(new URL('../public/data.json', import.meta.url), 'utf8'))));
  fs.writeFileSync(new URL('../supabase/functions/act/lots.js', import.meta.url), `/* Made by scripts/lots.mjs from public/data.json: {player: [base price in lakh, 1 if from overseas]} */\nexport const LOTS = {\n${list.map(([id, v]) => `  ${JSON.stringify(id)}: ${JSON.stringify(v)},`).join('\n')}\n};\n`);
}
