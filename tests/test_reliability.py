"""Parties and clubs stay whole: one rule check for every record, one host at a time, recovery, seats and joining traffic.
Everything here talks through a relay inside the test. No outside connection is opened."""
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FILES = {"E": "adda/engine.js", "R": "adda/room.js", "N": "engine/clubLink.js", "K": "community/club.js", "V": "shared/saved.js", "S": "shared/safe.js", "C": "shared/copy.js"}
HEAD = """
const box = {}; let room = Infinity; const size = () => Object.entries(box).reduce((n, [k, v]) => n + k.length + v.length, 0);
globalThis.localStorage = { getItem: k => (Object.hasOwn(box, k) ? box[k] : null), setItem(k, v) { const had = box[k]; box[k] = String(v); if (size() > room) { if (had === undefined) delete box[k]; else box[k] = had; throw new Error('QuotaExceededError'); } }, removeItem: k => { delete box[k]; }, key: i => Object.keys(box)[i] ?? null, get length() { return Object.keys(box).length; } };
const nap = ms => new Promise(r => setTimeout(r, ms)), until = async (f, most = 8000) => { for (const t = Date.now(); Date.now() - t < most && !f();) await nap(10); return !!f(); };
const who = async () => { const p = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']), pub = Buffer.from(await crypto.subtle.exportKey('raw', p.publicKey)).toString('base64'); return { id: Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pub))).subarray(0, 10).toString('hex'), pub, key: p.privateKey }; };
const copy = x => JSON.parse(JSON.stringify(x)), T = 1.7e12;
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
