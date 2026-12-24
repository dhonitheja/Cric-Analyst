/* The roast desk. It reads what a franchise has really done today and picks a line that fits. Written for this site: about money, squads and
   management, never about who anybody is. {fan}: that team's supporters in the room. {p} the player, {t} the team, {c} the price, {n} a count. */
import { TEAMS, MOODS, ROLES } from './engine.js';
import { SHORT } from '../analyst/helpers.js';

export const TONES = { friendly: 'Friendly roast', savage: 'Savage roast', pro: 'Professional commentary' };
export const LANGS = { english: 'English', hinglish: 'Hinglish', telugu: 'Telugu' };
export const crore = n => (n < 100 ? `\u20b9${n} lakh` : `\u20b9${+(n / 100).toFixed(2)} crore`);

const B = {
  'english friendly': {
    buy: ['{fan}, your team has made a decision. Whether it was a good one is a separate meeting.', '{p} to {t}. Somewhere, a jersey printer is smiling.', '{c} for {p}. {fan} is nodding slowly, which is never a good sign.', 'Sold. {t} have {p}, and {fan} has a new favourite player as of nine seconds ago.', 'Paddle up, brain to follow. {p} joins {t}.', '{fan}, act natural. Your team is watching you react.', '{t} got their man. Or at least a man.', 'That is {p} for {t}. The spreadsheet has no comment.'],
    bats: ['{fan}, congratulations! Bowling is apparently optional.', 'Batter number {n} for {t}. Who is going to bowl, the team owner?', '{t} plan to win every match 240 to 239.', 'Another batter. The bowling machine has been registered as an all-rounder.'],
    bowls: ['Bowler number {n} for {t}. Runs will be collected through public donation.', '{fan}, your team will defend anything. First they need something to defend.', '{t} are buying bowlers like there is a festival discount.'],
    keeps: ['Planning to open a wicketkeeping university?', 'Keeper number {n} for {t}. Every fielder gets gloves this year.', '{fan}, at this point the stumps have a security team.'],
    overseas: ['Overseas signing number {n}. {t} need a travel desk.', '{t} now have more passports than bowling plans.', '{fan}, brush up on time zones. Your squad lives in all of them.'],
    big: ['Financial planning has officially left the auction.', '{c}. {fan}, please sit down before you check the remaining purse.', '{t} just paid {c}. The calculator has asked for overtime.', 'For {c}, {p} had better park the team bus as well.'],
    broke: ['Finance department has officially resigned.', 'UPI payment declined. {t} should contact their bank.', '{fan}, your team has reached the window-shopping stage.', '{t} have enough left for two net bowlers and a packet of biscuits.'],
    cheap: ['{p} at {c}. {t} may have accidentally done something clever.', '{fan}, quietly walk away. Nobody has noticed this price.', 'A bargain. {t} will now explain that this was always the plan.'],
    veteran: ['Experience certificate verified. Welcome aboard, {p}.', '{t} buy {p}. The dressing room stories alone are worth the money.', 'Experience level unlocked. Youngsters can apply next year.'],
    first: ['{t} are finally awake.', 'First purchase for {t}. {fan} can stop refreshing the page.'],
    war: ['{t} wanted {p} badly. The accountant wanted them to stop.', 'That bidding was not about cricket after a point.'],
    unsold: ['No bids for {p}. The room suddenly found its phones very interesting.', '{p} goes unsold. Ten teams, one collective shrug.', 'Unsold. Expect a phone call when somebody pulls a hamstring.', 'Silence for {p}. Even the hammer looked away.'],
  },
  'english savage': {
    buy: ['{fan}, your management saw {p}, saw the price, and pressed yes anyway.', '{t} have a strategy. It is locked in a cupboard and nobody has the key.', '{c}. That table has one laptop and it is playing cricket highlights.', '{fan}, denial is free. {p} was {c}.', 'Somebody at the {t} table leaned on the paddle again.', '{t} bought {p} with the confidence of a person who has not read the squad list.'],
    bats: ['Batter number {n}. {t} think a death over is a type of film.', '{fan}, 250 on the board and 251 on theirs. Book early.'],
    bowls: ['Bowler number {n}. {t} have decided that 90 all out is a total.', '{t} will bowl beautifully, twice, because the batting will not last long.'],
    keeps: ['Keeper number {n}. {t} are guarding the stumps from their own top order.', 'More gloves. Zero answers.'],
    overseas: ['Overseas number {n}. Only four can play. {fan}, please pass this on to the table.'],
    big: ['{c}. The purse did not leave quietly. It screamed.', 'Half the money, one player, no plan. A classic {t} trilogy.', '{fan}, that was not a bid. That was a cry for help worth {c}.'],
    broke: ['{t} are now attending as spectators.', '{fan}, your team is one bid away from sharing a paddle.'],
    cheap: ['{p} for {c}. Even {t} could not ruin this one.', 'A good buy by {t}. Check whether the paddle was stolen.'],
    veteran: ['{t} are building for the future. The future being this Thursday.', '{t} saw the word rebuild and heard reunion.'],
    first: ['{t} have bought somebody. We had started a missing person report.'],
    war: ['Two tables, one ego, and {t} got the bill.'],
    unsold: ['Unsold. Ten analysts looked at {p} and all ten checked the time.', 'No bids. {fan}, even your team said no, and your team says yes to everything.'],
  },
  'english pro': {
    buy: ['{p} goes to {t} for {c}.', '{t} secure {p} at {c}.', 'The hammer falls at {c}. {p} joins {t}.'], bats: ['{p} is batter number {n} bought by {t} today. Their bowling still needs attention.'], bowls: ['{t} add bowler number {n} today in {p}. Batting cover comes next.'],
    keeps: ['{t} now have {n} wicketkeepers from this auction.'], overseas: ['{p} is overseas purchase number {n} for {t} today. Only four can play at once.'], big: ['A major outlay by {t}: {c} for {p}.'], broke: ['{t} have little left to spend after buying {p} for {c}.'],
    cheap: ['{t} land {p} at the base price of {c}.'], veteran: ['{t} add experience in {p}, with {n} IPL seasons behind them.'], first: ['{t} open their account with {p} at {c}.'], war: ['A long contest ends with {t} taking {p} for {c}.'], unsold: ['{p} goes unsold.', 'No bid for {p} at the base price.'],
  },
  'hinglish friendly': {
    buy: ['{fan}, badhai ho! Ladka mil gaya, plan abhi dhoondh rahe hain.', '{p} ab {t} mein. Jersey ka order de do.', '{c} mein {p}. Mummy se poocha tha kya?', '{t} ne paddle utha diya. Ab sochne ka kaam {fan} karega.', 'Hathoda gira, {fan} ka dil bhi thoda sa.', '{p} aa gaya! {fan}, ab photo ke saath status lagao.'],
    bats: ['Batter number {n}. Bowling kaun karega, team ka malik?', '{fan}, 250 banayenge, 251 khayenge.', 'Itne batter? Yeh team hai ya batting ki queue?'], bowls: ['Bowler number {n}. Run WhatsApp pe forward karoge kya?', '{t} ke paas ab bowling hai, bas score nahi hoga.'],
    keeps: ['Keeper number {n}! Dastane ki dukaan khol rahe ho?', 'Wicketkeeping ki coaching class shuru, {fan} pehla student.'], overseas: ['Videshi number {n}. Khelenge toh chaar hi, baaki ghoomne aaye hain?'],
    big: ['Bhai, pura budget ek bande pe laga diya?', '{c}! {fan}, paani piyo pehle.', 'Itne mein toh poori colony ka biryani party ho jata.'], broke: ['Purse khaali, sapne bhaari.', '{t} ab sirf dekhne aaye hain, khareedne nahi.', 'UPI fail. Dost se udhaar maang lo, {t}.'],
    cheap: ['{c} mein {p}? Kisi ko batana mat, {fan}.', 'Sasta, sundar, tikau. {t} ne kamaal kar diya.'], veteran: ['Team bana raha hai ya reunion plan kar raha hai?', 'Tajurba bolta hai. {p} ke paas poori library hai.'], first: ['Aakhir {t} jaag gaye!'], war: ['Yeh cricket nahi, zid thi.'],
    unsold: ['{p} unsold. Sab table pe achanak chai aa gayi.', 'Koi nahi bola. Hathoda bhi sharma gaya.', 'Unsold! Phone chalu rakhna, April mein call aayega.'],
  },
  'hinglish savage': {
    buy: ['{fan}, management ne aankh band karke paddle uthaya hai.', '{t} ki strategy: pehle khareedo, phir Google karo.', 'Plan A nahi tha, plan B bhi nahi. {p} aa gaya bas.'], bats: ['Batter number {n}. Bowling machine ko contract de do.'], big: ['{c}! Calculator ne resign kar diya.', '{fan}, EMI ki pehli kisht kab hai?'], broke: ['{t} ke purse mein ab sirf bill bacha hai.'], cheap: ['{t} ne sahi kaam kiya. Galti se hi sahi.'], veteran: ['Youngsters, agle saal aana. Is saal reunion hai.'], unsold: ['Das team, das bahane. {p} unsold.'],
  },
  'telugu friendly': {
    buy: ['{fan} anna, {p} vachesadu! Ippudu plan evaru chestharu?', '{c} ki {p}. Team kontunnava leka shopping chestunnava?', 'Paddle lepesaru. {fan}, ika nee prarthanalu modalu pettu.', '{t} ki {p}. Jersey order cheyyi {fan}!', 'Hammer padindi. {fan} gunde kuda konchem jaarindi.'],
    bats: ['Bowling evaru chestharu anna? Nuvvena?', 'Batter number {n}. {fan}, 300 target pedithe 301 defend chesthava?', 'Andaru batting ey! Banthi evaru vestharu?'], bowls: ['Bowler number {n}. Mari parugulu evaru teestharu anna?'], keeps: ['Keeper number {n}! Gloves shop pedthunnara?'], overseas: ['Foreign player number {n}. Aadedi naluguru matrame, {fan}.'],
    big: ['{c} aa? {fan}, konchem neellu thaagu.', 'Budget antha okkadi meede. Migatha team ki evaru istharu?', 'Ee dabbutho ooru antha biryani pettochu.'], broke: ['Ee budget ki biryani kuda raadhu anna.', 'Purse khaali. {t} ika choodataniki matrame.'], cheap: ['{c} ke {p}! {fan}, evariki cheppaku.', 'Bhale beram! {t} ki ee roju manchi roju.'],
    veteran: ['Anubhavam ekkuva, {p} ki swagatham.', 'Experience certificate chusaru, vayasu adagaledu.'], first: ['Hammayya, {t} nidra lechindi!'], war: ['Idi cricket kaadu, panthem.'], unsold: ['{p} unsold. Andaru okkasari phone chusukunnaru.', 'Evaru paddle ettaledu. Hammer ki kuda siggu vesindi.'],
  },
  'telugu savage': {
    buy: ['Management ki emaina plan undha, {fan}?', '{t} mundu kontaru, tarvatha alochistharu.'], bats: ['Batter number {n}. Bowling ki lottery teestharemo.'], big: ['{c}! Accountant inti ki vellipoyadu.'], broke: ['{t} purse lo ippudu gaali matrame undi.'], cheap: ['{t} manchi pani chesindi. Porapatuna.'], unsold: ['Padi team lu, padi saakulu. {p} unsold.'],
  },
  'hinglish pro': { buy: ['{p}, {c} mein {t} ke saath.'], unsold: ['{p} ke liye koi boli nahi.'], big: ['{t} ka bada kharcha: {p} ke liye {c}.'] },
  'telugu pro': { buy: ['{p} ni {t} {c} ki konnaru.'], unsold: ['{p} ki evaru bid veyaledu.'], big: ['{t} pedda kharchu: {p} kosam {c}.'] },
};
/** Each team's own running joke. */
const T = {
  csk: { english: ['Another one for the CSK family. The group photo needs a wider lens.', 'CSK bought calm in bulk again. {fan}, whistle at a reasonable volume.', 'CSK did not blink. CSK never blinks. It is mildly alarming.'], hinglish: ['CSK mein entry matlab ghar jaisa khana, {fan} khush.'], telugu: ['CSK lo cherithe family package anna.'] },
  dc: { english: ['Delhi have a new plan. {fan} has a folder of the old ones.', 'DC buy with hope. Hope has a no-trade clause.', 'Fresh start for Delhi. The annual kind.'], hinglish: ['Dilli walo, is baar pakka? {fan} har saal yahi bolta hai.'], telugu: ['Delhi ki malli kotha plan. {fan} ki malli kotha asha.'] },
  gt: { english: ['Gujarat did it so quietly that the auctioneer said thank you.', 'GT bought {p} the way others buy milk.', '{fan}, your team is so sensible it is hard to roast. Give us time.'], hinglish: ['Gujarat ne hisaab lagaya, phir hisaab ka hisaab lagaya.'], telugu: ['GT lekka chusi konnaru. {fan}, konchem gola cheyyandi.'] },
  kkr: { english: ['KKR smiled first and bid second. {fan}, check what they know.', 'Purple and gold and slightly mysterious. Standard KKR.', 'KKR turned a purchase into a film trailer.'], hinglish: ['KKR ki entry mein background music apne aap bajta hai.'], telugu: ['KKR konte trailer laaga untundi, {fan}.'] },
  lsg: { english: ['Lucknow bid very politely and still ruined somebody\u2019s evening.', 'After you, said LSG, and then took {p} anyway.', '{fan}, your team bids with manners and spends without them.'], hinglish: ['Pehle aap, pehle aap, aur {p} Lucknow ka.'], telugu: ['Lucknow maryadaga adigi, {p} ni teesukellindi.'] },
  mi: { english: ['MI have scouts in places Google Maps has not reached.', 'Mumbai start slowly every year, even at auctions. {fan} calls it tradition.', 'MI bought {p}. In three years everybody will want him back.'], hinglish: ['Mumbai ka plan: pehle paanch match haaro, phir dekho. {fan} taiyaar hai.'], telugu: ['MI modati matchlu evariko, tarvatha andariki, {fan}.'] },
  pbks: { english: ['Punjab bought {p}. {fan} has already designed next year\u2019s squad.', 'PBKS entered with a purse and left with a plot twist.', 'New season, new Punjab. {fan} keeps the receipts.'], hinglish: ['Punjab da swag alag, squad har saal alag.'], telugu: ['Punjab lo squad kante suspense ekkuva, {fan}.'] },
  rcb: { english: ['{fan}, RCB have bought {p}. Please begin this year\u2019s speech.', 'RCB fans have already made the edit. With slow motion.', 'A sensible RCB purchase would worry us, so relax, {fan}.'], hinglish: ['RCB ne kharida, {fan} ne trophy ki jagah saaf kar di.'], telugu: ['RCB kotha player, {fan} patha dialogue.'] },
  rr: { english: ['Rajasthan looked at a graph, and the graph said {p}.', 'RR bought potential again. {fan} hopes it arrives by April.', 'Somewhere in Jaipur a spreadsheet just high-fived another spreadsheet.'], hinglish: ['Rajasthan ka Excel bola, le lo. Le liya.'], telugu: ['RR Excel cheppindi, vallu konnaru, {fan}.'] },
  srh: { english: ['{fan}, set 300 or be bowled out for 90. SRH offer nothing in between.', 'SRH bought {p}. The scoreboard has asked for a third digit in bold.', 'Orange army, seat belts. {t} are shopping for sixes.'], hinglish: ['SRH: ya toh teen sau, ya phir teen over mein khatam.'], telugu: ['{fan}, 300 target pedithe 301 defend chesthava?', 'SRH ki moodu vandalu kottadam istam, aapadam kashtam.'] },
};
export const ALL = [...Object.values(B).flatMap(x => Object.values(x).flat()), ...Object.values(T).flatMap(x => Object.values(x).flat())];

