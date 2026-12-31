"""Parties and clubs stay whole: one rule check for every record, one host at a time, recovery, seats and joining traffic.
Everything here talks through a relay inside the test. No outside connection is opened."""
import json
import os
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
FILES = {"E": "adda/engine.js", "R": "adda/room.js", "N": "engine/clubLink.js", "K": "community/club.js", "V": "shared/saved.js", "S": "shared/safe.js", "C": "shared/copy.js"}
HEAD = """
const box = {}; let room = Infinity; const size = () => Object.entries(box).reduce((n, [k, v]) => n + k.length + v.length, 0);
globalThis.localStorage = new Proxy({ getItem: k => (Object.hasOwn(box, k) ? box[k] : null), setItem(k, v) { const had = box[k]; box[k] = String(v); if (size() > room) { if (had === undefined) delete box[k]; else box[k] = had; throw new Error('QuotaExceededError'); } }, removeItem: k => { delete box[k]; }, key: i => Object.keys(box)[i] ?? null, get length() { return Object.keys(box).length; } }, { ownKeys: () => Object.keys(box), getOwnPropertyDescriptor: (_, k) => ({ value: box[k], enumerable: true, configurable: true }) });
const nap = ms => new Promise(r => setTimeout(r, ms)), until = async (f, most = 8000) => { for (const t = Date.now(); Date.now() - t < most && !f();) await nap(10); return !!f(); };
const who = async () => { const p = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']), pub = Buffer.from(await crypto.subtle.exportKey('raw', p.publicKey)).toString('base64'); return { id: Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pub))).subarray(0, 10).toString('hex'), pub, key: p.privateKey }; };
const copy = x => JSON.parse(JSON.stringify(x)), T = 1.7e12;
"""

# Time that belongs to the test. It moves on to the next timer only when everything started so far, signatures included, is done, so a busy
# computer changes nothing. Work that takes time on a real phone is not counted: a test that wants a slow network says so itself.
CLOCK = """
const turn = setImmediate, waits = new Map(); let at_ = 1.8e12, last_ = 0, works = 0, line_ = Promise.resolve(), seed_ = 1;
Date.now = () => at_; Math.random = () => (seed_ = seed_ * 16807 % 2147483647) / 2147483647;
globalThis.setTimeout = (f, ms = 0) => { waits.set(++last_, { at: at_ + Math.max(0, ms), f }); return last_; }; globalThis.clearTimeout = globalThis.clearInterval = id => { waits.delete(id); };
globalThis.setInterval = (f, ms) => { const id = ++last_, again = () => waits.set(id, { at: at_ + ms, f: () => { again(); f(); } }); again(); return id; };
for (const k of ['digest', 'sign', 'verify', 'encrypt', 'decrypt', 'importKey', 'exportKey', 'generateKey', 'deriveKey', 'deriveBits']) { const f = crypto.subtle[k].bind(crypto.subtle); crypto.subtle[k] = (...a) => { works++; const p = line_.then(() => f(...a)); line_ = p.then(() => {}, () => {}); return p.finally(() => { works--; }); }; }
(async () => { for (;;) { do for (let i = 0; i < 4; i++) await new Promise(turn); while (works); let id = 0; for (const [k, w] of waits) if (!id || w.at < waits.get(id).at) id = k; if (!id) continue; const { at, f } = waits.get(id); waits.delete(id); at_ = Math.max(at_, at); f(); } })();
"""


def node(code: str, wait: int = 60):
    mods = "".join(f"import * as {k} from {json.dumps((ROOT / 'src' / v).as_uri())};" for k, v in FILES.items() if f"{k}." in code or f"{k}." in HEAD)
    r = subprocess.run(["node", "--input-type=module", "-"], input=mods + HEAD + code, capture_output=True, text=True, encoding="utf-8", timeout=wait)
    assert r.returncode == 0, r.stderr[-3000:]
    return json.loads(r.stdout.strip().splitlines()[-1])


# ---------- one rule check ----------

# A room run by its own authority, so every event in it is a real one.
HALL = """let s = E.START, at = T; const log = [], secret = E.newSecret(), P = name => ({ name, role: 'bat' });
const go = (by, b, dt = 20000) => { at += dt; const r = E.authority(s, secret, { by, at, b }); if (r.no) return r.no; for (const e of r.events) { const x = { seq: log.length + 1, ...e }; if (!E.fits(s, x)) throw new Error('not fit: ' + JSON.stringify(x)); log.push(x); s = E.step(s, x); } return ''; };
const L = { kind: 'x', id: '20' }, M = () => s.memes[0].id, C = () => s.memes[0].talk[0].id;
[['h', { k: 'room', name: 'Hall', purse: 12000, lock: 30 }], ['h', { k: 'me', name: 'Host', team: 'csk' }], ['a', { k: 'me', name: 'Asha', team: 'rcb', look: 2 }], ['b', { k: 'me', name: 'Bala' }], ['a', { k: 'top', player: P('One') }], ['a', { k: 'claim', kind: 'max', player: P('One'), max: 900, words: 'no way' }], ['h', { k: 'purse', team: 'mi', amount: 0 }],
 ['h', { k: 'lot', player: { ...P('One'), id: 'x1', seasons: 3, overseas: true }, base: 200, line: 500 }], ['a', { k: 'tip', tip: { sold: true, team: 'rcb', price: 700, over: true } }, 1000], ['b', { k: 'tip', tip: { sold: false } }, 1000], ['h', { k: 'bid', amount: 300, team: 'mi' }, 1000], ['h', { k: 'lock' }], ['h', { k: 'sold', amount: 700, team: 'rcb' }],
 ['h', { k: 'lot', player: P('Two'), base: 50 }], ['h', { k: 'unsold' }], ['h', { k: 'lot', player: P('Three'), base: 50 }], ['h', { k: 'cancel' }], ['h', { k: 'fix', n: 1, team: 'mi', amount: 800 }], ['b', { k: 'react', n: 1, key: 'steal' }], ['b', { k: 'react', n: 1, key: '' }], ['b', { k: 'mood', mood: 'panic' }], ['a', { k: 'say', text: 'hey @bala' }], ['a', { k: 'say', receipt: 6 }], ['a', { k: 'vote', award: 'troll', who: 'b' }],
 ['a', { k: 'meme', media: L, text: '@bala', teams: ['mi'], lot: 1, chat: true }], ['b', () => ({ k: 'mreact', id: M(), key: 'waste' })], ['b', () => ({ k: 'mtalk', id: M(), text: 'ha' })], ['a', () => ({ k: 'mlaugh', id: M(), c: C(), on: true })], ['b', () => ({ k: 'mflag', id: M(), c: C() })], ['b', () => ({ k: 'mshare', id: M(), text: 'look' })], ['h', { k: 'battle', lot: 1 }], ['a', () => ({ k: 'meme', media: { kind: 'x', id: '21' }, battle: s.battles[0].id })], ['b', () => ({ k: 'bvote', id: s.memes[1].id }), 50000], ['h', () => ({ k: 'mdel', id: M(), c: C() })], ['h', () => ({ k: 'mdel', id: M() })],
 ['h', () => ({ k: 'flag', id: s.chat[0].id })], ['h', () => ({ k: 'del', id: s.chat[0].id })], ['h', { k: 'mute', who: 'b', on: true }], ['h', { k: 'drop', n: 2 }], ['h', { k: 'pause', on: true }], ['h', { k: 'pause', on: false }], ['h', { k: 'end', on: true }], ['b', { k: 'leave' }], ['h', { k: 'kick', who: 'a' }]].forEach(([by, b, dt]) => { const no = go(by, typeof b === 'function' ? b() : b, dt); if (no) throw new Error(JSON.stringify(b) + no); });
"""


def test_everything_the_host_decides_passes_the_check_that_guests_run():
    r = node(HALL + "console.log(JSON.stringify({ kinds: [...new Set(log.map(e => e.b.k))].length, same: JSON.stringify(E.fold(copy(log))) === JSON.stringify(s) }));")
    assert r["kinds"] >= 33 and r["same"]


