/* A batter's runs as a ring: how much came in ones, twos and threes, fours and sixes. Shared by both pages. */
const PARTS = ['Ones', 'Twos and threes', 'Fours', 'Sixes'];
/** split: [balls without a run, then runs from each part], from data.json. faced: balls faced. */
export function pie(split, faced) {
  const runs = split?.slice(1).reduce((a, b) => a + b, 0);
  if (!runs) return '<p class="thin">No T20 runs in our data yet.</p>';
  let from = 0;
  const share = split.slice(1).map(n => n / runs * 100), pct = share.map(x => `${Math.round(x)}%`);
  const arcs = share.map((x, i) => {
    const gap = Math.min(1.2, x / 2), arc = x ? `<circle class="p${i}" r="38" pathLength="100" stroke-dasharray="${(x - gap).toFixed(2)} 100" stroke-dashoffset="${(-from - gap / 2).toFixed(2)}"><title>${PARTS[i]}: ${split[i + 1].toLocaleString()} runs, ${pct[i]}</title></circle>` : '';
    from += x; return arc;
  });
  return `<div class="pie"><svg viewBox="-50 -50 100 100" aria-hidden="true"><g transform="rotate(-90)">${arcs.join('')}</g><text y="1">${runs.toLocaleString()}</text><text y="14" class="unit">runs</text></svg>`
    + `<ul>${PARTS.map((name, i) => `<li><i class="p${i}"></i>${name} <b>${pct[i]}</b></li>`).join('')}</ul></div>`
    + `<p class="thin">Scored off ${Math.round(100 - split[0] / faced * 100)}% of ${faced.toLocaleString()} balls.${faced < 60 ? ' Too few to read much into.' : ''}</p>`;
}
