"""Auction Adda: the room's rules, scoring, the live link between browsers, and the database rules."""
import json
import os
import re
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
PG = Path(os.environ.get("PGLITE", ROOT / "node_modules")) / "@electric-sql" / "pglite" / "dist" / "index.js"
SRC = {k: json.dumps((ROOT / f"src/adda/{f}").as_uri()) for k, f in {"E": "engine.js", "S": "score.js", "L": "lines.js", "R": "room.js", "M": "meme.js", "K": "links.js", "I": "pics.js"}.items()}


def node(code: str):
    head = "".join(f"import * as {k} from {v};" for k, v in SRC.items())
    r = subprocess.run(["node", "--input-type=module", "-"], input=head + code, capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout.strip().splitlines()[-1])


# A room with a clock that moves a second for each action.
ROOM = """let s = E.START, at = 1e12, secret = E.newSecret(); const log = [];
const go = (by, b, dt = 1000) => { at += dt; const r = E.authority(s, secret, { by, at, b }); if (r.no) return r.no; for (const e of r.events) { const x = { seq: log.length + 1, ...e }; log.push(x); s = E.step(s, x); } return ''; };
const P = (name, role = 'bat') => ({ name, role }); go('h', { k: 'room', name: 'Hall', purse: 12000 }); go('h', { k: 'me', name: 'Host', team: 'csk' }); go('a', { k: 'me', name: 'Asha', team: 'rcb' }); go('b', { k: 'me', name: 'Bala', team: 'rcb' }); go('c', { k: 'me', name: 'Chitra' });
const tip = (by, t) => go(by, { k: 'tip', tip: t });"""


def test_predictions_are_sealed_locked_and_scored():
    r = node(ROOM + """
      go('h', { k: 'lot', player: P('One'), base: 200, line: 500 }); tip('a', { sold: true, team: 'rcb', price: 700, over: true }); tip('b', { sold: true, team: 'mi', price: 883, over: false, buy: true, max: 400 }); tip('c', { sold: false }); tip('a', { sold: true, team: 'rcb', price: 817, over: true });
      const hidden = !JSON.stringify(log).includes('817') && !JSON.stringify(s).includes('817'), early = [go('a', { k: 'sold', team: 'rcb', amount: 500 }), go('h', { k: 'sold', team: 'rcb', amount: 100 }), go('h', { k: 'sold', team: 'xyz', amount: 500 })];
      go('h', { k: 'lock' }); const late = tip('c', { sold: true }), shown = s.tips[1].a.price; go('h', { k: 'bid', team: 'rcb', amount: 850 }); go('h', { k: 'sold', team: 'rcb', amount: 850 });
      const m = S.marks(s, s.lots[0]), first = Object.fromEntries(S.table(s).map(x => [x.id, [x.points, x.place]]));
      go('h', { k: 'fix', n: 1, team: 'mi', amount: 883 }); const fixed = Object.fromEntries(S.table(s).map(x => [x.id, x.points]));
      go('h', { k: 'lot', player: P('Two'), base: 200 }); tip('a', { sold: true, team: 'mi', price: 500 }); go('h', { k: 'unsold' }); const two = S.marks(s, s.lots[1]).a.points;
      go('h', { k: 'room', name: 'Hall', purse: 12000, lock: 30 }); go('h', { k: 'lot', player: P('Three'), base: 200 }); const inTime = tip('a', { sold: true }), tooLate = tip('b', { sold: true }), clock = go('b', { k: 'tip', tip: { sold: true } }, 40000);
      console.log(JSON.stringify({ hidden, early, late, shown, m, first, fixed, two, inTime, tooLate, clock, edits: s.edits.a, same: JSON.stringify(E.fold(log)) === JSON.stringify(s) }));""")
    assert r["hidden"] and all(r["early"]) and "locked" in r["late"] and r["shown"] == 817 and r["same"] and r["edits"] == 1
    assert r["m"]["a"]["points"] == 10 + 5 + 15 + 5 and r["m"]["b"]["points"] == 5 + 15 and r["m"]["c"]["points"] == 0
    assert r["first"]["a"] == [35, 1] and r["first"]["b"] == [20, 2] and r["fixed"]["b"] == 10 + 5 + 25 and r["fixed"]["a"] == 5 + 5
    assert r["two"] == 0 and r["inTime"] == "" and r["tooLate"] == "" and "locked" in r["clock"]


