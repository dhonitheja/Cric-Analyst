import { useState } from 'react';

const KEY = 'pitchNotes', HELPS = ['Not sure', 'Batting', 'Pace', 'Spin'], MAX = 280;
function read() {
  try { const all = JSON.parse(localStorage.getItem(KEY)); return all && typeof all === 'object' && !Array.isArray(all) ? all : {}; } catch { return {}; }
}

/** One note per ground and day, kept in this browser. Mount it with a key, so another day starts from its own note. */
export function PitchNote({ ground, city, day }) {
  const id = `${day} ${ground}`, [note, setNote] = useState(() => ({ helps: HELPS[0], text: '', ...read()[id] })), [kept, setKept] = useState(true);
  const change = part => {
    const next = { ...note, ...part }, all = read();
    if (next.text.trim() || next.helps !== HELPS[0]) all[id] = next; else delete all[id];
    setNote(next);
    try { localStorage.setItem(KEY, JSON.stringify(all)); setKept(true); } catch { setKept(false); }
  };
  return (
    <div className="pitch-note">
      <h3>Your pitch note for {city}</h3>
      <label className="against">Looks good for{' '}
        <select value={note.helps} onChange={e => change({ helps: e.target.value })}>{HELPS.map(h => <option key={h}>{h}</option>)}</select>
      </label>
      <textarea aria-label="Pitch note" rows={3} maxLength={MAX} value={note.text} placeholder="Dry surface, a few cracks at one end" onChange={e => change({ text: e.target.value })} />
      <p className="note measure" role="status">{kept ? 'Saved in this browser for this ground and day. Only you can see it, and it does not change the team sheet.' : 'This browser would not save the note. It will be gone when you leave the page.'}</p>
    </div>
  );
}
