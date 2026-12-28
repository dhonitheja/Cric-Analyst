/* What the commentator says. Written for this site: about the cricket, never about who anybody is. No page code, so tests run it in Node.
   Each block is a language and a tone; each row is what happened, then the lines for it. {me} is whoever is batting, {them} the bowling side. */
const B = {
  'english professional': {
    start: ['Good evening, and welcome. Conditions look fair and the outfield is quick.', 'Both sides are ready. Not many overs, and no time to settle.'],
    four: ['Beaten the field, and that is four.', 'Timed well. The fielder gave it up early.', 'Finds the gap and it races away.'],
    six: ['High, long, and into the stands.', 'Clean strike. Six from the moment it left the bat.', 'Made room and used all of it.'],
    sixes3: ['Three in a row. The field has nowhere left to go.'], dot: ['Good length, no run.', 'Defended. The bowler will take that.'], dots: ['The pressure is building with every dot ball.'],
    bowled: ['Through the gate and into the stumps.', 'Missed it, and the bowler did not.'], caught: ['Taken cleanly in the field.', 'In the air, and held.'], lbw: ['That looked plumb, and the finger goes up.'],
    'run out': ['A direct result of a run that was never there.'], stumped: ['Down the pitch, past the bat, and the keeper does the rest.'],
    golden: ['Gone first ball.'], duck: ['Out without scoring.'], wide: ['Too wide. An extra ball to come.'], 'no-ball': ['Overstepped. That will be a free hit.'],
    dropped: ['A chance, and it goes down.'], one: ['Worked away for a single.', 'One run, and the strike changes.'], two: ['Good running. They come back for the second.'],
    last: ['It has come down to the final ball.'], win: ['A well-judged win for {winner}.', 'The match goes to {winner}.'], big: ['A big win for {winner}. It was never close.'], chase: ['Target reached. {winner} did it with the bat.', '{winner} held their nerve in the chase.'], close: ['One run in it. You will not see many closer.'], tie: ['Scores level. Neither side deserved to lose.'],
  },
  'english funny': {
    start: ['Not many overs today. Legends have been made in fewer. So have excuses.', 'Pads on, plans ready, plans about to be ignored.'],
    four: ['That ball has filed for a change of address.', 'The fielder dived for the photograph.', 'Four. The boundary rope felt that one.', 'Fielder and ball had a long-distance relationship. It is over.'],
    six: ['That one needs a visa.', 'Somebody\u2019s balcony just became a collector\u2019s item.', 'The ball has gone to meet its family.', 'Aunty on the second floor has kept the ball. Match may be delayed.'],
    sixes3: ['Someone check whether the bowler is still employed.', 'Three sixes. The scorer has asked for a bigger pencil.'],
    dot: ['The bat and the ball are still being introduced.', 'Nothing. Beautiful, elegant nothing.', 'That shot will look lovely in slow motion. And only there.'], dots: ['Brother, this is T20. The Test match is tomorrow.', 'The scoreboard has gone to get chai.'],
    bowled: ['The stumps have officially left the group chat.', 'The bails wanted to see the world.', 'Bat went one way, ball went home.'], caught: ['Straight to the only person who was awake.', 'Lovely height. Shame about the hands under it.'],
    lbw: ['The leg has pleaded guilty.', 'A brave use of the shin. Not a legal one.'], 'run out': ['Somebody said yes. They meant maybe.', 'That run existed only in one imagination.'], stumped: ['Went for a walk. The keeper locked the door.'],
    golden: ['Bro came for the opening ceremony.', 'Confidence lasted exactly one delivery.'], duck: ['Quack. Next.', 'The scorer has drawn a very neat zero.'],
    wide: ['That one was addressed to first slip.', 'Google Maps could not find the pitch.'], 'no-ball': ['The bowler needed a longer room.'], dropped: ['Butter chicken hands detected.', 'Had it. Had it. Had it. Did not have it.'],
    one: ['A single. The savings account of cricket.', 'One run. Somebody\u2019s fitness app is thrilled.'], two: ['Two runs, and one of them was a surprise.'],
    tip: ['One tip, one hand, zero mercy.', 'Colony law has been applied.'], building: ['Hit the building. The building is out of the game, and so are you.', 'Direct hit on the third floor. That is out, and also probably a conversation.'],
    window: ['Glass broken. Everybody run in different directions.', 'That is four runs off the score and one month off the pocket money.'], alone: ['Last man standing. Partner is at home finishing homework.'],
    last: ['One ball left. Nobody is breathing. The dog is not breathing.', 'Final ball. Drop your chai carefully.'], win: ['{winner} wins. The trophy is a plastic chair and it is glorious.', '{winner} wins, and will mention it at every wedding from now on.'],
    big: ['The winning margin has its own postcode.', '{loser} needed a longer match. About a week longer.'], chase: ['Target chased. {loser} has asked for a bigger one next time.', 'Chase complete. The calculator can go home.'],
    close: ['Even the calculator is crying.', 'One run! Check the scorebook. Check the scorer.'], tie: ['A tie. Everybody pays for their own samosa.'], beat: ['Screenshot taken. Friendship under review.'], losing: ['Management has started looking for a new captain.'],
    away: ['Wi-Fi suddenly remembered its responsibilities.', 'The router has declared the innings.'],
  },
  'english savage': {
    start: ['Somebody is about to need an excuse. Start writing it now.'], four: ['The bowler has just been marked absent.', 'Fetch that. No, further.'], six: ['That was not bowling, that was catering.', 'The bowler has been asked to bring their own ball next time. And a map.'],
    sixes3: ['This over is being investigated by the consumer court.', 'Even the bowling machine has offered to step in.'], dot: ['A swing with the confidence of a six and the result of a sneeze.', 'The ball is fine. Thank you for asking.'],
    dots: ['We have seen parked cars with a better strike rate.', 'At this rate the innings finishes on Thursday.'], bowled: ['There was a gap between bat and pad. A family of four has moved in.', 'The stumps asked for protection and got a spectator.'],
    caught: ['Catching practice, kindly sponsored by {me}.'], lbw: ['Missed with the bat, middled with the knee.'], 'run out': ['Quick between the wickets. Just not quick between these wickets.'], stumped: ['Out of the crease, out of ideas, out.'],
    golden: ['Out after one ball. The walk was longer than the innings.', 'Bat still has the price tag on.'], duck: ['Zero. A round, complete, finished piece of work.'], wide: ['Bowling to a batter in the next colony.', 'The return crease has filed a missing person report.'],
    'no-ball': ['Overstepped. Ambition was never the problem.'], dropped: ['Those hands are strictly for decoration.', 'Could not catch a bus at the terminus.'], one: ['One run. Try to contain yourselves.'],
    building: ['Aimed for the stars, hit Mr Sharma\u2019s kitchen. Out.'], window: ['Congratulations. You have bought a window.'], last: ['Final ball. One of you is about to be a story.'],
    win: ['{winner} wins. {loser} would like the pitch, the light and the ball tested.', '{winner} wins. {loser} has muted the group.'], big: ['{loser} was closer to the car park than to the target.'], chase: ['{loser} set a target. {winner} took it as a suggestion.'], close: ['Lost by one. That single you refused sends its regards.'], beat: ['{loser} has requested a change of opponent.'],
    losing: ['Five defeats. The bat has asked for a transfer.'], away: ['Losing, and now offline. What a coincidence.'],
  },
  'hinglish professional': { start: ['Swagat hai. Chhota sa match, mauka sirf ek.'], four: ['Gap mila, aur gend seema rekha ke paar.'], six: ['Lamba, uncha, aur seedha chhakka.'], bowled: ['Gend andar aayi aur stumps bikhar gaye.'], win: ['{winner} ki shandaar jeet.'], big: ['Bada antar. {winner} ki aasaan jeet.'], chase: ['Lakshya poora. {winner} ne match jeet liya.'], close: ['Sirf ek run ka antar.'], tie: ['Score barabar. Match tie.'], last: ['Aakhri gend. Sab kuch isi par.'] },
  'hinglish funny': {
    start: ['Chalo bhai, bat mera hai toh pehle batting meri.', 'Thode hi over hain, dimaag lagao. Thoda sa bhi chalega.'], four: ['Chauka! Fielder abhi bhi loading ho raha hai.', 'Gend gayi, fielder ki izzat bhi saath gayi.'], six: ['Chhakka! Padosi ki chhat pe parcel deliver ho gaya.', 'Itna door? Gend lene auto karna padega.'],
    sixes3: ['Bowler hai ya ball delivery service?', 'Teen chhakke! Bowler ko koi paani pilao, aur chhutti bhi do.'], dot: ['Bhai, hawa ko kyun maar raha hai?', 'Bat ghuma, gend muskurayi.'], dots: ['Bhai, batting kar raha hai ya attendance laga raha hai?', 'Yeh match hai ya meditation?'],
    bowled: ['Danda ud gaya, sapna bhi.', 'Stumps bole: hum chale.'], caught: ['Haath mein de diya. Prasad hai kya?'], lbw: ['Pair beech mein, umpire ki ungli upar.'], 'run out': ['Haan-na-haan-na mein wicket gaya.'], stumped: ['Ghoomne nikle the, keeper ne taala laga diya.'],
    golden: ['Aaya, dekha, gaya.', 'Chai garam thi, bhai uske thande hone se pehle wapas.'], duck: ['Anda. Ab omelette bana lo.'], wide: ['Bhai, pitch idhar hai.'], 'no-ball': ['Line cross! Free hit ki party.'], dropped: ['Haath mein makkhan laga ke aaya hai.', 'Catch chhoda ya Tata bye-bye kiya?'],
    one: ['Ek run. Boond boond se sagar.'], tip: ['Ek tip, ek haath, seedha pavilion.'], building: ['Building pe laga, out! Sharma ji balcony mein aa gaye hain.'], window: ['Kaanch toota! Sab bhaago!'], alone: ['Akela sher. Partner tuition gaya hai.'],
    last: ['Aakhri gend. Mummy bhi khidki se dekh rahi hain.'], win: ['{winner} jeet gaya! Samose {loser} ki taraf se.'], big: ['Itna bada antar? {loser} ko calculator nahi, doorbeen chahiye.'], chase: ['Target khatam, {loser} ke bahaane shuru.'], tie: ['Match tie! Samose aadhe-aadhe.'], close: ['Ek run se! Dil todne ka naya tareeka.'], beat: ['Dosti apni jagah, screenshot apni jagah.'], losing: ['Captain badlo, ya WhatsApp group ka naam badlo.'], away: ['Haarte hi network chala gaya. Wah.'],
  },
  'hinglish savage': { six: ['Bowler, thank you. Itni achhi feeding toh nani bhi nahi karti.'], dots: ['Isse tez toh sarkari file chalti hai.'], bowled: ['Bat tha haath mein ya chhatri?'], golden: ['Pad bandhne mein zyada time laga tha.'], wide: ['Yeh ball agle match ke liye thi kya?'], win: ['{winner} jeeta. {loser} bolega light kharab thi.'], big: ['{loser} khelne aaya tha ya match dekhne?'], chase: ['{loser} ne target diya tha ya discount?'] },
  'telugu professional': { start: ['Swagatham. Chinna match, prathi banthi mukhyam.'], four: ['Gap lo nunchi vellindi, naalugu parugulu.'], six: ['Adbhutamaina shot, aaru parugulu.'], bowled: ['Banthi nera stumps ki thagilindi.'], win: ['Match {winner} sontham.'], big: ['Chala pedda theda. {winner} sulabha vijayam.', '{winner} ghana vijayam.'], chase: ['Lakshyam purthi. {winner} vijayam.'], close: ['Okka parugu theda matrame.'], tie: ['Scorelu samanam. Match tie.'], last: ['Chivari banthi. Antha deeni meede.'] },
  'telugu funny': {
    start: ['Anna, cricket aaduthunnava leka time pass chesthunnava?', 'Konni overle, excuses matram pedda list.'], four: ['Boundary! Fielder inka google lo vethukuthunnadu.', 'Banthi velipoyindi, fielder nilabadipoyadu.'], six: ['Sixer! Banthi pakka veedhi lo dorukuthundi.', 'Antha dooram kottaka, banthi evaru thestharu anna?'],
    sixes3: ['Moodu sixlu! Bowler ki konchem majjiga ivvandi.'], dot: ['Bat teesukochav kada, konchem use cheyyi anna.', 'Gaali ki baaga kottav.'], dots: ['Anna, idi T20. Test match repu.', 'Score board nidra poyindi.'], bowled: ['Vicketlu egiripoyayi, nammakam kuda.'], caught: ['Chethilo pettesav kada anna.'],
    lbw: ['Kaalu aduddam vachindi, umpire velu paiki vellindi.'], 'run out': ['Parugu undi anukunnav, ledu.'], golden: ['Vachadu, chusadu, vellipoyadu.'], duck: ['Sunna. Kani chala andamaina sunna.'], wide: ['Anna, pitch ikkada undi.'], dropped: ['Chethulaki noone raasava?'], one: ['Okka parugu. Adhe chaalu ippudu.'],
    building: ['Building ki thagilindi, out! Uncle bayataki vachesaru.'], window: ['Addham pagilindi! Andaru parigettandi!'], last: ['Chivari banthi! Oopiri pattukondi.'], win: ['{winner} gelichadu! Biryani {loser} kharchu.'], big: ['Intha theda na? {loser} ki calculator kadu, binoculars kavali.'], chase: ['Target ayipoyindi, {loser} excuses modalayyayi.'], tie: ['Match tie! Biryani sagam sagam.'], close: ['Okka parugu! Ayyo ayyo.'], losing: ['Captain ni maarchandi ra babu.'], away: ['Odipothunte network poyindi. Bhale undi.'],
  },
  'telugu savage': { six: ['Ee bowling ki bat avasaram ledu, spoon chaalu.'], sixes3: ['Bowler anna, ground lo unnava leka canteen lo unnava?'], dots: ['Ee speed lo aadithe match Sankranthi ki ayipothundi.'], bowled: ['Bat pattukunnava leka photo ki pose ichava?'], golden: ['Pads kattukodaniki ekkuva time pattindi.'], win: ['{winner} gelichadu. {loser} pitch baaledu antadu.'], big: ['{loser} aadadaniki vachada leka chudadaniki vachada?'], chase: ['{loser} ichindi target aa, discount aa?'] },
  roast: {
    six: ['{them}, that ball had a delivery fee and you paid it.'], dots: ['{me}, the ball has asked if you two are strangers.'], golden: ['{me} has the innings of a mayfly.'], duck: ['{me} opened the account and closed the branch.'], bowled: ['{me}, the stumps are behind you. They were behind you. They are now everywhere.'],
    wide: ['{them} is bowling to people we cannot see.'], dropped: ['{them}, hands are the bits at the end of your arms.'], win: ['{loser} played with heart. Skill was unavailable.'], close: ['{loser}, one run. You will remember this in the shower.'],
  },
};
export const TONES = { professional: 'Professional', funny: 'Funny', savage: 'Savage' };
export const LANGS = { english: 'English', hinglish: 'Hinglish', telugu: 'Telugu' };
export const ALL = Object.entries(B).flatMap(([k, rows]) => Object.entries(rows).flatMap(([event, lines]) => lines.map(text => ({ k, event, text }))));