def test_only_real_statements_become_receipts():
    r = node(ROOM + """
      const say = (by, kind, more) => go(by, { k: 'claim', kind, player: P('One Star'), ...more }, 9000);
      const ok = [say('a', 'max', { max: 500, words: 'I am sure' }), say('b', 'change', { team: 'rcb' }), say('c', 'never', { team: 'mi' }), say('c', 'unsold')], twice = say('a', 'max', { max: 300 });
      go('h', { k: 'lot', player: P('one  STAR'), base: 200 }); go('h', { k: 'lock' }); const locked = say('b', 'max', { max: 100 }); go('h', { k: 'sold', team: 'rcb', amount: 1400 }); const after = say('b', 'sure', { team: 'rcb' });
      const got = S.receipts(s), a = got.find(x => x.by === 'a'), card = L.receipt(a), id = a.id, del = go('a', { k: 'del', id }); go('a', { k: 'say', text: '', receipt: id }); const shared = s.chat.at(-1).receipt === id;
      const ghost = go('a', { k: 'say', text: '', receipt: 999 }); go('h', { k: 'fix', n: 1, team: 'rcb', amount: 400 }); console.log(JSON.stringify({ ok, twice, locked, after, who: got.map(x => x.by + x.kind), card, del, shared, ghost, now: S.receipts(s).map(x => x.by + x.kind) }));""")
    assert r["ok"] == ["", "", "", ""] and all(r[k] for k in ("twice", "locked", "after", "del", "ghost")) and r["shared"]
    assert sorted(r["who"]) == ["amax", "bchange", "cunsold"] and sorted(r["now"]) == ["bchange", "cunsold"]            # corrected price: the receipt goes away
    assert "5 crore" in r["card"]["said"] and "14 crore" in r["card"]["now"] and "Their own team" in r["card"]["now"] and r["card"]["words"] == "I am sure"


def test_votes_moods_rights_and_limits():
    r = node(ROOM + """
      go('h', { k: 'lot', player: P('One'), base: 200 }); go('h', { k: 'sold', team: 'rcb', amount: 1900 }); go('a', { k: 'react', n: 1, key: 'steal' }); go('a', { k: 'react', n: 1, key: 'waste' }); go('b', { k: 'react', n: 1, key: 'master' }); go('c', { k: 'react', n: 1, key: 'wanted' });
      const v = s.lots[0].reacts, approval = S.approval(v); for (const p of ['a', 'b']) { go(p, { k: 'mood', mood: 'confident' }); } const calm = S.collapse(s).length; go('h', { k: 'lot', player: P('Two'), base: 200 }); go('h', { k: 'sold', team: 'rcb', amount: 300 }); for (const p of ['a', 'b']) go(p, { k: 'mood', mood: 'heart' });
      const out = { v, approval, calm, fall: S.collapse(s)[0]?.names, mood: S.sentiment(s)[0].line, guest: ['kick', 'mute', 'bid', 'lot', 'fix', 'drop', 'pause', 'end', 'purse', 'room'].map(k => go('a', { k, name: 'x', who: 'b', on: true, team: 'mi', amount: 500, n: 1, player: P('Z'), base: 20 })), stranger: go('z', { k: 'say', text: 'hi' }), same: go('z', { k: 'me', name: 'ASHA' }) };
      let fast = 0; for (let i = 0; i < 20; i++) fast += go('c', { k: 'say', text: 'spam' }, 10) === '' ? 1 : 0; out.fast = fast;
      go('h', { k: 'mute', who: 'b', on: true }); out.muted = go('b', { k: 'say', text: 'x' }); go('h', { k: 'kick', who: 'c' }); out.kicked = [go('c', { k: 'say', text: 'x' }, 20000), go('c', { k: 'me', name: 'New' })]; go('h', { k: 'pause', on: true }); out.paused = go('h', { k: 'lot', player: P('T'), base: 20 });
      go('h', { k: 'pause', on: false }); go('h', { k: 'end', on: true }); const A = S.awards(s, null, null); out.awards = A.map(x => x.id); out.left = S.left(s, 'rcb'); out.report = S.report(s, 'rcb', null, null).gaps.length; out.junk = [null, {}, { k: 5 }, { k: 'tip' }, { k: 'react', n: 1, key: '__proto__' }, { k: 'me', name: 5 }, { k: 'constructor' }].map(b => go('a', b, 20000)); console.log(JSON.stringify(out));""")
    assert r["v"] == {"a": "waste", "b": "master", "c": "wanted"} and r["approval"] == 50 and r["calm"] == 0 and r["fall"] == ["Asha", "Bala"] and r["mood"][-1] == -2
    assert all(r["guest"]) and r["stranger"] and r["same"] and r["fast"] == 6 and r["muted"] and all(r["kicked"]) and r["paused"] and all(r["junk"])
    assert r["left"] == 12000 - 2200 and r["report"] and "biryani" in r["awards"]


