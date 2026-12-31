/* Clubs on the new server: start one, join one with a private link, and everything a club does together. Shown only while ROOMS in src/shared/paused.js is set.
   Which part is shown comes from the address. Which club it is, this browser remembers. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SHORT } from '../analyst/helpers.js';
import { create, firstOf, inviteOf, join, keepFirst, keepInvite, kindOf, myCalls, leaveRoom, myRooms, newInvite, PAGES, passHost, removeMember } from '../rooms/live.js';
import { CLUB_NAME, CUT, cutOff, invitationIn, invitationLink } from '../rooms/invite.js';
import { useRoom } from '../rooms/useRoom.js';
import { Archive } from '../shared/Archive.jsx';
import { BadgeArt, Jersey } from '../shared/Art.jsx';
import { Chrome, Foot } from '../shared/Chrome.jsx';
import { pickTeam, setMe, useMe } from '../shared/me.js';
import { BADGES } from '../shared/record.js';
import { savedClubs } from '../shared/saved.js';
import { Auctions } from './Auction.jsx';
import { BeatTheAnalyst } from './CommunityApp.jsx';
import { Terrace } from './Closed.jsx';
import { Dialog } from './Dialog.jsx';
import { FLAG_NAMES, Flag } from './Flag.jsx';
import { Predictions } from './Predict.jsx';
import { Rooms, when } from './Rooms.jsx';
import { PAINTS, attend, fold, step } from './club.js';
import { pool } from './auction.js';
import { withMine } from './predict.js';
import { LIMIT } from './store.js';

const LAST = 'rooms-club', WEEK = 7 * 24, DAY = 24;
const last = () => { try { return localStorage.getItem(LAST) ?? ''; } catch { return ''; } }, setLast = id => { try { if (id) localStorage.setItem(LAST, id); else localStorage.removeItem(LAST); } catch { /* lasts for this visit */ } };
const read = () => { try { return decodeURIComponent(location.hash.slice(1)); } catch { return ''; } }, go = id => { location.hash = encodeURIComponent(id); };
const roomIn = hash => /^room=([0-9a-f-]{36})$/.exec(hash)?.[1] ?? '', isTalk = h => h === 'pavilion' || /^[mp]-/.test(h);
const TABS = [['', 'Clubhouse'], ['pavilion', 'Talk'], ['adda', 'Auction Adda'], ['auction', 'Mock Auction'], ['predict', 'Predictions'], ['analyst', 'Beat the Analyst']];
const KIND = { start: fold([]), step: (c, e) => step(c, e, null) };
const SOME = { pattern: '.*\\S.*', title: 'At least one letter' };       // for a name: not only spaces
const people = n => `${n} ${n === 1 ? 'player' : 'players'}`;

/** A button that does one thing at a time. A second press while it works is not a second order. */
function Do({ run, children, className = 'btn', ...rest }) {
  const [busy, setBusy] = useState(false), on = useRef(false);                // the state comes too late for two presses in one moment
  return <button type="button" className={className} disabled={busy} {...rest} onClick={async () => { if (on.current) return; on.current = true; setBusy(true); try { await run(); } finally { on.current = false; setBusy(false); } }}>{children}</button>;
}

function useClubRoom(room, players) {
  const R = useRoom(room, KIND), player = useMe(), { me, send } = R;
  const club = useMemo(() => attend(R.s, { host: R.host, seated: R.people.map(p => p.who) }), [R.s, R.host, R.people]), mine = club.members[me];
  // Tells the club who I am, and again when that changes, waiting for the typing to stop.
  const want = { name: player.name.trim().slice(0, LIMIT.name), nick: player.nick.trim().slice(0, 24), team: player.team || 'mi', number: +player.number || 0, look: player.look, spoon: player.spoon, shown: player.shown };
  const stale = R.ready && R.line === 'live' && !!want.name && (!mine || Object.keys(want).some(k => JSON.stringify(want[k]) !== JSON.stringify(mine[k])));
  useEffect(() => { if (!stale) return; const t = setTimeout(() => send({ k: 'me', ...want }), mine ? 1500 : 0); return () => clearTimeout(t); }, [stale, JSON.stringify(want), room]);
  // The server had its own list of players when it judged a sale. One that this page does not know yet is still shown.
  const known = useMemo(() => {
    if (!players) return players;
    const ids = Object.values(club.auctions).flatMap(a => [...a.sold.map(x => x.player), ...a.unsold, ...(a.lot ? [a.lot.player] : [])]).filter(id => !players.has(id)); if (!ids.length) return players;
    const like = players.values().next().value, all = new Map(players); ids.forEach(id => all.set(id, { ...like, id, base: 20, p: { ...like.p, name: id } })); return all;      // ponytail: rated like the first player on the list
  }, [players, club.auctions]);
  return { ...R, code: room, club, mine, players: known };
}

