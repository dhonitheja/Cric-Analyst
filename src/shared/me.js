/* This browser's player: who they are, how they like the site, and every match they finished. Kept in this browser only,
   unless they join a club or Supabase is connected. */
import { useEffect, useSyncExternalStore } from 'react';
import { GAMES } from '../engine/sim.js';
import { putBy, time } from './safe.js';

const KEY = 'player', KEEP = 400, TEAMS = ['csk', 'dc', 'gt', 'kkr', 'lsg', 'mi', 'pbks', 'rcb', 'rr', 'srh'];
const START = { name: '', nick: '', team: '', number: 10, look: 0, shown: [], spoon: false, tone: 'funny', lang: 'english', roast: false, matches: [], agreed: 0, points: 0, daily: {}, seenBadges: [], bowled: false };
const same = (a, b) => a != null && typeof a === typeof b && Array.isArray(a) === Array.isArray(b);
const count = n => Number.isInteger(n) && n >= 0;
/** A finished match with everything the pages count. */
const whole = m => !!m && typeof m.id === 'string' && typeof m.mode === 'string' && Object.hasOwn(GAMES, m.mode) && time(m.at) > 0 && [0, 1, null].includes(m.winner) && [0, 1].includes(m.first) && [0, 1].includes(m.seat) && Array.isArray(m.sides) && m.sides.length === 2
  && m.sides.every(s => s && typeof s.name === 'string' && TEAMS.includes(s.team) && ['runs', 'wickets', 'balls'].every(k => count(s[k])) && Array.isArray(s.balls_));
const COUNTS = ['extras', 'fours', 'sixes', 'dots', 'ducks', 'golden', 'took', 'lbw', 'stray', 'yorkers', 'worstOver'], SHOWN = { fours: '4', sixes: '6', dots: '0' };
/** Fills in what a damaged match lacks: from its own balls and scores where they tell, or else with nothing. Returns the match, and whether something wrong was replaced, so the original has to be kept. */
function mend(m) {
  let wrong = false; const fix = (v, ok, or) => { if (v != null && ok(v)) return v; wrong ||= v != null; return or; }, text = v => typeof v === 'string' && !!v, yes = v => typeof v === 'boolean', small = v => count(v) && v >= 1 && v <= 5;
  const sides = m.sides.map(s => {
    const balls_ = s.balls_.filter(b => /^(W|wd|nb|\d)$/.test(b)); wrong ||= balls_.length < s.balls_.length;
    return { ...s, id: fix(s.id, v => typeof v === 'string', ''), balls_, ...Object.fromEntries(COUNTS.map(k => [k, fix(s[k], count, balls_.filter(b => b === SHOWN[k]).length)])), best: fix(s.best, b => text(b.name) && count(b.runs) && count(b.balls), null), shots: fix(s.shots, x => same(x, {}) && Object.values(x).every(count), {}) };
  });
  const by = sides[m.first].runs - sides[1 - m.first].runs, computer = fix(m.computer, yes, m.id.startsWith('solo')), chase = 1 - m.first;
  wrong ||= !computer && !!m.level;
  const said = m.winner === null ? 'Match tied' : m.winner !== m.first ? 'by wickets' : by > 0 ? `by ${by} ${by === 1 ? 'run' : 'runs'}` : 'by runs';
  return [{ ...m, sides, computer, level: computer ? fix(m.level, text, 'level unknown') : '', lastBall: fix(m.lastBall, yes, false), tight: fix(m.tight, yes, sides[chase].balls_.length < m.sides[chase].balls_.length ? false : undefined), overs: fix(m.overs, small), wickets: fix(m.wickets, small), text: fix(m.text, v => (m.winner === null ? v === said : /^by (\d+ )?(run|wicket)s?$/.test(v)), said) }, wrong];
}
let kept = true;                                                               // false while a damaged record is stored that could not be copied
const shelve = raw => { kept = putBy(KEY, raw); };
const read = () => {
  kept = true;
  try {
    const raw = localStorage.getItem(KEY), name = localStorage.getItem('name') ?? '';
    let p = {}; try { p = JSON.parse(raw) ?? {}; } catch { shelve(raw); }
    const good = Object.fromEntries(Object.keys(START).filter(k => same(p[k], START[k]) || (k === 'number' && p[k] === '')).map(k => [k, p[k]]));
    const mended = (good.matches ?? []).filter(whole).map(mend), matches = mended.map(([m]) => m); if (mended.some(([, wrong]) => wrong) || typeof p !== 'object' || Array.isArray(p) || (p.team && !TEAMS.includes(p.team)) || matches.length < (good.matches ?? []).length || Object.keys(START).some(k => p[k] != null && !Object.hasOwn(good, k))) shelve(raw);
    const other = typeof p === 'object' && !Array.isArray(p) ? Object.fromEntries(Object.entries(p).filter(([k]) => !Object.hasOwn(START, k))) : {};   // written by another version of the site: carried along
    return { ...other, ...START, ...good, name: good.name || name, team: TEAMS.includes(p.team) ? p.team : '', matches };
  } catch { try { shelve(localStorage.getItem(KEY)); } catch { kept = false; } return START; }
};
let now = read(); const hear = new Set();
export const getMe = () => now;
/** Changes some fields and keeps them. False if the browser would not store them, for example in private mode. */
export function setMe(part) {
  now = { ...read(), ...now, ...(typeof part === 'function' ? part(now) : part) };
  now.matches = now.matches.slice(-KEEP);
  let ok = kept;
  if (ok) try { localStorage.setItem(KEY, JSON.stringify(now)); localStorage.setItem('name', now.name); } catch { ok = false; }
  hear.forEach(fn => fn());
  return ok;
}
/** Matches that could not be saved earlier are added to what is stored, not dropped for it. */
export const addMatch = m => { const stored = read(), missing = now.matches.filter(x => !stored.matches.some(y => y.id === x.id)); if (kept) now = { ...stored, matches: [...stored.matches, ...missing].sort((a, b) => a.at - b.at) }; if (!now.matches.some(x => x.id === m.id)) { setMe({ matches: [...now.matches, m] }); return true; } return false; };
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
/** Asks before the page is left, while something in it could not be saved. */
export const useStay = unsaved => useEffect(() => { if (!unsaved) return; const ask = e => e.preventDefault(); addEventListener('beforeunload', ask); return () => removeEventListener('beforeunload', ask); }, [unsaved]);
export const useDay = () => useSyncExternalStore(fn => { light.add(fn); return () => light.delete(fn); }, isDay);
export const wearTeam = team => { root.dataset.team = team || now.team || 'mi'; };
export const pickTeam = team => { if (TEAMS.includes(team)) { setMe({ team }); wearTeam(team); } };
