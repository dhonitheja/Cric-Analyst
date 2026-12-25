/* The match this tab was in the middle of, so a refresh carries on. While friends' matches are paused, one that was left here stays
   exactly as it was, and a match against the computer is kept beside it. */
import { PAUSED } from '../shared/paused.js';

const MATCH = 'match', BESIDE = 'match-solo', ASIDE = 'match-aside';
const read = k => { try { return JSON.parse(sessionStorage.getItem(k) || 'null'); } catch { return null; } };
const slot = () => { const m = read(MATCH); return PAUSED && m && !m.solo ? BESIDE : MATCH; };
const fit = m => typeof m === 'object' && (m.solo ? Array.isArray(m.log) && m.log.every(x => x && typeof x === 'object') : !PAUSED && typeof m.room === 'string');
export const loadMatch = () => { const m = read(slot()); return m && fit(m) ? m : null; };
export const saveMatch = m => { try { sessionStorage.setItem(slot(), JSON.stringify(m)); } catch { /* a refresh starts a new match */ } };
export const clearMatch = () => { try { sessionStorage.removeItem(slot()); } catch { /* nothing kept */ } };
/** A match that cannot be opened is moved out of the way, not deleted. */
export const setAside = () => { try { const k = slot(), m = sessionStorage.getItem(k); if (m) { sessionStorage.setItem(ASIDE, m); sessionStorage.removeItem(k); } } catch { /* nothing kept */ } };
