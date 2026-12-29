/* Deletes rooms whose time is up: pictures first, through the storage service, because deleting their rows would leave the files behind. Then the
   room, which takes its members, entries, invitations and secrets with it. If a picture cannot be deleted its room stays for the next run, and the
   others go. Last, guest accounts that belong to no room. */
export async function tidy(db) {
  const ok = ({ data, error }) => { if (error) throw new Error(error.message ?? String(error)); return data ?? []; }, files = db.storage.from('rooms'), done = { rooms: 0, pictures: 0, guests: 0 }, seen = [], stuck = [];
  for (;;) {
    const due = ok(await db.rpc('rooms_to_delete', { but: seen })); if (!due.length) break;
    for (const room of due) {
      seen.push(room);
      try {
        for (let last = ''; ;) {
          const names = ok(await files.list(room, { limit: 1000 })).map(f => `${room}/${f.name}`); if (!names.length) break;
          if (names[0] === last) throw new Error('a picture is still there after deleting it'); last = names[0];
          ok(await files.remove(names)); done.pictures += names.length;
        }
        ok(await db.from('rooms').delete().eq('id', room)); done.rooms++;
      } catch (e) { stuck.push(e.message); }
    }
  }
  done.guests = ok(await db.rpc('forget_guests'));
  if (stuck.length) throw new Error(`${stuck.length} rooms could not be deleted, ${done.rooms} were: ${stuck[0]}`);      // seen in the function's log
  return done;
}
