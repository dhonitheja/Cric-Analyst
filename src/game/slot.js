/* The match this tab was in the middle of, so a refresh carries on. While friends' matches are paused, one that was left here stays
   exactly as it was, and a match against the computer is kept beside it. */
import { PAUSED } from '../shared/paused.js';
import { putBy } from '../shared/safe.js';

const MATCH = 'match', BESIDE = 'match-solo';
const read = k => { try { return JSON.parse(sessionStorage.getItem(k) || 'null'); } catch { return null; } };
const slot = () => { const m = read(MATCH); return PAUSED && m && !m.solo ? BESIDE : MATCH; };
const fit = m => !!m && typeof m === 'object' && (m.solo ? Array.isArray(m.log) && m.log.every(x => x && typeof x === 'object') : !PAUSED && typeof m.room === 'string');
/** A copy that outlives the tab, or if there is no room for one, a copy in the tab. */
const keep = k => { const raw = sessionStorage.getItem(k); return putBy(MATCH, raw) || putBy(MATCH, raw, () => sessionStorage); };
/** Whether this place can be written over: what is there can be read, or a copy of it has been put by. */
const free = k => fit(read(k)) || keep(k);
export const loadMatch = () => { const m = read(slot()); return fit(m) ? m : null; };
export const saveMatch = m => { try { const k = slot(); if (free(k)) sessionStorage.setItem(k, JSON.stringify(m)); } catch { /* a refresh starts a new match */ } };
export const clearMatch = () => { try { const k = slot(); if (free(k)) sessionStorage.removeItem(k); } catch { /* nothing kept */ } };
/** A match that cannot be opened is moved out of the way, not deleted. */
export const setAside = () => { try { const k = slot(); if (keep(k)) sessionStorage.removeItem(k); } catch { /* nothing kept */ } };
