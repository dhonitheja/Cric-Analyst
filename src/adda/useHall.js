/* One party kept by the server, in the shape useParty() gives the pages. Used instead of it while ROOMS in src/shared/paused.js is set. */
import { useCallback, useMemo, useRef } from 'react';
import { call } from '../rooms/live.js';
import { useRoom } from '../rooms/useRoom.js';
import { START, attend, step } from './engine.js';
import { useFloats } from './useParty.js';

const KIND = { start: START, step: (s, e) => step(s, { seq: e.n, by: e.a, at: e.at, b: e.b, host: e.host }) };
export function useHall(room) {
  const [floats, float] = useFloats(), R = useRoom(room, KIND, float), { line, ready, tell, send } = R;
  const s = useMemo(() => attend(R.s, { host: R.host, seated: R.people.map(p => p.who), banned: R.banned }), [R.s, R.host, R.people, R.banned]);
  const status = { live: ready ? 'live' : 'joining', connecting: ready ? 'away' : 'joining', elsewhere: 'other', closed: 'gone' }[line];
  // Pictures need a place on the server that checks them first. Until then links, stickers and words do the job.
  const link = useRef({ send, pic: async () => null, put: async () => { throw new Error('Your own pictures cannot be shared here yet. Links, stickers and captions work.'); } }); link.current.send = send;
  const cheer = useCallback(what => { call('cheer', { in_room: room, what }).catch(() => {}); }, [room]);      // it comes back to this page too, like everybody else's
  return { float, floats, s, online: R.online, status, me: R.me, note: R.note, tell, late: R.late, bytes: R.bytes, ahead: R.ahead, link, send, cheer, saving: true, back: null, takeOver: R.here, boss: R.boss && status !== 'other', people: R.people, size: R.size, kind: R.kind };
}