def test_an_event_that_does_not_fit_changes_nothing_but_its_place():
    r = node(HALL + """
      const open = E.fold(log.slice(0, 7)), stage = E.fold(log.slice(0, 11)), e = (by, b, more) => ({ seq: 99, by, at, b, ...more }), bare = s => JSON.stringify({ ...s, seq: 0 });
      const bad = [null, 7, [], e('h', null), e('h', { k: 7 }), e('h', { k: 'nonsense' }), e('h', { k: 'constructor' }), e('h', { k: '__proto__' }), e('zed', { k: 'say', text: 'x' }), e('a', { k: 'say', text: { a: 1 } }), e('a', { k: 'say', text: 'x'.repeat(601) }), e('a', { k: 'say', text: 'x' }, { at: -1e300 }), e('a', { k: 'say', text: 'x' }, { at: '5' }), e('a', { k: 'say', text: 'x' }, { seq: '9' }),
        e('a', { k: 'pause', on: true }), e('a', { k: 'kick', who: 'b' }), e('h', { k: 'kick', who: 'nobody' }), e('a', { k: 'mood', mood: 'toString' }), e('a', { k: 'me', name: '', team: '' }), e('a', { k: 'me', name: 'A', team: 'zzz' }), e('a', { k: 'meme', media: { kind: 'link', url: 'javascript:1' }, text: '', teams: [], tags: [], lot: 0, battle: 0 }), e('a', { k: 'meme', media: L, text: '', teams: 'mi', tags: [], lot: 0, battle: 0 }), e('a', { k: 'mreact', id: 1, key: 'zzz' })];
      const empty = [e('h', { k: 'bid', amount: 300, team: 'mi' }), e('a', { k: 'in', n: 1 }), e('h', { k: 'open', n: 1, tips: {} }), e('h', { k: 'sold', amount: 300, team: 'mi' }), e('h', { k: 'unsold' }), e('h', { k: 'cancel' })];       // nobody on the table
      const busy = [e('h', { k: 'lot', player: P('X'), base: 20, line: 0 }), e('a', { k: 'sold', amount: 300, team: 'mi' }), e('h', { k: 'sold', amount: 'x', team: 'mi' }), e('h', { k: 'sold', amount: 300, team: 'zzz' }), e('h', { k: 'open', n: 1, tips: { a: 5 } }), e('h', { k: 'open', n: 4, tips: {} })];
      const moved = (s, l) => l.map((x, i) => (bare(E.step(s, x)) === bare(s) ? -1 : i)).filter(i => i >= 0);
      console.log(JSON.stringify([moved(open, bad), moved(open, empty), moved(stage, bad), moved(stage, busy)]));""")
    assert r == [[], [], [], []]


def test_a_club_refuses_impossible_entries_and_keeps_the_signed_date():
    r = node("""const ann = await who(), bob = await who(), forge = async (me, b, more) => { const book = new N.Notebook('ABCDEF'), e = await book.make(me, b, more.at ?? T); Object.assign(e, more); return e; };
      const two = new N.Notebook('ABCDEF'), tries = []; for (const at of [-1e300, 0, 1e300, Date.now() + 9e8]) tries.push(await two.accept(await (async () => new N.Notebook('ABCDEF').make(ann, { k: 'me', name: 'A' }, at))()));
      for (const b of [{ k: 5 }, null, { k: 'say', text: 'x'.repeat(7000) }]) tries.push(await two.accept(await new N.Notebook('ABCDEF').make(ann, b).catch(() => null)));
      const soon = Date.now() + 36e5, fast = await new N.Notebook('ABCDEF').make(bob, { k: 'me', name: 'B', team: 'mi' }, soon), took = await two.accept(fast), third = new N.Notebook('ABCDEF');        // a clock an hour fast
      console.log(JSON.stringify({ tries, took, at: two.all[0].at === soon, passedOn: await third.accept(two.all[0]), kept: new N.Notebook('ABCDEF', [null, { a: 'x' }, { ...fast, at: -1e300 }, { ...fast, n: 0 }, fast]).all.length }));""")
    assert r == {"tries": [False] * 7, "took": True, "at": True, "passedOn": True, "kept": 1}


# ---------- club seats ----------

CLUB = """let t = 0; const nth = {}, e = (a, b, more) => ({ a, b, n: nth[a] = (nth[a] ?? 0) + 1, t: ++t, at: T + t, ...more }), hi = (a, more) => e(a, { k: 'me', name: a, team: 'mi' }, more), ten = [...'abcdefghij'].map(x => x.repeat(8)), here = c => c.order.filter(x => !c.members[x].left);"""


def test_a_full_club_gives_a_seat_only_when_somebody_leaves():
    r = node(CLUB + """const L = ten.map(x => hi(x)), late = 'late1234', full = K.fold([...L, hi(late), e(late, { k: 'say', room: 'pavilion', text: 'x' })]);
      const left = [...L, e(ten[3], { k: 'leave' })], freed = K.fold([...left, hi(late)]), back = K.fold([...left, hi(late), hi(ten[3]), e(ten[3], { k: 'say', room: 'pavilion', text: 'x' })]), again = K.fold([...left, hi(ten[3])]);
      console.log(JSON.stringify([here(full).length, here(full).includes(late), Object.keys(full.rooms).length, here(freed).includes(late), here(back).length, here(back).includes(ten[3]), Object.keys(back.rooms).length, here(again).length]));""")
    assert r == [10, False, 0, True, 10, False, 0, 10]


def test_a_newcomer_with_an_old_place_cannot_push_anybody_out():
    """The first entry of somebody who never read the club sorts before the members who are already in it."""
    r = node("""const real = Date.now, bad = []; for (let i = 0; i < 40; i++) {
        const people = await Promise.all(Array.from({ length: 11 }, who)), book = new N.Notebook('ABCDEF'), ids = people.slice(0, 10).map(p => p.id); Date.now = () => real() - 12e4;
        for (const p of people.slice(0, 10)) await book.accept(await new N.Notebook('ABCDEF').make(p, { k: 'me', name: p.id.slice(0, 6), team: 'mi' }));       // ten who all arrived at once
        Date.now = real; await book.accept(await new N.Notebook('ABCDEF').make(people[10], { k: 'me', name: 'late', team: 'mi' })); if (K.fold(book.all).order.sort().join() !== ids.sort().join()) bad.push(i); }
      console.log(JSON.stringify(bad));""")
    assert r == []


def test_the_same_entries_in_any_order_make_the_same_club():
    r = node("""const people = await Promise.all(Array.from({ length: 12 }, who)), all = []; for (const p of people) { const b = new N.Notebook('ABCDEF'); for (const x of [{ k: 'me', name: p.id.slice(0, 6), team: 'mi' }, { k: 'say', room: 'pavilion', text: p.id }, { k: 'say', room: 'pavilion', text: 'bye' }]) all.push(await b.make(p, x)); }
      const ends = new Set(); for (let i = 0; i < 25; i++) { const b = new N.Notebook('ABCDEF'), left = [...all].sort(() => Math.random() - .5); for (let j = 0; j < 4; j++) for (const x of left) await b.accept(x); ends.add(JSON.stringify(K.fold(b.all))); } console.log(JSON.stringify([ends.size, K.fold(all).order.length <= 10]));""")
    assert r == [1, True]


def test_a_match_card_that_pages_cannot_draw_is_refused():
    r = node(CLUB + """const side = (id, more) => ({ id, name: id, team: 'mi', runs: 9, wickets: 1, balls: 12, sixes: 0, fours: 0, ducks: 0, golden: 0, took: 0, ...more }), card = (more, s) => ({ id: 'X-1-0', mode: 'quick', overs: 2, wickets: 3, winner: 0, text: 'by 1 run', at: T, sides: [side(ten[0], s), side(ten[1])], ...more });
      const ok = (more, s) => !!K.fold([hi(ten[0]), hi(ten[1]), e(ten[0], { k: 'result', m: card(more, s) })]).results['X-1-0'];
      console.log(JSON.stringify([ok(), [ok({ at: 1e300 }), ok({ first: 7 }), ok({ overs: 'x' }), ok({ series: { wins: 3 } }), ok({}, { balls_: 'W' }), ok({}, { balls_: [{}] }), ok({}, { best: { name: {} } }), ok({}, { shots: { cut: {} } })]]));""")
    assert r == [True, [False] * 8]


# ---------- one host at a time ----------

