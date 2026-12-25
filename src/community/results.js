/* Results both players confirmed, from every club this browser belongs to. */
import { time } from '../shared/safe.js';
import { Notebook, myClubs } from '../engine/clubLink.js';
import { agreed, fold } from './club.js';

/** An entry that can be read. Damaged ones are passed over, so one of them does not hide the whole club. */
export const sound = e => !!e && typeof e.a === 'string' && Number.isInteger(e.n) && Number.isFinite(e.t) && time(e.at) > 0 && typeof e.b?.k === 'string';
export const clubs = () => myClubs().map(code => { try { return { code, club: fold(new Notebook(code, (JSON.parse(localStorage.getItem(`club:${code}`)) ?? []).filter(sound)).all) }; } catch { return null; } }).filter(Boolean);
export const clubResults = () => clubs().flatMap(({ club }) => agreed(club));
/** Members who asked to be in the running for the wooden spoon. */
export const spooners = () => new Set(clubs().flatMap(({ club }) => Object.values(club.members).filter(m => m.spoon).map(m => m.id)));
