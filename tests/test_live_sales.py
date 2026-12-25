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
    assert r["level"] and r["lost"] == [] and r["twice"] == 0 and r["extra"] == 0 and not r["gaps"] and r["bids"] >= 12, r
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


def test_late_repeated_and_reordered_bids_never_change_a_finished_club_sale():
    """400 random auctions. Extra bids are slipped in anywhere before and after each hammer, by anybody, for any amount, some of them twice, and hammers repeat."""
    r = node(MOD + """let seed = 7; const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; }, bad = []; let slipped = 0, sales = 0;
      for (let run = 0; run < 400; run++) {
        const P = new Map(Array.from({ length: 12 }, (_, i) => ['p' + i, { base: 20 + 20 * rnd(3), p: { overseas: rnd(2) === 1 } }])), who = ['h', 'a', 'b', 'c', 'd'], fold = l => l.reduce((a, [by, b]) => A.reduce(a, by, b, P), A.open('i', 'h', { purse: 5000, size: 8 }));
        const log = who.map(w => [w, { k: 'enter', name: w }]).concat([['h', { k: 'open-sale' }]]), start = log.length;
        for (let n = 1; n <= 12; n++) { log.push(['h', { k: 'lot', player: 'p' + (n - 1) }]); for (let i = rnd(9); i > 0; i--) { const s = fold(log), w = who[rnd(5)], amount = (s.lot.bid?.amount ?? 60) + 100 * (1 + rnd(4)); if (!A.cannot(s, w, amount, P)) log.push([w, { k: 'bid', lot: n, amount }]); }
          const L = fold(log).lot; log.push(['h', { k: 'gone', lot: n, to: L.bid?.by ?? '', amount: L.bid?.amount ?? 0, bids: L.bids.length }]); }
        const sum = l => { const s = fold(l); return JSON.stringify([s.sold.map(x => [x.player, x.to, x.price, x.bids]), s.unsold, who.map(w => A.purseOf(s, w))]); }, was = sum(log), more = [...log]; sales += fold(log).sold.length;
        for (let i = 0; i < 40; i++) { const at = start + rnd(more.length - start + 1), again = rnd(3) === 0; const old = more[start + rnd(more.length - start)]; more.splice(at, 0, again && old[1].k !== 'lot' && old[1].k !== 'gone' ? old : [who[rnd(5)], { k: 'bid', lot: 1 + rnd(12), amount: 20 + 10 * rnd(480) }]); slipped++; }
        for (let n = 12; n > 0; n--) { const g = more.findLastIndex(([, b]) => b.k === 'gone' && b.lot === n); more.splice(g + 1, 0, ['h', { k: 'gone', lot: n, to: who[rnd(5)], amount: 500 }], more[g]); }
        if (sum(more) !== was) bad.push(run);
      } console.log(JSON.stringify([bad, slipped, sales > 2000]));""")
    assert r == [[], 16000, True], r


def test_signed_club_entries_give_one_result_in_whatever_order_and_however_often_they_arrive():
    r = node(MOD + CLUB + """const P = new Map(Array.from({ length: 6 }, (_, i) => ['p' + i, { base: 20, p: { overseas: false } }])), team = await Promise.all(Array.from({ length: 5 }, who)), book = new N.Notebook('ABCDEF'), away = new N.Notebook('ABCDEF'), sale = b => Object.values(K.fold(b.all, P).auctions)[0];
      for (let i = 0; i < 5; i++) await book.make(team[i], { k: 'me', name: 'p' + i, team: 'mi' }); await book.make(team[0], { k: 'auction', cfg: { purse: 5000, size: 8 } }); const auction = sale(book).id; for (const m of team) await book.make(m, { auction, k: 'enter', name: 'XI' }); await book.make(team[0], { auction, k: 'open-sale' }); const hammer = [];
      for (let n = 1; n <= 6; n++) { await book.make(team[0], { auction, k: 'lot', player: 'p' + (n - 1) }); if (n === 3) away.take(book.all); for (let i = 1; i < 4; i++) await book.make(team[i], { auction, k: 'bid', lot: n, amount: 100 * i }); const L = sale(book).lot; await book.make(team[0], { auction, k: 'gone', lot: n, to: L.bid.by, amount: L.bid.amount }); hammer.push([team.findIndex(m => m.id === L.bid.by), L.bid.amount].join()); }
      for (const amount of [400, 900]) { await away.make(team[4], { auction, k: 'bid', lot: 3, amount }); await book.accept(away.all.find(e => e.b.k === 'bid' && e.b.amount === amount)); }          // offered while cut off, and older than the hammer by its own clock
      const all = book.all, out = []; for (let run = 0; run < 12; run++) { const b = new N.Notebook('ABCDEF'); for (let pass = 0; pass < 60 && b.all.length < all.length; pass++) for (const e of [...all, ...all].sort(() => Math.random() - .5)) await b.accept(e); out.push(JSON.stringify([b.all.length === all.length, sale(b).sold.map(s => [team.findIndex(m => m.id === s.to), s.price].join()).join(' ') === hammer.join(' ')])); }
      console.log(JSON.stringify([[...new Set(out)], hammer.length, all.filter(e => e.b.k === 'bid').length]));""")
    assert r == [["[true,true]"], 6, 20], r


