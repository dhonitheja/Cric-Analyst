/* One party, live, and the player facts the room uses. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { identity } from '../engine/clubLink.js';
import { pool } from '../community/auction.js';
import { roleOf } from '../analyst/helpers.js';
import { useStay } from '../shared/me.js';
import { START } from './engine.js';
import { openParty } from './room.js';
import { cloudOn, openCloudParty } from './cloud.js';

/** Reactions that float up the stage and are gone. */
export function useFloats() {
  const [floats, setFloats] = useState([]);
  const float = useCallback((e, by) => { const id = Math.random(); setFloats(f => [...f.slice(-14), { id, e, by, x: 6 + Math.random() * 84 }]); setTimeout(() => setFloats(f => f.filter(x => x.id !== id)), 2800); }, []);
  return [floats, float];
}
export function useParty(code, hosting) {
  const [s, setS] = useState(START), [online, setOnline] = useState([]), [status, setStatus] = useState('joining'), [me, setMe] = useState(''), [note, setNote] = useState(''), [ahead, setAhead] = useState(0), [floats, float] = useFloats(), [saving, setSaving] = useState(true), [back, setBack] = useState(null);
  const link = useRef(null), timer = useRef(0);
  useStay(hosting && !saving);
  const tell = useCallback(t => { setNote(t); clearTimeout(timer.current); if (t) timer.current = setTimeout(() => setNote(''), 6000); }, []);
  useEffect(() => {
    if (!cloudOn) identity().then(i => setMe(i.id), () => setStatus('off'));
    const l = (cloudOn ? openCloudParty : openParty)(code, {
      state: setS, online: setOnline, status: setStatus, note: tell, clock: setAhead, me: setMe,
      cheer: float, saving: setSaving, back: setBack,
    }, { hosting });
    link.current = l; return () => l.close();
  }, [code, hosting, tell, float]);
  /** True when it is on the list. The reason is shown when it is not. */
  const send = useCallback(async b => { const why = await link.current.send(b); if (why) tell(why); return !why; }, [tell]);
  return { float, s, online, status, me, note, tell, ahead, floats, link, send, cheer: e => link.current?.cheer(e), saving, back, takeOver: () => link.current?.takeOver?.(), boss: !!me && s.host === me && status !== 'other' };
}

const get = url => fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
const job = p => (p.keeper ? 'keep' : /all/i.test(roleOf(p)) ? 'all' : p.bowls ? 'bowl' : 'bat');
/** Every player this site knows: name, role and IPL record. Without the files a party still works, with names typed in. */
export function useBooks() {
  const [raw, setRaw] = useState({});
  useEffect(() => { for (const [k, url] of [['data', 'data.json'], ['past', 'history/players.json'], ['photos', 'photos.json']]) get(url).then(v => setRaw(r => ({ ...r, [k]: v })), () => setRaw(r => ({ ...r, [k]: null }))); }, []);
  return useMemo(() => {
    const { data, past, photos } = raw, book = new Map();
    for (const [id, full, overseas, keeper, years, teams, played, bat, bowl, best] of past ?? []) {
      const role = keeper ? 'keep' : bowl[0] > 120 && bat[0] > bowl[0] * .5 && bat[0] > 200 ? 'all' : bowl[0] > bat[0] ? 'bowl' : 'bat';
      book.set(id, { id, name: full || id, role, overseas: !!overseas, seasons: years.length, record: { years, teams: Object.keys(teams), played, bat, bowl, best } });
    }
    for (const [team, t] of Object.entries(data?.teams ?? {})) for (const [id, p] of Object.entries(t.players)) book.set(id, { seasons: 0, ...book.get(id), id, name: p.name, role: job(p), overseas: p.overseas, now: team, style: p.style });
    const names = new Map(); for (const p of book.values()) { const n = names.has(p.name.toLowerCase()) ? `${p.name} (${p.id})` : p.name; names.set(n.toLowerCase(), { ...p, label: n }); }
    return { data: data ?? null, photos: photos ?? {}, book, names, pool: data ? pool(data) : null };
  }, [raw]);
}
