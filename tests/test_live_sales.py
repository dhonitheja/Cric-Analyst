"""Sales under pressure: competing bids, a host changing tabs in the middle of a sale, repeated actions and people coming back.
Nothing may be lost, counted twice or paid for twice. Everything talks through the relay inside test_reliability.py."""
import json

from test_reliability import CLUB, NET, ROOT, node

MOD = f"import * as A from {json.dumps((ROOT / 'src/community/auction.js').as_uri())}; import * as Z from {json.dumps((ROOT / 'src/adda/score.js').as_uri())};"


def test_a_party_sale_keeps_every_bid_through_takeovers_repeats_and_reconnections():
    """Both of the host's tabs bid at once while the party moves between them, one message in five is lost, and guests drop out and return.
    What the host was told is on the list is there once, and nothing else is."""
    r = node(MOD + NET.replace("beat: 60,", "beat: 150,") + """
      const me = await who(), locks = browserLocks(), out = {}; let H = [open(me, true, { locks })]; await H[0].x.send({ k: 'room', name: 'Hall', purse: 5000 }); await H[0].x.send({ k: 'me', name: 'Host' }); H.push(open(me, true, { locks })); await until(() => H[1].st === 'other');
      const ids = await Promise.all(Array.from({ length: 9 }, who)), store = ids.map(() => mem()), G = ids.map((g, i) => open(g, false, { store: store[i] })); await Promise.all(G.map((g, i) => g.x.send({ k: 'me', name: 'G' + i, team: 'mi' }))); drop = .2;
      const said = [], teams = ['mi', 'csk', 'rcb']; let price = 100, sales = 0;
      const act = async (o, b) => { const why = await o.x.send(b); if (!why) said.push(JSON.stringify(b)); return why; };
      for (let lot = 0; lot < 6; lot++) {
        const live = () => H.find(o => o.st === 'live'), other = () => H.find(o => o.st !== 'live'); await until(() => live()); price = 100 + 200 * lot; await act(live(), { k: 'lot', player: { name: 'P' + lot }, base: 100 }); const quit = lot % 9, tips = G.flatMap((g, i) => i === quit ? (g.x.send({ k: 'tip', tip: { sold: true, team: 'mi', price: 200 + i } }), []) : g.x.send({ k: 'tip', tip: { sold: true, team: 'mi', price: 200 + i } }));
        const bids = []; for (let i = 0; i < 16; i++) { const b = { k: 'bid', team: teams[i % 3], amount: price += 10 }; bids.push(act(H[i % 2], b)); if (i === 5) bids.push(other().x.takeOver()); if (i === 7) { const k = quit; G[k].x.close(); G[k] = open(ids[k], false, { store: store[k] }); } if (i % 4 === 3) await nap(15); }
        await Promise.all(bids); await Promise.all(tips); await until(() => live()?.s.lot?.in.length === 9); await until(() => H.filter(o => o.st === 'live').length === 1); const s = { k: 'sold', team: teams[lot % 3], amount: price };
        const three = await Promise.all([act(live(), s), act(live(), s), act(H[lot % 2], s)]); sales += three.filter(w => !w).length;      // pressed three times
      }
      drop = 0; const top = () => H.find(o => o.st === 'live'); out.level = await until(() => top() && same([...H, ...G]) && G.every(g => g.s.lots.length === 6)); const log = saved().log, kinds = ['lot', 'bid', 'sold'], bare = b => JSON.stringify(b.k === 'bid' ? { k: 'bid', team: b.team, amount: b.amount } : b.k === 'sold' ? { k: 'sold', team: b.team, amount: b.amount } : { k: 'lot', player: { name: b.player.name }, base: b.base });
      const has = log.filter(e => kinds.includes(e.b.k)).map(e => bare(e.b)); out.lost = said.filter(x => !has.includes(x)); out.twice = has.length - new Set(has).size; out.extra = has.filter(x => !said.includes(x)).length;
      out.sales = [sales, H[0].s.lots.length, new Set(H[0].s.lots.map(l => l.player.name)).size]; out.gaps = log.some((e, i) => e.seq !== i + 1); out.tips = Object.values(H[0].s.tips).map(t => Object.keys(t).length);
      const purse = s => teams.map(t => Z.purseAt(s, t) - s.lots.filter(l => l.team === t).reduce((n, l) => n + l.price, 0)); out.purses = [...new Set([...H, ...G].map(o => purse(o.s).join()))]; out.people = H[0].s.order.length; out.bids = has.filter(x => x.includes('"bid"')).length; console.log(JSON.stringify(out)); process.exit(0);""", 100)
    assert r["level"] and r["lost"] == [] and r["twice"] == 0 and r["extra"] == 0 and not r["gaps"] and r["bids"] >= 30, r
    assert r["sales"] == [6, 6, 6] and r["tips"] == [9] * 6 and r["purses"] == ["3880,3480,3080"] and r["people"] == 10, r