/* ---------- starting and joining ---------- */
function Person({ value: { name, team }, set }) {
  return <div className="pair"><label>Your name<input required {...SOME} maxLength={LIMIT.name} autoComplete="nickname" placeholder="As it goes on the shirt" value={name} onChange={e => set({ name: e.target.value })} /></label>
    <label>Your shirt<select value={team} onChange={e => set({ team: e.target.value })}>{Object.entries(SHORT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label></div>;
}
const usePerson = () => { const me = useMe(), [p, setP] = useState({ name: me.name, team: me.team || 'mi' }); return [p, part => setP(x => ({ ...x, ...part })), () => { setMe({ name: p.name.trim() }); pickTeam(p.team); }]; };

function Colours({ value: { flag, colour }, set }) {
  return (
    <>
      <fieldset className="flags"><legend>Flag</legend>{FLAG_NAMES.map((l, i) => <button key={l} type="button" aria-label={l} title={l} aria-pressed={i === flag} onClick={() => set({ flag: i })}><Flag flag={i} colour={colour} /></button>)}</fieldset>
      <fieldset className="paints"><legend>Colour</legend>{PAINTS.map((c, i) => <button key={c} type="button" aria-label={`Colour ${i + 1}`} aria-pressed={i === colour} style={{ background: c }} onClick={() => set({ colour: i })} />)}</fieldset>
    </>
  );
}

function CreateClub({ onIn }) {
  const [p, setP, keep] = usePerson(), [c, setC] = useState(() => ({ name: '', flag: Math.floor(Math.random() * FLAG_NAMES.length), colour: Math.floor(Math.random() * PAINTS.length) })), [say, setSay] = useState(''), [busy, setBusy] = useState(false), set = part => setC(x => ({ ...x, ...part }));
  return (
    <div className="clubdoor">
      <form className="pass" aria-label="Create Club" onSubmit={async e => { e.preventDefault(); if (busy || !c.name.trim() || !p.name.trim()) return; setBusy(true); setSay(''); keep(); const first = { k: 'club', ...c, name: c.name.trim() }, got = await create('club', p.name, first); setBusy(false); if (got.say) setSay(got.say); else onIn(got.room, first); }}>
        <fieldset disabled={busy}>
          <legend className="sr-only">Your club</legend>
          <label>Club name<input required {...SOME} maxLength={CLUB_NAME} placeholder="Block C Cricket Board" autoComplete="off" value={c.name} onChange={e => set({ name: e.target.value })} /></label>
          <Colours value={c} set={set} /><Person value={p} set={setP} />
          {say && <p role="alert">{say}</p>}
          <button className="btn red" type="submit">{busy ? 'Opening the club\u2026' : 'Create the club'}</button>
        </fieldset>
      </form>
      <section className="raise" style={{ '--club': PAINTS[c.colour] }}><Flag {...c} label={`Flag of ${c.name || 'your club'}`} /><p>{c.name.trim() || 'Your club'}</p>
        <ul><li>Up to ten players.</li><li>You get one private link for your friends. It works for seven days.</li><li>No email and no password: this browser is your ticket.</li></ul></section>
    </div>
  );
}

function JoinClub({ hash, onIn }) {
  const invited = invitationIn(`#${hash}`), [link, setLink] = useState(invited ? location.href : ''), [p, setP, keep] = usePerson(), [say, setSay] = useState(() => (cutOff(`#${hash}`) ? CUT : '')), [busy, setBusy] = useState(false);
  return (
    <div className="clubdoor">
      <form className="pass" aria-label="Join Club" onSubmit={async e => { e.preventDefault(); if (busy || !p.name.trim()) return; setBusy(true); setSay(''); keep(); const got = await join(link, p.name); if (got.say) { setBusy(false); setSay(got.say); } else onIn(got.room); }}>
        <fieldset disabled={busy}>
          <legend className="sr-only">Your invitation</legend>
          {invited ? <p className="invited"><b>You are invited.</b> A friend keeps a seat for you in their club. Everybody in it will see your name, shirt, badges and messages.</p> : <label>Invitation link<input required placeholder="Paste the whole link" autoComplete="off" value={link} onChange={e => setLink(e.target.value)} /></label>}
          <Person value={p} set={setP} />
          {say && <p role="alert">{say}</p>}
          <button className="btn red" type="submit">{busy ? 'Finding your seat\u2026' : 'Join the club'}</button>
        </fieldset>
      </form>
      <section><h2>What you need</h2><ul><li>The link your friend sent, and a name. No email and no password.</li><li>This browser is your ticket: come back in the same one and your seat is still yours.</li><li>A club has ten seats.</li></ul></section>
    </div>
  );
}

/* ---------- inside a club ---------- */
/** WhatsApp, copying, a new link and none at all, for whoever holds the captain's band. */
function Invite({ room, text, full, onNote }) {
  const [, look] = useState(0), [copied, setCopied] = useState(false), token = inviteOf(room, WEEK), link = token && invitationLink(new URL(PAGES.club, location.href).href, token);      // read each time: removing somebody ends it
  const ask = async cancel => { try { const got = await newInvite(room, cancel); if (got.why) onNote(got.why === 'slow' ? 'That was a lot of new links. Wait a little and try again.' : 'Only the captain can do that.'); else look(n => n + 1); } catch { onNote('Could not reach the server. Try again.'); } };
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { prompt('Copy this link', link); } };
  if (full) return <p>Every seat is taken. When somebody leaves, you can invite again.</p>;
  return link ? (
    <>
      <div className="btns"><a className="btn red" href={`https://wa.me/?text=${encodeURIComponent(`${text} ${link}`)}`} target="_blank" rel="noopener noreferrer">Invite on WhatsApp</a><button type="button" className="btn" onClick={copy}>{copied ? 'Link copied' : 'Copy Link'}</button></div>
      <input className="mono the-link" readOnly aria-label="Invitation link" value={link} onFocus={e => e.target.select()} />
      <p className="fine">Anyone with this link can take a seat, so send it only to friends. It works for seven days.</p><div className="btns"><Do className="quiet" run={() => ask(false)}>Make a new link</Do><Do className="quiet" run={() => ask(true)}>Cancel the link</Do></div>
    </>
  ) : <><p>There is no link out right now.</p><Do run={() => ask(false)}>Make an invitation link</Do></>;
}

function Home({ C, onLeave, onEdit }) {
  const { club, me, people: seats, size, boss, host, code, tell } = C, free = size - seats.length, captain = seats.find(p => p.who === host), [sure, setSure] = useState(null), name = club.name || 'our club';
  const act = async (f, done) => { try { const got = await f(); if (got.why) tell('That did not work. Somebody else may have been quicker.'); else done?.(); } catch { tell('Could not reach the server. Try again.'); } };
  return (
    <>
      <section className="bench-wrap" aria-labelledby="players">
        <div className="lead"><h2 id="players">Players</h2><p role="status">{seats.length} of {size} seats taken, {C.online.length} here now</p></div>
        <ul className="bench">
          {seats.map(p => { const m = club.members[p.who], here = p.here; return (
            <li key={p.who} className={here ? 'here' : ''}><Jersey team={m?.team} name={m?.name ?? p.name} number={m?.number} look={m?.look} /><b>{m?.name ?? p.name}</b>{p.who === host ? <span className="armband">Captain</span> : m?.nick && <small>{m.nick}</small>}
              <span className="pins">{m?.shown.map(b => BADGES.some(x => x.id === b) && <BadgeArt key={b} id={b} />)}</span>{p.who === me ? <a href="profile.html">Your profile</a> : boss && <button type="button" onClick={() => setSure(p)}>Manage</button>}<i>{here ? 'Here' : 'Away'}</i></li>); })}
          {Array.from({ length: free }, (_, i) => <li key={i} className="space"><span aria-hidden="true">+</span><b>Free seat</b></li>)}
        </ul>
      </section>
      <div className="spread">
        <section aria-labelledby="invite"><h2 id="invite">Invite friends</h2>
          {boss ? <Invite room={code} full={!free} onNote={tell} text={`Join ${name} on Gully Cric. No sign-up, just your name.`} /> : <p>{captain ? `${club.members[host]?.name ?? captain.name} is the captain and can invite friends.` : 'The captain can invite friends.'} Ask them for a link.</p>}</section>
        <section aria-labelledby="club-settings"><h2 id="club-settings">The club</h2>
          <div className="btns">{boss && <button type="button" className="btn line" onClick={onEdit}>Change name or flag</button>}{!boss && captain && !captain.here && <Do className="btn line" run={() => act(async () => { const got = await passHost(code, me); if (got.why) tell(got.why === 'slow' ? 'Too many tries. Wait ten minutes.' : 'The captain was here in the last seven days. After that, anybody in the club can take over.'); return {}; })}>Take over as captain</Do>}<button type="button" className="btn line" onClick={onLeave}>Leave the club</button></div>
          <p className="fine">The club is kept on this site&rsquo;s server. Only its members can read it, and it is deleted twelve months after anybody last used it.</p></section>
      </div>
      {sure && <Dialog title={club.members[sure.who]?.name ?? sure.name} onClose={() => setSure(null)}>
        <p>Removing somebody frees their seat. They cannot come back with this browser, and the invitation link stops working.</p>
        <div className="btns"><Do className="btn red" run={() => act(() => removeMember(code, sure.who), () => { keepInvite(code, ''); setSure(null); })}>Remove from the club</Do><Do className="btn line" run={() => act(() => passHost(code, sure.who), () => { keepInvite(code, ''); setSure(null); })}>Make captain</Do></div>
        <p className="fine">A new captain takes over the invitation link, the name and the flag. You stay in the club.</p>
      </Dialog>}
    </>
  );
}

/** Watch parties of this club: the ones friends have opened, and a new one. */
function ClubAdda({ C }) {
  const [dead, setDead] = useState([]), { club, me, send, code } = C, halls = club.halls.filter(h => Date.now() - h.at < DAY * 36e5 && !dead.includes(h.invite)).reverse(), [mine, setMine] = useState([]), [say, setSay] = useState(''), player = useMe();
  useEffect(() => { myRooms('party').then(l => setMine(l.filter(p => p.mine).slice(0, 3)), () => {}); }, [code]);
  const told = new Set(halls.map(h => h.invite)), rest = mine.filter(p => !told.has(inviteOf(p.id, DAY)));
  // Straight in, with the name they have here. A link that no longer works says so before anybody fills anything in, and goes
  const enter = async h => { setSay(''); const got = await join(`#invite=${h.invite}`, player.name || 'Guest'); if (got.room) { location.href = `${PAGES.party}#room=${got.room}`; return; } setSay(got.say); if (got.why === 'gone') setDead(l => [...l, h.invite]); };
  const invite = async p => {
    setSay(''); let link = inviteOf(p.id, DAY); try { if (!link) link = (await newInvite(p.id)).invite; } catch { /* below */ }
    if (link) await send({ k: 'hall', invite: link, hall: p.id, name: p.body.name ?? 'Auction Adda' }); else setSay('That did not work. You may not be the host any more, or the server could not be reached.');
  };
  const start = async () => {
    setSay(''); const got = await create('party', player.name || 'Host'); if (got.say) { setSay(got.say); return; }
    await send({ k: 'hall', invite: got.invite, hall: got.room, name: `${club.name || 'Club'} auction night`.slice(0, LIMIT.title) }); location.href = `${PAGES.party}#room=${got.room}`;
  };
  return (
    <>
      <div className="lead"><h1>Auction Adda</h1><p>Watch the real IPL auction together. Up to twenty friends, sealed predictions, and a record of everybody&rsquo;s big talk.</p></div>
      {say && <p className="slip" role="alert">{say}</p>}
      {halls.length > 0 ? <ul className="halls">{halls.map(h => <li key={h.invite}><p><b>{h.name}</b><small>{h.by === me ? 'You opened it' : `${club.members[h.by]?.name ?? 'A friend'} opened it`}, {when(h.at)}</small></p><Do className="btn red" run={() => enter(h)}>Go in</Do></li>)}</ul> : <p>Nobody has opened a hall in the last day.</p>}
      <div className="btns"><Do className="btn" run={start}>Open a hall and invite the club</Do></div>
      {rest.length > 0 && <section><h2>Halls you host</h2><ul className="halls">{rest.map(p => <li key={p.id}><p><b>{p.body.name ?? 'Unnamed hall'}</b><small>{people(p.people)} inside</small></p><Do className="btn line" run={() => invite(p)}>Invite the club</Do></li>)}</ul></section>}
      <p className="fine">This is the watch party. To buy a team yourself, with play money, open Mock Auction.</p>
    </>
  );
}

/** The club with my own sealed calls in it. The server shows them to me alone, and to nobody else before they close. */
function useSealed({ club, me, code, line, send: put }) {
  const [mine, setMine] = useState({}), stamp = JSON.stringify(Object.values(club.called).map(x => x[me])), load = useCallback(() => myCalls(code).then(setMine, () => {}), [code]);
  useEffect(() => { if (me && line === 'live') load(); }, [stamp, me, line, load]);
  const send = useCallback(async (b, quiet) => { const ok = await put(b, quiet); if (ok && b.k === 'tip') await load(); return ok; }, [put, load]);
  return { sealed: true, club: useMemo(() => withMine(club, me, mine), [club, me, mine]), send };
}

function Inside({ room, onFirst, hash, data, photos, players, mine, open, onGone, onNew }) {
  const C = useClubRoom(room, players), { me, send, line, boss, ready, size } = C, [, look] = useState(0), [dialog, setDialog] = useState(''), [edit, setEdit] = useState({}), [long, setLong] = useState(false), tab = isTalk(hash) ? 'pavilion' : TABS.some(([k]) => k === hash) ? hash : '';
  // The name and flag chosen for a new club, until the club has them. Under "club" when the answer that would have told its number was lost
  const { name } = C.club, key = firstOf(room) || !ready || !boss || name || C.people.length > 1 ? room : 'club', first = firstOf(key), club = name || !first || !boss ? C.club : { ...C.club, name: first.name, flag: first.flag, colour: first.colour };
  const named = () => { keepFirst(key, null); look(n => n + 1); onFirst(); };
  useEffect(() => { if (!first || !ready || line !== 'live' || !boss || !C.mine) return; if (name) named(); else send(first).then(ok => ok && named()); }, [!!first, ready, line, boss, !!C.mine, name]);
  const names = Object.fromEntries(mine.map(c => [c.id, c.body.name])), token = boss ? inviteOf(room, WEEK) : '', shared = { ...C, ...useSealed(C), all: mine.map(c => c.id), open, invite: token && invitationLink(location.href, token) };
  const nav = <nav className="dug-tabs" aria-label="Club">{TABS.map(([k, l]) => <a key={k} href={`#${k}`} aria-current={tab === k ? 'page' : undefined}>{l}</a>)}</nav>;
  const chair = useCallback(a => send({ k: 'chair', auction: a.id }), [send]);
  const notes = (
    <>
      {C.late && line === 'live' && <p className="sending" role="status">Sending. Many are writing at once&hellip;</p>}
      {C.note && <p className="slip" role="alert">{C.note}</p>}
      {line === 'connecting' && ready && <p className="slip" role="status">The connection is gone. This page keeps trying, and what you send goes out when it is back.</p>}
      {line === 'elsewhere' && <p className="slip" role="status">You have this club open in another window, so this one only shows it. <button type="button" className="btn line" onClick={C.here}>Use it here</button></p>}
    </>
  );
  useEffect(() => { const t = setTimeout(() => setLong(true), 6000); return () => clearTimeout(t); }, []);
  useEffect(() => { document.title = `${club.name || 'Your club'} · Gully Cric`; }, [club.name]);
  useEffect(() => { const at = document.querySelector('.dug-tabs [aria-current]'), bar = at?.parentElement; if (bar) bar.scrollLeft = at.offsetLeft - bar.offsetLeft - (bar.clientWidth - at.offsetWidth) / 2; }, [tab, ready, !!data]);      // a phone does not show all of them
  if (line === 'closed') return <main id="main" className="page dugout"><h1>You are not in this club any more</h1><p>You left, the captain removed you, or the club was deleted after a year without visitors.</p><button type="button" className="btn red" onClick={onGone}>Back to Community</button></main>;
  if (!data || !ready || !C.mine) return <main id="main" className="page dugout"><p role="status">{C.note || (line === 'connecting' ? 'Walking to the clubhouse\u2026' : 'Hanging up your shirt\u2026')}</p>{long && <p>This takes longer than usual. Check your connection: the page keeps trying by itself.</p>}</main>;
  if (tab === 'pavilion') return <main id="main" className="community">{nav}<div className="over-talk">{notes}</div><Rooms data={data} photos={photos} club={club} me={me} asked={hash} go={go} send={send} captain={boss} privacy="Only members of this club can read this. The captain can delete messages." /></main>;
  return (
    <main id="main" className="page dugout">
      <header className={`ground-flag${tab ? ' small' : ''}`} style={{ '--club': PAINTS[club.colour] }}>
        <Flag flag={club.flag} colour={club.colour} label={`Flag of ${club.name || 'the club'}`} />
        <div><h1>{club.name || 'Unnamed club'}</h1><p>{C.people.length} of {size} players{C.online.length > 1 ? `, ${C.online.length} here now` : ''}</p></div>
        <div className="switch-club">{mine.length > 1 && <label><span className="sr-only">Your clubs</span><select value={room} onChange={e => open(e.target.value)}>{mine.map(c => <option key={c.id} value={c.id}>{c.id === room ? club.name || 'This club' : c.body.name ?? 'Unnamed club'}</option>)}</select></label>}<a className="btn line" href="#clubs">All clubs</a></div>
      </header>
      {nav}{notes}
      {tab === 'analyst' ? <BeatTheAnalyst data={data} />
        : tab === 'predict' ? <Predictions key={room} data={data} C={shared} groups={names} onNew={onNew} />
          : tab === 'auction' ? <Auctions data={data} photos={photos} players={C.players} club={club} me={me} online={C.online} send={send} onChair={chair} />
            : tab === 'adda' ? <ClubAdda C={C} />
              : <Home C={C} onLeave={() => setDialog('leave')} onEdit={() => { setEdit({ name: club.name, flag: club.flag, colour: club.colour }); setDialog('edit'); }} />}
      {dialog === 'edit' && <Dialog title="Name and flag" onClose={() => setDialog('')}><form onSubmit={async e => { e.preventDefault(); if (await send({ k: 'club', ...edit })) setDialog(''); }}><label>Club name<input required {...SOME} maxLength={CLUB_NAME} value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} /></label><Colours value={edit} set={part => setEdit(x => ({ ...x, ...part }))} /><button className="btn" type="submit">Hoist it</button></form></Dialog>}
      {dialog === 'leave' && <Dialog title={`Leave ${club.name || 'the club'}?`} onClose={() => setDialog('')}><p>Your seat is free for somebody else. What you wrote stays. To come back you need a new link{boss && C.people.length > 1 ? ', and the player who has been here longest becomes captain' : ''}.</p><Do className="btn red" run={async () => { try { await leaveRoom(room); keepInvite(room, ''); onGone(); } catch { setDialog(''); C.tell('Could not reach the server. Try again.'); } }}>Leave the club</Do></Dialog>}
    </main>
  );
}

