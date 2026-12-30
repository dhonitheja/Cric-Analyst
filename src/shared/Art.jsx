/* Every drawing on the site. All of it was made for this site, in code, so it is small, sharp at any size, and follows the team colours.
   No club badges and no real person's likeness. */

/** Shirt colour, second colour, and a colour that reads on the shirt. */
export const COLOURS = {
  csk: ['#f2b705', '#1d4f91', '#14213d'], dc: ['#2556b8', '#d7263d', '#ffffff'], gt: ['#1b2a4a', '#d4a94e', '#ffffff'], kkr: ['#4b2a86', '#e0b04a', '#ffffff'], lsg: ['#1f56a8', '#f0812b', '#ffffff'],
  mi: ['#0b5cad', '#e2b64a', '#ffffff'], pbks: ['#d0202e', '#c9ced6', '#ffffff'], rcb: ['#c4122f', '#1b1b1f', '#ffffff'], rr: ['#e0468c', '#274a9b', '#ffffff'], srh: ['#ee6a1f', '#1d1a1a', '#1a0d02'],
};
export const LOOKS = ['Plain', 'Hoops', 'Sash', 'Stripes'];
const SHIRT = 'M34 12 L14 22 L4 46 L20 53 L24 44 V108 H96 V44 L100 53 L116 46 L106 22 L86 12 C80 21 40 21 34 12Z';