# A relay in this process. Two copies of everything, small delays, and as much loss as a test asks for. Tabs of one browser share its locks and its storage.
NET = """const nets = []; let drop = 0, carried = 0, far = 0; const relay = (url, topic, { up, hear }) => { const me = { url, topic, hear, on: true }; nets.push(me); setTimeout(() => me.on && up(), 5);
  return { send: (to, b) => { if (!me.on) return; if (url === 'a') carried += b.length; for (const x of nets) if (x.on && x.url === url && x.topic === to && Math.random() >= drop) setTimeout(() => x.on && x.hear(b), far + Math.random() * 12); }, close: () => { me.on = false; } }; };
function browserLocks() { const held = new Map(), line = new Map(), api = { asleep: false, request(name, how, f) { if (!f) { f = how; how = {}; } return new Promise((ok, no) => {
    const run = () => { const mine = {}; mine.lose = () => { if (!api.asleep) no(new Error('AbortError')); }; held.set(name, mine); Promise.resolve(f({ name })).then(ok, no).finally(() => { if (held.get(name) === mine) { held.delete(name); line.get(name)?.shift()?.(); } }); };
    if (how.steal) { held.get(name)?.lose(); run(); } else if (!held.has(name)) run(); else if (how.ifAvailable) Promise.resolve(f(null)).then(ok, no);
    else { const l = line.get(name) ?? []; line.set(name, l); l.push(run); how.signal?.addEventListener('abort', () => { const i = l.indexOf(run); if (i >= 0) l.splice(i, 1); no(new Error('AbortError')); }); } }); } }; return api; }
const mem = first => { const m = { p: first, w: [], held: () => m.w, hold(_, id, l) { m.w = copy(l); }, kept: () => m.p, keep: (_, p) => { m.p = copy(p); } }; return m; };
const open = (me, hosting, more = {}) => { const o = { me, s: null, on: [], st: '', note: '', saving: true, back: null }; o.x = R.openParty('ABCDEF', { state: s => { o.s = s; }, online: l => { o.on = l; }, status: s => { o.st = s; }, cheer() {}, note: t => { o.note = t; }, clock() {}, saving: v => { o.saving = v; }, back: v => { o.back = v; } }, { hosting, relays: ['a', 'b'], relay, me: Promise.resolve(me), beat: 60, locks: null, ...(hosting ? {} : { store: mem() }), ...more }); return o; };
const same = l => new Set(l.map(o => JSON.stringify(o.s))).size === 1, saved = k => JSON.parse(box[k ?? 'adda:ABCDEF']);
const hall = async (me, more) => { const H = open(me, true, more); await H.x.send({ k: 'room', name: 'Hall' }); await H.x.send({ k: 'me', name: 'Host' }); return H; };
const sell = async (H, name, amount = 300) => [await H.x.send({ k: 'lot', player: { name }, base: 200 }), await H.x.send({ k: 'sold', team: 'mi', amount })].join('');
const sold = o => (o.s ?? E.START).lots.map(l => l.player.name).join();
"""


def test_a_second_tab_watches_and_can_take_over_in_the_middle_of_a_sale():
    r = node(NET + """
      const me = await who(), locks = browserLocks(), one = await hall(me, { locks }), G = open(await who(), false); await until(() => G.s.name); await G.x.send({ k: 'me', name: 'G' }); await sell(one, 'One'); const lines = nets.length;
      const two = open(me, true, { locks }); await until(() => two.st === 'other'); const out = { watching: two.st, sees: sold(two), refused: !!await two.x.send({ k: 'pause', on: true }), lines: nets.length - lines };
      await one.x.send({ k: 'lot', player: { name: 'Two' }, base: 200 }); out.follows = await until(() => two.s.lot?.player.name === 'Two'); await G.x.send({ k: 'tip', tip: { sold: true, team: 'mi', price: 400 } });
      await two.x.takeOver(); await until(() => two.st === 'live'); out.after = [two.st, one.st, two.s.lot.player.name]; out.old = !!await one.x.send({ k: 'sold', team: 'rcb', amount: 999 });
      out.sale = await two.x.send({ k: 'sold', team: 'mi', amount: 400 }); await until(() => sold(G) === 'One,Two' && sold(one) === 'One,Two'); out.all = [sold(G), sold(one), sold(two)]; out.tip = G.s.tips[2]?.[G.me.id]?.price; out.guest = [G.st, await G.x.send({ k: 'say', text: 'hi' })];
      one.x.close(); await nap(50); out.saved = saved().log.filter(e => e.b.k === 'sold').length; const three = open(me, true, { locks }); await until(() => three.st === 'other'); two.x.close(); out.next = await until(() => three.st === 'live'); out.goes = [await sell(three, 'Three'), sold(three)];
      console.log(JSON.stringify(out)); process.exit(0);""", 400)
    assert r["watching"] == "other" and r["sees"] == "One" and r["refused"] and r["lines"] == 0 and r["follows"]
    assert r["after"] == ["live", "other", "Two"] and r["old"] and r["sale"] == "" and r["all"] == ["One,Two"] * 3 and r["tip"] == 400 and r["guest"] == ["live", ""]
    assert r["saved"] == 2 and r["next"] and r["goes"] == ["", "One,Two,Three"]


def test_a_tab_that_slept_through_the_change_stops_when_it_wakes():
    """Neither the lock nor the other tab can tell it: it finds out by itself, before it adds anything."""
    r = node(NET + """
      const channel = globalThis.BroadcastChannel; globalThis.BroadcastChannel = undefined;
      const me = await who(), locks = browserLocks(), one = await hall(me, { locks }), G = open(await who(), false); await until(() => G.s.name); await sell(one, 'One'); locks.asleep = true;
      const two = open(me, true, { locks }); await until(() => two.st === 'other'); two.x.takeOver(); await until(() => two.st === 'live'); const old = await one.x.send({ k: 'lot', player: { name: 'Ghost' }, base: 200 }); await sell(two, 'Two'); await until(() => sold(G) === 'One,Two');
      const plain = open(me, true); await until(() => plain.st === 'live'); await sell(plain, 'Three'); await until(() => sold(G) === 'One,Two,Three' && two.st === 'other');      // a browser without locks
      console.log(JSON.stringify([!!old, one.st, sold(G), saved().log.some(e => e.b.player?.name === 'Ghost'), two.st, G.st])); process.exit(0);""")
    assert r == [True, "other", "One,Two,Three", False, "other", "live"]


def test_guests_leave_a_history_that_is_not_the_hosts_and_keep_their_own_copy():
    r = node(NET + """
      const me = await who(), H = await hall(me), g = await who(); let G = open(g, false, { store: { kept: () => null, hold() {}, held: () => [], keep: (c, p) => R.keep('GGGGGG', p), disown: () => S.disown('adda:GGGGGG') } }); await until(() => G.s.name); await sell(H, 'One'); const early = copy(saved()); await sell(H, 'Two'); await until(() => sold(G) === 'One,Two'); await nap(350); H.x.close(); await nap(50);
      const store = { kept: () => copy(early), keep: () => true }, H2 = open(me, true, { store }); await until(() => H2.st === 'live'); await sell(H2, 'Other'); const over = await until(() => sold(G) === 'One,Other'); await nap(350);
      const beside = JSON.parse(box['adda:GGGGGG:other']).log.filter(e => e.b.k === 'lot').map(e => e.b.player.name).join(), H3 = (H2.x.close(), await nap(50), open(me, true, { store })); const shorter = await until(() => sold(G) === 'One');
      console.log(JSON.stringify([over, beside, shorter, !!G.note, G.st, same([G, H3])])); process.exit(0);""")
    assert r == [True, "One,Two", True, True, "live", True]


# ---------- recovery ----------

def test_a_damaged_party_comes_back_from_the_last_good_copy():
    r = node(NET + """
      const me = await who(), H = await hall(me); for (let i = 0; i < 30; i++) await H.x.send({ k: 'purse', team: 'mi', amount: 1000 + i }); H.x.close(); await nap(30); const raw = box['adda:ABCDEF'], good = JSON.parse(box['adda:ABCDEF:good']).log.length, all = saved().log.length, out = [];
      const p = JSON.parse(raw), ways = { cut: raw.slice(0, raw.length / 2), gone: '', none: null, empty: '[]', bare: '{"log":[]}', word: 'null', middle: raw.replace('1009', '1008'), hole: JSON.stringify({ ...p, log: p.log.toSpliced(20, 1) }), odd: JSON.stringify({ ...p, log: p.log.with(20, { ...p.log[20], at: -1e300 }) }) };
      for (const [how, bad] of Object.entries(ways)) {
        for (const k of Object.keys(box)) if (/damaged|other/.test(k)) delete box[k]; if (bad === null) delete box['adda:ABCDEF']; else box['adda:ABCDEF'] = bad; const spare = box['adda:ABCDEF:good'];
        const seen = V.savedParties(), B = open(me, true); await until(() => B.st === 'live'); const n = B.s.seq, why = await B.x.send({ k: 'say', text: 'after' }); B.x.close(); await nap(20);
        out.push([how, n >= good, B.back !== null, B.s.order.length, why, !bad || bad === '{"log":[]}' || box['adda:ABCDEF:damaged'] === bad, saved().log.length === n + 1, seen.ok.length + seen.broken.length]); box['adda:ABCDEF:good'] = spare; }
      const parties = R.parties().length; R.forget('ABCDEF'); console.log(JSON.stringify({ out, near: all - good <= all / 10 + 1, parties, left: Object.keys(box).filter(k => k.startsWith("adda")) })); process.exit(0);""")
    assert r["near"] and r["parties"] == 1 and r["left"] == []
    for how, enough, told, people, why, put_by, saved, listed in r["out"]:
        assert enough and told and people == 1 and why == "" and put_by and saved and listed == 1, how


