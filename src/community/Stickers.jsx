/* The sticker sheet. Drawn here, in the colours of whoever sends them, so there are no club logos and nothing to download. */
const BALL = <g><circle cx="0" cy="0" r="13" fill="#c0202a" /><path d="M-7-11q7 11 0 22M7-11q-7 11 0 22" fill="none" stroke="#fff" strokeWidth="1.8" strokeDasharray="2.4 2" /></g>;
const Word = ({ children, y = 78, size = 46, fill = 'var(--c)', turn = -7 }) => (
  <text x="60" y={y} textAnchor="middle" fontSize={size} fontWeight="700" fill={fill} transform={`rotate(${turn} 60 ${y})`}>{children}</text>
);

const ART = {
  six: <><path d="M8 100Q34 30 88 24" fill="none" stroke="var(--c)" strokeWidth="9" strokeLinecap="round" strokeDasharray="1 15" /><g transform="translate(98 22)">{BALL}</g><Word y={96} size={64}>Six!</Word></>,
  four: <><path d="M6 100h60M18 111h40" stroke="var(--c)" strokeWidth="6" strokeLinecap="round" /><g transform="translate(92 101)">{BALL}</g><Word y={76} size={56} turn={-4}>Four!</Word></>,
  out: <><g stroke="#d9b06c" strokeWidth="8" strokeLinecap="round"><path d="M38 60 24 14M60 58V8M82 60l17-43" /></g><path d="M40 6l14-4M72 3l13 6" stroke="#8a5a24" strokeWidth="6" strokeLinecap="round" /><Word y={106} size={60}>Out!</Word></>,
  howzat: <><g stroke="#9a7158" strokeWidth="9" strokeLinecap="round" fill="none"><path d="M44 52 26 14M76 52 94 14" /></g><circle cx="60" cy="27" r="13" fill="#9a7158" /><path d="M46 25a14 14 0 0 1 28 0z" fill="var(--c)" /><path d="M41 46h38l-4 32H45z" fill="var(--c)" /><rect x="4" y="72" width="112" height="35" rx="7" fill="#10192c" /><Word y={100} size={32} fill="#fff" turn={0}>Howzat?</Word></>,
  duck: <><path d="M20 74q2 34 44 34 40 0 44-40-16 12-34 4 8-10 6-22a24 24 0 0 0-48 0q0 10 6 18-10 4-18 6z" fill="#ffd23f" /><path d="M78 50l24 4-22 9z" fill="#f0801a" /><path d="M31 44a25 25 0 0 1 50-2l10 2-1 5H31z" fill="var(--c)" /><circle cx="66" cy="55" r="4" fill="#10192c" /><path d="M46 84q14 14 34 2" fill="none" stroke="#e0a800" strokeWidth="5" strokeLinecap="round" /></>,
  trophy: <><path d="M36 16h48v26q0 28-24 30-24-2-24-30z" fill="#ffc933" /><path d="M36 24H18q0 26 22 28M84 24h18q0 26-22 28" fill="none" stroke="#ffc933" strokeWidth="8" /><path d="M54 70h12v16H54z" fill="#e0a800" /><path d="M36 86h48v18H36z" fill="var(--c)" /><path d="M46 24q0 24 8 34" fill="none" stroke="#fff3c4" strokeWidth="5" strokeLinecap="round" /></>,
  rain: <><path d="M32 62a20 20 0 0 1 2-40 28 28 0 0 1 52 4 18 18 0 0 1 2 36z" fill="#a9b8d0" /><g stroke="#4aa3f0" strokeWidth="7" strokeLinecap="round"><path d="M38 74l-5 12M60 74l-5 12M82 74l-5 12" /></g><path d="M10 110q50-22 100 0z" fill="var(--c)" /></>,
  drinks: <><path d="M36 36h48l-7 72H43z" fill="#ffd8a8" /><path d="M38 56h44l-5 52H43z" fill="#ff9d2e" /><path d="M62 54 76 8h18" fill="none" stroke="var(--c)" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" /><rect x="48" y="62" width="14" height="14" rx="3" fill="#fff" opacity=".75" transform="rotate(14 55 69)" /><path d="M32 30h56v9H32z" fill="var(--c)" /></>,
  review: <><path d="M52 34h16v50H52z" fill="#9a7158" /><path d="M16 16h88v18H16z" fill="#b88a6c" /><path d="M92 16h20v18H92z" fill="var(--c)" /><rect x="4" y="72" width="112" height="35" rx="7" fill="#10192c" /><Word y={100} size={33} fill="#fff" turn={0}>Review!</Word></>,
  shot: <><g transform="rotate(38 60 60)"><path d="M48 38h24v66q0 8-12 8t-12-8z" fill="#dcb576" /><path d="M60 44v62" stroke="#c0924e" strokeWidth="3" /><path d="M55 4h10v36H55z" fill="var(--c)" /></g><path d="M20 26l8 8M14 46h11M42 14l3 11" stroke="#ffc933" strokeWidth="6" strokeLinecap="round" /></>,
};
export const NAMES = { six: 'Six', four: 'Four', out: 'Out', howzat: 'Howzat', duck: 'Out for a duck', trophy: 'Trophy', rain: 'Rain stops play', drinks: 'Drinks break', review: 'Send it upstairs', shot: 'Great shot' };

export function Sticker({ name, text, color }) {
  const size = Math.min(42, 215 / Math.max(4, text?.length ?? 4));
  return (
    <svg className="sticker" viewBox="-4 -4 128 128" style={{ '--c': color }} role="img" aria-label={text || NAMES[name]}>
      {name === 'words'
        ? <><path d="M2 34 118 22v62L2 98z" fill="var(--c)" /><text x="60" y={60 + size * .34} textAnchor="middle" fontSize={size} fontWeight="700" fill="#fff" stroke="#10192c" strokeWidth="4" paintOrder="stroke" transform="rotate(-6 60 60)">{text}</text></>
        : ART[name]}
    </svg>
  );
}

/** What crosses the ground for the stickers that are more than a shot. Decoration only. */
export function Fun({ name, color }) {
  if (name === 'duck') return <div className="fun walk" aria-hidden="true"><Sticker name="duck" color={color} /></div>;
  if (name !== 'rain' && name !== 'trophy') return null;
  return (
    <div className={`fun ${name}`} aria-hidden="true">
      {Array.from({ length: 48 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i * 53) % 90 / 100}s`, background: name === 'trophy' ? [color, '#ffc933', '#fff'][i % 3] : undefined }} />)}
    </div>
  );
}
