"""The lane in a real browser, on the built site: what is loaded, one ball from tap to score, pause, refresh and the old links. Needs Chrome and a built dist."""
from test_keyboard import drive

SETUP = r"""
  await cmd('Page.addScriptToEvaluateOnNewDocument', { source: `window.sockets = 0; { const W = WebSocket; window.WebSocket = class extends W { constructor(...a) { super(...a); window.sockets++; } }; }` });
  const tap = async t => { await until(`[...document.querySelectorAll('button, summary, a')].some(e => ${t}.test(e.innerText) && e.offsetParent && !e.disabled)`, 'a button that says ' + t); await js(`[...document.querySelectorAll('button, summary, a')].find(e => ${t}.test(e.innerText) && e.offsetParent && !e.disabled).click()`); };
  const kept = () => js(`return JSON.parse(localStorage['gully-days'] ?? 'null')`), scored = async () => (await kept()).log.filter(m => m.k === 'done').length, lane = site + '/game.html?ground=gully';
  const choose = async (label, value) => js(`const s = [...document.querySelectorAll('select')].find(x => x.closest('label').innerText.startsWith('${label}')); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${value}'); s.dispatchEvent(new Event('change', { bubbles: true }))`);
  const known = `localStorage['gully-days-prefs'] = JSON.stringify({ known: ['aim', 'swing', 'run', 'pitch', 'release'], quality: 'low' })`;
  const toBall = async () => { for (let i = 0; i < 40 && !await js(`return !!document.querySelector('.gd-play .act')`); i++) { await js(`[...document.querySelectorAll('.gd-sheet .main, .bowlers button:not([disabled])')].find(e => e.offsetParent)?.click()`); await nap(400); } await until(`document.querySelector('.gd-play .act')`); };
"""


def test_the_lane_is_fetched_only_when_chosen_and_nothing_connects(tmp_path):
    r = drive(tmp_path, SETUP + r"""
      const files = () => js(`return performance.getEntriesByType('resource').map(e => e.name)`), lanes = l => l.filter(f => /GullyApp/.test(f)).length;
      await cmd('Page.navigate', { url: site + '/game.html' }); await until(`document.querySelector('#solo') && !document.querySelector('#solo').disabled`); out.stadium = lanes(await files());
      await tap(`/^Gully Days/`); await until(`document.querySelector('#gully-play')`); await until(`!document.querySelector('.gd.wait')`); const l = await files(); out.lane = lanes(l) > 0; out.outside = l.filter(f => !f.startsWith(site) && !/^(data|blob):/.test(f));
      out.paused = await js(`return [...document.querySelectorAll('.later button')].map(b => b.innerText + ':' + b.disabled)`); await js(known); await cmd('Page.navigate', { url: lane }); await until(`document.querySelector('#gully-play')`); await js(`document.querySelector('#gully-play').click()`); await toBall(); out.sockets = await js(`return window.sockets`);
      await cmd('Page.navigate', { url: site + '/game.html?mode=gully' }); await until(`document.querySelector('#solo')`); out.classic = await js(`return /gully/i.test(document.querySelector('.sheet').innerText)`);
      await cmd('Page.navigate', { url: site + '/index.html' }); await until(`document.querySelector('main')`); await cmd('Page.navigate', { url: site + '/game.html?ground=gully#room=ABCDEF' }); await nap(1500); out.room = [lanes(await files()), await js(`return !document.querySelector('.gd')`), await js(`return window.sockets`)];""")
    assert r == {"stadium": 0, "lane": True, "outside": [], "paused": ["Create a match:true", "Join friends:true"], "sockets": 0, "classic": True, "room": [0, True, 0]}


