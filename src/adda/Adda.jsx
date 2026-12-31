/* Auction Adda: a watch party for the real IPL auction. The room's code is the address, so links and refreshes work. */
import { useEffect, useMemo, useState } from 'react';
import { Lobby, Kit, Start } from './Lobby.jsx';
import { Desk, useAutoLock } from './Desk.jsx';
import { Stage } from './Stage.jsx';
import { Battle, Card as Report, Fans, History, Tables, Talk } from './Panels.jsx';
import { Finale } from './Finale.jsx';
import { useBooks, useParty } from './useParty.js';
import { useHall } from './useHall.js';
import { cloudOn } from './cloud.js';
import { BattleBar, Compose, Dugout, NowBar, useNow } from './Memes.jsx';
import { Media } from './Post.jsx';
import { Meme, useKept } from './useMeme.js';
import { LIMIT } from './engine.js';
import { phase } from './meme.js';
import { incoming, install, watchInstall } from './shareIn.js';
import { kept, parties } from './room.js';
import { LANGS, TONES, roasts } from './lines.js';
import { Fan, Hammer, SOURCE, paint } from './Bits.jsx';
import { Logo } from '../shared/Art.jsx';
import { getMe } from '../shared/me.js';
import { when } from '../shared/safe.js';
import { ROOMS } from '../shared/paused.js';
import { CUT, cutOff, invitationIn, invitationLink } from '../rooms/invite.js';
import { PAGES, create, inviteOf, join, keepInvite, kindOf, leaveRoom, myRooms, newInvite, passHost, removeMember, roomOf } from '../rooms/live.js';

const read = ROOMS ? () => /^#room=([0-9a-f-]{36})$/.exec(location.hash)?.[1] ?? '' : () => /^#([A-Za-z]{6})$/.exec(location.hash)?.[1].toUpperCase() ?? '';
const useRoomOf = ROOMS ? useHall : useParty;       // the server's list, or the old way through the host's browser
const LINK = ROOMS ? '\n\nThe invitation link stops working too. For more friends the host makes a new one, and for a club presses "Invite the club" there again.' : '';
const LOST = 'Could not reach the server. Try again.';
const TABS = [['stage', 'Stage', '🔨'], ['memes', 'Memes', '🎭'], ['battle', 'Predict', '🎯'], ['talk', 'Chat', '💬'], ['teams', 'Teams', '📋'], ['fans', 'Fans', '😬'], ['finale', 'Awards', '🏆']];
const PREFS = 'adda-prefs', prefs = () => { try { return { tone: 'friendly', lang: 'english', mute: false, ...JSON.parse(localStorage.getItem(PREFS)) }; } catch { return { tone: 'friendly', lang: 'english', mute: false }; } };

/** onKick, onHost: with the server, seats and the host are its business and not an entry on the list. */
function Guests({ s, me, online, floats, boss, send, onKick, onHost, size, seats = [] }) {
  const [open, setOpen] = useState(false), all = s.order.filter(id => !s.people[id].left), door = seats.filter(p => !all.includes(p.who));      // at the door: they have a seat and can read, but have not said who they are
  const out = (id, name) => { if (confirm(`Remove ${name} from the party? They cannot come back with this browser.${LINK}`)) { if (onKick) onKick(id); else send({ k: 'kick', who: id }); } };
  return (
    <section className="hall" aria-labelledby="hall">
      <div className="hall-top"><h2 id="hall">In the hall</h2><p>{online.filter(id => all.includes(id)).length} of {all.length} here{size ? `, ${size - seats.length} seats free` : ''}{door.length > 0 && `, ${door.length} at the door`}</p>{boss && all.length + door.length > 1 && <button type="button" className="quiet" aria-expanded={open} onClick={() => setOpen(o => !o)}>Manage guests</button>}</div>
      <ul className="seats">{all.map(id => <li key={id}><Fan p={s.people[id]} online={online.includes(id)} float={floats.findLast(f => f.by === id)} you={id === me} /></li>)}</ul>
      {open && <ul className="manage">{all.filter(id => id !== me).map(id => <li key={id}><b>{s.people[id].name}</b><button type="button" onClick={() => send({ k: 'mute', who: id, on: !s.people[id].muted })}>{s.people[id].muted ? 'Let them talk' : 'Mute'}</button><button type="button" className="red" onClick={() => out(id, s.people[id].name)}>Remove</button>{onHost && <button type="button" onClick={() => { if (confirm(`Make ${s.people[id].name} the host? You stay in the party.${LINK}`)) onHost(id); }}>Make host</button>}</li>)}{door.map(p => <li key={p.who}><b>{p.name}</b><span>At the door, and can already read along</span><button type="button" className="red" onClick={() => out(p.who, p.name)}>Remove</button></li>)}</ul>}
    </section>
  );
}

