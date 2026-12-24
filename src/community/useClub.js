/* One club, live: its notebook, who is here now, and telling it what this player finished. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { forgetClub, identity, keepClubs, myClubs, openClub } from '../engine/clubLink.js';
import { newCode } from '../engine/link.js';
import { useMe } from '../shared/me.js';
import { fold, untold } from './club.js';

const LAST = 'club';
const remembered = () => { const all = myClubs(); let last = ''; try { last = localStorage.getItem(LAST) ?? ''; } catch { /* none */ } return all.includes(last) ? last : all.at(-1) ?? ''; };
export function useClub(players) {
  const player = useMe(), [code, setCode] = useState(remembered), [all, setAll] = useState(myClubs), [entries, setEntries] = useState([]), [online, setOnline] = useState([]), [state, setState] = useState('joining'), [me, setId] = useState(''), [note, setNote] = useState('');
  const link = useRef(null), names = useRef({}), busy = useRef(false);
  useEffect(() => { identity().then(i => setId(i.id), () => setNote('This browser cannot make a player key, so clubs will not work here. Try Chrome, Edge, Firefox or Safari.')); }, []);
  useEffect(() => {
    if (!code) return;
    setEntries([]); setOnline([]);
    const l = openClub(code, { change: setEntries, online: setOnline, state: setState, kept: ok => { if (!ok) setNote('This browser is not saving the club. It will be gone when you close the page.'); } });
    link.current = l;
    return () => { l.close(); if (link.current === l) link.current = null; };
  }, [code]);
  const club = useMemo(() => fold(entries, players), [entries, players]), mine = club.members[me];
  const send = useCallback(async b => {
    const ok = link.current ? await link.current.send(b) : false;
    if (!ok) { setNote('Not sent: that was a lot in one minute. Wait a little and try again.'); setTimeout(() => setNote(''), 5000); }
    return ok;
  }, []);
  // Keeps the club's copy of who I am up to date, waiting for the typing to stop.
  const want = { name: player.name.trim(), nick: player.nick.trim().slice(0, 24), team: player.team || 'mi', number: +player.number || 0, look: player.look, spoon: player.spoon, shown: player.shown };
  const stale = code && me && want.name && (!mine || mine.left || Object.keys(want).some(k => JSON.stringify(want[k]) !== JSON.stringify(mine[k])));
  useEffect(() => {
    if (!stale) return;
    const t = setTimeout(async () => { if (names.current.name && !mine) await send({ k: 'club', name: names.current.name }); await send({ k: 'me', ...want }); if (names.current.name) { await send({ k: 'club', name: names.current.name }); names.current = {}; } }, mine ? 1500 : 60);
    return () => clearTimeout(t);
  }, [stale, JSON.stringify(want), code]);
  // Finished matches played for this club are told to it once.
  const news = mine ? untold(club, me, player.matches, code) : [];
  useEffect(() => {
    if (!news.length || busy.current) return;
    busy.current = true;
    (async () => { for (const { seat, club: _, fixture, ...m } of news.slice(0, 10)) await send({ k: 'result', m, ...(fixture && { fixture }) }); busy.current = false; })();
  }, [news.length, entries.length]);
  const open = c => { keepClubs([...myClubs(), c]); try { localStorage.setItem(LAST, c); } catch { /* lasts for this visit */ } setAll(myClubs()); setCode(c); };
  return {
    code, all, club, me, mine, online: mine ? [me, ...online.filter(x => x !== me)] : online, state, note, send, open,
    create(name) { names.current = { name }; const c = newCode(); open(c); return c; },
    async leave() { await send({ k: 'leave' }); forgetClub(code); setAll(myClubs()); setCode(remembered()); },
  };
}