const RECEIPT = {
  max: { friendly: ['{who} has temporarily left the discussion.', '{who}\u2019s calculator has been sent for service.'], savage: ['{who} valued him like a second-hand scooter. The market disagreed.', '{who} should not be allowed near a price tag again.'] },
  never: { friendly: ['Never lasted {ago}.', '{who} is now practising the words \u201cI always rated him\u201d.'], savage: ['Never. It is right there, in writing, {who}.'] },
  change: { friendly: ['{who}, the transfer window is open. Which jersey size?', 'Paperwork is ready, {who}. Sign here.'], savage: ['{who} is now officially a free agent. No franchise has shown interest.'] },
  unsold: { friendly: ['{who} forgot that ten people had paddles.'], savage: ['Unsold, said {who}. {c}, said the auction.'] },
  sure: { friendly: ['Definitely is a big word, {who}.', '{who}\u2019s sources have stopped answering calls.'], savage: ['{who}\u2019s inside information came from outside.'] },
};
const FAN = ['Confidence 100%. Statistical evidence pending.', '{who} says it is a great deal. The room has asked for a second opinion.', '{who} would applaud this team for buying a chair.'];
const pick = (list, seed, used) => { const fresh = list.filter(l => !used?.has(l)), from = fresh.length ? fresh : list; if (!from.length) return ''; const l = from[(Math.imul(seed + 7, 2654435761) >>> 0) % from.length]; used?.add(l); return l; };
export const names = l => (l.length < 2 ? l[0] ?? '' : l.length < 4 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : `${l.slice(0, 2).join(', ')} and ${l.length - 2} others`);
const put = (text, v) => text.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');

