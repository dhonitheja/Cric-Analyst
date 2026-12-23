/* A batter's runs as a ring: how much came in ones, twos and threes, fours and sixes. Shared by both pages. */
const PARTS = ['Ones', 'Twos and threes', 'Fours', 'Sixes'];

export function Pie({ split, faced }) {
  const runs = split?.slice(1).reduce((a, b) => a + b, 0);
  if (!runs) return <p className="thin">No T20 runs in our data yet.</p>;
  let from = 0;
  const share = split.slice(1).map(n => (n / runs) * 100);
  const pct = share.map(x => `${Math.round(x)}%`);
  const arcs = share.map((x, i) => {
    const gap = Math.min(1.2, x / 2);
    const offset = -from - gap / 2;
    from += x;
    if (!x) return null;
    return (
      <circle
        key={i}
        className={`p${i}`}
        r="38"
        pathLength="100"
        strokeDasharray={`${(x - gap).toFixed(2)} 100`}
        strokeDashoffset={offset.toFixed(2)}
      >
        <title>{`${PARTS[i]}: ${split[i + 1].toLocaleString()} runs, ${pct[i]}`}</title>
      </circle>
    );
  });
  return (
    <>
      <div className="pie">
        <svg viewBox="-50 -50 100 100" aria-hidden="true">
          <g transform="rotate(-90)">{arcs}</g>
          <text y="1">{runs.toLocaleString()}</text>
          <text y="14" className="unit">runs</text>
        </svg>
        <ul>
          {PARTS.map((name, i) => (
            <li key={name}>
              <i className={`p${i}`} />
              {name} <b>{pct[i]}</b>
            </li>
          ))}
        </ul>
      </div>
      <p className="thin">
        Scored off {Math.round(100 - (split[0] / faced) * 100)}% of {faced.toLocaleString()} balls.
        {faced < 60 ? ' Too few to read much into.' : ''}
      </p>
    </>
  );
}