def test_roasts_fit_what_happened_and_do_not_repeat():
    r = node(ROOM + """
      const sell = (name, team, amount, role = 'bat', more = {}) => { go('h', { k: 'lot', player: { ...P(name, role), ...more }, base: 100 }); go('h', team ? { k: 'sold', team, amount } : { k: 'unsold' }); };
      for (let i = 0; i < 5; i++) sell('Bat ' + i, 'rcb', 300 + i); sell('Costly', 'mi', 9000); sell('Old Hand', 'csk', 100, 'bat', { seasons: 14 }); for (let i = 0; i < 4; i++) sell('Glove ' + i, 'kkr', 300, 'keep'); sell('Nobody'); sell('Rich', 'mi', 2500);
      const res = {}; for (const tone of Object.keys(L.TONES)) for (const lang of Object.keys(L.LANGS)) { const x = Object.values(L.roasts(s, { tone, lang })).flat(); res[tone + lang] = { n: x.length, holes: x.filter(t => /[{}]|undefined|NaN/.test(t)).length, empty: Object.values(L.roasts(s, { tone, lang })).filter(l => !l.length).length }; }
      const own = Object.values(L.roasts(s)).flat(); go('a', { k: 'me', name: 'Asha', team: 'rcb', noRoast: true }); go('b', { k: 'me', name: 'Bala', team: 'rcb', noRoast: true });
      console.log(JSON.stringify({ all: L.ALL.length, uniq: new Set(L.ALL).size, res, dup: own.length - new Set(own).size, why: s.lots.map((_, i) => L.reasons(s, i)[0][0]), named: own.some(x => x.includes('Asha')), quiet: Object.values(L.roasts(s)).flat().some(x => /Asha|Bala/.test(x)) }));""")
    assert r["all"] == r["uniq"] >= 150 and r["dup"] == 0 and r["named"] and not r["quiet"]
    assert all(not x["holes"] and not x["empty"] for x in r["res"].values())
    assert r["why"][3:6] == ["bats", "bats", "big"] and r["why"][6] == "veteran" and "keeps" in r["why"] and "unsold" in r["why"] and r["why"][-1] == "broke"


