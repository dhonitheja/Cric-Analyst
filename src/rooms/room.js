/* One room kept by the server, as one window sees it.
   The server's list is the truth. A live message is only a hint that saves a question: if one is lost, doubled or late, the list still comes out right,
   because entries are numbered and the window asks for what is missing. Kinds of message it does not know are ignored, so new ones can be added.

   openRoom(db, room, on, options)
     db       a signed-in Supabase client
     on       entry(e): the next entry, each once and in order. state('live' | 'connecting' | 'elsewhere' | 'closed'). members(): somebody came or went.
              info(what enter_room answered, how far the server's clock is ahead, how long the answer took). cheer(what, who)
     post     (request, body, tab) => { how }: hands an action to the server function for this kind of room. It throws when there was no answer.
   Returns send(body), which ends in { how, maybe }. maybe: it went out and nobody answered, so it may have counted: look at the list before offering it again. Also here() to play in this window after all, sync() and close(). */
const PAGE = 200, WHOLE = 1000;      // entries asked for at once: few at first, more when the line is quick. The API gives no more than a thousand

export function openRoom(db, room, on, { me, post, tab = crypto.randomUUID(), retry = 1000, most = 30000, look = 5000, lookLive = 20000, patience = 10000, fresh = 15000 } = {}) {
  const later = new Map(), unsent = [];
  let last = 0, topic, channel, live = false, since = 0, shut = 0, openAt = 0;      // the list and the live channel
  let want = true, turn = null, wish = Date.now() + fresh, mine = false, known, again = false, busy, timer, fails = 0, missed = 0, crowd = 0, stopped = false, sending = false;      // want: to play in this window. turn: what the server said when this window looked. wish: how long that wish may push another window aside

  const pause = n => Math.min(most, retry * 2 ** (n - 1)) * (0.5 + Math.random() / 2);   // longer each time, and uneven, so that not everybody returns at the same moment
  /** On a half-dead line a request can hang for minutes. Everything here may be asked twice. */
  const soon = asked => { let t; return Promise.race([asked, new Promise((_, no) => { t = setTimeout(no, patience, new Error('no answer')); })]).finally(() => clearTimeout(t)); };
  const other = () => known && !mine && !want;
  const tell = () => { const now = stopped ? 'closed' : other() ? 'elsewhere' : live && mine && !fails ? 'live' : 'connecting'; if (now !== tell.was) on.state?.(tell.was = now); };
  const refuse = how => unsent.splice(0).forEach(a => a.done({ how, maybe: !!a.maybe }));
  const lose = () => { mine = false; if (!want) refuse('elsewhere'); };             // what was meant for a moment ago is not sent later from another window
  const take = e => { if (e?.seq > last) later.set(e.seq, e); while (later.has(last + 1)) { const next = later.get(++last); later.delete(last); on.entry?.(next); } };

  function listen(to) {
    const old = channel, it = channel = db.channel(`room:${to}`, { config: { private: true } }), current = f => (...a) => { if (channel === it && !stopped) f(...a); }; topic = to; live = false;
    it.on('broadcast', { event: 'entry' }, current(({ payload }) => { take(payload); if (later.size) sync(); }))
      .on('broadcast', { event: 'members' }, current(() => { on.members?.(); sync(); }))
      .on('broadcast', { event: 'cheer' }, current(({ payload }) => on.cheer?.(payload?.what, payload?.who)))
      .on('broadcast', { event: 'moved' }, current(() => { on.members?.(); sync(); }))
      .on('broadcast', { event: 'tab' }, current(({ payload }) => { if (payload?.who === me && payload.tab !== tab) sync(); }));      // the server knows who plays now; this message may be an old one
    const heard = current(s => {
      const was = live; live = s === 'SUBSCRIBED';
      if (live) { since = Date.now(); on.members?.(); }
      // On a lost connection the client joins again by itself. A channel that the server closed is gone: the client has already let go of it (doing that again
      // would take the next channel of the same name with it), and a new one is opened later, each time after a longer pause.
      if (s === 'CLOSED') { if (was && Date.now() - since > most) shut = 0; channel = topic = null; openAt = Date.now() + pause(++shut); }
      tell(); if (live || was) sync();
    });
    Promise.resolve(db.realtime?.setAuth?.()).catch(() => {}).then(() => { if (channel === it && !stopped) it.subscribe(heard); });      // a private channel wants the sign-in first
    if (old) db.removeChannel(old);
  }

  async function read() {
    for (let page = PAGE; ;) {
      const from = Date.now(), { data, error } = await soon(db.from('events').select('seq, who, at, body').eq('room', room).gt('seq', last).order('seq').limit(page));
      if (error) throw error; if (stopped) return;
      data.forEach(take); if (data.length < page) return; if (Date.now() - from < 3000) page = Math.min(WHOLE, page * 2);
    }
  }

  /** Asks where things stand and puts right what is not. One at a time; asked again meanwhile, it runs once more. */
  function sync() {
    if (stopped) return busy; if (busy) { again = true; return busy; }
    clearTimeout(timer); again = false;
    return busy = (async () => {
      const after = want ? turn : null, asked = Date.now();
      try {
        const { data, error } = await soon(db.rpc('enter_room', { in_room: room, this_tab: tab, after }));
        if (error || data.why === 'slow') throw error ?? new Error('slow'); if (stopped) return;
        if (data.why) { close(); return; }                                          // not a member any more, or the room is gone
        known = true; on.info?.(data, data.now - (asked + Date.now()) / 2, Date.now() - asked);
        if (data.mine) { mine = true; want = false; }
        else if (want && turn === null && (data.free || Date.now() < wish)) { turn = data.turn; again = true; }      // looked; now ask for the game
        else { if (after === turn) want = false; lose(); }                          // another window took over after that, or this one's wish is too old
        if (data.topic !== topic && Date.now() >= openAt) listen(data.topic);
        if (data.last > last) await read();
        fails = 0;
      } catch { fails++; }
    })().finally(() => {
      busy = null; if (stopped) return; tell(); if (!fails) push();
      clearTimeout(timer); if (again && !fails) sync(); else timer = setTimeout(sync, fails ? pause(fails) : live ? lookLive : look);
    });
  }

  /** Actions go out one after the other. Without an answer the same action is sent again with the same number, so it counts once. */
  async function push() {
    if (sending) return; sending = true;
    try {
      while (unsent.length && mine && !stopped) {
        const a = unsent[0]; a.maybe = true; const got = await soon(post(a.request, a.body, tab)); a.maybe = false; missed = 0;
        if (got.how === 'slow') { setTimeout(push, Math.min(retry * 3, retry * 0.5 * 2 ** crowd++) * (0.5 + Math.random() / 2)); return; }      // many write at once: again soon, then less often, and not all at the same moment
        crowd = 0;
        if (got.how === 'elsewhere') { lose(); tell(); sync(); return; }
        if (unsent[0] === a) unsent.shift(); a.done(got); if (got.seq > last) sync();
      }
    } catch { missed++; clearTimeout(timer); timer = setTimeout(sync, pause(missed)); } finally { sending = false; }
  }

  const wake = () => { if (globalThis.document?.visibilityState !== 'hidden') sync(); };
  globalThis.addEventListener?.('online', wake); globalThis.document?.addEventListener('visibilitychange', wake);
  function close() {
    if (stopped) return; stopped = true; clearTimeout(timer); refuse('closed'); if (channel) db.removeChannel(channel);
    globalThis.removeEventListener?.('online', wake); globalThis.document?.removeEventListener('visibilitychange', wake); tell();
  }
  tell(); sync();
  return {
    send: body => new Promise(done => { if (stopped || other()) return done({ how: stopped ? 'closed' : 'elsewhere', maybe: false }); unsent.push({ request: crypto.randomUUID(), body, done }); push(); }),
    here: () => { want = true; turn = null; wish = Date.now() + fresh; return sync(); }, sync, close,
  };
}
/** The same thing again while it is still the newest on its way is a double click, not a second order: both get the one answer.
    Only the newest: Chennai, Mumbai, Chennai is three wishes, and the last one counts. */
export function single(send) {
  let last = null;
  return (b, quiet = false) => {
    const key = typeof b === 'function' ? b : JSON.stringify(b); if (last?.key === key) return last.answer;
    const mine = last = { key }; return mine.answer = send(b, quiet).finally(() => { if (last === mine) last = null; });
  };
}