def test_a_damaged_club_comes_back_from_its_copy_and_its_members():
    r = node(CLUB + NET + """
      const [ann, bob] = [await who(), await who()], book = new N.Notebook('ABCDEF'); await book.make(bob, { k: 'me', name: 'Bob', team: 'mi' }); await book.make(ann, { k: 'me', name: 'Ann', team: 'mi' }); for (let i = 0; i < 30; i++) await book.make(i % 2 ? ann : bob, { k: 'say', room: 'pavilion', text: 'line ' + i });
      const all = book.all, raw = JSON.stringify(all), spare = JSON.stringify(all.slice(0, 20)), out = [], club = (me, more) => { const o = { l: [], st: '', back: false }; o.x = N.openClub('ABCDEF', { change: l => { o.l = l; }, online() {}, state: s => { o.st = s; }, back: () => { o.back = true; } }, { relays: ['a', 'b'], relay, me: Promise.resolve(me), beat: 60, locks: null, ...more }); return o; };
      for (const [how, bad] of Object.entries({ cut: raw.slice(0, 900), gone: null, middle: raw.replace('line 27', 'LINE 27'), odd: JSON.stringify(all.with(9, { ...all[9], at: -1e300 })) })) {
        for (const k of Object.keys(box)) delete box[k]; if (bad !== null) box['club:ABCDEF'] = bad; box['club:ABCDEF:good'] = spare; box['club:ABCDEF:mark'] = 'x';
        const A = club(ann); await until(() => A.st === 'waiting'); const alone = [A.back, A.l.length >= 20, A.l.length < 32]; let wrote = false; (async () => { while (!wrote) wrote = await A.x.send({ k: 'say', room: 'pavilion', text: 'new' }); })(); await nap(200); alone.push(wrote);
        const friend = new N.Notebook('ABCDEF', all), S = await import(FILE), key = await S.secrets('ABCDEF'), say = async d => { const iv = crypto.getRandomValues(new Uint8Array(12)), body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key.key, new TextEncoder().encode(JSON.stringify(d)))), b = new Uint8Array(12 + body.length); b.set(iv); b.set(body, 12); nets.filter(x => x.on && x.topic.endsWith('/club')).forEach(x => x.hear(b)); };
        await say({ hi: bob.id, have: friend.have }); for (let i = 0; i < 32; i += 12) await say({ from: bob.id, add: friend.all.slice(i, i + 12) }); await until(() => wrote); const last = JSON.parse(box['club:ABCDEF']).filter(e => e.a === ann.id).map(e => e.n); A.x.close(); await nap(20);
        out.push([how, ...alone, wrote, last.join() === last.map((_, i) => i + 1).join(), last.length, bad === null || box['club:ABCDEF:damaged'] === bad]); }
      console.log(JSON.stringify(out)); process.exit(0);""".replace("FILE", json.dumps((ROOT / "src/engine/link.js").as_uri())))
    for how, told, some, not_all, early, late, in_order, mine, put_by in r:
        # 'odd' is whole again from this browser's own two copies, without any help
        assert told and some and not_all == (how != "odd") and not early and late and in_order and mine == 17 and put_by, (how, r)


def test_what_was_typed_while_the_host_was_away_arrives_once_even_after_a_refresh():
    r = node(NET + """
      const me = await who(), H = await hall(me), g = await who(), store = mem(); let G = open(g, false, { store }); await until(() => G.s.name); await G.x.send({ k: 'me', name: 'G' }); H.x.close(); await nap(50);
      G.x.send({ k: 'say', text: 'first' }); await nap(20); G.x.close(); await nap(50); G = open(g, false, { store }); G.x.send({ k: 'say', text: 'second' }); await nap(150); const quiet = G.s.chat.length;
      const H2 = open(me, true); await until(() => H2.s.chat.length === 2); await nap(300); await until(() => !store.w.length); const chat = H2.s.chat.map(m => m.text).sort(), left = store.w.length > 0, copied = 'secret' in JSON.parse(C.savedCopy({ length: 1, key: () => 'adda:ABCDEF', getItem: () => JSON.stringify({ log: [], secret: { wait: [] } }) })['adda:ABCDEF']);
      console.log(JSON.stringify([quiet, chat, same([G, H2]), left, copied])); process.exit(0);""")
    assert r == [0, ["first", "second"], True, False, False]


# ---------- full storage ----------

def test_a_full_browser_keeps_the_newest_party_and_says_when_it_cannot():
    r = node(NET + """
      const me = await who(), locks = browserLocks(), H = await hall(me, { locks }); for (let i = 0; i < 30; i++) await H.x.send({ k: 'purse', team: 'mi', amount: 1000 + i }); const out = { spare: 'adda:ABCDEF:good' in box }; room = size() + 60; await H.x.send({ k: 'purse', team: 'mi', amount: 9000 });
      out.newest = [saved().log.length === H.s.seq, 'adda:ABCDEF:good' in box, H.saving]; room = size() + 60; const had = saved().log.length; await sell(H, 'One'); await sell(H, 'Two'); out.full = [saved().log.length === had, H.saving, sold(H)];
      const two = open(me, true, { locks }); await until(() => two.st === 'other'); await two.x.takeOver(); await until(() => two.st === 'live'); out.handed = sold(two); room = Infinity; await sell(two, 'Three'); out.again = [two.saving, saved().log.filter(e => e.b.k === 'sold').length]; console.log(JSON.stringify(out)); process.exit(0);""")
    assert r == {"spare": True, "newest": [True, False, True], "full": [True, False, "One,Two"], "handed": "One,Two", "again": [True, 3]}


def test_a_damaged_record_is_not_written_over_when_there_is_no_room_for_its_copy():
    r = node(NET + """box['adda:ABCDEF'] = '{"log":[' + 'x'.repeat(500); room = size() + 100; const H = open(await who(), true); const why = await H.x.send({ k: 'room', name: 'New' }); console.log(JSON.stringify([why, H.saving, box['adda:ABCDEF'].length, Object.keys(box).filter(k => k !== 'adda:ABCDEF:host').length])); process.exit(0);""")
    assert r == ["", False, 508, 1]


# ---------- many people, bad networks ----------

def crowd(people, runs, drop):
    return node(NET.replace("beat: 60,", f"beat: {people * 15},") + f"""const N_ = {people}, out = []; for (let run = 0; run < {runs}; run++) {{ for (const k of Object.keys(box)) delete box[k]; nets.length = 0; drop = {drop}; const me = await who(); let H = await hall(me); const G = await Promise.all(Array.from({{ length: N_ - 1 }}, async () => open(await who(), false)));
      const bad = []; const all = async f => {{ const l = await Promise.all(G.map(f)); if (l.some(Boolean)) bad.push(l.find(Boolean)); }}; await all((g, i) => g.x.send({{ k: 'me', name: 'G' + i, team: 'rcb' }})); await H.x.send({{ k: 'lot', player: {{ name: 'One' }}, base: 200 }}); await until(() => G.every(g => g.s.lot));
      await all((g, i) => g.x.send({{ k: 'tip', tip: {{ sold: true, team: 'mi', price: 300 + i }} }})); const talk = all((g, i) => g.x.send({{ k: 'say', text: 'm' + i }})); await nap(Math.random() * 60); H.x.close(); await nap(40); const gone = G[0]; H = open(me, true); await talk; await until(() => H.st === 'live'); bad.push(...[await H.x.send({{ k: 'sold', team: 'mi', amount: 300 }})].filter(Boolean));
      await Promise.all(G.flatMap(g => [g.x.send({{ k: 'react', n: 1, key: 'steal' }}), g.x.send({{ k: 'mood', mood: 'panic' }}), H.x.send({{ k: 'say', text: 'host' }})])); drop = 0; const level = await until(() => same([H, ...G]) && G.every(g => g.s.seq === H.s.seq)); const texts = H.s.chat.filter(m => m.by !== me.id).map(m => m.text);
      out.push([level, bad, texts.length === N_ - 1 && new Set(texts).size === N_ - 1, Object.keys(H.s.tips[1]).length === N_ - 1, Object.keys(H.s.lots[0].reacts).length === N_ - 1, saved().log.length === H.s.seq]); [H, ...G].forEach(o => o.x.close()); await nap(30); }} console.log(JSON.stringify(out)); process.exit(0);""", 110)


def test_five_ten_and_twenty_people_end_with_the_same_party():
    for people in (5, 10, 20):
        assert crowd(people, 1, .2) == [[True, [], True, True, True, True]], people