/** The next line for something that happened. used: the last few lines said, so none comes straight back. */
export function line(event, { tone = 'funny', lang = 'english', roast = false } = {}, names = {}, used = [], roll = Math.random) {
  const win = event === 'big' || event === 'chase', at = k => [...(B[k]?.[event] ?? []), ...(win ? B[k]?.win ?? [] : [])], own = at(`${lang} ${tone}`);
  let list = own.length ? own : at(`${lang} funny`).length && tone !== 'professional' ? at(`${lang} funny`) : at(`english ${tone}`).length ? at(`english ${tone}`) : tone === 'professional' ? [] : at('english funny');
  if (roast) list = [...list, ...at('roast')];
  if (own.length === 1 && tone === 'savage') list = [...list, ...at(`${lang} funny`)];                  // one line on its own would come up every time
  const fresh = list.filter(l => !used.includes(l)), from = fresh.length ? fresh : list.length > 1 ? list.filter(l => l !== used.at(-1)) : [];
  if (!from.length) return null;
  const raw = from[Math.floor(roll() * from.length)];
  return { raw, text: raw.replace(/\{(\w+)\}/g, (_, k) => names[k] ?? 'They') };
}

/** What a finished ball was, for the commentator. log: this innings so far, this ball last. */
export function eventOf(r, log, faced) {
  if (r.fine) return 'window';
  if (r.wicket) return faced === 1 && log.at(-1) ? 'golden' : r.wicket === 'hit the building' ? 'building' : r.wicket === 'one tip, one hand' ? 'tip' : r.wicket === 'played on' ? 'bowled' : r.wicket;
  if (r.runs === 6) return log.slice(-3).length === 3 && log.slice(-3).every(b => b.r === 6 && !b.w) ? 'sixes3' : 'six';
  if (r.extra) return r.extra;
  if (r.dropped) return 'dropped';
  if (r.boundary) return 'four';
  if (!r.runs) return log.slice(-3).length === 3 && log.slice(-3).every(b => !b.r && !b.x && !b.w) ? 'dots' : 'dot';
  return r.runs === 1 ? 'one' : r.runs === 2 ? 'two' : 'three';                                      // nobody has a line for three
}