def test_every_host_change_keeps_the_whole_history_and_every_finished_sale():
    """The party moves nine times: taken over, by closing the tab, and by a refresh, each time with bids on their way. What was on the list stays, word for word."""
    r = node(MOD + NET + """const me = await who(), locks = browserLocks(), logs = [], out = { kept: true, sales: true, refused: 0 }; let H = [open(me, true, { locks })]; await H[0].x.send({ k: 'room', name: 'Hall', purse: 12000 }); await H[0].x.send({ k: 'me', name: 'Host' }); H.push(open(me, true, { locks })); await until(() => H[1].st === 'other');
      const G = await Promise.all(Array.from({ length: 5 }, async (_, i) => open(await who(), false))); await Promise.all(G.map((g, i) => g.x.send({ k: 'me', name: 'G' + i }))); const text = () => saved().log.map(e => JSON.stringify(e)), live = () => H.find(o => o.st === 'live'), finished = [];
      for (let n = 1; n <= 9; n++) { await until(live); let L = live(); await L.x.send({ k: 'lot', player: { name: 'P' + n }, base: 100 }); for (let i = 1; i <= 4; i++) await L.x.send({ k: 'bid', team: ['mi', 'csk'][i % 2], amount: 100 * i }); await L.x.send({ k: 'sold', team: 'mi', amount: 400 }); finished.push(['P' + n, 'mi', 400].join());
        for (const b of [{ k: 'bid', team: 'csk', amount: 500 }, { k: 'bid', team: 'mi', amount: 400 }, { k: 'sold', team: 'csk', amount: 900 }]) if (await L.x.send(b)) out.refused++;                            // after the hammer
        await L.x.send({ k: 'lot', player: { name: 'Q' + n }, base: 100 }); const before = text(), going = [1, 2, 3].map(i => L.x.send({ k: 'bid', team: ['mi', 'csk'][i % 2], amount: 100 * i })), other = H.find(o => o !== L);
        if (n % 3 === 0) await other.x.takeOver(); else { L.x.close(); await until(() => other.st === 'live', 3000); H = [other, open(me, true, { locks })]; } await Promise.race([Promise.all(going), nap(1500)]); await until(live); const now = text(); out.kept &&= before.every((e, i) => now[i] === e); logs.push(now.length); await live().x.send({ k: 'unsold' });
        out.sales &&= finished.every(f => live().s.lots.some(l => [l.player.name, l.team, l.price].join() === f)); }
      out.level = await until(() => live() && same([...H, ...G])); const log = saved().log; out.whole = log.every((e, i) => e.seq === i + 1); out.sold = H[0].s.lots.filter(l => l.team).length; out.grew = logs.every((n, i) => !i || n > logs[i - 1]); console.log(JSON.stringify(out)); process.exit(0);""", 60)
    assert r == {"kept": True, "sales": True, "refused": 27, "level": True, "whole": True, "sold": 9, "grew": True}, r


