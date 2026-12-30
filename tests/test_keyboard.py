"""Bowling with a keyboard, a mouse and a finger in a real browser: where the focus goes, and what a right click does.
Needs Chrome and a built dist. GitHub has both; Netlify's build machine has no Chrome, so it is skipped there."""
import json
import os
import random
import shutil
import socket
import subprocess
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

DIST = Path(__file__).resolve().parent.parent / "dist"
CHROME = next((c for c in map(shutil.which, ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) if c), None) or next(
    (p for p in [r"C:\Program Files\Google\Chrome\Application\chrome.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"] if Path(p).exists()), None)

DRIVE = r"""
import { spawn } from 'node:child_process';
const [chrome, dir, site, debug] = process.argv.slice(2), nap = ms => new Promise(r => setTimeout(r, ms));
const child = spawn(chrome, ['--headless=new', `--remote-debugging-port=${debug}`, `--user-data-dir=${dir}`, '--no-first-run', '--disable-extensions', '--mute-audio', '--no-sandbox', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
process.on('exit', () => child.kill());
const port = await new Promise((ok, no) => { let text = ''; child.stderr.on('data', d => { text += d; const m = /127\.0\.0\.1:(\d+)/.exec(text); if (m) ok(m[1]); }); child.on('exit', () => no(new Error('Chrome closed: ' + text.slice(-500)))); });
const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(), ws = new WebSocket(tab.webSocketDebuggerUrl), waits = new Map(), errors = []; let n = 0;
await new Promise(r => { ws.onopen = r; });
ws.onmessage = e => { const m = JSON.parse(e.data); waits.get(m.id)?.(m); waits.delete(m.id); if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); };
const cmd = (method, params = {}) => new Promise(r => { waits.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const js = async code => { const { result: r } = await cmd('Runtime.evaluate', { expression: `(() => { ${code} })()`, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description + ' in ' + code); return r.result.value; };
const until = async (code, what = code) => { for (let i = 0; i < 1200; i++) { if (await js(`return !!(${code})`).catch(() => false)) return; await nap(100); } throw new Error('never happened: ' + what + ' | ' + await js(`return document.body.innerText.slice(0, 400)`)); };
const key = async (key, code, windowsVirtualKeyCode, text) => { for (const type of ['keyDown', 'keyUp']) await cmd('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode, ...(type === 'keyDown' && text && { text }) }); };
const space = () => key(' ', 'Space', 32, ' '), enter = () => key('Enter', 'Enter', 13, '\r'), tabKey = () => key('Tab', 'Tab', 9);
const press = async (q, button) => { const [x, y] = await js(`const r = document.querySelector('${q}').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]`); for (const type of ['mousePressed', 'mouseReleased']) await cmd('Input.dispatchMouseEvent', { type, x, y, button, clickCount: 1 }); };
const BALLS = `JSON.parse(sessionStorage.match).log.filter(m => m.k === 'ball').length`, balls = () => js(`return ${BALLS}`), focus = () => js(`const a = document.activeElement; return [a.id || a.tagName, a.matches(':focus-visible') && getComputedStyle(a).outlineStyle !== 'none']`);
const READY = `document.querySelector('#bowl')?.innerText === 'Bowl'`, RUN = `document.querySelector('#bowl')?.innerText === 'Release'`;
const nets = async () => { await cmd('Page.navigate', { url: site + '/game.html' }); await until(`document.querySelector('#solo') && !document.querySelector('#solo').disabled`); const pick = t => js(`[...document.querySelectorAll('.sheet button')].find(e => ${t}).click()`); await pick(`e.innerText.startsWith('Practice nets')`); await until(`[...document.querySelectorAll('.sheet button')].some(e => e.innerText.trim() === 'Bowling')`); await pick(`e.innerText.trim() === 'Bowling'`); await js(`document.querySelector('#solo').click()`);
  // the first team, then the first bowler. Each choice takes effect a moment later
  for (let i = 0; i < 25 && !await js(`return !!document.querySelector('#lesson')`); i++) { await js(`[...document.querySelectorAll('.sheet button')].find(e => e.offsetParent && !e.disabled && !/exit/i.test(e.innerText))?.click()`); await nap(1500); }
  await until(`document.querySelector('#lesson')`, 'the lesson'); };
await cmd('Page.enable'); await cmd('Runtime.enable');
const out = {};
"""


def free() -> int:
    """A free port that browsers and Node agree to open. They refuse a list of old service ports, all below 10081, and the system may hand those out."""
    while True:
        with socket.socket() as s:
            try:
                s.bind(("127.0.0.1", random.randrange(20000, 60000)))
            except OSError:
                continue
            return s.getsockname()[1]


