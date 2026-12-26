/* Pictures people make or upload. Each one is redrawn here as a small JPEG, which drops hidden data such as where a photo was taken, and is
   known by the SHA-256 of its bytes: whoever hands it over, a changed picture no longer matches its name and is thrown away. */
export const PIC = { file: 12e6, bytes: 110e3, side: 900 };
const JPEG = [0xff, 0xd8, 0xff], TYPES = [JPEG, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]], starts = (b, sig) => sig.every((x, i) => b[i] === x);
const webp = b => String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP';
export const hash = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), x => x.toString(16).padStart(2, '0')).join('');
/** Are these bytes the picture with this name, and nothing else? */
export const genuine = async (id, bytes) => bytes.length > 100 && bytes.length <= PIC.bytes && starts(bytes, JPEG) && await hash(bytes) === id;

/** A file somebody chose, checked by what is in it and not by its name. Gives something a canvas can draw, or throws what to tell them. */
export async function readPicture(file) {
  if (file.size > PIC.file) throw new Error('That picture is over 12 MB. Choose a smaller one.');
  const b = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (!TYPES.some(t => starts(b, t)) && !webp(b)) throw new Error('Choose a JPEG, PNG or WebP picture.');
  try { return await createImageBitmap(file); } catch { throw new Error('That picture could not be opened.'); }
}
/** Any drawing as a JPEG small enough to send. */
export async function pack(source, side = PIC.side) {
  const k = Math.min(1, side / Math.max(source.width, source.height)), w = Math.max(1, Math.round(source.width * k)), h = Math.max(1, Math.round(source.height * k)), el = document.createElement('canvas'), c = el.getContext('2d');
  el.width = w; el.height = h; c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.drawImage(source, 0, 0, w, h);
  for (const q of [.86, .74, .6, .45, .3]) { const blob = await new Promise(r => el.toBlob(r, 'image/jpeg', q)); if (blob && blob.size <= PIC.bytes) return { bytes: new Uint8Array(await blob.arrayBuffer()), w, h }; }
  if (side > 300) return pack(source, Math.round(side * .7)); throw new Error('That picture could not be made small enough.');
}

/* Kept in this browser, so the wall is still there after a refresh. */
let db; const base = () => (db ??= new Promise((ok, no) => { const r = indexedDB.open('adda-pics', 1); r.onupgradeneeded = () => r.result.createObjectStore('pics'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
const ask = async (mode, f) => { const d = await base(); return new Promise((ok, no) => { const r = f(d.transaction('pics', mode).objectStore('pics')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
export const memory = () => { const m = new Map(); return { get: async id => m.get(id), put: async (id, b) => { m.set(id, b); } }; };
const visit = memory();                                                        // pictures this browser has no room for last until the page is closed
export const album = { get: async id => await ask('readonly', o => o.get(id)).catch(() => undefined) ?? visit.get(id), put: (id, bytes) => ask('readwrite', o => o.put(bytes, id)).catch(() => visit.put(id, bytes)) };
