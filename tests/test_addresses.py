"""Match links and the analyst's first moments, in a real browser."""
from test_keyboard import drive


def test_an_old_link_still_opens_and_its_code_leaves_the_part_servers_see(tmp_path):
    r = drive(tmp_path, r"""
      const at = async a => { await cmd('Page.navigate', { url: 'about:blank' }); await cmd('Page.navigate', { url: site + '/game.html' + a }); await until(`document.querySelector('h1')`); return js(`return [location.search, location.hash, document.querySelector('h1').innerText]`); };
      out.old = []; for (const k of ['room', 'host', 'watch']) out.old.push(await at(`?${k}=QWERTY&mode=quick&club=ABCDEF`)); out.fresh = await at('#room=QWERTY'); out.plain = await at('?mode=super');
      await at('#room=QWERTY'); await js(`window.old = true; location.hash = 'room=ABCDEF'`); await until(`!window.old && document.querySelector('h1')`, 'a second link in the same tab opens'); await js(`window.old = true`); await nap(600); out.once = await js(`return window.old === true`);""")
    assert r["old"] == [["", f"#{k}=QWERTY&mode=quick&club=ABCDEF", "Strategic timeout!"] for k in ("room", "host", "watch")]
    assert r["fresh"] == ["", "#room=QWERTY", "Strategic timeout!"] and r["plain"][:2] == ["?mode=super", ""] and r["once"]


def test_skipping_the_menu_keeps_the_address_and_what_it_opened(tmp_path):
    r = drive(tmp_path, r"""
      const skip = async a => { await cmd('Page.navigate', { url: 'about:blank' }); await cmd('Page.navigate', { url: site + '/' + a }); await until(`document.querySelector('.chrome .skip') && document.querySelector('main h1')`);
        await js(`window.was = [location.hash, document.querySelector('main h1').innerText]; document.querySelector('.chrome .skip').click()`); await nap(300); return js(`return [location.hash === was[0], document.querySelector('main h1').innerText === was[1], document.activeElement.id]`); };
      out.create = await skip('community.html#create'); out.invited = await skip('community.html#invite=' + 'ab'.repeat(16)); out.party = await skip('auction-adda.html#QWERTY');""")
    assert r == {k: [True, True, "main"] for k in ("create", "invited", "party")}


def test_the_heading_comes_before_the_data_and_the_names_wait_for_the_ground(tmp_path):
    r = drive(tmp_path, r"""
      // the data and the graphics programs arrive only when the test says so
      await cmd('Page.addScriptToEvaluateOnNewDocument', { source: `{ const real = fetch; let go; const gate = new Promise(r => { go = r; }); window.data = () => go(); window.fetch = (u, o) => String(u).includes('data.json') ? gate.then(() => real(u, o)) : String(u).startsWith('https') ? Promise.reject(new Error('no outside calls')) : real(u, o);
        const C = WebGL2RenderingContext.prototype, get = C.getProgramParameter; window.built = false; C.getProgramParameter = function (p, k) { return k === 0x91B1 && !window.built ? false : get.call(this, p, k); }; }` });
      await cmd('Page.navigate', { url: site + '/?team=mi' }); await until(`document.querySelector('h1')`); out.early = await js(`return [document.querySelector('h1').innerText, !!document.querySelector('#swap')]`);
      const seen = () => js(`return [...document.querySelectorAll('.tag')].filter(t => t.getClientRects().length && getComputedStyle(t).visibility === 'visible').length`);
      await js(`data()`); await until(`document.querySelectorAll('.tag').length === 12`); await nap(500); out.parallel = await js(`return !!document.createElement('canvas').getContext('webgl2').getExtension('KHR_parallel_shader_compile')`); out.waiting = await seen();
      await js(`window.built = true`); await until(`[...document.querySelectorAll('.tag')].some(t => t.getClientRects().length)`); await nap(1500); out.shown = await seen() > 6;""")
    assert r["early"] == ["The eleven the numbers would pick", False] and r["shown"]
    assert r["waiting"] == 0 or not r["parallel"]


def test_when_the_data_does_not_arrive_the_page_offers_a_way_on(tmp_path):
    r = drive(tmp_path, r"""
      await cmd('Page.addScriptToEvaluateOnNewDocument', { source: `{ const real = fetch; window.fetch = (u, o) => String(u).includes('data.json') && !sessionStorage.back || String(u).startsWith('https') ? Promise.reject(new Error('away')) : real(u, o); }` });
      await cmd('Page.navigate', { url: site + '/?team=mi' }); await until(`document.querySelector('#failed button')`);
      out.links = await js(`return document.querySelectorAll('nav a[href]').length > 3`); await js(`window.old = true; document.querySelector('#failed button').click()`); await until(`!window.old && document.querySelector('#failed button')`); out.again = true;
      await js(`sessionStorage.back = 1; document.querySelector('#failed button').click()`); await until(`document.querySelectorAll('.tag').length === 12`); out.back = await js(`return !document.querySelector('#failed') && !!document.querySelector('#records')`);""")
    assert r == {"links": True, "again": True, "back": True}