def test_parties_on_a_bad_network_all_end_alike():
    runs = int(os.environ.get("PARTY_RUNS", 8))
    assert crowd(4, runs, .3) == [[True, [], True, True, True, True]] * runs


def joining(far):
    """Somebody new opens a party or a club of 480 entries. How many times over is the whole history sent? far: ms a message is on its way."""
    return node(CLOCK + NET + f"far = {far};" + """
      const say = i => `A message of an ordinary length about the auction, number ${i}`, out = {}, all = [];
      for (const n of [5, 10, 20]) { nets.length = 0; const h = await who(), log = [], add = b => log.push({ seq: log.length + 1, by: h.id, at: T + log.length, b }); add({ k: 'room', name: 'Hall', source: 'manual', purse: 0, squads: false, lock: 0 }); add({ k: 'me', name: 'H', team: '' }); while (log.length < 480) add({ k: 'say', text: say(log.length) });
        const p = () => mem({ log: copy(log) }), H = open(h, true, { store: { ...p(), keep: () => true }, beat: 4000 }), G = await Promise.all(Array.from({ length: n - 2 }, async () => open(await who(), false, { store: p(), beat: 4000 }))); await until(() => [H, ...G].every(o => o.st === 'live')); await nap(500 + far * 4); carried = 0; const J = open(await who(), false, { beat: 4000 }), ok = await until(() => J.s.seq === 480, 30000); await nap(800 + far * 4); out['party' + n] = [ok, +(carried / JSON.stringify(log).length).toFixed(2)]; [H, J, ...G].forEach(o => o.x.close()); await nap(30); }
      for (const n of [2, 5, 10]) { nets.length = 0; const people = (await Promise.all(Array.from({ length: n }, who))).sort((a, b) => (a.id < b.id ? -1 : 1)), old = people.slice(1), book = new N.Notebook('ABCDEF'); for (const m of old) await book.make(m, { k: 'me', name: m.id.slice(0, 6), team: 'mi' }); while (book.all.length < 480) await book.make(old[book.all.length % old.length], { k: 'say', room: 'pavilion', text: say(book.all.length) });
        const raw = JSON.stringify(book.all), club = (me, has) => { for (const k of Object.keys(box)) delete box[k]; if (has) { box['club:ABCDEF'] = raw; box['club:ABCDEF:mark'] = S.print(raw); } const o = { l: [] }; o.x = N.openClub('ABCDEF', { change: l => { o.l = l; }, online() {}, state() {} }, { relays: ['a', 'b'], relay, me: Promise.resolve(me), beat: 2000, locks: null }); return o; };
        const G = old.map(m => club(m, true)); await nap(500 + far * 4); carried = 0; const J = club(people[0], false), ok = await until(() => J.l.length === 480, 30000); await nap(600 + far * 4); out['club' + n] = [ok, +(carried / raw.length).toFixed(2)]; [J, ...G].forEach(o => o.x.close()); await nap(30); }
      console.log(JSON.stringify(out)); process.exit(0);""", 400)


def test_a_page_that_came_before_the_first_one_counts_only_if_it_is_from_the_host():
    # somebody else's fifth event reaches a newcomer before the host's first four
    r = node(CLOCK + NET + """
      const words = async (me, texts) => { const H = open(me, true); await H.x.send({ k: 'room', name: 'Hall' }); await H.x.send({ k: 'me', name: 'Host' }); for (const text of texts) await H.x.send({ k: 'say', text }); return H; };
      const a = await who(), b = await who(), other = await words(b, ['x', 'y', 'z']), log = copy(saved().log); other.x.close(); await nap(50); for (const k of Object.keys(box)) delete box[k];
      const H = await words(a, ['one', 'two']), mine = copy(saved()); H.x.close(); await nap(50); for (const k of Object.keys(box)) delete box[k];
      const G = open(await who(), false, { beat: 4000 }); await nap(50); const deaf = (u, t, on) => relay(u, t, { up: on.up, hear() {} }), X = open(b, true, { relay: deaf, store: mem({ log }), beat: 60000 }); await nap(100); const early = G.s.seq; X.x.close(); await nap(50);
      open(a, true, { store: mem(mine), beat: 4000 }); const ok = await until(() => G.s.seq === 4, 30000); await nap(9000);
      console.log(JSON.stringify([log.length, mine.log.length, early, ok, G.s.chat.map(m => m.text), G.note])); process.exit(0);""")
    assert r == [5, 4, 0, True, ["one", "two"], ""]                              # a note would say that the list had to be read again


@pytest.mark.parametrize("far", [0, 100])
def test_joining_costs_at_most_two_copies_of_the_history(far):
    r = joining(far)
    assert len(r) == 6 and all(ok and cost <= 2 for ok, cost in r.values()), r


class Costly(Exception):
    pass


@pytest.mark.xfail(strict=True, raises=Costly, reason="known, in the old way through friends' browsers only: with half a second of delay the history is sent again while the first copy is on its way. That way stays shut. Clubs and parties are handed out by the server now, where the same test passes with two seconds of delay: test_clubs.py")
def test_joining_over_a_slow_network_costs_at_most_two_copies():
    r = joining(500)
    assert all(ok for ok, _ in r.values()), r
    if max(cost for _, cost in r.values()) > 2:                                  # only the cost is expected to fail: a crash or a newcomer left waiting is a failure
        raise Costly(r)


# ---------- clubs: joining and writing ----------

def test_newcomers_read_the_club_first_and_two_tabs_never_use_one_number_twice():
    r = node(CLUB + NET + """
      const club = (me, more) => { const o = { l: [], st: '' }; o.x = N.openClub('ABCDEF', { change: l => { o.l = l; }, online() {}, state: s => { o.st = s; } }, { relays: ['a', 'b'], relay, me: Promise.resolve(me), beat: 300, keep: false, locks: null, ...more }); return o; }, out = {};
      const people = await Promise.all(Array.from({ length: 11 }, who)), first = club(people[0], { fresh: true }); await first.x.send({ k: 'me', name: 'p0', team: 'mi' }); const rest = people.slice(1, 10).map(p => club(p)); const join = async (o, b) => { while (!await o.x.send(b)); }; await Promise.all(rest.map((o, i) => join(o, { k: 'me', name: 'p' + (i + 1), team: 'mi' })));
      const eleven = club(people[10]); await join(eleven, { k: 'me', name: 'late', team: 'mi' }); await until(() => [first, ...rest, eleven].every(o => o.l.length === 11)); const c = K.fold(first.l); out.seats = [here(c).length, c.members[people[10].id] === undefined, first.l.at(-1).a === people[10].id, new Set([first, ...rest, eleven].map(o => JSON.stringify(K.fold(o.l)))).size];
      [first, ...rest, eleven].forEach(o => o.x.close()); nets.length = 0; await nap(50); const me = await who(), locks = browserLocks(), a = club(me, { keep: true, fresh: true, locks }), b = club(me, { keep: true, fresh: true, locks }); await until(() => a.st === 'live' && b.st === 'live'); await Promise.all([a, b].flatMap((o, i) => Array.from({ length: 10 }, (_, j) => o.x.send({ k: 'say', text: `${i}/${j}` })))); await until(() => a.l.length === 20 && b.l.length === 20); const kept = JSON.parse(box['club:ABCDEF']); out.tabs = [kept.length, new Set(kept.map(e => e.n)).size, new Set(kept.map(e => e.b.text)).size];
      const solo = async more => { const o = club(await who(), { keep: true, ...more }); await nap(150); o.x.close(); await nap(20); }; a.x.close(); b.x.close(); await nap(20); for (const k of Object.keys(box)) if (k.startsWith('club:')) delete box[k];
      nets.length = 0; await solo({ fresh: true }); const begun = club(me, { keep: true }); out.begun = await Promise.race([(async () => { while (!await begun.x.send({ k: 'me', name: 'A', team: 'mi' })); return true; })(), nap(9000)]) === true; begun.x.close();
      const c2 = club(me, { fresh: true }); out.why = [await c2.x.send({ k: 'say', text: 'x'.repeat(7000) }), c2.x.why.includes('too long')]; for (let i = 0; i < 61; i++) await c2.x.send({ k: 'say', text: 'z' }); out.why.push(c2.x.why.includes('one minute')); console.log(JSON.stringify(out)); process.exit(0);""")
    assert r == {"seats": [10, True, True, 1], "tabs": [20, 20, 20], "begun": True, "why": [False, True, True]}


# ---------- what the other pages read, and what is downloaded ----------

