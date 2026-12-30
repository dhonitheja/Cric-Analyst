/* A copy of what this browser has saved, for people to keep. The player key is left out: whoever holds it can write in your name.
   So are predictions nobody is meant to see yet. They stay in the browser. */
import { fold } from '../community/club.js';
import { agreedOutcome } from '../community/predict.js';
import { sound } from '../community/results.js';
import { Notebook } from '../engine/clubLink.js';
import { attempt } from './safe.js';

const OURS = /^((adda|club):[A-Z]{6}(:(good|damaged|other)(:\d+)?)?|clubs|club|name|gully-days-prefs|(player|match|gully-days)(:damaged(:\d+)?)?)$/;
const ODD = 'Left out: this record is damaged and may hold sealed predictions. It is still in the browser.';
/** A party's host holds the sealed predictions apart from the list; revealing them copies them into the list. */
const party = raw => {
  const p = attempt(() => JSON.parse(raw), undefined);
  if (p === undefined) return raw.split(/"secret"\s*:/)[0];                       // damaged: the sealed part is always written last
  if (p !== null && !Array.isArray(p?.log)) return ODD;
  if (!p || !Object.hasOwn(p, 'secret')) return raw;
  const { secret, ...rest } = p; return JSON.stringify(rest);
};
/** A club's calls count as revealed once two members agree on the result, or that day is over in India. The start is not enough: a member typed it in. */
const club = (raw, code, now) => {
  const l = attempt(() => JSON.parse(raw), undefined);
  if (l === null) return raw;
  if (l !== undefined && (!Array.isArray(l) || l.some(Array.isArray))) return ODD;
  if (!l) return raw.split(/(?=\{\s*"a"\s*:)/).filter(x => !/"tip"/.test(x)).join('');   // damaged: no telling which are sealed
  const all = attempt(() => fold(new Notebook(code, l.filter(sound)).all).outcomes, {});
  const sealed = e => { if (e?.b?.k !== 'tip') return false; const id = typeof e.b.match === 'string' ? e.b.match : ''; return !(now >= Date.parse(`${id.slice(0, 10)}T24:00:00+05:30`)) && !(Object.hasOwn(all, id) && agreedOutcome(all[id])); };
  return l.some(sealed) ? JSON.stringify(l.filter(e => !sealed(e))) : raw;
};
/** Every saved record as it is stored, damaged ones too, less the sealed predictions. */
export const savedCopy = (box = localStorage, now = Date.now()) => {
  const all = {};
  for (let i = 0; i < box.length; i++) {
    const k = box.key(i); if (!OURS.test(k)) continue;
    const raw = box.getItem(k), [kind, code] = k.split(':');
    if (kind === 'match' && /"token"/.test(raw)) continue;                      // a friends' match: its key is not for sharing
    all[k] = kind === 'adda' ? party(raw) : kind === 'club' && code ? club(raw, code, now) : raw;
  }
  return all;
};
export function download() {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(savedCopy(), null, 1)], { type: 'application/json' }));
  a.download = 'cric-analyst-saved.json'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
}