LINK = """const nets = []; let drop = 0; const relay = (url, topic, { up, hear }) => { const me = { topic, hear, on: true }; nets.push(me); setTimeout(up, 5); return { send: (to, b) => { for (const x of nets) if (x.on && x.topic === to && Math.random() >= drop) setTimeout(() => x.on && x.hear(b), Math.random() * 12); }, close: () => { me.on = false; } }; };
const who = async () => { const p = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']), pub = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('raw', p.publicKey)))); return { id: Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pub))).slice(0, 10), x => x.toString(16).padStart(2, '0')).join(''), pub, key: p.privateKey }; };
const shelf = {}, open = (me, hosting) => { const o = { me, s: null, on: [], note: '', st: '', yay: 0 }, store = { kept: () => shelf[me.id], keep: (_, p) => { shelf[me.id] = JSON.parse(JSON.stringify(p)); } };
  o.x = R.openParty('ABCDEF', { state: s => { o.s = s; }, online: l => { o.on = l; }, status: s => { o.st = s; }, cheer: () => { o.yay++; }, note: t => { o.note = t; }, clock: () => {} }, { hosting, relays: ['a', 'b'], relay, me: Promise.resolve(me), store, beat: 60 }); return o; };
const nap = ms => new Promise(r => setTimeout(r, ms)), until = async f => { for (let i = 0; i < 200 && !f(); i++) await nap(25); return !!f(); };"""


def test_links_are_rebuilt_never_trusted():
    r = node("""
      const ID = 'https://www.instagram.com/reel/', good = { 'https://www.instagram.com/some.user/reel/Cabc_123/?x=1': 'reel', 'https://instagram.com/p/Cabc_123': 'insta', 'https://x.com/a/status/20?s=4': 'x', 'https://mobile.twitter.com/a/status/20': 'x', 'https://youtu.be/jNQXAC9IVRw?si=1': 'video', 'https://youtube.com/shorts/jNQXAC9IVRw': 'short', 'https://media1.giphy.com/media/v1.abc/JIX9t2j0ZTN9S/giphy.gif': 'giphy', 'https://tenor.com/view/a-gif-19674874': 'tenor', 'https://example.com/a': 'link', 'https://x.com.evil.com/a/status/20': 'link', 'https://evil.com/https://x.com/a/status/20': 'link' };
      const bad = ['javascript:alert(1)', 'https://user@x.com/a/status/2', 'https://127.0.0.1/a', 'http://localhost/a', 'https://[::1]/', 'https://router.local/x', 'data:text/html,x', 'https://x.com:8443/a/status/2', 'https://10.0.0.1/', 'https://' + 'a'.repeat(700) + '.com'];
      const forged = [{ kind: 'x', id: '20"onload=' }, { kind: 'reel', id: '../../evil' }, { kind: 'link', url: 'javascript:alert(1)' }, { kind: 'pic', id: 'zz', w: 1, h: 1 }, { kind: 'constructor', id: 'a' }, { kind: 'pic', id: 'a'.repeat(64), w: 1e9, h: 1 }, null].map(K.safe);
      console.log(JSON.stringify({ wrong: Object.entries(good).filter(([u, k]) => K.parse('lol ' + u + ' !')?.media.kind !== k), bad: bad.filter(u => K.parse(u)), forged: forged.filter(Boolean), rest: K.parse('look ' + ID + 'Cabc_123/, wow').rest, frames: ['reel', 'x', 'video', 'giphy', 'tenor'].map(kind => new URL(K.frame({ kind, id: '12345678901' })).host), link: K.frame({ kind: 'link', url: 'https://a.com' }) }));""")
    assert r["wrong"] == [] and r["bad"] == [] and r["forged"] == [] and r["rest"] == "look , wow" and r["link"] == ""
    assert r["frames"] == ["www.instagram.com", "platform.twitter.com", "www.youtube-nocookie.com", "giphy.com", "tenor.com"]


