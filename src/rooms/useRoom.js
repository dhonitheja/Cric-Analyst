/* One room of the server on a page: its entries added up, who is in it, and sending. kind: { start, step(state, entry) }. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStay } from '../shared/me.js';
import { connect, keepInvite, poster, whoami } from './live.js';
import { openRoom, single } from './room.js';

const WHY = {
  elsewhere: 'You are using this in another window or on another device. Press "Use it here" first.', closed: 'You are not in here any more.', crowded: 'Too much came from this network today. Try mobile data, or come back tomorrow.', full: 'There is no space left in here for anything new. The host can still finish an auction.', enough: 'That is all one person can send in a day. Come back tomorrow.',
};
const coder = new TextEncoder(), size8 = body => coder.encode(JSON.stringify(body)).length;
const NONE = { people: [], host: '', size: 0, banned: [] };
/** An entry as the rules expect it. A deleted account's entries carry its old number. */
const entry = e => ({ a: e.who ?? e.body.was ?? '', n: e.seq, at: Date.parse(e.at), b: e.body, host: e.body.boss === true });

export function useRoom(room, { start, step }, onCheer) {
  const [v, setV] = useState({ s: start, seq: 0, bytes: 0 }), [info, setInfo] = useState(null), [line, setLine] = useState('connecting'), [ahead, setAhead] = useState(0), [note, setNote] = useState(''), [me, setMe] = useState(''), [waiting, setWaiting] = useState(0), [ready, setReady] = useState(false);
  const link = useRef(null), entries = useRef([]), timer = useRef(0), cheer = useRef(onCheer); cheer.current = onCheer;
  useStay(waiting > 0);
  // Something of mine has been on its way for a moment: the page says so. Most answers are quicker than that
  const [late, setLate] = useState(false); useEffect(() => { if (!waiting) { setLate(false); return; } const t = setTimeout(() => setLate(true), 800); return () => clearTimeout(t); }, [waiting > 0]);
  const tell = useCallback(t => { setNote(t); clearTimeout(timer.current); if (t) timer.current = setTimeout(() => setNote(''), 7000); }, []);
  useEffect(() => {
    if (!room) return;
    let over = false, s = start, seq = 0, bytes = 0, first = null, drawn = 0, best = Infinity, clock = 0, retry; entries.current = [];
    setV({ s, seq, bytes }); setInfo(null); setLine('connecting'); setReady(false);
    const draw = () => { drawn ||= setTimeout(() => { drawn = 0; if (over) return; setV({ s, seq, bytes }); if (first !== null && seq >= first) setReady(true); }); };      // two hundred entries at once are drawn once
    const open = async () => {
      try {
        const db = await connect(), id = await whoami(db); if (over) return; if (!id) { setLine('closed'); return; }
        setMe(id);
        link.current = openRoom(db, room, {
          entry(e) { const x = entry(e); entries.current.push(x); seq = e.seq; bytes += size8(e.body); try { s = step(s, x); } catch (e) { console.warn(e?.message); } draw(); },
          state: x => !over && setLine(x), cheer: (what, who) => cheer.current?.(what, who),
          info(i, now, took) { if (over) return; first ??= i.last; setInfo(i); if (took <= best || Math.abs(now - clock) > took) { best = took; clock = now; setAhead(now); } draw(); },      // the quickest answer tells the time best
        }, { me: id, post: poster(db, room) });
      } catch { if (!over) retry = setTimeout(open, 3000); }                      // not even the code or the sign-in could be read
    };
    open();
    return () => { over = true; clearTimeout(retry); clearTimeout(drawn); link.current?.close(); link.current = null; };
  }, [room, start, step]);
  /** True when it is on the list. Otherwise the reason is shown. b: an entry, or a function that makes it from the entries there are now. quiet: nobody pressed anything, so nobody is told. */
  const once = useCallback(async (b, quiet) => {
    const l = link.current; if (!l) { tell('Not connected yet. Try again in a moment.'); return false; }
    const body = typeof b === 'function' ? b(entries.current) : b; if (!body) return false;
    setWaiting(n => n + 1); const got = await l.send(body); setWaiting(n => n - 1);
    if (got.how === 'ok' || got.how === 'again') return true;
    if (!quiet) tell(`${got.why ?? WHY[got.how] ?? 'That did not work.'}${got.maybe ? ' The last thing you sent may have arrived: look before you send it again.' : ''}`); return false;
  }, [tell]);
  const send = useMemo(() => single(once), [once]);
  const { people, host, size, banned } = info ?? NONE;
  useEffect(() => { if (me && host && host !== me) keepInvite(room, ''); }, [room, me, host]);      // the link ended with my turn as host
  return { s: v.s, bytes: v.bytes, me, people, host, size, banned, boss: !!me && host === me, online: people.filter(p => p.here).map(p => p.who), line, ready, ahead, note, tell, waiting, late, send, here: () => link.current?.here(), kind: info?.kind };
}