def test_the_archive_the_results_and_the_download_use_every_copy():
    """:mark and :host are only this browser's own bookkeeping. Sealed predictions stay out of the download, whichever copy they are in."""
    r = node(CLUB + "import * as Q from " + json.dumps((ROOT / "src/community/results.js").as_uri()) + ";" + """
      const me = await who(), book = new N.Notebook('ABCDEF'); await book.make(me, { k: 'club', name: 'Lane' }); await book.make(me, { k: 'me', name: 'Ann', team: 'mi' }); const good = JSON.stringify(book.all);
      box.clubs = '["ABCDEF"]'; box['club:ABCDEF'] = good.slice(0, 90); box['club:ABCDEF:good'] = good; box['club:ABCDEF:mark'] = 'm';
      const p = JSON.stringify({ log: [{ seq: 1, by: 'h', at: T, b: { k: 'room', name: 'Hall' } }], hosting: true, at: T, secret: { tips: { h: 'SEALED' } } }); box['adda:ABCDEF'] = p.slice(0, 40); for (const k of ['good', 'other', 'damaged', 'damaged:2']) box[`adda:ABCDEF:${k}`] = p; box['adda:ABCDEF:host'] = '5'; box.identity = 'KEY';
      const all = C.savedCopy({ length: Object.keys(box).length, key: i => Object.keys(box)[i], getItem: k => box[k] }), clubs = V.savedClubs(), parties = V.savedParties();
      console.log(JSON.stringify([Object.keys(all).sort(), JSON.stringify(all).includes('SEALED'), Q.clubs().map(c => Object.values(c.club.members).length), clubs.ok.map(c => [c.code, c.back]), parties.ok.map(c => [c.name, c.back]), clubs.broken.length + parties.broken.length]));""")
    assert r == [["adda:ABCDEF", "adda:ABCDEF:damaged", "adda:ABCDEF:damaged:2", "adda:ABCDEF:good", "adda:ABCDEF:other", "club:ABCDEF", "club:ABCDEF:good", "clubs"], False, [1], [["ABCDEF", True]], [["Hall", True]], 0]


def test_the_player_record_keeps_matches_it_could_not_save_and_fields_it_does_not_know():
    r = node("""const side = { name: 'A', team: 'mi', runs: 1, wickets: 0, balls: 1, balls_: [] }, match = (id, at) => ({ id, mode: 'quick', at, winner: 0, first: 0, seat: 0, sides: [side, side] });
      box.player = JSON.stringify({ name: 'Ann', later: { a: 1 }, matches: [{ ...match('odd', T), mode: 7 }, 'x', match('one', T)] }); const raw = box.player, M = await import(FILE), out = [M.getMe().matches.map(m => m.id), box['player:damaged'] === raw];
      M.addMatch(match('two', T + 1)); out.push(JSON.parse(box.player).later); delete box['player:damaged'];
      box.player = '{"name":' + 'x'.repeat(200); const bad = box.player; room = size() + 50; M.addMatch(match('three', T + 2)); M.addMatch(match('four', T + 3)); out.push(M.getMe().matches.map(m => m.id), box.player === bad);
      room = Infinity; M.addMatch(match('five', T + 4)); out.push(JSON.parse(box.player).matches.map(m => m.id), box['player:damaged'] === bad); console.log(JSON.stringify(out));""".replace("FILE", json.dumps((ROOT / "src/shared/me.js").as_uri())))
    assert r == [["one"], True, {"a": 1}, ["one", "two", "three", "four"], True, ["one", "two", "three", "four", "five"], True]


def test_a_picture_without_room_lasts_for_the_visit():
    r = node("const P = await import(" + json.dumps((ROOT / "src/adda/pics.js").as_uri()) + "); await P.album.put('x', new Uint8Array([1, 2])); console.log(JSON.stringify([[...await P.album.get('x')], await P.album.get('y') ?? null]));")
    assert r == [[1, 2], None]


# ---------- found in review ----------

BOOKS = CLUB + NET + """
      const link = (me, more) => { const o = { l: [], st: '', id: me.id }; o.x = N.openClub('ABCDEF', { change: l => { o.l = l; }, online() {}, state: s => { o.st = s; }, back: () => { o.back = true; }, outside: () => { o.outside = true; } }, { relays: ['a', 'b'], relay, me: Promise.resolve(me), beat: 100, locks: null, ...more }); return o; };
      const from = l => { for (const k of Object.keys(box)) if (k.startsWith('club:')) delete box[k]; box['club:ABCDEF'] = JSON.stringify(l); }, name = i => ({ k: 'me', name: 'p' + i, team: 'mi' }), chat = i => ({ k: 'say', room: 'pavilion', text: 't' + i }), say = async (o, b) => { while (!await o.x.send(b)); };   // a send gives up after 400 ms here
"""


def test_two_who_join_a_long_club_together_take_nobodys_seat():
    r = node(BOOKS + """const people = await Promise.all(Array.from({ length: 12 }, who)), book = new N.Notebook('ABCDEF'); for (let i = 0; i < 8; i++) await book.make(people[i], name(i)); for (let i = 0; i < 400; i++) await book.make(people[i % 8], chat(i)); for (const i of [8, 9]) await book.make(people[i], name(i)); for (let i = 0; i < 90; i++) await book.make(people[i % 10], chat(i));
      const out = []; for (let run = 0; run < 4; run++) { nets.length = 0; const old = people.slice(0, 3).map(p => { from(book.all); return link(p, { beat: 300 }); }); await nap(150); for (const k of Object.keys(box)) delete box[k]; const late = people.slice(10).map(p => link(p, { keep: false, beat: 300 })); await Promise.all(late.map((o, i) => o.x.send(name(10 + i)))); await until(() => new Set([...old, ...late].map(o => o.l.length)).size === 1);
        out.push([...old, ...late].every(o => people.slice(0, 10).every(p => here(K.fold(o.l)).includes(p.id)))); [...old, ...late].forEach(o => o.x.close()); await nap(40); } console.log(JSON.stringify(out)); process.exit(0);""")
    assert r == [True] * 4


def test_a_claim_to_an_older_place_takes_no_seat_whenever_it_is_made():
    r = node(BOOKS + """const people = await Promise.all(Array.from({ length: 12 }, who)), book = new N.Notebook('ABCDEF'), early = new N.Notebook('ABCDEF'); for (let i = 0; i < 9; i++) { await book.make(people[i], name(i)); if (i === 0) { early.take(book.all); await early.make(people[10], chat(0)); await book.accept(early.all.at(-1)); } } await book.make(people[9], name(9)); for (let i = 0; i < 20; i++) await book.make(people[i % 10], chat(i));
      const keep = new N.Notebook('ABCDEF', book.all), second = new N.Notebook('ABCDEF'); second.take(book.all.filter(e => e.a === people[10].id || e.t === 1)); await second.make(people[10], name(10)); const first = new N.Notebook('ABCDEF'); for (let i = 0; i < 6; i++) await first.make(people[11], name(11));
      console.log(JSON.stringify([await keep.accept(second.all.at(-1)), await keep.accept(first.all[0]), people.slice(0, 10).every(p => here(K.fold(keep.all)).includes(p.id))]));""")
    assert r == [False, False, True]


def test_after_a_save_failed_nothing_is_written_until_the_others_were_heard():
    r = node(BOOKS + """const [ann, bob] = [await who(), await who()], A = link(ann, { fresh: true }); await say(A, name(0)); const B = link(bob, { keep: false }); await B.x.send(name(1)); await until(() => A.l.length === 2); await nap(400); delete box['club:ABCDEF:good']; room = size() + 20; await A.x.send(chat('one')); await until(() => B.l.length === 3); A.x.close(); await nap(40); room = Infinity;
      const A2 = link(ann); const sent = await A2.x.send(chat('two')); await until(() => B.l.length === 4); await nap(100); const texts = l => l.map(e => e.b.text).filter(Boolean).join(); console.log(JSON.stringify([sent, texts(A2.l), texts(B.l), !!A2.back])); process.exit(0);""")
    assert r == [True, "tone,ttwo", "tone,ttwo", False]


def test_a_club_nobody_answers_in_says_so_and_can_be_left():
    r = node(BOOKS + """const o = link(await who(), { keep: false }), begin = Date.now(), sent = await o.x.send(name(0)); console.log(JSON.stringify([sent, o.x.why === N.UNREAD, o.x.ready, Date.now() - begin < 1500])); process.exit(0);""")
    assert r == [False, True, False, True]


def test_a_club_saved_by_the_released_version_opens_whole():
    """It wrote no mark, and it corrected the date of an entry from a fast clock, so that signature no longer fits."""
    r = node(BOOKS + """const [ann, bob] = [await who(), await who()], book = new N.Notebook('ABCDEF'); await book.make(ann, name(0)); await book.make(bob, name(1)); for (let i = 0; i < 6; i++) await book.make(i % 2 ? ann : bob, chat(i)); from(book.all.map(e => (e.a === bob.id ? { ...e, at: e.at - 5000 } : e)));
      const o = link(ann), sent = await o.x.send(chat('new')); console.log(JSON.stringify([o.l.length, sent, !!o.back, Object.keys(box).some(k => /damaged|other/.test(k))])); process.exit(0);""")
    assert r == [9, True, False, False]


