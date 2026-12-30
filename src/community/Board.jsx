/* The Community notice board: ten posters, one per feature, each painted in one team's colours. What can be used now is a link; what cannot says "Coming soon". */
import { BadgeArt, Bricks, COLOURS, Friend, Jersey, Tipsy, Trophy } from '../shared/Art.jsx';

/* ---------- drawings. The part with class "mv" moves when the poster is pointed at; --mv says how ---------- */
const mv = (name, origin) => ({ className: 'mv', style: { '--mv': name, transformOrigin: origin } });
const Scene = ({ children, box = '0 0 160 130' }) => <svg className="poster-art" viewBox={box} aria-hidden="true">{children}</svg>;
const Tennis = ({ x, y, r = 9 }) => <g transform={`translate(${x} ${y})`}><circle r={r} fill="#dcec4f" stroke="#4b5710" strokeWidth="1.5" /><path d={`M${-r * .8} ${-r * .4}q${r * .8} ${r * .5} ${r * .3} ${r * 1.2}M${r * .8} ${-r * .4}q${-r * .8} ${r * .5} ${-r * .3} ${r * 1.2}`} stroke="#fff" strokeWidth="1.8" fill="none" /></g>;
const line = { stroke: '#1c1412', strokeWidth: 2.5, strokeLinejoin: 'round', strokeLinecap: 'round' };
const ART = {
  analyst: <Scene box="0 0 230 150"><Bricks x={26} y={146} /><Friend x={78} y={146} pose="bat" shirt="#c53524" shorts="#14213d" cap="#14213d" /><g {...mv('p-ball', '150px 70px')}><Tennis x={138} y={104} /></g>
    <g transform="translate(150 22)"><rect width="74" height="60" rx="3" fill="#20342c" {...line} /><path d="M10 48V34M24 48V22M38 48V28M52 48V12M64 48V20" stroke="#dcec4f" strokeWidth="7" /><path d="M37 60v64" stroke="#5a3316" strokeWidth="6" /></g></Scene>,
  clubs: <Scene><path d="M0 14Q80 26 160 14" fill="none" stroke="#fff" strokeWidth="3" /><g {...mv('p-sway', '80px 16px')}><svg x="8" y="12" width="72" height="70" viewBox="0 0 120 116"><Jersey team="csk" number="7" /></svg><svg x="80" y="12" width="72" height="70" viewBox="0 0 120 116"><Jersey team="rcb" number="18" look={2} /></svg></g><path d="M20 126h120V98H20Z" fill="#7d4d22" {...line} /><path d="M20 108h120" stroke="#1c1412" strokeWidth="2" /><path d="M72 98h16v12H72Z" fill="#eab747" {...line} /></Scene>,
  adda: <Scene><path d="M28 116h84v12H28Z" fill="#7d4d22" {...line} /><g {...mv('p-hit', '134px 92px')}><path d="M62 78 134 98" stroke="#b9834a" strokeWidth="10" strokeLinecap="round" /><path d="M46 46 78 55 66 103 34 94Z" fill="#a56b34" {...line} /><path d="M45 52 76 61M36 88 67 97" stroke="#eab747" strokeWidth="5" /></g><path d="M100 30q12-14 26-8M112 46q12-8 24-2" fill="none" stroke="#eab747" strokeWidth="4" strokeLinecap="round" /></Scene>,
  create: <Scene><g {...mv('p-sway', '28px 128px')}><path d="M28 128V10" stroke="#5a3316" strokeWidth="6" strokeLinecap="round" /><path d="M31 12q28-12 52 0t48 0v44q-24 12-48 0t-52 0Z" fill="#fcf6e7" {...line} /><path d="M81 20l5 10 11 1-8 8 2 11-10-5-10 5 2-11-8-8 11-1Z" fill="#c53524" /></g><svg x="66" y="52" width="90" height="78" viewBox="-50 -78 120 84"><Tipsy /></svg></Scene>,
  join: <Scene><path d="M36 126V18h70v108Z" fill="#5a3316" {...line} /><path d="M42 126V24h58v102Z" fill="#ffd98a" /><g {...mv('p-door', '42px 80px')}><path d="M42 126V24l40 10v98Z" fill="#0a5a47" {...line} /><circle cx="74" cy="82" r="3.5" fill="#eab747" /></g><path d="M44 130h60" stroke="#1c1412" strokeWidth="3" /><path d="M116 40h38v20h-24l-8 9v-9h-6Z" fill="#fcf6e7" {...line} /><path d="M124 50h22" stroke="#c53524" strokeWidth="4" strokeDasharray="4 4" /></Scene>,
  invite: <Scene><g {...mv('p-shake', '60px 80px')}><path d="M34 62h24l58-32v84L58 86H34Z" fill="#fcf6e7" {...line} /><path d="M34 62h24v24H34Z" fill="#14213d" {...line} /><path d="M42 86l8 30h16L58 86" fill="#c98b4b" {...line} /></g><path d="M128 50l18-10M132 72h22M128 94l18 10" stroke="#14213d" strokeWidth="6" strokeLinecap="round" /></Scene>,
  league: <Scene box="0 0 230 150"><svg x="66" y="2" width="100" height="125" viewBox="0 0 120 150"><g {...mv('p-lift', '60px 140px')}><Trophy /></g></svg><Friend x={36} y={148} pose="cheer" shirt="#eab747" shorts="#14213d" /><Friend x={196} y={148} pose="cheer" shirt="#c53524" shorts="#fcf6e7" skin="#6f4327" flip /></Scene>,
  predict: <Scene><g {...mv('p-coin', '80px 52px')}><circle cx="80" cy="52" r="36" fill="#eab747" {...line} /><circle cx="80" cy="52" r="28" fill="none" stroke="#8a5a12" strokeWidth="2.5" /><text x="80" y="68" textAnchor="middle" fontFamily="Barlow, sans-serif" fontWeight="700" fontSize="46" fill="#5a3a08">{'\u20b9'}</text></g><path d="M30 124q8-22 34-20l30 2q8 2 2 8H72M94 108l26-14q12-4 12 6l-34 24q-8 4-18 4H30Z" fill="#a5714b" {...line} /></Scene>,
  mock: <Scene><g transform="translate(14 74)">{[2, 1, 0].map(i => <g key={i} transform={`translate(${i * 4} ${i * 16})`}><path d="M0 8h76v28H0Z" fill="#8fc7a0" {...line} /><circle cx="38" cy="22" r="8" fill="#fcf6e7" stroke="#1c1412" strokeWidth="2" /></g>)}</g><g {...mv('p-lift', '122px 126px')}><path d="M122 76v50" stroke="#b9834a" strokeWidth="9" strokeLinecap="round" /><circle cx="122" cy="46" r="32" fill="#fcf6e7" {...line} /><text x="122" y="58" textAnchor="middle" fontFamily="Barlow, sans-serif" fontWeight="700" fontSize="34" fill="#c53524">100</text></g></Scene>,
  memes: <Scene><g {...mv('p-shake', '80px 64px')}><g transform="translate(2 8)"><path d="M0 0h72v64H40l-14 16V64H0Z" fill="#fcf6e7" {...line} /><svg x="8" y="4" width="56" height="56" viewBox="0 0 64 64"><BadgeArt id="duck" /></svg></g><g transform="translate(86 38)"><path d="M0 0h72v64H50v16L36 64H0Z" fill="#fcf6e7" {...line} /><svg x="8" y="4" width="56" height="56" viewBox="0 0 64 64"><BadgeArt id="goat" /></svg></g></g><path d="M80 22l-8 16h10l-8 16" fill="none" stroke="#fcf6e7" strokeWidth="5" strokeLinejoin="round" /></Scene>,
};