def test_meme_wall_battles_and_awards():
    r = node(ROOM + """
      const L20 = { kind: 'x', id: '20' }, post = (by, media, more, dt = 9000) => go(by, { k: 'meme', media, text: '', teams: [], ...more }, dt), id = () => s.memes.at(-1).id, out = {}; const now = () => at;
      go('h', { k: 'lot', player: P('One'), base: 200 }); go('h', { k: 'sold', team: 'rcb', amount: 1800 });
      out.post = post('a', { kind: 'reel', id: 'Cabc_123' }, { text: 'hey @bala', lot: 1, teams: ['rcb', 'zzz', 'rcb'], chat: true }, 4000); const one = id(); out.meme = [s.memes[0].tags, s.memes[0].teams, s.memes[0].lot, s.chat.at(-1).meme === one];
      out.no = [post('a', { kind: 'reel', id: 'Cabc_123' }), post('b', { kind: 'link', url: 'javascript:1' }), go('z', { k: 'meme', media: L20 }), go('b', { k: 'mreact', id: one, key: '__proto__' }), go('b', { k: 'mreact', id: 999, key: 'waste' }), go('b', { k: 'mdel', id: one }), go('b', { k: 'battle', lot: 1 })];
      go('b', { k: 'mreact', id: one, key: 'cinema' }); go('b', { k: 'mreact', id: one, key: 'waste' }); go('c', { k: 'mreact', id: one, key: 'finished' }); go('a', { k: 'mreact', id: one, key: 'waste' }); out.counts = [M.laughs(s.memes[0]), M.roasts(s.memes[0])];
      go('b', { k: 'mtalk', id: one, text: 'first' }); const c1 = s.memes[0].talk[0].id; go('c', { k: 'mtalk', id: one, text: 'comeback', to: c1 }); const c2 = s.memes[0].talk[1].id; out.own = go('c', { k: 'mlaugh', id: one, c: c2, on: true }); go('a', { k: 'mlaugh', id: one, c: c2, on: true }); go('a', { k: 'mlaugh', id: one, c: c1, on: true });
      out.start = go('h', { k: 'battle', lot: 1 }); out.twice = go('h', { k: 'battle', lot: 1 }); const B = s.battles[0].id; post('a', { kind: 'x', id: '1' }, { battle: B }, 3000); const A1 = id(); post('b', { kind: 'x', id: '2' }, { battle: B }); const B1 = id(); post('a', { kind: 'x', id: '3' }, { battle: B }); const A2 = id(); out.third = post('a', { kind: 'x', id: '4' }, { battle: B });
      out.early = go('c', { k: 'bvote', id: A1 }); at = s.battles[0].until; out.late = post('c', { kind: 'x', id: '9' }, { battle: B }, 0); out.vote = [go('c', { k: 'bvote', id: A1 }), go('c', { k: 'bvote', id: B1 }), go('a', { k: 'bvote', id: A2 }), go('b', { k: 'bvote', id: B1 }), go('b', { k: 'bvote', id: A2 }), go('h', { k: 'bvote', id: A1 })]; const mid = M.lords(s, at).find(x => x.id === 'a').points; at = s.battles[0].ends; out.over = go('a', { k: 'bvote', id: B1 });
      out.lord = [mid, ...M.lords(s, at).map(x => [x.id, x.points, x.wins])]; go('h', { k: 'mute', who: 'c', on: true }); out.mute = [post('c', L20), go('c', { k: 'mtalk', id: one, text: 'x' })];
      const w = (tab, more) => M.wall(s, tab, { team: 'rcb', saved: [A1], hidden: [], at, ...more }).length; out.wall = [w('all'), w('reels'), w('x'), w('hot'), w('mine'), w('roast'), w('saved'), w('all', { hidden: ['a'] })];
      out.flag = [go('b', { k: 'mflag', id: one }), go('b', { k: 'mflag', id: one })]; let n = 0; for (let i = 0; i < 9; i++) n += post('b', { kind: 'x', id: '50' + i }, {}, i ? 10 : 40000) === '' ? 1 : 0; out.spam = n;
      go('h', { k: 'end', on: true }); const A = Object.fromEntries(S.awards(s, null, null).map(a => [a.id, a.who])); out.awards = [A.lord, A.reel, A.comment, A.comeback, A.roasted, A.fast]; out.del = go('h', { k: 'mdel', id: A1 }); out.left = [Object.keys(s.battles[0].votes).length, s.memes.some(m => m.id === A1)]; out.same = JSON.stringify(E.fold(log)) === JSON.stringify(s); console.log(JSON.stringify(out));""")
    assert r["post"] == "" and r["meme"] == [["b"], ["rcb"], 1, True] and all(r["no"]) and r["counts"] == [2, 2]                        # your own reaction does not count
    assert r["own"] and r["start"] == "" and r["twice"] and r["third"] and r["early"] and r["late"] and r["over"]
    assert [bool(x) for x in r["vote"]] == [False, True, True, True, False, False]                                                     # second vote, own entries
    assert r["lord"] == [2, ["a", 2 + 2 + 3 * 2 + 10, 1], ["b", 2, 0]] and all(r["mute"])
    assert r["wall"] == [4, 1, 3, 1, 4, 1, 1, 1] and r["flag"][0] == "" and r["flag"][1] and r["spam"] == 5
    assert r["awards"] == [["a"], ["a"], ["b"], ["c"], ["rcb"], ["a"]] and r["del"] == "" and r["left"] == [1, False] and r["same"]


