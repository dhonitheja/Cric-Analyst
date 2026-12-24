/* This browser's player: who they are, how they like the site, and every match they finished. Kept in this browser only,
   unless they join a club or Supabase is connected. */
import { useSyncExternalStore } from 'react';

const KEY = 'player', KEEP = 400, TEAMS = ['csk', 'dc', 'gt', 'kkr', 'lsg', 'mi', 'pbks', 'rcb', 'rr', 'srh'];
const START = { name: '', nick: '', team: '', number: 10, look: 0, shown: [], spoon: false, tone: 'funny', lang: 'english', roast: false, matches: [], agreed: 0, points: 0, daily: {}, seenBadges: [] };
const read = () => {
  try {
    const p = JSON.parse(localStorage.getItem(KEY)) ?? {}, name = localStorage.getItem('name') ?? '';
    return { ...START, ...p, name: p.name || name, team: TEAMS.includes(p.team) ? p.team : '', matches: Array.isArray(p.matches) ? p.matches : [] };
  } catch { return START; }
};
let now = read(); const hear = new Set();
export const getMe = () => now;
/** Changes some fields and keeps them. False if the browser would not store them, for example in private mode. */
export function setMe(part) {
  now = { ...read(), ...now, ...(typeof part === 'function' ? part(now) : part) };
  now.matches = now.matches.slice(-KEEP);
  let ok = true;
  try { localStorage.setItem(KEY, JSON.stringify(now)); localStorage.setItem('name', now.name); } catch { ok = false; }
  hear.forEach(fn => fn());
  return ok;
}
export const addMatch = m => { if (!read().matches.some(x => x.id === m.id)) { now = read(); setMe({ matches: [...now.matches, m] }); return true; } return false; };
if (typeof addEventListener === 'function') addEventListener('storage', e => { if (e.key === KEY) { now = read(); hear.forEach(fn => fn()); } });
export const useMe = () => useSyncExternalStore(fn => { hear.add(fn); return () => hear.delete(fn); }, getMe);

/* ---------- day and night, and team colours ---------- */
const root = typeof document === 'undefined' ? null : document.documentElement, THEME = 'theme', light = new Set();
export const isDay = () => root?.dataset.theme === 'day';
export function setDay(day) {
  const go = () => { root.dataset.theme = day ? 'day' : 'night'; light.forEach(fn => fn()); };
  try { localStorage.setItem(THEME, day ? 'day' : 'night'); } catch { /* the choice lasts for this page */ }
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(go); else go();
}
export const useDay = () => useSyncExternalStore(fn => { light.add(fn); return () => light.delete(fn); }, isDay);
export const wearTeam = team => { root.dataset.team = team || now.team || 'mi'; };
export const pickTeam = team => { if (TEAMS.includes(team)) { setMe({ team }); wearTeam(team); } };
