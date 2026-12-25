/* Results both players confirmed, from every club this browser belongs to. */
import { Notebook, myClubs, sound } from '../engine/clubLink.js';
import { agreed, fold } from './club.js';

/** Damaged entries are passed over, so one of them does not hide the whole club. */
export { sound };
export const clubs = () => myClubs().map(code => { try { return { code, club: fold(new Notebook(code, (JSON.parse(localStorage.getItem(`club:${code}`)) ?? []).filter(sound)).all) }; } catch { return null; } }).filter(Boolean);
export const clubResults = () => clubs().flatMap(({ club }) => agreed(club));
/** Members who asked to be in the running for the wooden spoon. */
export const spooners = () => new Set(clubs().flatMap(({ club }) => Object.values(club.members).filter(m => m.spoon).map(m => m.id)));