/* ---------- the page ---------- */
function Front({ mine, saved, open, note }) {
  return (
    <>
      <header className="colony"><div><h1>Community</h1><p>Everyone is a cricket expert until it&rsquo;s their turn to bat.</p></div><Terrace /></header>
      {note && <p className="slip" role="alert">{note}</p>}
      <section className="your-clubs" aria-labelledby="your-clubs"><h2 id="your-clubs">Your clubs</h2>
        <ul>{mine?.map(c => <li key={c.id}><button type="button" className="club-card" onClick={() => open(c.id)}><Flag flag={c.body.flag} colour={c.body.colour} /><b>{c.body.name ?? (c.mine && (firstOf(c.id) ?? firstOf('club'))?.name) ?? 'Unnamed club'}</b><small>{c.people} of 10 players{c.mine ? ', you are captain' : ''}</small></button></li>)}
          <li><a className="club-card new" href="#create"><span aria-hidden="true">+</span><b>Create a club</b><small>A name, a flag, ten seats</small></a></li><li><a className="club-card new" href="#join"><span aria-hidden="true">&rarr;</span><b>Join a club</b><small>With a friend&rsquo;s link</small></a></li></ul>
        {mine === null && <p role="status">Looking for your clubs&hellip;</p>}
      </section>
      <div className="spread"><section><h2>Auction Adda</h2><p>Watch the real IPL auction with up to twenty friends.</p><a className="btn" href={PAGES.party}>Go to the hall</a></section><section><h2>Beat the Analyst</h2><p>One decision, real squads, no friends needed.</p><a className="btn line" href="#analyst">Take a call</a></section></div>
      {saved.ok.length + saved.broken.length > 0 && <Archive kind="club" saved={saved} />}
    </>
  );
}