def test_made_up_names_do_not_slow_the_answer_to_a_newcomer():
    r = node(BOOKS + """const S2 = await import(FILE), key = await S2.secrets('ABCDEF'), ann = await who(), book = new N.Notebook('ABCDEF'); await book.make(ann, name(0)); for (let i = 0; i < 30; i++) await book.make(ann, chat(i)); from(book.all); const A = link(ann); await until(() => nets[0]?.hear && A.st === 'live'); await nap(200);
      for (let i = 0; i < 600; i++) { const iv = crypto.getRandomValues(new Uint8Array(12)), body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key.key, new TextEncoder().encode(JSON.stringify({ hi: '0' + i, have: book.have })))), b = new Uint8Array(12 + body.length); b.set(iv); b.set(body, 12); nets[0].hear(b); }
      await nap(200); const J = link(await who(), { keep: false }), begin = Date.now(), ok = await until(() => J.l.length === 31, 3000); console.log(JSON.stringify([ok, Date.now() - begin < 800])); process.exit(0);""".replace("FILE", json.dumps((ROOT / "src/engine/link.js").as_uri())))
    assert r == [True, True]


def test_what_waited_for_the_host_lands_on_the_right_player_and_none_of_it_is_dropped():
    r = node(NET + """const me = await who(), g = await who(), q = {}, own = { kept: () => null, keep: () => true, hold(c, id, l) { q[id] = copy(l); }, held(c, id) { const l = Object.values(q).flat(); q[id] = l; return l; } }; let H = await hall(me), G = open(g, false, { store: own }); await until(() => G.s.name); await G.x.send({ k: 'me', name: 'G' }); await H.x.send({ k: 'lot', player: { name: 'One' }, base: 200 }); await until(() => G.s.lot); H.x.close(); await until(() => G.st === 'away' || G.st === 'live'); await nap(50);
      const tip = G.x.send({ k: 'tip', n: 1, tip: { sold: true, team: 'mi', price: 300 } }), said = Array.from({ length: 9 }, (_, i) => G.x.send({ k: 'say', text: 'm' + i })); await nap(30); let clock = 0; const now = () => Date.now() + clock, H2 = open(me, true, { now }); await H2.x.send({ k: 'sold', team: 'mi', amount: 300 }); await H2.x.send({ k: 'lot', player: { name: 'Two' }, base: 200 }); const why = await tip;
      console.log(JSON.stringify([why.includes('earlier player') || H2.s.tips[1]?.[g.id]?.price === 300, H2.s.lot.in.length])); process.exit(0);""")
    assert r == [True, 0]
    r = node(NET + """const me = await who(), g = await who(), key = 'adda:ABCDEF:wait:'; let clock = 0; const now = () => Date.now() + clock; let H = await hall(me), G = open(g, false, { store: { kept: R.kept, keep: R.keep, hold: R.hold, held: R.held } }); await until(() => G.s.name); await G.x.send({ k: 'me', name: 'G' }); H.x.close(); await nap(30);
      const G2 = open(g, false, { store: { kept: R.kept, keep: R.keep, hold: R.hold, held: R.held } }); await until(() => G2.s.name); for (let i = 0; i < 10; i++) G.x.send({ k: 'say', text: 'm' + i }); await nap(30); G.x.close(); await nap(30); G2.x.close(); await nap(30); const kept = Object.keys(box).filter(k => k.startsWith(key)).length; const G3 = open(g, false, { store: { kept: R.kept, keep: R.keep, hold: R.hold, held: R.held } });
      H = open(me, true, { now }); const tick = setInterval(() => { clock += 4000; }, 100), ok = await until(() => H.s.chat.length === 10); await until(() => !Object.keys(box).some(k => k.startsWith(key)), 3000); clearInterval(tick); console.log(JSON.stringify([kept, ok, new Set(H.s.chat.map(m => m.text)).size, H.s.chat.length, Object.keys(box).filter(k => k.startsWith(key)).length])); process.exit(0);""")
    assert r == [1, True, 10, 10, 0]


def test_old_heartbeats_and_old_pages_do_not_make_a_guest_start_again():
    r = node(NET + """const heard = [], spy = (url, topic, on) => { const n = relay(url, topic, on); return { ...n, send: (to, b) => { heard.push([to, b]); n.send(to, b); } }; }; const me = await who(), H = await hall(me, { relay: spy }), G = open(await who(), false); await until(() => G.s.name && G.st === 'live'); await nap(200); const early = heard.slice(); for (let i = 0; i < 5; i++) await sell(H, 'P' + i); await until(() => sold(G) === sold(H));
      const S2 = await import(FILE), key = await S2.secrets('ABCDEF'); for (let round = 0; round < 4; round++) for (const [to, b] of early) { const d = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key.key, b.slice(12)), iv = crypto.getRandomValues(new Uint8Array(12)), body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key.key, d)), out = new Uint8Array(12 + body.length); out.set(iv); out.set(body, 12); nets.filter(x => x.on && x.topic === to).forEach(x => x.hear(out)); }
      await nap(200); console.log(JSON.stringify([G.note, G.st, sold(G) === sold(H)])); process.exit(0);""".replace("FILE", json.dumps((ROOT / "src/engine/link.js").as_uri())))
    assert r == ["", "live", True]


def test_nothing_is_written_after_a_page_closed_the_party_or_the_club():
    """Another tab may run the party by then, or the person may have removed the club from this browser."""
    r = node(CLUB + NET + """const me = await who(), H = await hall(me, { locks: null }), waiting = Array.from({ length: 5 }, (_, i) => H.x.send({ k: 'say', text: 't' + i })); H.x.close(); const was = box['adda:ABCDEF'], answers = await Promise.all(waiting); await nap(500);
      const said = saved().log.filter(e => e.b.k === 'say').length, out = [box['adda:ABCDEF'] === was, said === answers.filter(w => !w).length];
      const ann = await who(), c = N.openClub('ABCDEF', { change() {}, online() {}, state() {} }, { relays: ['a', 'b'], relay, me: Promise.resolve(ann), beat: 100, locks: null, fresh: true }); await c.send({ k: 'me', name: 'Ann', team: 'mi' }); const late = [1, 2, 3].map(i => c.send({ k: 'say', room: 'pavilion', text: 'l' + i })); c.close(); N.forgetClub('ABCDEF'); const got = await Promise.all(late); await nap(500);
      console.log(JSON.stringify([...out, got.some(Boolean), Object.keys(box).filter(k => k.startsWith('club:ABCDEF'))])); process.exit(0);""")
    assert r == [True, True, False, []]


# ---------- found by QA ----------

def test_a_host_whose_storage_is_cleared_goes_on_but_one_that_was_replaced_stops():
    r = node(NET + """const me = await who(), H = await hall(me, { locks: null }), G = open(await who(), false); await until(() => G.s.name); await sell(H, 'One'); for (const k of Object.keys(box)) delete box[k]; await nap(200); const back = saved()?.log.length; await sell(H, 'Two'); await until(() => sold(G) === 'One,Two'); const kept = saved().log.length === H.s.seq;
      box['adda:ABCDEF:host'] = String(Date.now() + 9e9); const n = saved().log.length, why = await H.x.send({ k: 'say', text: 'x' }); console.log(JSON.stringify([back > 0, sold(H), sold(G), kept, why !== '', saved().log.length === n])); process.exit(0);""")
    assert r == [True, "One,Two", "One,Two", True, True, True], r


def test_the_only_member_can_write_again_after_a_save_failed_but_not_if_others_may_have_more():
    r = node(BOOKS + """const out = []; for (const two of [false, true]) { for (const k of Object.keys(box)) delete box[k]; nets.length = 0; room = Infinity; const ann = await who(), A = link(ann, { fresh: true }); await say(A, name(0)); let B; if (two) { B = link(await who(), { keep: false }); while (!await B.x.send(name(1))); await until(() => A.l.length === 2); await nap(350); }
        delete box['club:ABCDEF:good']; room = size() + 20; await A.x.send(chat('one')); await nap(50); A.x.close(); B?.x.close(); await nap(60); room = Infinity; nets.length = 0; const A2 = link(ann); out.push(await A2.x.send(chat('two'))); A2.x.close(); await nap(30); } console.log(JSON.stringify(out)); process.exit(0);""")
    assert r == [True, False], r


