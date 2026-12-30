"""A shared post in a real browser: no outside site hears of a visitor before they press Play. Nothing here reaches the internet."""
import json
import subprocess
from pathlib import Path

from test_keyboard import drive

ROOT = Path(__file__).resolve().parent.parent
BUNDLE = """
import { build } from 'esbuild';
const o = await build({ stdin: { contents: `import { createElement as h } from 'react'; import { createRoot } from 'react-dom/client'; import { Media } from './src/adda/Post.jsx';
  const box = document.createElement('div'); document.body.replaceChildren(box); createRoot(box).render(h('div', null, window.posts.map(m => h('section', { key: m.kind, id: m.kind }, h(Media, { m })))));`, resolveDir: process.cwd() },
  bundle: true, write: false, format: 'iife', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' }, loader: { '.css': 'empty', '.woff2': 'empty' } });
process.stdout.write(JSON.stringify(o.outputFiles[0].text));
"""
KINDS = {"reel": "abcdefghij1", "insta": "abcdefghij2", "x": "12345678901", "short": "abcdefghij3", "video": "abcdefghij4", "giphy": "abcdefghij5", "tenor": "12345678902"}


def test_a_post_contacts_nobody_until_play_and_a_passing_refusal_is_not_called_deleted(tmp_path):
    code = json.loads(subprocess.run(["node", "--input-type=module", "-"], input=BUNDLE, capture_output=True, text=True, encoding="utf-8", check=True, cwd=ROOT).stdout)
    r = drive(tmp_path, f"const code = {json.dumps(code)}, kinds = {json.dumps(KINDS)};" + r"""
      const asked = [], answers = {}; const was = ws.onmessage;
      ws.onmessage = e => { const m = JSON.parse(e.data); if (m.method !== 'Fetch.requestPaused') return was(e); const u = new URL(m.params.request.url); if (u.origin === site) { cmd('Fetch.continueRequest', { requestId: m.params.requestId }); return; }
        asked.push(u.host); const [status, body] = answers[u.host] ?? [200, '<p>player</p>'];
        cmd('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: status, responseHeaders: [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Content-Type', value: body[0] === '{' ? 'application/json' : 'text/html' }], body: Buffer.from(body).toString('base64') }); };
      await cmd('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
      const show = async () => { await cmd('Page.navigate', { url: site + '/privacy.html' }); await until(`document.querySelector('h1')?.innerText === 'Privacy'`); await js(`window.posts = ${JSON.stringify(Object.entries(kinds).map(([kind, id]) => ({ kind, id })))}`); await cmd('Runtime.evaluate', { expression: code }); await until(`document.querySelectorAll('.facade').length === 7`); };
      const play = async kind => { await js(`document.querySelector('#${kind} button').click()`); await nap(400); return js(`return document.querySelector('#${kind}').innerText`); };
      await show(); await js(`scrollTo(0, document.body.scrollHeight)`); await nap(800); out.before = [...asked]; out.pictures = await js(`return document.querySelectorAll('img, iframe').length`);
      answers['www.youtube.com'] = [200, JSON.stringify({ title: 'A fine catch', author_name: 'Asha' })]; const seen = await play('video'); out.named = [seen.includes('A fine catch'), seen.includes('By Asha')]; out.after = [...new Set(asked)].sort();
      out.said = {}; for (const status of [401, 403, 404]) { answers['publish.x.com'] = [status, '{}']; await show(); out.said[status] = (await play('x')).includes('post is private'); }""")
    assert r == {"before": [], "pictures": 0, "named": [True, True], "after": ["www.youtube-nocookie.com", "www.youtube.com"], "said": {"401": False, "403": False, "404": True}}