const SOON = 'Coming soon', OPEN = 'Open now';
/** n: how many old clubs this browser holds. */
const posters = n => [
  { id: 'analyst', team: 'csk', wide: true, title: 'Beat the Analyst', about: 'Real squads, one captain\u2019s decision. You against a model that has seen every IPL ball since 2008.', joke: 'You have a feeling. It has a database. Good luck.', state: OPEN, to: '#analyst', act: 'Take it on' },
  { id: 'clubs', team: 'mi', title: 'My Clubs', about: n ? `${n} saved ${n === 1 ? 'club' : 'clubs'} in this browser, chats and results included.` : 'Clubs you were in before the timeout are kept here. This browser has none.', joke: 'Every argument, preserved for the grandchildren.', state: OPEN, to: '#my-clubs', act: n ? 'Read old clubs' : 'Look anyway' },
  { id: 'adda', team: 'gt', title: 'Auction Adda', about: 'Watch the real IPL auction together, with predictions, receipts and a newspaper for everyone.', joke: 'Uncle bids on everything. Uncle owns nothing.', state: SOON, to: 'auction-adda.html', act: 'Read old parties' },
  { id: 'create', team: 'rcb', title: 'Create Club', about: 'A name, a flag and up to ten loud people.', joke: 'Founder. Captain. Also the one who owns the bat.', state: SOON, to: '#create', act: 'See the form' },
  { id: 'join', team: 'dc', title: 'Join Club', about: 'Open a friend\u2019s private link and take your seat.', joke: 'Reply \u201cbusy yaar\u201d first. Then join in four seconds.', state: SOON, to: '#join', act: 'See the form' },
  { id: 'invite', team: 'srh', title: 'Invite Friends', about: 'One private link for the whole gang. No phone numbers, no sign-up.', joke: 'Eleven said \u201cpakka\u201d. Four will come.', state: SOON },
  { id: 'predict', team: 'lsg', title: 'Match Predictions', about: 'Call the toss, the eleven and the score before the first ball.', joke: '\u201cI knew it\u201d is only valid before the match.', state: SOON },
  { id: 'league', team: 'kkr', wide: true, title: 'Friends Premier League', about: 'Fixtures, net run rate and play-offs for two to ten friends.', joke: 'The final is on Sunday. Somebody\u2019s cousin is also getting married on Sunday.', state: SOON },
  { id: 'mock', team: 'rr', title: 'Mock Auction', about: 'Build a squad with \u20b9100 crore you do not have.', joke: 'Spent forty crore on a finisher. Forgot the wicketkeeper.', state: SOON },
  { id: 'memes', team: 'pbks', title: 'Meme Battles', about: 'One ball, two memes. The club votes.', joke: 'Good-morning flowers from the family group do not qualify.', state: SOON },
];

export function Board({ clubs }) {
  return (
    <ul className="posters" aria-label="What the club can do">
      {posters(clubs).map((p, i) => {
        const [main, second, ink] = COLOURS[p.team];
        return (
          <li key={p.id} className={`poster ${p.wide ? 'wide' : ''}`} style={{ '--paint': main, '--trim': second, '--on': ink, '--i': i }}>
            <div className="poster-top">{ART[p.id]}<span className={`rubber ${p.state === OPEN ? 'open' : ''}`}>{p.state}</span></div>
            <div className="poster-words"><h2>{p.title}</h2><p>{p.about}</p><p className="joke">{p.joke}</p>
              {p.to && <a className={p.state === OPEN ? 'btn red' : 'btn line'} href={p.to}>{p.act}<span className="sr-only">: {p.title}</span></a>}</div>
          </li>
        );
      })}
    </ul>
  );
}