def test_an_entry_number_is_not_used_again_when_a_friend_has_only_read_the_club():
    r = node(BOOKS + """const out = []; for (const again of [false, true]) { for (const k of Object.keys(box)) delete box[k]; nets.length = 0; room = Infinity; const ann = await who(); let A = link(ann, { fresh: true }); await say(A, name(0)); const B = link(await who(), { keep: false }); await until(() => B.l.length === 1); await nap(150);
        if (again) { A.x.close(); await nap(30); nets.forEach(n => { n.on = null; }); A = link(ann); await nap(60); }                                                            // read on an earlier visit
        delete box['club:ABCDEF:good']; room = size() + 20; await A.x.send(chat('one')); A.x.close(); await nap(60); room = Infinity; nets.forEach(n => { n.on = null; }); const A2 = link(ann); out.push(await A2.x.send(chat('two'))); A2.x.close(); await nap(30); } console.log(JSON.stringify(out)); process.exit(0);""")
    assert r == [False, False], r


def test_an_entry_number_is_not_used_again_when_a_friend_came_after_the_save_failed():
    r = node(BOOKS + """const ann = await who(), A = link(ann, { fresh: true }); await say(A, name(0)); await until(() => box['club:ABCDEF']?.includes('p0')); await nap(150); delete box['club:ABCDEF:good']; room = size() + 20; await say(A, chat('one')); await until(() => box['club:ABCDEF:mark'] === '!'); const alone = box['club:ABCDEF:mark']; room = size();
      const B = link(await who(), { keep: false }); await until(() => B.l.length === 2); const met = box['club:ABCDEF:mark']; A.x.close(); await nap(40); room = Infinity; const A2 = link(ann); await say(A2, chat('two')); await say(A2, chat('three')); await until(() => B.l.length === 4); const f = o => o.l.map(e => e.n + (e.b.text ?? '')).join(); console.log(JSON.stringify([alone, met, f(A2) === f(B), f(B)])); process.exit(0);""")
    assert r == ["!", "?", True, "1,2tone,3ttwo,4tthree"], r


def test_a_second_tab_does_not_lock_the_only_member_out_after_a_failed_save():
    r = node(BOOKS + """const ann = await who(), A = link(ann, { fresh: true }); await say(A, name(0)); await until(() => box['club:ABCDEF']?.includes('p0')); await nap(150); delete box['club:ABCDEF:good']; room = size() + 20; await say(A, chat('one')); await until(() => box['club:ABCDEF:mark'] === '!'); const alone = box['club:ABCDEF:mark']; room = size();
      const tab = link(ann); await nap(350); tab.x.close(); await nap(60); A.x.close(); await nap(60); const after = box['club:ABCDEF:mark']; room = Infinity; const A2 = link(ann); let sent = false; for (let i = 0; i < 12 && !sent; i++) sent = await A2.x.send(chat('two')); console.log(JSON.stringify([alone, after, 'club:ABCDEF:met' in box, sent])); process.exit(0);""")
    assert r == ["!", "!", False, True], r


def test_a_host_that_is_too_slow_is_not_said_to_have_missed_the_message():
    r = node(NET + """let deaf = false, clock = 0; const slow = (u, t, on) => relay(u, t, { up: on.up, hear: b => { if (deaf) setTimeout(() => on.hear(b), 4000); else on.hear(b); } }), H = await hall(await who(), { relay: slow }), G = open(await who(), false, { now: () => Date.now() + clock }); await until(() => G.s.name); await G.x.send({ k: 'me', name: 'G' }); deaf = true; await nap(50);
      const said = G.x.send({ k: 'say', text: 'late' }), tick = setInterval(() => { clock += 3000; }, 100), why = await said; clearInterval(tick); const arrived = await until(() => G.s.chat.length === 1); console.log(JSON.stringify([why.includes('do not know whether this arrived'), arrived])); process.exit(0);""")
    assert r == [True, True], r


def test_a_host_keeps_its_key_when_storage_is_cleared():
    r = node(NET + """const me = await N.identity(), was = box.identity, H = await hall(me, { locks: null }); for (const k of Object.keys(box)) delete box[k]; await H.x.send({ k: 'say', text: 'x' }); await nap(50); console.log(JSON.stringify([!!was, box.identity === was, saved().log.length === H.s.seq])); process.exit(0);""")
    assert r == [True, True, True], r


def test_signals_that_come_late_do_not_make_a_guest_read_the_list_again():
    r = node(NET + """const L = await import(FILE), key = await L.secrets('ABCDEF'), was = []; let hold = false; const seenBy = [], late = (u, t, on) => relay(u, t, { up: on.up, hear: async b => { const d = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key.key, b.slice(12)))); if (hold && d.hb !== undefined) was.push(() => on.hear(b)); else on.hear(b); } });
      const H = await hall(await who()), g = await who(), G = { s: null }; G.x = R.openParty('ABCDEF', { state: s => { G.s = s; }, online() {}, status: s => { seenBy.push(s); }, cheer() {}, note() {}, clock() {}, saving() {}, back() {} }, { hosting: false, relays: ['a'], relay: late, me: Promise.resolve(g), beat: 60, locks: null, store: mem() });
      await until(() => G.s.name && seenBy.at(-1) === 'live'); await nap(200); const from = seenBy.length; hold = true; await until(() => was.length >= 5); await H.x.send({ k: 'say', text: 'new' }); await until(() => G.s.chat.length === 1); hold = false; was.forEach(f => f()); await nap(400); console.log(JSON.stringify([seenBy.slice(from), G.s.seq === H.s.seq])); process.exit(0);""".replace("FILE", json.dumps((ROOT / "src/engine/link.js").as_uri())))
    assert r == [[], True], r


def test_messages_typed_just_before_the_host_was_missed_all_arrive():
    r = node(NET + """const me = await who(); let H = await hall(me), clock = 0; const G = open(await who(), false, { now: () => Date.now() + clock }); await until(() => G.s.name); await G.x.send({ k: 'me', name: 'G' }); H.x.close(); await nap(30); const said = Array.from({ length: 12 }, (_, i) => G.x.send({ k: 'say', text: 'm' + i })); await nap(150); H = open(me, true, { now: () => Date.now() + clock }); const tick = setInterval(() => { clock += 3000; }, 100);
      const why = await Promise.all(said); clearInterval(tick); console.log(JSON.stringify([why.filter(Boolean), H.s.chat.length, new Set(H.s.chat.map(m => m.text)).size])); process.exit(0);""")
    assert r == [[], 12, 12], r


def test_a_clock_that_is_put_back_stops_no_answer_and_an_unsent_message_is_not_forgotten_silently():
    r = node(BOOKS + """let off = 0; const real = Date.now; Date.now = () => real() + off; const me = await who(), H = await hall(me); for (let i = 0; i < 4; i++) await H.x.send({ k: 'say', text: 'a' + i }); const G0 = open(await who(), false); await until(() => G0.s.seq === H.s.seq); await nap(100);
      const ann = await who(), A = link(ann, { fresh: true }); await say(A, name(0)); const B = link(await who(), { keep: false }); while (!await B.x.send(name(1))); await nap(150); off = -36e5; await nap(150);
      const begin = real(), G = open(await who(), false), J = link(await who(), { keep: false }), ok = await until(() => G.s.seq === H.s.seq && J.l.length === 2, 3000), took = real() - begin, chat2 = await H.x.send({ k: 'say', text: 'after' });
      box['adda:ABCDEF:wait:old'] = JSON.stringify([{ x: 'old', n: 1, b: { k: 'say', text: 'lost' }, at: Date.now() - 2e6 }]); const G2 = open(await who(), false, { store: { kept: () => null, keep: () => true, hold: R.hold, held: R.held } }); await until(() => G2.note); console.log(JSON.stringify([ok, took < 2500, chat2, G2.note.includes('do not know whether')])); process.exit(0);""")
    assert r == [True, True, "", True], r


def test_what_arrives_while_a_club_is_being_removed_does_not_bring_it_back():
    r = node(BOOKS + """const out = []; for (let i = 0; i < 6; i++) { for (const k of Object.keys(box)) delete box[k]; nets.length = 0; const ann = await who(), A = link(ann, { fresh: true }); await say(A, name(0)); const B = link(await who(), { keep: false }); while (!await B.x.send(name(1))); await until(() => A.l.length === 2); await nap(320);
        const talk = Array.from({ length: 8 }, (_, k) => B.x.send(chat(k))); await nap(2 * i); A.x.close(); N.forgetClub('ABCDEF'); await Promise.all(talk); await nap(400); out.push(Object.keys(box).filter(k => k.startsWith('club:ABCDEF')).length); B.x.close(); await nap(20); } console.log(JSON.stringify(out)); process.exit(0);""")
    assert r == [0] * 6, r