/** Puts the party's app on the phone's home screen, where its share menu can find it. */
export function Install() {
  const [can, setCan] = useState(false), apple = /iPad|iPhone|iPod/.test(navigator.userAgent), here = matchMedia('(display-mode: standalone)').matches; useEffect(() => watchInstall(setCan), []);
  if (here) return null; if (can) return <div className="install"><button type="button" onClick={install}>Install Auction Adda</button><p className="fine">On Android it then appears in the share menu of Instagram, X and other apps.</p></div>;
  return <p className="fine">{apple ? 'On iPhone and iPad: Share, then Add to Home Screen. Apple does not let installed sites receive shared links, so copy the link and paste it into Memes or Chat.' : 'To install: open your browser\u2019s menu and choose Install app or Add to Home screen. Then share links straight here from other Android apps. Copy and paste always works.'}</p>;
}
/** The link that lets friends in, for the host of a party on the server. */
function Ticket({ room, name, full, tell }) {
  const [, look] = useState(0), token = inviteOf(room, 24), [copied, setCopied] = useState(false), link = token && invitationLink(new URL(PAGES.party, location.href).href, token);
  const fresh = async () => { try { const got = await newInvite(room); if (got.why) tell(got.why === 'slow' ? 'That was a lot of new links. Wait a little.' : 'Only the host can do that.'); else look(n => n + 1); } catch { tell(LOST); } };
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { prompt('Copy this link', link); } };
  if (full) return <b>Hall full</b>;
  return link ? <><a className="button" href={`https://wa.me/?text=${encodeURIComponent(`Watch the IPL auction with me in ${name || 'Auction Adda'} on Gully Cric. Bring opinions: ${link}`)}`} target="_blank" rel="noopener noreferrer">Invite on WhatsApp</a><button type="button" onClick={copy}>{copied ? 'Copied' : 'Copy Link'}</button></> : <button type="button" onClick={fresh}>Make an invitation link</button>;
}
function Room({ code, hosting, first, books, onLeave, gift, onGift, kit }) {
  const P = useRoomOf(code, hosting), { s, me, boss, send, online, status, ahead, floats } = P, mine = s.people[me], [tab, setTab] = useState('stage'), [shown, setShown] = useState(0), [team, setTeam] = useState(''), [p, setP] = useState(prefs), [hidden, hide, clearHidden] = useKept(`adda-hide:${code}`), [saved, onSave] = useKept(`adda-saved:${code}`), [post, setPost] = useState(null), [view, setView] = useState('wall'), [copied, setCopied] = useState(false), [setup, setSetup] = useState(false);
  const jokes = useMemo(() => roasts(s, p), [s, p.tone, p.lang]), pref = part => setP(x => { const n = { ...x, ...part }; try { localStorage.setItem(PREFS, JSON.stringify(n)); } catch { /* lasts for this visit */ } return n; });
  const live = s.battles.length > 0 && phase(s.battles.at(-1), Date.now() + ahead) !== 'over', now = useNow(ahead, live ? 500 : 20000), seated = mine && !mine.left;
  const onCompose = from => { setPost(from); setTab('memes'); }, ctx = { s, me, boss, send, link: P.link, saved, onSave, hidden, onHide: id => { if (confirm(`Block ${s.people[id]?.name}? You stop seeing their memes, comments and messages on this device. They are not told.`)) hide(id); }, clearHidden, onCompose, now };
  useEffect(() => { if (gift && seated) { onCompose({ ...gift, lot: s.lots.at(-1)?.n ?? 0 }); onGift(); } }, [gift, seated]);
  useEffect(() => { const x = s.pop; if (x && !hidden.includes(x.by) && Math.abs(Date.now() + ahead - x.at) < 8000) P.float(x.e, x.by); }, [s.pop?.id]);
  const [seenMeme, setSeenMeme] = useState(0), newMemes = s.memes.filter(m => m.id > seenMeme && m.by !== me && !hidden.includes(m.by)).length; useEffect(() => { if (tab === 'memes') setSeenMeme(s.memes.at(-1)?.id ?? 0); }, [tab, s.memes]);
  useAutoLock(s, boss, ahead, send, !!ROOMS);
  useEffect(() => { if (hosting && first && me && !s.name && (!ROOMS || (boss && status === 'live'))) send(first); }, [hosting, first, me, s.name, send, boss, status]);
  useEffect(() => { if (kit && s.name && status === 'live' && !mine) send({ k: 'me', ...kit }); }, [kit, !!s.name, status, !mine]);      // came in with a link and has said who they are
  useEffect(() => { if (P.kind === 'club') location.replace(`${PAGES.club}#room=${code}`); }, [P.kind]);
  const ask = async (f, done) => { try { const got = await f(); if (got.why) P.tell('That did not work. Somebody else may have been quicker.'); else done?.(); } catch { P.tell(LOST); } };
  useEffect(() => { setShown(0); }, [s.lot?.n]);
  const [read, setRead] = useState(0), side = tab === 'stage' ? 'talk' : tab, news = s.chat.filter(m => m.id > read && m.by !== me).length; useEffect(() => { if (tab === 'talk') setRead(s.chat.at(-1)?.id ?? 0); }, [tab, s.chat]);
  const link = `${location.origin}${location.pathname}#${code}`, invite = `Watch the IPL auction with me in ${s.name || 'Auction Adda'} on Gully Cric. Bring opinions: ${link}`;
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { prompt('Copy this link', link); } };
  const words = { joining: 'Finding the hall\u2026', live: '', sync: 'Catching up with the host\u2026', away: 'Lost the host. This page keeps trying. What you send now waits here for up to ten minutes and goes out when they are back.', none: `Nobody is hosting ${code} right now. Check the code, or ask the host to open their page. This page keeps trying.`, off: 'Could not connect. You may be offline, or this network may be blocking it. Try mobile data or another Wi-Fi. This page keeps trying.' };
  const banned = s.banned.includes(me), hostGone = ROOMS && status === 'live' && s.host && !boss && !online.includes(s.host);
  if (ROOMS) words.away = 'Lost the connection. This page keeps trying, and what you send goes out when it is back.';
  const say = words[status], full = Math.max(s.seq / (LIMIT.events - LIMIT.desk), (P.bytes ?? 0) / LIMIT.bytes), room = Math.floor(s.seq / full - s.seq), keeper = P.people?.find(p => p.who === s.host)?.name;
  return (
    <Meme.Provider value={ctx}>
      <header className="bar">
        <a href="./" className="home" aria-label="Gully Cric home"><Logo className="brand-mark" />Gully Cric</a><p className="room-name">{s.name || 'Auction Adda'}</p><p className={`source ${s.source}`}>{SOURCE[s.source]}</p>
        <div className="bar-do">{ROOMS ? boss && <Ticket room={code} name={s.name} full={P.people.length >= P.size} tell={P.tell} /> : <><b className="mono" title="Party code">{code}</b><a className="button" href={`https://wa.me/?text=${encodeURIComponent(invite)}`} target="_blank" rel="noopener noreferrer">Invite on WhatsApp</a><button type="button" onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button></>}<button type="button" aria-expanded={setup} onClick={() => setSetup(x => !x)}>Settings</button></div>
      </header>
      {setup && <section className="setup" aria-label="Settings"><label className="field">Commentary<select value={p.tone} onChange={e => pref({ tone: e.target.value })}>{Object.entries(TONES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label><label className="field">Language<select value={p.lang} onChange={e => pref({ lang: e.target.value })}>{Object.entries(LANGS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label><label className="tick"><input type="checkbox" checked={p.mute} onChange={e => pref({ mute: e.target.checked })} />Turn jokes off on this screen</label>
        {mine && !mine.left && <details><summary>Change my shirt or name</summary><Kit start={{ name: mine.name, team: mine.team, number: mine.number, look: mine.look, face: mine.face, noRoast: mine.noRoast }} button="Save" onDone={async x => { if (await send({ k: 'me', ...x })) setSetup(false); }} /></details>}
        <Install />
        {ROOMS ? <><button type="button" className="quiet" onClick={onLeave}>Go to the front door</button><button type="button" className="quiet" onClick={() => { if (confirm(`Leave the party?${boss && P.people.length > 1 ? ' Somebody else becomes the host.' : ''} To come back you need a new link.`)) ask(() => leaveRoom(code), () => { keepInvite(code, ''); onLeave(); }); }}>Leave the party</button></> : <button type="button" className="quiet" onClick={async () => { if (mine && !boss && status === 'live') send({ k: 'leave' }); setTimeout(onLeave, 250); }}>{boss ? 'Go to the front door' : 'Leave the party'}</button>}{boss && !ROOMS && !cloudOn && <p className="fine">You are the host: the party waits while this page is closed, and carries on when you open it again in this browser.</p>}</section>}
      {say && <p className="notice" role="status">{say}</p>}
      {status === 'other' && <p className="notice" role="status">{ROOMS ? 'You have this party open in another window or on another device, so this one only shows it.' : 'This party is running in another tab of this browser, so this one only shows it.'} <button type="button" onClick={P.takeOver}>Take over here</button></p>}
      {!P.saving && <p className="notice bad" role="alert">This browser has no room left to save the party. Keep this page open until the auction is over: what happens from now on is not saved.</p>}
      {P.back !== null && <p className="notice" role="status">The newest saved copy of this party was damaged. This is the last good one, from {when(P.back)}; anything after that may be missing. The damaged copy has not been deleted.</p>}
      {hostGone && <p className="notice" role="status">The host, {s.people[s.host]?.name ?? 'your friend'}, is away. Chat and predictions go on. <button type="button" onClick={() => ask(async () => { const got = await passHost(code, me); if (got.why) P.tell(got.why === 'slow' ? 'Too many tries. Wait ten minutes.' : 'The host was here a moment ago. After five minutes anybody can take over.'); return {}; })}>Take over as host</button></p>}
      {P.note && <p className="notice bad" role="alert">{P.note}</p>}
      {P.late && status === 'live' && <p className="sending" role="status">Sending. Many are writing at once&hellip;</p>}
      {mine && full > .8 && <p className="notice" role="status">{room > 0 ? `This hall is filling up: there is space for about ${room} more actions and messages. ${boss ? 'Finish the big names, end the day, and open a new hall for the rest.' : 'After that only the host can go on, to finish the auction.'}` : boss ? 'This hall is full for your friends. You can still sell players and end the day. Then open a new hall.' : 'This hall is full. The host can still finish the auction, and you can watch.'}</p>}
      {status === 'gone' ? <main id="main" className="gate"><h1>You are not in this party any more</h1><p>You left, the host removed you, or the party was deleted after 30 days.</p><button type="button" className="gold" onClick={onLeave}>Go to the front door</button></main>
        : ROOMS && boss && !s.name && !first && status === 'live' ? <main id="main" className="gate"><h1>Name your hall</h1><Start onOpen={(_, room) => send(room)} /></main>
        : banned ? <main id="main" className="gate"><h1>The host has shown you the door</h1><button type="button" className="gold" onClick={onLeave}>Go to the front door</button></main>
        : !mine || mine.left ? <main id="main" className="gate"><h1>{s.name ? `You are at the door of ${s.name}` : ROOMS && status === 'live' ? 'You are early' : 'Finding the hall'}</h1>{s.name ? <><p>{s.order.filter(id => !s.people[id].left).length || 'Nobody'} inside so far. Everybody in the party sees your name, shirt, messages, moods and predictions.</p><Kit onDone={x => send({ k: 'me', ...x })} /></> : <>{ROOMS && status === 'live' && <p role="status">{keeper ? `${keeper} is still setting up the hall.` : 'The host is still setting up the hall.'} Your seat is kept, and this page goes on by itself as soon as the hall has a name.</p>}<Hammer className="swing" /></>}{!s.name && <button type="button" className="quiet" onClick={onLeave}>Go back</button>}</main> : (
          <main id="main" className={`room tab-${tab}`} style={paint(s.lot?.team || s.lots.at(-1)?.team)}>
            <section className="col-left" aria-label="Franchise tables"><Tables s={s} team={tab === 'teams' ? team : ''} onTeam={k => { setTeam(k); setTab('teams'); }} /></section>
            <div className="col-mid">
              <div className="stage-floor"><div className="beams" aria-hidden="true"><i /><i /><i /></div><Stage s={s} me={me} books={books} ahead={ahead} send={send} code={code} roasts={jokes} tone={p.tone} mute={p.mute} boss={boss} shown={shown} onShow={setShown} /><div className="floats" aria-hidden="true">{floats.map(f => <i key={f.id} style={{ left: `${f.x}%` }}>{f.e}</i>)}</div></div>
              {boss && <Desk s={s} books={books} send={send} />}
              <Guests s={s} me={me} online={online} floats={floats} boss={boss} send={send} size={P.size} seats={P.people} {...(ROOMS && { onKick: id => ask(() => removeMember(code, id), () => keepInvite(code, '')), onHost: id => ask(() => passHost(code, id), () => keepInvite(code, '')) })} />
              <History s={s} shown={shown} onShow={n => { setShown(n); setTab('stage'); document.querySelector('.stage-floor')?.scrollIntoView({ block: 'start' }); }} />
            </div>
            <section className="col-side" aria-label="The room">
              <nav className="tabs-side" aria-label="Parts of the room">{TABS.map(([k, l, e]) => <button key={k} type="button" className={k} aria-current={(k === 'talk' ? side === 'talk' && tab !== 'stage' : tab === k) ? 'true' : undefined} onClick={() => setTab(k)}><i aria-hidden="true">{e}</i>{l}{k === 'memes' && newMemes > 0 && tab !== 'memes' && <em>{newMemes > 99 ? '99+' : newMemes}<span className="sr"> new</span></em>}{k === 'talk' && news > 0 && tab !== 'talk' && <em>{news > 99 ? '99+' : news}<span className="sr"> new</span></em>}</button>)}</nav>
              <BattleBar onGo={() => { setPost(null); setView('fight'); setTab('memes'); }} />
              <div className="side-body">
                {side === 'memes' && <><NowBar onBack={() => setTab('stage')} />{post ? <Compose key={`${post.lot}/${post.battle}/${post.make}/${post.media?.id}`} from={post} onDone={ok => { if (ok) setView(post.battle ? 'fight' : 'wall'); setPost(null); }} /> : <Dugout view={view} setView={setView} onShow={n => { setShown(n); setTab('stage'); }} />}</>}
                {side === 'talk' && <Talk s={s} me={me} boss={boss} send={send} cheer={P.cheer} tone={p.tone} hidden={hidden} onHide={id => (id ? ctx.onHide(id) : clearHidden())} onWall={() => { setPost(null); setView('wall'); setTab('memes'); }} />}
                {side === 'battle' && <Battle s={s} me={me} books={books} send={send} />}
                {side === 'fans' && <Fans s={s} me={me} books={books} send={send} tone={p.tone} mute={p.mute} />}
                {side === 'teams' && <><div className="only-phone"><Tables s={s} team={team} onTeam={setTeam} /></div>{team ? <Report s={s} team={team} books={books} mute={p.mute} onShow={n => { setShown(n); setTab('stage'); }} /> : <p className="pad">Choose a franchise to read its report card.</p>}</>}
                {side === 'finale' && <Finale s={s} me={me} books={books} send={send} boss={boss} />}
              </div>
            </section>
          </main>
        )}
    </Meme.Provider>
  );
}

/** Something shared from another app: look at it, then choose the hall. The caption and the last yes come inside. */
function Gift({ gift, onPick, onDrop, rooms }) {
  const list = rooms ? rooms.map(r => ({ code: r.id, log: [{ b: r.body }] })) : parties(), none = { current: null };
  return <section className="gift" aria-labelledby="gift"><div className="wall-top"><h2 id="gift">{gift.bad ? 'No link in that' : 'Share this with which party?'}</h2><button type="button" className="quiet" onClick={onDrop}>Do not share</button></div>
    {gift.bad ? <p>The other app sent something without a link. In that app, copy the link, then paste it into Memes or Chat in your party.</p> : <><Meme.Provider value={{ link: none }}><div className="preview"><Media m={gift.media} /></div></Meme.Provider><div className="acts">{list.map(p => <button key={p.code} type="button" onClick={() => onPick(p.code)}>{p.log.findLast(e => e.b.k === 'room')?.b.name ?? p.code}</button>)}</div><p className="fine">{list.length ? 'You add a caption and confirm on the next screen. ' : 'You are not in a party on this device yet. '}Or go in with a code below: the link comes with you.</p></>}</section>;
}
export function Adda() {
  const [code, setCode] = useState(read), [first, setFirst] = useState(null), [gift, setGift] = useState(incoming), books = useBooks(), [mine, setMine] = useState(null), [kit, setKit] = useState(null), [say, setSay] = useState(() => (ROOMS && cutOff(location.hash) ? CUT : '')), [invited, setInvited] = useState(() => (ROOMS ? invitationIn(location.hash) : null));
  useEffect(() => { document.documentElement.dataset.theme = 'night'; const on = () => { setCode(read()); if (ROOMS) { setInvited(invitationIn(location.hash)); setSay(cutOff(location.hash) ? CUT : ''); } scrollTo(0, 0); }; addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, []);
  const go = c => { history.pushState(null, '', c ? `#${ROOMS ? 'room=' : ''}${c}` : location.pathname); setCode(c); setInvited(null); setSay(''); scrollTo(0, 0); };
  useEffect(() => { if (ROOMS && !code) myRooms('party').then(setMine, () => { setMine([]); setSay('Could not reach the server, so your parties are not listed. Check your connection and load the page again.'); }); }, [code]);
  // The same link again, by somebody who has a seat there: straight in
  useEffect(() => { const id = ROOMS && invited && roomOf(invited); let on = true; if (id) kindOf(id).then(k => { if (on && k === 'party') { history.replaceState(null, '', `#room=${id}`); setInvited(null); setCode(id); } }, () => {}); return () => { on = false; }; }, [invited]);
  const host = async (_, room) => { const got = await create('party', getMe().name || 'Host'); if (got.say) { setSay(got.say); return; } setFirst({ code: got.room, room }); go(got.room); };
  /** The link may be to a club: that has its own page. */
  const enter = async (link, person) => { const got = await join(link, person.name); if (got.say) { setSay(got.say); return; } if (await kindOf(got.room).catch(() => 'party') === 'club') { location.href = `${PAGES.club}#room=${got.room}`; return; } setKit(person); go(got.room); };
  return (
    <div className="adda">
      <a className="skip" href="#main" onClick={e => { e.preventDefault(); document.getElementById('main')?.scrollIntoView(); }}>Skip to the room</a>
      <datalist id="adda-players">{[...books.names.values()].map(p => <option key={p.label} value={p.label} />)}</datalist>
      {code ? <Room key={code} code={code} hosting={first?.code === code || !!kept(code)?.hosting} first={first?.code === code ? first.room : null} books={books} onLeave={() => { setFirst(null); setKit(null); go(''); }} kit={kit} gift={gift?.media ? gift : null} onGift={() => setGift(null)} /> : <><header className="bar"><a href="./" className="home"><Logo className="brand-mark" />Gully Cric</a></header>{gift && <Gift gift={gift} onPick={go} onDrop={() => setGift(null)} rooms={ROOMS && (mine ?? [])} />}{say && <p className="notice bad" role="alert">{say}</p>}{ROOMS ? invited ? <main id="main" className="gate"><h1>You are invited to an auction party</h1><p>Everybody in it sees your name, shirt, messages, moods and predictions.</p><Kit onDone={x => enter(location.href, x)} /><button type="button" className="quiet" onClick={() => go('')}>Not now</button></main> : <Lobby onOpen={host} onEnter={enter} onJoin={go} mine={mine} /> : <Lobby onOpen={(c, room) => { setFirst({ code: c, room }); go(c); }} onJoin={go} />}</>}
      <footer className="foot">A game between friends. Not connected with the IPL, the BCCI or any team. Player records come from <a href="https://cricsheet.org">Cricsheet</a>. <a href="privacy.html">Privacy</a></footer>
    </div>
  );
}