def test_a_ball_from_tap_to_score_then_pause_with_other_pictures_then_a_refresh(tmp_path):
    r = drive(tmp_path, SETUP + r"""
      await cmd('Page.navigate', { url: lane }); await until(`document.querySelector('#gully-play')`); await js(known); await cmd('Page.navigate', { url: lane }); await until(`document.querySelector('#gully-play') && !document.querySelector('.gd.wait')`); await js(`document.querySelector('#gully-play').click()`);
      await until(`document.activeElement?.id === 'card'`, 'the toss card has the focus'); await toBall(); await js(`[...document.querySelectorAll('.lesson button')].forEach(b => b.click())`); await nap(300);
      out.focus = await js(`return document.activeElement.dataset.act`); const before = await scored(); await space(); await until(`document.querySelector('[data-act=ground], [data-act=release]')`); if (await js(`return !!document.querySelector('[data-act=release]')`)) { await nap(900); await space(); }
      await until(`document.querySelector('[data-act=next]') || document.querySelector('[data-act=go]')`, 'the ball ends'); out.one = await scored() - before; await until(`document.querySelector('[data-act=go]') || document.querySelector('.bowlers')`, 'the next ball'); await toBall(); out.again = await js(`return document.activeElement.dataset.act`);
      // stopped in the middle of a ball: other pictures must not start the clock again
      const had = await scored(); await nap(500); await space(); await nap(700); await key('p', 'KeyP', 80, 'p'); await until(`document.querySelector('dialog[open]')`); await choose('Picture', 'high'); await nap(6000); out.stopped = [await scored() - had, await js(`return !!document.querySelector('dialog[open]')`)];
      await tap(`/^Carry on/`); await until(`!document.querySelector('.gd-count') && !document.querySelector('dialog')`); if (await js(`return !!document.querySelector('[data-act=release]')`)) await space(); for (let i = 0; i < 300 && await scored() === had; i++) await nap(100); out.resumed = await scored() - had; const total = await scored();
      await cmd('Page.reload'); await until(`/A match is waiting/.test(document.body.innerText)`); out.kept = await scored() === total; await tap(`/^Carry on/`); await toBall(); out.back = await scored() === total; out.stadium = await js(`return sessionStorage.match === undefined && localStorage.match === undefined`);""")
    assert r == {"focus": "go", "one": 1, "again": "go", "stopped": [0, True], "resumed": 1, "kept": True, "back": True, "stadium": True}


def test_a_browser_with_no_room_says_so_on_the_screen(tmp_path):
    r = drive(tmp_path, SETUP + r"""
      await cmd('Page.navigate', { url: lane }); await until(`document.querySelector('#gully-play')`); await js(known); await cmd('Page.navigate', { url: lane }); await until(`document.querySelector('#gully-play') && !document.querySelector('.gd.wait')`);
      await js(`const put = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'gully-days') throw new DOMException('full', 'QuotaExceededError'); return put.call(this, k, v); }; document.querySelector('#gully-play').click()`); await until(`document.querySelector('.gd-note')`); out.note = await js(`return document.querySelector('.gd-note').innerText`);""")
    assert "would not save the match" in r["note"]


def test_friends_pass_one_phone_and_the_locked_ball_stays_off_the_screen(tmp_path):
    r = drive(tmp_path, SETUP + r"""
      await cmd('Page.navigate', { url: lane }); await until(`document.querySelector('#gully-play')`); await js(known); await cmd('Page.navigate', { url: lane }); await until(`document.querySelector('#gully-friends') && !document.querySelector('.gd.wait')`); await tap(`/^Play on one phone/`); await choose('Friends playing', 2); await tap(`/^To the toss/`);
      out.first = await js(`return document.querySelector('.passing h1').innerText`); for (let i = 0; i < 40 && !await js(`return !!document.querySelector('.gd-play .act')`); i++) { await js(`[...document.querySelectorAll('.gd-sheet .main')].find(e => e.offsetParent)?.click()`); await nap(300); }
      await js(`[...document.querySelectorAll('.lesson button')].find(b => /Skip/.test(b.innerText))?.click()`); await nap(300); out.lock = await js(`return document.querySelector('.act').innerText.split('\\n')[0]`); await js(`[...document.querySelectorAll('.chips button')].at(-1).click()`); const secret = await js(`return document.querySelector('.chips [aria-pressed=true]').innerText`);
      await js(`document.querySelector('.act').click()`); await until(`document.querySelector('[data-act=release]')`); await nap(1000); await js(`document.querySelector('[data-act=release]').click()`); await until(`document.querySelector('.passing')`); out.hidden = await js(`return !document.body.innerText.includes('${secret}') && !document.querySelector('.chips') && !document.querySelector('.meter')`); out.stored = !/"ball":"(?!.*-)/.test(JSON.stringify((await kept()).log.at(-1)));
      await js(`document.querySelector('.passing .main').click()`); await until(`document.querySelector('.act')`); out.bat = await js(`return document.querySelector('.act').innerText.split('\\n')[0]`); out.still = await js(`return !document.body.innerText.includes('${secret}')`);""")
    assert r["first"] in ("Player 1", "Teja") and r["lock"] == "Lock a ball" and r["bat"] == "Ready"
    assert r["hidden"] and r["stored"] and r["still"]