def test_pictures_travel_whole_or_not_at_all():
    r = node(LINK.replace("beat: 60 }", "beat: 60, pics: me.album }") + """
      const mk = async () => ({ ...await who(), album: I.memory() }), H = open(await mk(), true), a = open(await mk(), false), b = open(await mk(), false); await H.x.send({ k: 'room', name: 'Hall' }); await H.x.send({ k: 'me', name: 'H' }); await a.x.send({ k: 'me', name: 'A' }); await b.x.send({ k: 'me', name: 'B' });
      const pic = crypto.getRandomValues(new Uint8Array(60000)); pic.set([0xff, 0xd8, 0xff]); const id = await a.x.put(pic); drop = .15; const sent = await a.x.send({ k: 'meme', media: { kind: 'pic', id, w: 900, h: 900 }, text: '' }); const got = await b.x.pic(id), kept = await until(() => H.s.memes.length); const onHost = await H.x.pic(id); a.x.close(); await nap(100);
      const late = open(await mk(), false); await late.x.send({ k: 'me', name: 'L' }); const after = await late.x.pic(id), fake = pic.slice(); fake[500] ^= 1; const html = new TextEncoder().encode('<script>'.repeat(50));
      console.log(JSON.stringify({ sent, same: [got, onHost, after].map(x => x.length === pic.length && x.every((v, i) => v === pic[i])), fake: await I.genuine(id, fake), html: await I.genuine(await I.hash(html), html) })); process.exit(0);""")
    assert r == {"sent": "", "same": [True, True, True], "fake": False, "html": False}


def test_many_browsers_stay_together_through_losses_and_a_host_refresh():
    r = node(LINK + """
      const H = open(await who(), true), G = []; await H.x.send({ k: 'room', name: 'Hall' }); await H.x.send({ k: 'me', name: 'Host', team: 'mi' }); for (let i = 0; i < 6; i++) G.push(open(await who(), false));
      drop = .25; const joined = await Promise.all(G.map((g, i) => g.x.send({ k: 'me', name: 'G' + i, team: 'rcb' }))); await H.x.send({ k: 'lot', player: { name: 'One' }, base: 200 }); await until(() => G.every(g => g.s.lot));
      const tips = await Promise.all(G.map((g, i) => g.x.send({ k: 'tip', tip: { sold: true, team: 'rcb', price: 300 + i } }))), leak = G.some(g => JSON.stringify(g.s).includes('"price":30')), cheat = await G[0].x.send({ k: 'sold', team: 'rcb', amount: 500 });
      await H.x.send({ k: 'sold', team: 'rcb', amount: 303 }); await until(() => G.every(g => g.s.lots.length)); await Promise.all(G.map(g => g.x.send({ k: 'react', n: 1, key: 'steal' }))); await Promise.all(G.map(g => g.x.send({ k: 'react', n: 1, key: 'panic' })));
      H.x.close(); await nap(150); const late = G[1].x.send({ k: 'say', text: 'still here' }), H2 = open(H.me, true); const said = await late; const N = open(await who(), false); await N.x.send({ k: 'me', name: 'Late' });
      drop = 0; const all = [H2, ...G, N], level = await until(() => all.every(o => o.s.seq === H2.s.seq)); await until(() => H2.on.length === 8); G[2].x.cheer('\U0001F525'); await until(() => G[3].yay > 0);
      const same = new Set(all.map(o => JSON.stringify(o.s))).size, before = G[4].s.seq, fake = open(await who(), true); await fake.x.send({ k: 'room', name: 'Fake' }); await nap(300);
      console.log(JSON.stringify({ joined, tips, leak, cheat, said, level, same, people: H2.s.order.length, reacts: Object.values(H2.s.lots[0].reacts), exact: S.marks(H2.s, H2.s.lots[0])[G[3].me.id].exact, on: H2.on.length, yay: G[3].yay, host: G[4].s.name, moved: G[4].s.seq - before, says: H2.s.chat.length })); process.exit(0);""")
    assert set(r["joined"]) == {""} and set(r["tips"]) == {""} and not r["leak"] and r["cheat"] and r["said"] == ""
    assert r["level"] and r["same"] == 1 and r["people"] == 8 and r["reacts"] == ["panic"] * 6 and r["exact"] and r["on"] == 8 and r["yay"] == 1 and r["says"] == 1
    assert r["host"] == "Hall" and r["moved"] == 0                                                                    # somebody else claiming to be the host is ignored