/** What a finished match was, for the commentator. result: from the match engine, 'by 3 runs' or 'by 1 wicket'. A win by a run a ball or more is a big one, unless one hit could still have changed it. */
export function endOf({ winner, text }, overs) {
  if (winner === null) return 'tie';
  const [, by, how] = /^by (\d+) (run|wicket)/.exec(text);
  return how === 'wicket' ? 'chase' : by === '1' ? 'close' : by > 6 && by >= overs * 6 ? 'big' : 'win';
}
/** Whether one hit can still win or tie it. The innings may be on its last ball with the match long gone. */
export const alive = (set, runs) => set - runs <= 6;
/** The site's slogan is about its usual match of two overs. A picture of another match says what that one was. */
export const slogan = overs => ['Big Talk.', ['One Over.', 'Two Overs.', 'Three Overs.', 'Four Overs.', 'Five Overs.'][overs - 1]].filter(Boolean).join(' ');

/** A headline for two rivals, from the matches they really finished. r: see rivalries(). */
export function headline(r) {
  const me = r.me, them = r.computer ? 'The computer' : r.name, n = r.streak.n, last = r.games[0];
  if (r.won === r.lost && r.played > 1) return `${r.won} each. Neither ${me} nor ${them} will stop talking about it.`;
  if (r.streak.won === true && n >= 3) return `${them} has requested a change of opponent.`;
  if (r.streak.won === false && n >= 3) return `${me} says it was the pitch. All ${n} times.`;
  if (last.text === 'by 1 run') return 'One run in it. Both sides have asked for a recount.';
  if (r.won > r.lost) return `${them} is one good excuse away from a rematch.`;
  if (r.won < r.lost) return `${me} is rebuilding. Please hold.`;
  return 'Nobody won. Everybody has a theory.';
}
/** The front page for one result. */
export function frontPage(m) {
  if (m.winner === null) return { head: `${m.sides[0].name} and ${m.sides[1].name} finish level`, deck: 'Both captains claim a moral victory. Chai served.' };
  const w = m.sides[m.winner], l = m.sides[1 - m.winner], gap = Math.abs(w.runs - l.runs);
  const deck = l.golden ? `${l.name} blames the sun, the wind and one very quick duck.` : m.lastBall && gap <= 6 ? 'Match goes to the last ball. Neighbours complain about the noise.' : m.text === 'by 1 run' ? `${l.name} has asked to see the scorebook.`
    : l.sixes === 0 && w.sixes ? `${l.name} has officially requested an investigation into the pitch.` : `${l.name} promises a full review, starting with the bat.`;
  return { head: `${w.name} defeats ${l.name} ${m.text}`, deck };
}
export const BALL_JOKES = ['Oi. That is the match ball.', 'Do not polish it on the trousers. Those are new.', 'One more tap and it is a free hit.', 'Ball tampering has been noted by the third umpire.', 'It has been through a window today. Be gentle.', 'Out! Caught fiddling at silly homepage.'];
