/* Results both players confirmed, from every club this browser belongs to. */
import { Notebook, myClubs, savedClub, sound } from '../engine/clubLink.js';
import { agreed, fold } from './club.js';

/** Damaged entries are passed over or read from the spare copy, so one of them does not hide the whole club. */
export { sound };
export const clubs = () => myClubs().map(code => { try { const book = new Notebook(code), { entries, back } = savedClub(code); if (back && !entries.length) return null; book.take(entries); return { code, club: fold(book.all) }; } catch { return null; } }).filter(Boolean);
export const clubResults = () => clubs().flatMap(({ club }) => agreed(club));
/** Members who asked to be in the running for the wooden spoon. */
export const spooners = () => new Set(clubs().flatMap(({ club }) => Object.values(club.members).filter(m => m.spoon).map(m => m.id)));