def test_no_secret_reaches_the_page_and_the_feed_is_honest():
    r = subprocess.run(["node", "--input-type=module", "-"], input=f"""import feed, {{ read }} from {json.dumps((ROOT / 'netlify/functions/auction-live.mjs').as_uri())}; delete process.env.AUCTION_FEED_URL; const off = await (await feed(new Request('https://x/'))).json();
      const good = read({{ at: '2027-12-01T10:00:00Z', lot: {{ player: 'A B', base: 200, bid: 300, team: 'mi', role: 'bat' }}, sold: [{{ player: 'C', base: 50, price: 90, team: 'csk' }}, {{ player: 'D', base: 50, price: 0, team: '' }}, {{ player: '', price: 5 }}, {{ player: 'E', price: -4, team: 'zzz' }}] }});
      console.log(JSON.stringify({{ off, good, bad: read({{}}) }}));""", capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert r.returncode == 0, r.stderr
    x = json.loads(r.stdout)
    assert x["off"] == {"off": True} and x["bad"] is None and [y["player"]["name"] for y in x["good"]["sold"]] == ["C", "D"] and x["good"]["lot"]["bid"] == 300
    page = "".join(p.read_text(encoding="utf-8") for p in (ROOT / "src/adda").rglob("*.js*"))
    assert "AUCTION_FEED" not in page and "SERVICE_ROLE" not in page and not re.search(r"https?://(?!\"|wa\.me|(?:graph\.facebook|platform\.twitter|publish\.x|x|(?:www\.)?(?:instagram|youtube|youtube-nocookie)|(?:media\.)?giphy|i\.ytimg|tenor)\.com/?|www\.w3\.org|cricsheet\.org)", page)


@pytest.mark.skipif(not PG.exists(), reason="PGlite is not installed")
def test_guests_cannot_write_or_read_sealed_predictions():
    files = [json.dumps(str(p)) for p in [ROOT / "supabase/old/matches.sql", ROOT / "supabase/old/adda.sql"]]
    r = node(f"""import fs from 'node:fs'; import {{ PGlite }} from {json.dumps(PG.as_uri())}; const db = new PGlite(), out = {{}};
      await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users (id uuid primary key); create schema realtime; create schema storage; create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]); create table storage.objects (bucket_id text, name text); alter table storage.objects enable row level security; create table realtime.messages (id int, topic text); alter table realtime.messages enable row level security;
        create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.me', true), '')::uuid $$; create function realtime.topic() returns text language sql stable as $$ select current_setting('test.topic', true) $$;
        grant select, insert on storage.objects to authenticated; grant usage on schema public, auth, realtime, storage to anon, authenticated, service_role; grant execute on all functions in schema auth to public; create publication supabase_realtime;`);
      for (const f of [{', '.join(files)}]) await db.exec(fs.readFileSync(f, 'utf8'));
      const id = n => `00000000-0000-4000-8000-${{String(n).padStart(12, '0')}}`; for (let i = 1; i < 6; i++) await db.query('insert into auth.users values ($1)', [id(i)]);
      const as = async (n, q, v = [], role = 'authenticated') => {{ await db.exec(`reset role; select set_config('test.me', '${{id(n)}}', false); set role ${{role}};`); try {{ return (await db.query(q, v)).rows; }} catch (e) {{ return 'no: ' + e.message.slice(0, 40); }} }}, one = async (...a) => {{ const r = await as(...a); return Array.isArray(r) ? Object.values(r[0] ?? {{}})[0] : r; }};
      const enter = (n, make = false) => one(n, "select adda_enter('ABCDEF', $1)", [make]); out.none = (await enter(2)).why; out.host = (await enter(1, true)).host; out.guest = (await enter(2)).host; out.taken = (await enter(3, true)).why;
      let secret = E.newSecret(), s = E.START, ver = 0; const act = async (n, b, nonce) => {{ const r = E.authority(s, secret, {{ by: id(n), at: 1e12 + s.seq * 1000, b }}); if (r.no) return r.no; const how = await one(1, 'select adda_add($1, $2, $3, $4, $5, $6)', ['ABCDEF', s.seq + 1, id(nonce), JSON.stringify(r.events), JSON.stringify(secret), ver], 'service_role'); if (how === 'ok') {{ ver++; r.events.forEach((e, i) => {{ s = E.step(s, {{ seq: s.seq + 1, ...e }}); }}); }} return how; }};
      out.acts = [await act(1, {{ k: 'room', name: 'Hall' }}, 100), await act(1, {{ k: 'me', name: 'H' }}, 101), await act(2, {{ k: 'me', name: 'G' }}, 102), await act(1, {{ k: 'lot', player: {{ name: 'P' }}, base: 200 }}, 103), await act(2, {{ k: 'tip', tip: {{ sold: true, price: 777 }} }}, 104), await act(2, {{ k: 'say', text: 'x' }}, 104)];
      const rows = await as(2, 'select * from adda_events order by seq'); out.rows = rows.length; out.sealed = !JSON.stringify(rows).includes('777'); out.replay = E.fold(rows.map(r => ({{ ...r, at: Number(r.at) }}))).lot.in.length; out.outsider = (await as(3, 'select * from adda_events')).length;
      out.shut = [await as(2, 'select * from adda_secrets'), await as(2, 'select * from adda_nonces'), await as(2, "insert into adda_events values ('ABCDEF', 99, 'x', 1, '{{}}')"), await as(2, "delete from adda_events"), await as(1, "select adda_add('ABCDEF', 7, gen_random_uuid(), '[]', '{{}}', 5)")].every(x => String(x).startsWith('no: permission denied'));
      const file = "insert into storage.objects values ('adda', $1)", okName = 'ABCDEF/' + 'a'.repeat(64) + '.jpg'; out.pics = [await as(2, file, [okName]), await as(3, file, [okName]), await as(2, file, ['ABCDEF/x.html']), await as(2, file, ['ZZZZZZ/' + 'a'.repeat(64) + '.jpg'])].map(x => Array.isArray(x)); out.look = [(await as(2, 'select * from storage.objects')).length, (await as(3, 'select * from storage.objects')).length];
      out.kick = await act(1, {{ k: 'kick', who: id(2) }}, 105); out.gone = [(await as(2, 'select * from adda_events')).length, (await as(2, 'select * from storage.objects')).length, (await enter(2)).why];
      out.late = await one(1, "select adda_add('ABCDEF', 2, gen_random_uuid(), '[]', '{{}}', 5)", [], 'service_role'); console.log(JSON.stringify(out));""")
    assert r == {"none": "none", "host": True, "guest": False, "taken": "taken", "acts": ["ok"] * 5 + ["again"], "rows": 5, "sealed": True, "replay": 1, "outsider": 0, "shut": True, "pics": [True, False, False, False], "look": [1, 0], "kick": "ok", "gone": [0, 0, "removed"], "late": "late"}
