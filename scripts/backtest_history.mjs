/* How good are the simulated matches? Plays every completed match of the last seasons with the real elevens and batting orders, using only
   what was known before that season, and compares with what happened.   node scripts/backtest_history.mjs [first season] [last season] [same]
   same: use each season's own records, as the Time Machine does. Those include the match itself, so it looks better than a forecast would. */
import fs from 'node:fs';
import { book, simulate } from '../src/history/model.js';

const read = y => JSON.parse(fs.readFileSync(new URL(`../public/history/${y}.json`, import.meta.url))), [from, to] = [+(process.argv[2] ?? 2021), +(process.argv[3] ?? 2026)];
let n = 0, loss = 0, brier = 0, right = 0, gap = 0, off = 0, base = 0; const bins = {}, inside = [0, 0];
for (let y = from; y <= to; y++) {
  const now = read(y), B = process.argv[4] === 'same' ? book(now) : book(read(y - 1), now), names = now.players.map(p => p[0]);
  for (const m of now.matches) {
    if (m.win === null || m.limit !== 20 || !m.inn[0] || !m.inn[1]) continue;
    const side = i => { const inn = m.inn[i], pool = m.xi[inn.team].map(p => names[p]), bat = inn.order.map(p => names[p]); return { order: [...bat, ...pool.filter(p => !bat.includes(p))].slice(0, 11), bowlers: [], pool }; };
    const s = simulate(B, side(0), side(1), { n: 400, seed: +m.id }), p = s.win[0], hit = m.win === m.inn[0].team ? 1 : 0, real = m.inn[0].by.at(-1)[0], q = Math.min(.98, Math.max(.02, p));
    n++; loss -= Math.log(hit ? q : 1 - q); brier += (hit - p) ** 2; right += (p > .5) === !!hit; base += hit; gap += s.first.mean - real; off += Math.abs(s.first.mean - real);
    inside[0] += real >= s.first.spread[0] && real <= s.first.spread[2]; const k = Math.min(4, Math.floor(p * 5)); (bins[k] ??= [0, 0, 0]); bins[k][0]++; bins[k][1] += p; bins[k][2] += hit;
  }
}
console.log({ matches: n, logLoss: +(loss / n).toFixed(4), coin: .6931, brier: +(brier / n).toFixed(4), right: `${(100 * right / n).toFixed(1)}%`, battedFirstWon: `${(100 * base / n).toFixed(1)}%`, totalTooHighBy: +(gap / n).toFixed(1), usualMiss: +(off / n).toFixed(1), insideRange: `${(100 * inside[0] / n).toFixed(0)}% (should be 80%)` });
for (const [k, [c, p, h]] of Object.entries(bins)) console.log(`said ${(100 * p / c).toFixed(0)}%, happened ${(100 * h / c).toFixed(0)}% (${c} matches)`);
