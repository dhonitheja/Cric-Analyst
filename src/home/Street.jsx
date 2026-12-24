/* The street at the top of the home page. The bowler keeps bowling; tap the street to swing. Timing decides where it goes. */
import { useEffect, useRef, useState } from 'react';
import { Bricks, ChaiStall, Friend, Tipsy } from '../shared/Art.jsx';

const FLIGHT = 1.9, REST = 2.4, FROM = [905, 118], PITCH = [735, 282], BAT = [637, 232];
/** What happened, by how far from the perfect moment the swing came, in seconds. */
export function result(off, roll) {
  const d = Math.abs(off);
  if (d > .26) return { to: [560, 250], text: 'Bowled. The bricks have resigned.', out: true };
  if (d < .07) return { to: [1010, -260], text: 'Six! Over the water tank and out of the pin code.', runs: 6 };
  if (off < 0 && roll < .5) return { to: [1108, 118], text: 'Hit the building. Colony rules: that is out.', out: true, hit: true };
  if (d > .18) return { to: [820, 200], text: 'One tip, one hand. Out, and there is no third umpire.', out: true };
  return roll < .75 ? { to: [1180, 262], text: 'Four, straight past the scooter.', runs: 4 } : { to: [1112, 74], text: 'That was a window. Minus four. Run.', runs: -4, hit: true };
}

export function Street({ shirts }) {
  const ball = useRef(null), at = useRef({ start: 0, hit: null }), [score, setScore] = useState({ runs: 0, wickets: 0, text: 'Tap the street to swing.' }), [swing, setSwing] = useState(''), [down, setDown] = useState(false);
  useEffect(() => {
    const el = ball.current, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still) { el.setAttribute('transform', `translate(${PITCH[0] + 60} 200)`); return; }
    let raf = 0; at.current.start = performance.now() / 1000 + .8;
    const seen = new IntersectionObserver(([e]) => { cancelAnimationFrame(raf); if (e.isIntersecting) { at.current = { start: performance.now() / 1000 + .5, hit: null }; raf = requestAnimationFrame(tick); } });
    const mix = (a, b, k) => a + (b - a) * k, arc = (a, b, k, up) => [mix(a[0], b[0], k), mix(a[1], b[1], k) - Math.sin(k * Math.PI) * up];
    function tick() {
      const now = performance.now() / 1000, a = at.current; let t = (now - a.start) / FLIGHT, p;
      if (a.hit) {
        const k = (now - a.hit.when) / .9; p = arc(a.hit.from, a.hit.to, Math.min(1, k), a.hit.out && !a.hit.hit ? 20 : 90);
        if (k > REST) { at.current = { start: now + .3, hit: null }; setDown(false); setSwing(''); }
      } else if (t < 0) p = FROM;
      else if (t < .55) p = arc(FROM, PITCH, t / .55, 14);
      else p = arc(PITCH, [505, 222], Math.min(1.35, (t - .55) / .6), 26);
      if (!a.hit && t > 1.35) at.current = { start: now + REST / 2, hit: null };           // left alone: it goes past, no harm done
      el.setAttribute('transform', `translate(${p[0].toFixed(1)} ${p[1].toFixed(1)}) rotate(${(now * 400) % 360})`);
      raf = requestAnimationFrame(tick);
    }
    seen.observe(el.ownerSVGElement);
    return () => { cancelAnimationFrame(raf); seen.disconnect(); };
  }, []);
  const hit = () => {
    const a = at.current, now = performance.now() / 1000, still = !a.start;
    if (a.hit) return;
    const t = (now - a.start) / FLIGHT, off = still ? (Math.random() - .5) * .5 : (t - .8) * FLIGHT;
    if (!still && t < .3) return;                                                          // too early to count as a swing
    const r = result(off, Math.random());
    if (!still) at.current = { ...a, hit: { ...r, when: now, from: BAT } };
    setSwing('swing'); if (still) setTimeout(() => setSwing(''), 700);
    setDown(!!r.out && r.to[0] < 600);
    setScore(s => (s.wickets >= 3 ? { runs: r.runs ?? 0, wickets: r.out ? 1 : 0, text: r.text } : { runs: s.runs + (r.runs ?? 0), wickets: s.wickets + (r.out ? 1 : 0), text: r.text }));
  };
  const [mine, theirs] = shirts;
  return (
    <div className="street">
      <button type="button" className="street-tap" onPointerDown={e => { e.preventDefault(); hit(); }} onClick={e => { if (!e.detail) hit(); }} aria-label="Swing the bat">
        <svg viewBox="0 0 1200 360" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
          <g className="far">
            <path d="M0 200h90v-60h60v-46h74v70h70v-34h96v70h70v-90h34v-18h22v18h30v90h90v-46h70v46h110v-84h90v84h80v-30h114v200H0Z" />
            <g className="lit"><path d="M106 160h12v14h-12zM170 116h12v14h-12zM196 116h12v14h-12zM322 150h12v14h-12zM660 172h12v12h-12zM850 138h12v14h-12zM880 138h12v14h-12z" /></g>
          </g>
          <path d="M330 78Q560 128 830 58T1200 92" className="wire" /><path d="M330 92Q560 146 830 72T1200 108" className="wire" />
          <g className="lamp"><path d="M330 290V56h44" fill="none" strokeWidth="9" /><path d="M362 50h40l8 14h-56Z" /><path className="beam" d="M358 64h48l150 226H210Z" /></g>
          <rect x="0" y="282" width="1200" height="78" className="road" /><path d="M0 285h1200" className="kerb" /><path d="M40 330h70M200 330h70M360 330h70M520 330h70M680 330h70M840 330h70M1000 330h70M1160 330h40" className="dash" />
          <g transform="translate(1036 0)">
            <path d="M0 284V28H176V284Z" className="house" /><path d="M-8 28H184V16H-8Z" className="house-2" /><path d="M0 156H176" className="house-line" />
            <g className="win"><path d="M22 52h44v50H22zM104 52h44v50h-44zM22 180h44v50H22z" /><path d="M44 52v50M22 77h44M126 52v50M104 77h44M44 180v50M22 205h44" /></g>
            <path d="M98 108h58v26H98ZM106 108v26M116 108v26M126 108v26M136 108v26M146 108v26" className="house-line" fill="none" /><path d="M104 284V186h46v98Z" className="door" />
            <text x="88" y="150" textAnchor="middle" className="sign">Sixes here are out</text>
          </g>
          <ChaiStall x={56} y={288} />
          <Tipsy x={446} y={318} />
          <Bricks x={536} y={302} down={down} />
          <g className={swing}><g className="pose-a"><Friend x={596} y={304} pose="bat" shirt={mine} cap={theirs} /></g><g className="pose-b"><Friend x={596} y={304} pose="hit" shirt={mine} cap={theirs} /></g></g>
          <Friend x={790} y={306} pose="field" shirt="#eab747" shorts="#14213d" skin="#6f4327" flip /><Friend x={926} y={302} pose="bowl" shirt="#c53524" shorts="#fcf6e7" skin="#a5714b" flip />
          <g ref={ball} transform="translate(905 118)"><circle r="9" fill="#d4e157" stroke="#7c8a1d" strokeWidth="1.5" /><path d="M-8-3Q0 2-3 8M8 3Q0-2 3-8" stroke="#fff" strokeWidth="1.8" fill="none" /></g>
        </svg>
      </button>
      <p className="street-score" role="status"><b>{score.runs}/{score.wickets}</b> {score.text}</p>
    </div>
  );
}