/** What stands out about a purchase, most striking first. [kind, count] */
export function reasons(s, i) {
  const l = s.lots[i]; if (!l.team) return [['unsold', 0]];
  const mine = s.lots.slice(0, i + 1).filter(x => x.team === l.team), of = r => mine.filter(x => x.player.role === r).length, purse = s.purses[l.team] ?? s.purse, spent = mine.reduce((n, x) => n + x.price, 0), away = mine.filter(x => x.player.overseas).length, out = [];
  if (purse && purse - spent < purse * .08) out.push(['broke', 0]);
  if (l.price >= 1500 || (purse && l.price >= purse * .35)) out.push(['big', 0]);
  if (l.player.role === 'keep' && of('keep') >= 3) out.push(['keeps', of('keep')]);
  if (l.player.role === 'bat' && of('bat') >= 3 && of('bat') > of('bowl') + of('all') + 1) out.push(['bats', of('bat')]);
  if (l.player.role === 'bowl' && of('bowl') >= 4 && of('bowl') > of('bat') + of('all') + of('keep') + 1) out.push(['bowls', of('bowl')]);
  if (l.player.overseas && away >= 5) out.push(['overseas', away]);
  if (l.player.seasons >= 12) out.push(['veteran', l.player.seasons]);
  if (l.price >= l.base * 8 && l.price >= 600) out.push(['war', 0]);
  if (l.price === l.base && l.player.seasons >= 4) out.push(['cheap', 0]);
  if (mine.length === 1) out.push(['first', 0]);
  return [...out, ['buy', 0]];
}
/** Lines for every finished player, in order, each used once before any comes back. The same for everybody with the same settings. */
export function roasts(s, { tone = 'friendly', lang = 'english' } = {}) {
  const used = new Set(), out = {};
  s.lots.forEach((l, i) => {
    const fans = s.order.filter(id => s.people[id].team === l.team && l.team && !s.people[id].left && !s.people[id].noRoast).map(id => s.people[id].name), all = reasons(s, i), v = { fan: names(fans), p: l.player.name, t: SHORT[l.team] ?? '', c: crore(l.price) };
    const from = (k, n) => { const own = B[`${lang} ${tone}`]?.[k] ?? [], more = tone === 'savage' || own.length < 2 ? B[`${lang} ${tone === 'pro' ? 'pro' : 'friendly'}`]?.[k] ?? [] : [], list = [...new Set([...own, ...more])], rest = list.length ? list : B[`english ${tone}`]?.[k] ?? []; return rest.filter(x => fans.length || !x.includes('{fan}')).map(x => [x, n]); };
    const kind = all.find(([k, n]) => from(k, n).some(([x]) => !used.has(x))) ?? all.at(-1), list = from(...kind).map(x => x[0]), first = pick(list, l.n * 31, used), lines = [put(first, { ...v, n: kind[1] })];
    if (l.team && tone !== 'pro') { const own = (T[l.team][lang] ?? T[l.team].english).filter(x => fans.length || !x.includes('{fan}')), fresh = own.filter(x => !used.has(x)); if (fresh.length) lines.push(put(pick(fresh, l.n * 17, used), v)); }
    out[l.n] = lines.filter(Boolean);
  });
  return out;
}
export const ago = ms => { const m = Math.round(ms / 6e4); return m < 1 ? 'less than a minute' : m === 1 ? 'one minute' : m < 60 ? `${m} minutes` : `${Math.round(m / 60)} ${Math.round(m / 60) === 1 ? 'hour' : 'hours'}`; };
/** The words of a statement, as one sentence. */
export const claimText = c => ({ max: `${c.player.name} is not worth more than ${crore(c.max)}.`, never: `${SHORT[c.team]} will never buy ${c.player.name}.`, change: `If ${SHORT[c.team]} buy ${c.player.name}, I am changing teams.`, unsold: `${c.player.name} will go unsold.`, sure: `${c.player.name} is definitely going to ${SHORT[c.team]}.` }[c.kind]);
/** A receipt card: what was said, what happened, and one line. r: see receipts() in score.js. */
export function receipt(r, tone = 'friendly') {
  const { lot } = r, now = lot.team ? `${r.own ? `Their own team, ${SHORT[lot.team]},` : SHORT[lot.team]} bought ${lot.player.name} for ${crore(lot.price)}.` : `${lot.player.name} went unsold.`, set = RECEIPT[r.kind];
  return { when: `${ago(lot.at - r.at)} earlier`, said: claimText(r), words: r.words, now, line: tone === 'pro' ? 'The result did not match the statement.' : put(pick(tone === 'savage' ? [...set.savage, ...set.friendly] : set.friendly, r.id), { who: r.name, ago: ago(lot.at - r.at), c: crore(lot.price) }) };
}
/** For a supporter who praised their own team's purchase while most of the room did not. */
export const faith = (name, seed) => put(pick(FAN, seed), { who: name });
export function wouldLine(w, lot) {
  if (!w.asked) return '';
  if (lot.team && w.skip > w.buy) return `Apparently, ${w.skip} unemployed cricket ${w.skip === 1 ? 'expert' : 'experts'} would have managed this auction differently.`;
  if (lot.team && w.max && lot.price > w.max * 1.5) return `The room would have stopped at about ${crore(w.max)}. The room is not in charge of a franchise, luckily for the room.`;
  if (!lot.team && w.buy > w.skip) return `${w.buy} of you would have bought. None of you had a paddle.`;
  return lot.team ? 'For once, the room and the management agree. Take a screenshot.' : 'The room agrees with ten franchises. Suspicious.';
}
export const alarm = c => `${names(c.names)} went from happy to heartbroken in one purchase. ${SHORT[c.team]} support line is open.`;
/** One closing sentence for a person's newspaper, from what they really did. x: see person() in score.js. */
export function verdict(x) {
  const n = x.p.name;
  if (x.of > 1 && x.place === 1 && x.points) return `${n} finished top of the table and will be unbearable until March.`;
  if (x.receipts.length > 1) return `${n} made bold statements. The auction read every one of them and did the opposite.`;
  if (x.trust >= 3) return `${n} started the auction as a cricket analyst and finished as a motivational speaker.`;
  if (x.breakdowns >= 2) return `${n} does not support a team. ${n} survives one.`;
  if (x.asked >= 6 && x.right / x.asked < .3) return `${n} guessed with total confidence, which is a different thing from being right.`;
  if (x.chat + x.reacts < 3) return `${n} watched in silence, like a bank manager.`;
  if (x.approval !== null && x.approval >= 80) return `${n} approved of nearly everything. Management has sent a fruit basket.`;
  if (x.approval !== null && x.approval <= 30) return `${n} disagreed with the management all day and has not been offered the job.`;
  return `${n} arrived with opinions and left with more of them.`;
}
/** A joking verdict on a franchise's day, kept apart from its numbers. r: see report() in score.js. */
export function boss(r) {
  if (!r.buys.length) return 'Came for the snacks.';
  if (r.left !== null && r.left < 100) return 'Finance department has officially resigned.';
  const { bat, bowl, keep, all } = r.roles;
  if (keep >= 5) return 'Every ball will be collected cleanly. By somebody.';
  if (bat + keep > 2 * (bowl + all) && r.buys.length > 2) return 'Built to score 280 and concede 281.';
  if (bowl > bat + all + keep && r.buys.length > 2) return 'Will defend 120. Will also make 110.';
  if (r.approval !== null && r.approval >= 75) return 'The room approves. Suspicious, but fine.';
  if (r.approval !== null && r.approval <= 25) return 'The room would like to speak to the manager.';
  return 'There is a plan. We have been told there is a plan.';
}
export const moodLabel = k => `${MOODS[k][1]} ${MOODS[k][0]}`; export { TEAMS, ROLES };
