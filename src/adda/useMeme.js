/* What every meme card needs, so it is not handed down through the whole hall. */
import { createContext, useContext, useEffect, useState } from 'react';
export const Meme = createContext(null);
export const useMeme = () => useContext(Meme);
/** The party's clock. every: how often to look, in milliseconds. */
export function useNow(ahead, every) { const [t, setT] = useState(Date.now()); useEffect(() => { setT(Date.now()); const w = setInterval(() => setT(Date.now()), every); return () => clearInterval(w); }, [every]); return t + ahead; }
/** A list kept in this browser for one party. */
export function useKept(key) {
  const [list, setList] = useState(() => { try { const l = JSON.parse(localStorage.getItem(key)); return Array.isArray(l) ? l : []; } catch { return []; } });
  const put = next => { setList(next); try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* lasts for this visit */ } };
  return [list, id => put(list.includes(id) ? list.filter(x => x !== id) : [...list, id]), () => put([])];
}