export function Clubhouse() {
  const [data, setData] = useState(null), [photos, setPhotos] = useState({}), [hash, setHash] = useState(read), [room, setRoom] = useState(last), [mine, setMine] = useState(null), [note, setNote] = useState('');
  const players = useMemo(() => (data ? pool(data) : null), [data]), saved = useMemo(() => (data ? savedClubs({ data, players }) : savedClubs()), [data, players]);
  const refresh = useCallback(() => myRooms('club').then(l => { setMine(l); setNote(''); }, () => { setMine(m => m ?? []); setNote('Could not reach the server, so your clubs are not listed. Check your connection and load the page again.'); }), []);
  const open = useCallback(id => { setLast(id); setRoom(id); if (location.hash) history.pushState(null, '', location.pathname + location.search); setHash(''); scrollTo(0, 0); }, []);
  useEffect(() => {
    const ok = r => { if (!r.ok) throw new Error(r.status); return r.json(); }; fetch('data.json').then(ok).then(setData).catch(() => setNote('Could not load the teams. Refresh the page to try again.')); fetch('photos.json').then(ok).then(setPhotos).catch(() => {});
    const on = () => { setHash(read()); scrollTo(0, 0); }; addEventListener('hashchange', on); return () => removeEventListener('hashchange', on);
  }, []);
  useEffect(() => { refresh(); }, [room, refresh]);
  useEffect(() => { const id = roomIn(hash); if (id) open(id); }, [hash, open]);
  /** In. Somebody may have pasted the link of an auction party here: that has its own page. */
  const entered = async (id, club) => { try { const kind = club ? 'club' : await kindOf(id); if (kind === 'party') { location.href = `${PAGES.party}#room=${id}`; return; } } catch { /* it opens and says so itself */ } history.replaceState(null, '', location.pathname + location.search); open(id); };
  const door = hash === 'create' ? 'create' : hash === 'join' || hash.startsWith('invite=') ? 'join' : '', front = hash === 'clubs' || !room;
  return (
    <>
      <Chrome page="community" />
      {door ? <main id="main" className="page dugout"><p className="way-back"><a href="#clubs">Back to Community</a></p><h1>{door === 'create' ? 'Create Club' : 'Join Club'}</h1>{door === 'create' ? <CreateClub onIn={entered} /> : <JoinClub key={hash} hash={hash} onIn={entered} />}</main>
        : front ? <main id="main" className="page dugout">{hash === 'analyst' ? <><p className="way-back"><a href="#clubs">Back to Community</a></p>{data && <BeatTheAnalyst data={data} />}</> : <Front mine={mine} saved={saved} open={open} note={note} />}</main>
          : <Inside key={room} room={room} onFirst={refresh} hash={hash} data={data} photos={photos} players={players} mine={mine ?? []} open={open} onNew={() => go('create')} onGone={() => { setLast(''); setRoom(''); go('clubs'); refresh(); }} />}
      {!(isTalk(hash) && room) && <Foot />}
    </>
  );
}