def test_ten_club_members_bid_at_once_and_a_finished_sale_never_changes():
    """Everybody bids in the same moment, some while cut off. Their bids arrive after the hammer: they are kept, and change no sale and no purse."""
    r = node(MOD + CLUB + NET + """
      const P = new Map(Array.from({ length: 8 }, (_, i) => ['p' + i, { base: 20, p: { overseas: false } }])), cut = new Set(), relay2 = i => (url, topic, on) => relay(url, topic, { up: on.up, hear: b => { if (!cut.has(i)) on.hear(b); } }), out = {};
      const wire = i => (url, topic, on) => { const n = relay2(i)(url, topic, on); return { send: (to, b) => { if (!cut.has(i)) n.send(to, b); }, close: n.close }; };
      const people = await Promise.all(Array.from({ length: 10 }, who)), club = (m, i) => { const o = { l: [], id: m.id }; o.x = N.openClub('ABCDEF', { change: l => { o.l = l; }, online() {}, state() {} }, { relays: ['a', 'b'], relay: wire(i), me: Promise.resolve(m), beat: 200, keep: false, locks: null, fresh: i === 0 }); return o; };
      const all = [club(people[0], 0)]; await all[0].x.send({ k: 'me', name: 'p0', team: 'mi' }); all.push(...people.slice(1).map((m, i) => club(m, i + 1))); await Promise.all(all.slice(1).map(async (o, i) => { while (!await o.x.send({ k: 'me', name: 'p' + (i + 1), team: 'mi' })); }));
      const boss = all[0], sale = o => Object.values(K.fold(o.l, P).auctions)[0]; await boss.x.send({ k: 'auction', cfg: { purse: 5000, size: 8 } }); await until(() => all.every(o => sale(o))); const auction = sale(boss).id, say = (o, b) => o.x.send({ auction, ...b });
      await Promise.all(all.map((o, i) => say(o, { k: 'enter', name: 'XI' + i }))); await until(() => all.every(o => Object.keys(sale(o).sides).length === 10)); await say(boss, { k: 'open-sale' }); const fell = [], sent = []; let good = 0;
      for (let n = 1; n <= 8; n++) { await say(boss, { k: 'lot', player: 'p' + (n - 1) }); await until(() => all.every((o, i) => cut.has(i) || sale(o).lot?.n === n)); for (const i of [n, 1 + n % 9]) cut.add(i);
        for (let round = 0; round < 3; round++) { await Promise.all(all.map(async (o, i) => { const L = sale(o).lot, amount = L?.bid ? L.bid.amount + 10 * (1 + (i + round) % 4) : 20 + 10 * i; if (L?.n === n && !L.gone && !A.cannot(sale(o), o.id, amount, P)) { sent.push([o.id, n, amount].join()); if (await say(o, { k: 'bid', lot: n, amount })) good++; } })); await nap(60); }
        const L = sale(boss).lot; await say(boss, { k: 'gone', lot: n, to: L.bid?.by ?? '', amount: L.bid?.amount ?? 0 }); const s = sale(boss).sold.at(-1); fell.push([s.player, s.to, s.price].join()); if (n % 2 === 0) { cut.clear(); await nap(250); } }
      cut.clear(); out.level = await until(() => new Set(all.map(o => o.l.length)).size === 1 && new Set(all.map(o => JSON.stringify(sale(o)))).size === 1, 15000); const end = sale(boss), bids = boss.l.filter(e => e.b.k === 'bid').map(e => [e.a, e.b.lot, e.b.amount].join());
      out.kept = JSON.stringify(end.sold.map(s => [s.player, s.to, s.price].join())) === JSON.stringify(fell); out.lost = sent.filter(x => !bids.includes(x)).length; out.count = [bids.length === sent.length, good === sent.length, sent.length > 60]; out.players = [end.sold.length, new Set(end.sold.map(s => s.player)).size];
      out.purses = all.every(o => people.every(m => A.purseOf(sale(o), m.id) === 5000 - fell.filter(f => f.split(',')[1] === m.id).reduce((n, f) => n + +f.split(',')[2], 0) && A.purseOf(sale(o), m.id) >= 0)); out.members = all.map(o => here(K.fold(o.l)).length); console.log(JSON.stringify(out)); process.exit(0);""", 100)
    assert r == {"level": True, "kept": True, "lost": 0, "count": [True, True, True], "players": [8, 8], "purses": True, "members": [10] * 10}, r


def test_the_hammer_needs_a_real_bid_and_old_sales_read_as_before():
    r = node(MOD + """const P = new Map(['x', 'y'].map(id => [id, { base: 20, p: { overseas: false } }])), start = [['h', { k: 'enter', name: 'H' }], ['a', { k: 'enter', name: 'A' }], ['b', { k: 'enter', name: 'B' }], ['h', { k: 'open-sale' }], ['h', { k: 'lot', player: 'x' }]];
      const end = (...l) => [...start, ...l].reduce((a, [by, b]) => A.reduce(a, by, b, P), A.open('i', 'h', { purse: 5000, size: 8 })).sold.map(s => [s.to, s.price].join()), bid = (by, amount) => [by, { k: 'bid', lot: 1, amount }], gone = more => ['h', { k: 'gone', lot: 1, ...more }];
      console.log(JSON.stringify([end(bid('a', 100), gone()), end(bid('a', 100), bid('b', 300), gone({ to: 'a', amount: 100 })), end(bid('b', 110), bid('a', 110), gone({ to: 'a', amount: 110 })), end(bid('a', 100), gone({ to: 'b', amount: 100 })), end(bid('a', 10), gone({ to: 'a', amount: 10 })), end(gone({ to: '', amount: 0 }))]));""")
    assert r == [["a,100"], ["a,100"], ["a,110"], [], [], []]
