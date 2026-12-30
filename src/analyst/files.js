/* The analyst's three files, asked for once and as early as possible: before the page's own code has arrived. */
const get = (f, spare) => fetch(f).then(r => (r.ok ? r.json() : Promise.reject(new Error(`${f}: ${r.status}`)))).catch(e => { if (spare === undefined) throw e; return spare; });
let asked;
export const files = () => { if (!asked) { asked = Promise.all([get('data.json'), get('photos.json', {}), get('stats.json', null)]); asked.catch(() => {}); } return asked; };   // the page shows a failure itself
