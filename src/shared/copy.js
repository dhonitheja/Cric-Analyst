/* A copy of what this browser has saved, for people to keep. The player key is left out: whoever holds it can write in your name. */
const OURS = /^(adda:[A-Z]{6}|club:[A-Z]{6}|clubs|club|player|player:damaged|name)$/;
/** Every saved record exactly as it is stored, damaged ones too. */
export const savedCopy = (box = localStorage) => { const all = {}; for (let i = 0; i < box.length; i++) { const k = box.key(i); if (OURS.test(k)) all[k] = box.getItem(k); } return all; };
export function download() {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(savedCopy(), null, 1)], { type: 'application/json' }));
  a.download = 'cric-analyst-saved.json'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
}