def drive(tmp_path, body: str):
    if not (CHROME and (DIST / "game.html").exists()):
        assert not os.environ.get("GITHUB_ACTIONS"), "GitHub's machine should have Chrome and a built site"
        pytest.skip("needs Chrome and a built dist")

    class Quiet(SimpleHTTPRequestHandler):
        def log_message(self, *_):
            pass
    server = ThreadingHTTPServer(("127.0.0.1", free()), partial(Quiet, directory=str(DIST)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    script = tmp_path / "drive.mjs"
    script.write_text(DRIVE + body + "\nout.errors = errors; console.log(JSON.stringify(out)); cmd('Browser.close'); await nap(300); process.exit(0);", encoding="utf-8")
    try:
        r = subprocess.run(["node", str(script), CHROME, str(tmp_path / "chrome"), f"http://127.0.0.1:{server.server_port}", str(free())], capture_output=True, text=True, encoding="utf-8", timeout=400)
    finally:
        server.shutdown()
    assert r.returncode == 0, r.stderr[-1500:]
    out = json.loads(r.stdout.strip().splitlines()[-1])
    assert out.pop("errors") == []
    return out


def test_focus_goes_to_bowl_after_the_lesson_and_after_every_ball_and_stays_where_the_player_puts_it(tmp_path):
    r = drive(tmp_path, r"""
      await nets(); for (let i = 0; i < 25 && !await js(`return document.activeElement.matches('#lesson button')`); i++) await tabKey(); await enter(); await until(`document.activeElement.id === 'bowl'`, 'focus on Bowl after the lesson'); out.lesson = await focus();
      const bowl = async press => { await until(READY); const had = await balls(); await press(); await until(RUN); await nap(700); await press(); await press(); await until(`${BALLS} === ${had + 1} && ${READY}`, 'one ball'); };
      out.after = []; for (const k of [enter, space]) { await bowl(k); await until(`document.activeElement !== document.body`, 'focus after a ball'); out.after.push(await focus()); }
      await js(`document.querySelector('#exits a').focus()`); await bowl(space); await nap(300); out.home = await js(`return document.activeElement.matches('#exits a')`);
      // after a refresh, Space in the moment the lesson appears, before the page is even drawn
      await cmd('Page.addScriptToEvaluateOnNewDocument', { source: `new MutationObserver((_, o) => { if (document.querySelector('#lesson')) { o.disconnect(); dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })); } }).observe(document, { childList: true, subtree: true })` });
      await js(`const p = JSON.parse(localStorage.player); delete p.bowled; localStorage.player = JSON.stringify(p); window.old = true`); await cmd('Page.reload'); await until(`!window.old && document.activeElement?.id === 'bowl'`, 'focus on Bowl after a refresh'); out.refreshed = (await focus())[0]; out.balls = await balls();""")
    assert r == {"lesson": ["bowl", True], "after": [["bowl", True], ["bowl", True]], "home": True, "refreshed": "bowl", "balls": 3}


def test_a_right_or_middle_click_never_bowls_or_releases_the_ball(tmp_path):
    r = drive(tmp_path, r"""
      // the test holds the game's clock, so a slow machine cannot use up the run-up between two clicks
      await cmd('Page.addScriptToEvaluateOnNewDocument', { source: `{ const real = performance.now.bind(performance); let held = null, behind = 0; performance.now = () => held ?? real() - behind; Object.defineProperty(Event.prototype, 'timeStamp', { get: () => performance.now() });
        window.hold = () => { held = performance.now(); }; window.later = ms => { held += ms; }; window.go = () => { behind = real() - held; held = null; }; }` });
      await nets(); await js(`document.querySelector('#lesson button').click()`); await until(READY); await press('#bowl', 'right'); await press('#bowl', 'middle'); await nap(300); out.started = await js(`return ${RUN}`); out.held = {};
      for (const [q, button] of [['#bowl', 'right'], ['#bowl', 'middle'], ['#pitch', 'right'], ['#ground', 'right']]) {
        await until(READY); const had = await balls(); await js(`hold()`); await press('#bowl', 'left'); await until(RUN); await js(`later(700)`); await press(q, button); await nap(300); const running = await js(`return ${RUN}`);
        if (running) { await press('#bowl', 'left'); await until(`!(${RUN})`, 'a left click at the same moment releases'); } await js(`go()`); await until(`${BALLS} === ${had + 1} && ${READY}`, 'one ball'); out.held[q + ' ' + button] = running; }""")
    assert r == {"started": False, "held": {k: True for k in ["#bowl right", "#bowl middle", "#pitch right", "#ground right"]}}


def test_the_keyboard_hint_is_on_tablets_and_computers_but_not_on_phones(tmp_path):
    r = drive(tmp_path, r"""
      await nets(); const at = async (width, height, touch) => { await cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: touch }); await cmd('Emulation.setTouchEmulationEnabled', { enabled: touch }); await cmd('Emulation.setEmulatedMedia', { features: [{ name: 'hover', value: touch ? 'none' : 'hover' }] }); await nap(300);
        return js(`const k = document.querySelector('#lesson .keys').getBoundingClientRect(), l = document.querySelector('#lesson').getBoundingClientRect(); return [k.height > 0, l.top >= 0 && l.bottom <= innerHeight && l.left >= 0 && l.right <= innerWidth]`); };
      for (const [w, h, t] of [[1280, 800, false], [768, 1024, true], [1024, 768, true], [390, 844, true], [844, 390, true], [320, 568, true], [568, 320, true]]) out[`${w}x${h}`] = await at(w, h, t);""")
    assert r == {"1280x800": [True, True], "768x1024": [True, True], "1024x768": [True, True], "390x844": [False, True], "844x390": [False, True], "320x568": [False, True], "568x320": [False, True]}