def test_a_side_that_entered_while_offline_cannot_push_out_one_that_has_bought_players():
    r = node(MOD + """const P = new Map(['x', 'y'].map(id => [id, { base: 20, p: { overseas: false } }])), cpu = i => ['h', { k: 'enter', as: 'cpu' + i, name: 'C' + i }], run = l => l.reduce((a, [by, b]) => A.reduce(a, by, b, P), A.open('i', 'h', { purse: 5000, size: 8 }));
      const first = [['h', { k: 'enter', name: 'H' }], ['a', { k: 'enter', name: 'A' }]], rest = Array.from({ length: 8 }, (_, i) => cpu(i + 1)), go = A.start(run([...first, ...rest])), sale = [['h', { k: 'lot', player: 'x' }], ['h', { k: 'bid', as: 'cpu8', lot: 1, amount: 20 }], ['h', { k: 'gone', lot: 1, to: 'cpu8', amount: 20, bids: 1 }]];
      const was = run([...first, ...rest, ['h', go], ...sale]), now = run([...first, ['late', { k: 'enter', name: 'Late' }], ...rest, ['h', go], ...sale]), old = run([...first, ['h', { k: 'open-sale' }]]);
      console.log(JSON.stringify([was.sold, JSON.stringify(now.sold) === JSON.stringify(was.sold), Object.keys(now.sides).join() === Object.keys(was.sides).join(), old.phase, Object.keys(old.sides).length, run([...first, ['h', { ...go, sides: ['nobody', 'h', 4] }]]).phase]));""")
    assert r == [[{"player": "x", "to": "cpu8", "price": 20, "bids": 1}], True, True, "live", 2, "open"], r


def test_the_hammer_waits_for_a_bid_that_came_in_first_and_never_sells_what_a_side_cannot_pay():
    r = node(MOD + CLUB + NET + """const P = new Map(['x', 'y'].map(id => [id, { base: 20, p: { overseas: false } }])), [a, b, c] = [await who(), await who(), await who()], sale = l => Object.values(K.fold(l, P).auctions)[0], inbox = []; let hold = false;
      const enter = (m, more) => { const o = { l: [] }; o.x = N.openClub('ABCDEF', { change: l => { o.l = l; }, online() {}, state() {} }, { relays: ['a'], relay, me: Promise.resolve(m), beat: 200, keep: false, locks: null, ...more }); return o; }, late = (u, t, on) => relay(u, t, { up: on.up, hear: d => { if (hold) inbox.push(() => on.hear(d)); else on.hear(d); } });
      const A1 = enter(a, { fresh: true, relay: late }); await A1.x.send({ k: 'me', name: 'a', team: 'mi' }); const rest = [enter(b), enter(c)]; for (const o of rest) while (!await o.x.send({ k: 'me', name: 'x', team: 'mi' })); await A1.x.send({ k: 'auction', cfg: { purse: 5000, size: 8 } }); const all = [A1, ...rest]; await until(() => all.every(o => sale(o.l))); const id = sale(A1.l).id, say = (o, x) => o.x.send({ auction: id, ...x });
      for (const o of all) await say(o, { k: 'enter', name: 'S' }); await until(() => all.every(o => Object.keys(sale(o.l).sides).length === 3)); await A1.x.send(l => A.start(sale(l))); await say(A1, { k: 'lot', player: 'x' }); await until(() => all.every(o => sale(o.l).lot)); await say(rest[0], { k: 'bid', lot: 1, amount: 100 }); await until(() => all.every(o => sale(o.l).lot.bid));
      hold = true; await say(rest[1], { k: 'bid', lot: 1, amount: 200 }); await nap(60); const shown = sale(A1.l).lot; hold = false; inbox.forEach(f => f()); await A1.x.send(l => A.hammer(sale(l), shown)); const open1 = !sale(A1.l).lot.gone; await A1.x.send(l => A.hammer(sale(l), sale(A1.l).lot)); await until(() => all.every(o => sale(o.l).sold.length === 1));
      const s = [['h', { k: 'enter', name: 'H' }], ['a', { k: 'enter', name: 'A' }], ['h', { k: 'open-sale' }], ['h', { k: 'lot', player: 'x' }], ['a', { k: 'bid', lot: 1, amount: 4990 }], ['h', { k: 'gone', lot: 1, to: 'a', amount: 4990 }]].reduce((z, [by, e]) => A.reduce(z, by, e, P), A.open('i', 'h', { purse: 5000, size: 8 }));
      console.log(JSON.stringify([open1, all.map(o => sale(o.l).sold[0].price), s.sold.length])); process.exit(0);""")
    assert r == [True, [200] * 3, 0], r