/** The first name, whole, and the size at which it fits between the sleeves: 68 units. The numbers are Barlow's own letter widths, rounded up; other alphabets are counted as wide. */
export const shirtName = name => {
  const text = name.trim().split(/\s+/)[0].toUpperCase(), wide = [...text.normalize('NFD').replace(/\p{Mn}/gu, '')].reduce((n, x) => n + (x === 'W' ? .7 : x === 'M' ? .56 : 'I1.'.includes(x) ? .29 : /[ -~]/.test(x) ? .52 : 1.1), 0);
  return [text, Math.min(14, Math.floor(680 / (wide || 1)) / 10)];
};
/** The back of a shirt: your avatar. */
export function Jersey({ team = 'mi', name = '', number = '', look = 0, colours, className = '', label }) {
  const [main, second, ink] = colours ?? COLOURS[team] ?? COLOURS.mi, id = `j${team}${look}${main.slice(1)}`, [short, size] = shirtName(name);
  return (
    <svg className={`jersey ${className}`} viewBox="0 0 120 116" {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      <clipPath id={id}><path d={SHIRT} /></clipPath>
      <g clipPath={`url(#${id})`}>
        <rect width="120" height="116" fill={main} />
        {look === 1 && [58, 78, 98].map(y => <rect key={y} y={y} width="120" height="7" fill={second} opacity=".85" />)}
        {look === 2 && <path d="M18 116 L84 8 H104 L40 116Z" fill={second} opacity=".8" />}
        {look === 3 && [30, 50, 70, 90].map(x => <rect key={x} x={x - 3} width="5" height="116" fill={second} opacity=".7" />)}
        <path d="M0 40 L22 50 L24 58 L0 48Z M120 40 L98 50 L96 58 L120 48Z" fill={second} />
        <path d="M24 44 V108 M96 44 V108" stroke="#0003" strokeWidth="3" fill="none" />
        <path d="M34 12 C40 21 80 21 86 12 L82 6 H38Z" fill={second} />
      </g>
      <path d={SHIRT} fill="none" stroke="#0005" strokeWidth="1.5" strokeLinejoin="round" />
      <g fill={ink} stroke={main} strokeWidth="3" paintOrder="stroke" textAnchor="middle" fontFamily="Barlow, sans-serif" fontWeight="700">
        <text x="60" y="40" fontSize={size}>{short}</text>
        <text x="60" y="86" fontSize="46">{number === '' ? '' : String(number).slice(0, 3)}</text>
      </g>
    </svg>
  );
}

/** The site's own sign: a bat, a tennis ball and a wicket made of bricks. The same file is the browser tab's icon. */
export const Logo = ({ className = '' }) => <img className={className} src="./logo.svg" alt="" width="64" height="64" />;

export const Ball = ({ className = '' }) => (
  <svg className={`ball ${className}`} viewBox="0 0 40 40" aria-hidden="true">
    <circle cx="20" cy="20" r="18" fill="#c53524" /><path d="M8 7a18 18 0 0 0 5 29A18 18 0 0 1 8 7" fill="#0002" />
    <path d="M14 3q9 17 0 34M26 3q-9 17 0 34" fill="none" stroke="#fcf6e7" strokeWidth="1.6" strokeDasharray="2.4 2" />
  </svg>
);
export const TennisBall = ({ className = '' }) => (
  <svg className={className} viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" fill="#d4e157" /><path d="M5 11q13 9 3 25M35 11q-13 9-3 25" fill="none" stroke="#fff" strokeWidth="3" /></svg>
);

export const Trophy = ({ className = '' }) => (
  <svg className={`trophy ${className}`} viewBox="0 0 120 150" aria-hidden="true">
    <path d="M28 24H8c0 26 10 38 28 40M92 24h20c0 26-10 38-28 40" fill="none" stroke="#b9831f" strokeWidth="7" strokeLinecap="round" />
    <path d="M26 12h68c0 46-8 72-34 78C34 84 26 58 26 12Z" fill="#eab747" stroke="#7a5310" strokeWidth="2.5" /><path d="M36 18c1 34 6 52 17 62-20-8-24-34-24-62Z" fill="#fff6" />
    <path d="M54 88h12l4 22H50Z" fill="#b9831f" /><path d="M36 110h48v10H36Z" fill="#eab747" stroke="#7a5310" strokeWidth="2.5" /><path d="M28 120h64v22H28Z" fill="#5a3316" stroke="#2c180a" strokeWidth="2.5" />
    <g transform="translate(60 48)"><circle r="16" fill="#c53524" stroke="#7a5310" strokeWidth="2" /><path d="M-5-15q8 15 0 30M5-15q-8 15 0 30" fill="none" stroke="#fcf6e7" strokeWidth="1.4" strokeDasharray="2 2" /></g>
    <rect x="42" y="126" width="36" height="10" fill="#eab747" />
  </svg>
);
export const Spoon = ({ className = '' }) => (
  <svg className={className} viewBox="0 0 60 150" aria-hidden="true"><ellipse cx="30" cy="34" rx="22" ry="30" fill="#b9834a" stroke="#5a3316" strokeWidth="3" /><ellipse cx="30" cy="36" rx="14" ry="21" fill="#8a5a2b" /><path d="M26 62h8l3 80q-7 6-14 0Z" fill="#b9834a" stroke="#5a3316" strokeWidth="3" /></svg>
);

/* ---------- people ---------- */
/** A friend from the street. Limbs are thick round lines between joints, so a pose is only a list of points. */
export const POSES = {
  bat: { hip: [0, -62], neck: [8, -108], legs: [[[0, -62], [-14, -34], [-20, -2]], [[2, -62], [20, -36], [24, -2]]], arms: [[[8, -102], [26, -86], [34, -104]], [[8, -102], [30, -92], [36, -108]]], bat: [36, -106, -36] },
  hit: { hip: [0, -62], neck: [-4, -108], legs: [[[0, -62], [-16, -34], [-26, -2]], [[2, -62], [24, -40], [32, -2]]], arms: [[[-4, -102], [18, -96], [38, -108]], [[-4, -102], [14, -110], [36, -114]]], bat: [38, -112, 52] },
  bowl: { hip: [0, -62], neck: [-10, -108], legs: [[[0, -62], [-22, -36], [-34, -2]], [[2, -62], [20, -44], [40, -26]]], arms: [[[-10, -102], [-24, -128], [-20, -154]], [[-10, -102], [-36, -96], [-52, -78]]] },
  field: { hip: [0, -48], neck: [-12, -88], legs: [[[0, -48], [-18, -28], [-16, -2]], [[2, -48], [20, -28], [16, -2]]], arms: [[[-12, -82], [-28, -62], [-34, -40]], [[-12, -82], [-10, -58], [-24, -38]]] },
  cheer: { hip: [0, -62], neck: [0, -108], legs: [[[0, -62], [-10, -34], [-12, -2]], [[2, -62], [12, -34], [14, -2]]], arms: [[[0, -102], [-24, -118], [-28, -146]], [[0, -102], [24, -118], [28, -146]]] },
};
const pts = l => l.map(p => p.join(' ')).join(' L');
export function Friend({ x = 0, y = 0, pose = 'field', shirt = '#c53524', shorts = '#063e31', skin = '#8d5a3a', hair = '#1c1412', cap, flip, className, scale = 1 }) {
  const p = POSES[pose], [nx, ny] = p.neck;
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -scale : scale} ${scale})`} className={className}>
      <ellipse cx="0" cy="0" rx="34" ry="5" fill="#0003" />
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={`M${pts(p.legs[0])}`} stroke={skin} strokeWidth="10" /><path d={`M${pts(p.legs[1])}`} stroke={skin} strokeWidth="10" />
        <path d={`M${pts(p.legs[0].slice(0, 2))}`} stroke={shorts} strokeWidth="17" /><path d={`M${pts(p.legs[1].slice(0, 2))}`} stroke={shorts} strokeWidth="17" />
        {p.legs.map((l, i) => <path key={i} d={`M${l[2][0] - 3} ${l[2][1]}h11`} stroke="#fcf6e7" strokeWidth="7" />)}
        <path d={`M${p.arms[1].map(a => a.join(' ')).join(' L')}`} stroke={skin} strokeWidth="9" />
        <path d={`M${p.hip.join(' ')} L${nx} ${ny + 8}`} stroke={shirt} strokeWidth="27" />
      </g>
      {p.bat && (
        <g transform={`translate(${p.bat[0]} ${p.bat[1]}) rotate(${p.bat[2]})`}>
          <rect x="-2.5" y="-6" width="5" height="22" rx="2" fill="#2b2b2b" /><path d="M-7 15 Q-7 11 0 11 Q7 11 7 15 V62 Q0 68 -7 62Z" fill="#d9a860" stroke="#7b4f1d" strokeWidth="1.5" /><path d="M0 16V62" stroke="#7b4f1d55" strokeWidth="2" />
        </g>
      )}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round"><path d={`M${pts(p.arms[0])}`} stroke={skin} strokeWidth="9" /><path d={`M${pts(p.arms[0].slice(0, 2))}`} stroke={shirt} strokeWidth="13" /></g>
      <path d={`M${nx} ${ny + 2}V${ny - 6}`} stroke={skin} strokeWidth="10" strokeLinecap="round" />
      <circle cx={nx + 2} cy={ny - 19} r="15" fill={skin} />
      <path d={`M${nx - 14} ${ny - 18}a16 16 0 0 1 32-5q-10 3-17-2-6 6-15 7Z`} fill={hair} />
      {cap && <path d={`M${nx - 13} ${ny - 23}a15 14 0 0 1 30-2l12 3q-1 4-12 3-15 1-30-4Z`} fill={cap} />}
      <circle cx={nx + 9} cy={ny - 18} r="1.8" fill="#1c1412" /><path d={`M${nx + 6} ${ny - 11}q4 3 8 0`} stroke="#1c1412" strokeWidth="1.8" fill="none" strokeLinecap="round" />
    </g>
  );
}
/** Tipsy, the street dog: twelfth man, and the only fielder who always brings the ball back. */
export const Tipsy = ({ x = 0, y = 0, scale = 1, ball = true, flip }) => (
  <g transform={`translate(${x} ${y}) scale(${flip ? -scale : scale} ${scale})`}>
    <ellipse cx="4" cy="0" rx="34" ry="4" fill="#0003" />
    <path d="M-26-16q-14-6-12-20" stroke="#b67a3f" strokeWidth="7" strokeLinecap="round" fill="none" className="wag" />
    <path d="M-28 0V-22Q-26-42 0-42L18-44 24-20 20 0H12V-16H-14V0Z" fill="#c98b4b" /><path d="M-6-42q10 14 24 8l4 14q-22 6-28-22Z" fill="#f3e3c4" />
    <path d="M10-50q0-20 18-20 16 0 20 14l8 5q0 9-10 9H30Q12-40 10-50Z" fill="#c98b4b" /><path d="M14-64q-10 2-8 20 10 0 14-12Z" fill="#7d4d22" /><circle cx="35" cy="-57" r="2.4" fill="#1c1412" /><circle cx="55" cy="-51" r="3" fill="#1c1412" />
    {ball && <circle cx="52" cy="-42" r="6" fill="#d4e157" />}
    <path d="M12-46l22 6" stroke="#c53524" strokeWidth="5" strokeLinecap="round" />
  </g>
);
export const TipsyAlone = ({ className = '' }) => <svg className={className} viewBox="-50 -78 120 84" aria-hidden="true"><Tipsy /></svg>;

export const Bricks = ({ x = 0, y = 0, down }) => (
  <g transform={`translate(${x} ${y})`} className={down ? 'bricks down' : 'bricks'}>
    {[0, 1, 2, 3, 4, 5].map(i => <g key={i} style={{ '--i': i }}><rect x={i % 2 ? -15 : -12} y={-14 * (i + 1)} width="27" height="13" rx="1.5" fill={i % 2 ? '#a8442f' : '#bd5338'} stroke="#6d2617" strokeWidth="1.5" /><path d={`M-8 ${-14 * (i + 1) + 4}h8M4 ${-14 * (i + 1) + 8}h7`} stroke="#6d261755" strokeWidth="2" /></g>)}
  </g>
);
export const ChaiStall = ({ x = 0, y = 0 }) => (
  <g transform={`translate(${x} ${y})`}>
    <path d="M4 0V-168M206 0V-168" stroke="#5a3316" strokeWidth="8" /><rect x="0" y="-72" width="210" height="72" fill="#7d4d22" /><path d="M0-48H210M0-24H210" stroke="#5a3316" strokeWidth="2" /><rect x="-8" y="-82" width="226" height="13" fill="#5a3316" />
    <rect x="30" y="-150" width="150" height="34" fill="#063e31" stroke="#eab747" strokeWidth="3" /><text x="105" y="-125" textAnchor="middle" fontFamily="Fraunces, serif" fontWeight="900" fontSize="25" fill="#fcf6e7">Chai ₹10</text>
    {Array.from({ length: 8 }, (_, i) => <path key={i} d={`M${-14 + i * 30}-176h30l-3 26q-12 9-24 0Z`} fill={i % 2 ? '#fcf6e7' : '#c53524'} stroke="#0002" />)}
    <g transform="translate(56 -84)"><path d="M-20 0Q-24-28 0-30 24-28 20 0Z" fill="#b9bfc4" stroke="#6c7378" strokeWidth="2" /><path d="M20-12q14-2 15-14" stroke="#b9bfc4" strokeWidth="6" fill="none" /><path d="M-14-28Q0-48 14-28" stroke="#3a3a3a" strokeWidth="4" fill="none" /><g className="steam" stroke="#fff8" strokeWidth="3" fill="none"><path d="M36-34q6-8 0-16" /><path d="M42-30q6-10 0-20" /></g></g>
    {[112, 134, 156].map(cx => <path key={cx} d={`M${cx - 7}-104h14l-2 21h-10Z`} fill="#c98b4b" stroke="#fff9" strokeWidth="2" />)}
    <path d="M182-84v-22h14v22" fill="#eab747" stroke="#7a5310" strokeWidth="2" />
  </g>
);

/* ---------- small icons ---------- */
const ICON = {
  home: 'M3 11 12 4l9 7M6 9.5V20h12V9.5M10 20v-6h4v6', analyse: 'M4 20V9M10 20V4M16 20v-8M21 20H3', play: 'M14.5 3.5 20.5 9.5 11 19l-6-6ZM5 13l-2 6 2 2 6-2', dugout: 'M4 19v-7a3 3 0 0 1 6 0v7M14 19v-7a3 3 0 0 1 6 0v7M7 6.5v0M17 6.5v0M2 21h20',
  board: 'M7 4h10v5a5 5 0 0 1-10 0ZM7 5H3c0 4 2 5 4 5M17 5h4c0 4-2 5-4 5M12 14v4M8 20h8', profile: 'M8 4 4 6 2 11l4 1v8h12v-8l4-1-2-5-4-2c-1 2-7 2-8 0Z', sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5', moon: 'M20 14A8 8 0 1 1 10 4a6.5 6.5 0 0 0 10 10Z',
  hammer: 'M13 3l7 7M9.5 6.5l7 7M11 5 18 12 14.5 15.5 7.5 8.5ZM11 12 3.5 19.5M12 21h9',
  share: 'M12 15V4M8 8l4-4 4 4M5 13v7h14v-7', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
};
export const Icon = ({ name, className = '' }) => <svg className={`icon ${className}`} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={ICON[name]} /></svg>;

/* ---------- badges ---------- */
const duck = <><path d="M12 40q0-10 12-11 0-14 12-14 11 0 11 11 0 6-5 9 10 2 10 8 0 11-20 11-20 0-20-14Z" fill="#f2c230" stroke="#5a3f07" strokeWidth="2" /><path d="M46 25l10 2-9 4Z" fill="#e2701c" stroke="#5a3f07" strokeWidth="1.5" /><circle cx="39" cy="23" r="2" fill="#1c1412" /></>;
const stump = <path d="M22 54V22M32 54V22M42 54V22M20 21h11M33 21h11" stroke="#7b4f1d" strokeWidth="4" strokeLinecap="round" fill="none" />;
const red = (x, y, r = 8) => <g><circle cx={x} cy={y} r={r} fill="#c53524" stroke="#6b150b" strokeWidth="1.5" /><path d={`M${x - r * .4} ${y - r * .8}q${r * .6} ${r * .8} 0 ${r * 1.6}`} stroke="#fcf6e7" strokeWidth="1.3" fill="none" /></g>;
const PICTURE = {
  duck, golden: <>{duck}<path d="M10 14l3 5 5 1-4 4 1 6-5-3-5 3 1-6-4-4 5-1Z" fill="#fff" stroke="#5a3f07" strokeWidth="1.5" /></>,
  tuktuk: <><path d="M10 44V28q2-10 12-10h18l12 14v12Z" fill="#f2c230" stroke="#3c2c05" strokeWidth="2" /><path d="M10 34h42v10H10Z" fill="#0f7a4f" /><path d="M26 22h12l8 11H26Z" fill="#dff1f7" stroke="#3c2c05" strokeWidth="1.5" /><circle cx="19" cy="47" r="6" fill="#222" /><circle cx="44" cy="47" r="6" fill="#222" /></>,
  six: <><path d="M10 52Q14 18 46 14" stroke="#1f5fae" strokeWidth="3" strokeDasharray="4 4" fill="none" />{red(48, 15)}<text x="28" y="54" fontFamily="Barlow" fontWeight="700" fontSize="30" fill="#063e31">6</text></>,
  yorker: <>{stump}{red(32, 52, 7)}<path d="M50 20 36 44" stroke="#c53524" strokeWidth="3" /></>,
  gully: <><path d="M12 54V20h30v34Z" fill="#d98a5b" stroke="#5a3316" strokeWidth="2" /><path d="M18 27h8v9h-8zM30 27h8v9h-8zM18 41h8v13h-8z" fill="#dff1f7" stroke="#5a3316" strokeWidth="1.5" /><path d="M31 28l3 4-2 3 4 1" stroke="#111" strokeWidth="1.5" fill="none" />{red(49, 34, 7)}</>,
  choker: <><path d="M22 14h20l-6 8 6 26-10 8-10-8 6-26Z" fill="#7a3fa0" stroke="#331447" strokeWidth="2" /><path d="M16 26q16 10 32 0" stroke="#331447" strokeWidth="4" fill="none" /></>,
  cool: <><path d="M14 26h36M16 26h14v7q-7 9-14 0ZM34 26h14v7q-7 9-14 0Z" fill="#14213d" stroke="#14213d" strokeWidth="3" strokeLinejoin="round" /><path d="M22 47q10 7 20 0" stroke="#14213d" strokeWidth="3.5" fill="none" strokeLinecap="round" /></>,
  biryani: <><path d="M10 34h44q-2 18-22 18T10 34Z" fill="#b87333" stroke="#4d2a0c" strokeWidth="2" /><path d="M13 34q4-12 19-12t19 12Z" fill="#f4d58a" stroke="#4d2a0c" strokeWidth="2" /><path d="M24 27l5-5 4 6M36 26l6 3" stroke="#0f7a4f" strokeWidth="3" fill="none" strokeLinecap="round" /><path d="M26 17q4-4 0-8M36 17q4-4 0-8" stroke="#8885" strokeWidth="3" fill="none" /></>,
  boundary: <><path d="M8 48q24-14 48 0" stroke="#fcf6e7" strokeWidth="7" fill="none" /><path d="M8 48q24-14 48 0" stroke="#c53524" strokeWidth="7" strokeDasharray="7 7" fill="none" /><text x="22" y="38" fontFamily="Barlow" fontWeight="700" fontSize="32" fill="#063e31">4</text></>,
  comeback: <><path d="M10 48 14 22l10 12 8-18 8 18 10-12 4 26Z" fill="#eab747" stroke="#5a3f07" strokeWidth="2" strokeLinejoin="round" /><path d="M22 42h14m-5-5 6 5-6 5" stroke="#c53524" strokeWidth="3.5" fill="none" /></>,
  lastball: <>{red(32, 36, 15)}<path d="M42 24q8-4 8-14" stroke="#7b4f1d" strokeWidth="3" fill="none" /><path d="M50 4l2 5 5 1-5 2-2 5-2-5-5-2 5-1Z" fill="#f2c230" /></>,
  wifi: <><path d="M10 28q22-18 44 0M18 37q14-11 28 0M26 45q6-5 12 0" stroke="#1f5fae" strokeWidth="5" fill="none" strokeLinecap="round" /><circle cx="32" cy="52" r="3.5" fill="#1f5fae" /><path d="M48 44l8 10M56 44l-8 10" stroke="#c53524" strokeWidth="3.5" /></>,
  goat: <><path d="M20 26q-10-4-8-14 6 6 14 8M44 26q10-4 8-14-6 6-14 8" fill="#cdbb8e" stroke="#4d3a12" strokeWidth="2" /><path d="M20 24q12-8 24 0l-3 20q-9 12-18 0Z" fill="#fff" stroke="#4d3a12" strokeWidth="2" /><path d="M28 52l4 8 4-8" fill="#fff" stroke="#4d3a12" strokeWidth="2" /><circle cx="27" cy="31" r="2" /><circle cx="37" cy="31" r="2" /><path d="M29 42h6" stroke="#4d3a12" strokeWidth="2" /></>,
  drs: <><rect x="10" y="16" width="44" height="30" rx="3" fill="#14213d" stroke="#000" strokeWidth="2" />{[24, 32, 40].map(x => <path key={x} d={`M${x} 42V26`} stroke="#d9a860" strokeWidth="2.5" />)}<path d="M14 22 44 38" stroke="#ff7628" strokeWidth="3" strokeDasharray="4 3" /><path d="M32 46v8M22 54h20" stroke="#14213d" strokeWidth="4" /></>,
  stray: <><path d="M10 24h26v22H10Z" fill="#c98b4b" stroke="#5a3316" strokeWidth="2" /><path d="M10 31h26M23 24v22" stroke="#5a3316" strokeWidth="2" />{red(47, 24, 8)}<path d="M38 40h14l-4-4m4 4-4 4" stroke="#063e31" strokeWidth="3" fill="none" /></>,
  jobless: <><path d="M12 26h40v26H12Z" fill="#7d4d22" stroke="#3a210c" strokeWidth="2" /><path d="M24 26v-7h16v7" fill="none" stroke="#3a210c" strokeWidth="4" /><path d="M12 38h40" stroke="#3a210c" strokeWidth="2" /><path d="M24 33 40 47M40 33 24 47" stroke="#fcf6e7" strokeWidth="4" /></>,
  expert: <><path d="M8 26 32 14l24 12-24 12Z" fill="#14213d" /><path d="M18 32v12q14 9 28 0V32" fill="#1f5fae" stroke="#14213d" strokeWidth="2" /><path d="M54 27v16" stroke="#eab747" strokeWidth="3" />{red(54, 47, 5)}</>,
};
export const BadgeArt = ({ id, done = true }) => (
  <svg className={`badge-art ${done ? '' : 'locked'}`} viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="31" fill="#fcf6e7" stroke="#063e31" strokeWidth="1.5" /><circle cx="32" cy="32" r="27.5" fill="none" stroke="#063e31" strokeWidth="1" strokeDasharray="2 2" /><g transform="translate(6.5 6.5) scale(.8)">{PICTURE[id]}</g>
  </svg>
);

/** Paper confetti for a win. Nothing falls for people who ask for less motion (see site.css). */
export const Confetti = ({ team }) => (
  <div className="confetti" aria-hidden="true">
    {Array.from({ length: 44 }, (_, i) => <i key={i} style={{ '--x': `${(i * 37) % 100}%`, '--d': `${(i % 11) * .14}s`, '--r': `${(i * 67) % 360}deg`, background: [...(COLOURS[team] ?? COLOURS.mi).slice(0, 2), '#eab747', '#c53524'][i % 4] }} />)}
  </div>
);
