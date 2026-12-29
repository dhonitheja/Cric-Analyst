"""The pictures and links people send: drawn in a real browser, in both styles and shapes, with short and very long names."""
import json
import re
import subprocess
from pathlib import Path

from test_keyboard import drive

RECORD = (Path(__file__).resolve().parent.parent / "src" / "shared" / "record.js").as_uri()
LINKS = r"""
const all = ['6', '6', '6', '1', 'W', 'W'], side = (name, team, runs, wickets, balls, sixes, golden, balls_) => ({ name, team, runs, wickets, balls, sixes, fours: 1, ducks: golden, golden, took: 1, best: { name: 'Venkatesh Iyer Chakravarthy', runs, balls }, balls_ });
const one = (a, b, more) => ({ mode: 'super', at: 1.8e12, winner: 0, text: 'by 1 run', first: 0, overs: 1, wickets: 2, tight: true, tally: [1, 0], sides: [side(a, 'mi', 19, 2, 6, 3, 1, all), side(b, 'csk', 18, 2, 6, 3, 1, all)], ...more });
const L = ['Wolverhampton Mmmm', 'Narasimhamurthy Ww'], far = { tally: [100, 200] };
console.log(JSON.stringify(Object.fromEntries(Object.entries({
  short: one('Ann', 'Computer'), long: one(...L, far), wide: one('W'.repeat(18), 'M'.repeat(18), far), tie: one(...L, { mode: 'gully', overs: 3, wickets: 1, winner: null, text: 'Match tied' }),
  review: one(...L, { mode: 'gully', overs: 5, wickets: 5, text: 'by 28 runs', tight: false, sides: [side(L[0], 'mi', 119, 4, 30, 9, 0, all), side(L[1], 'srh', 91, 4, 30, 0, 0, ['1', 'W', 'W'])] }),
}).map(([k, m]) => [k, R.pack(m)]))));
"""


def test_no_text_in_a_picture_touches_other_text_a_line_or_the_edge(tmp_path):
    links = json.loads(subprocess.run(["node", "--input-type=module", "-"], input=f"import * as R from {json.dumps(RECORD)};{LINKS}", capture_output=True, text=True, encoding="utf-8", check=True).stdout)
    r = drive(tmp_path, f"const links = {json.dumps(links)};" + r"""
      await cmd('Page.addScriptToEvaluateOnNewDocument', { source: `{ window.drawn = []; const C = CanvasRenderingContext2D.prototype, text = C.fillText, rect = C.fillRect, page = c => { const l = drawn; if (l.at(-1)?.c !== c.canvas) l.push({ c: c.canvas, text: [], rules: [] }); return l.at(-1); };
        C.fillText = function (t, x, y) { const m = this.measureText(t); page(this).text.push({ t, l: x - m.actualBoundingBoxLeft, r: x + m.actualBoundingBoxRight, t0: y - m.actualBoundingBoxAscent, b: y + m.actualBoundingBoxDescent }); return text.apply(this, arguments); };
        C.fillRect = function (x, y, w, h) { if (h <= 5 && w > 500) page(this).rules.push(y); return rect.apply(this, arguments); }; }` });
      for (const [name, link] of Object.entries(links)) {
        await js(`window.old = true`); await cmd('Page.navigate', { url: site + '/result.html?' + name + '#r=' + link }); await until(`!window.old && document.querySelector('.share-pic img')`);
        out[name] = { foot: await js(`return document.querySelector('footer p').innerText`), last: await js(`return document.querySelector('.front-cols').innerText.includes('It went to the last ball.')`), file: [], bad: [], said: [] };
        for (const [style, shape] of [['Newspaper', 'Story'], ['Newspaper', 'Square'], ['Scorecard', 'Square'], ['Scorecard', 'Story']]) {   // each differs from the one before, so each is drawn anew
          await js(`for (const t of ['${shape}', '${style}']) [...document.querySelectorAll('.share .tabs button')].find(b => b.innerText === t).click()`);
          await until(`(i => i && i.alt.startsWith('${style}') && i.className === '${shape.toLowerCase()}' && i.naturalHeight === ${shape === 'Story' ? 1920 : 1080} && drawn.at(-1).c.height === i.naturalHeight && drawn.at(-1).text.some(x => x.t === 'The Dugout Times') === ${style === 'Newspaper'})(document.querySelector('.share-pic img'))`, [name, style, shape].join(' '));
          const got = await js(`const { c, text, rules } = drawn.at(-1), bad = []; for (const [i, a] of text.entries()) { if (a.l < 0 || a.t0 < 0 || a.r > c.width || a.b > c.height) bad.push([a.t, 'edge']); if (rules.some(y => a.t0 < y && a.b > y)) bad.push([a.t, 'line']); for (const b of text.slice(i + 1)) if (a.l < b.r && b.l < a.r && a.t0 < b.b && b.t0 < a.b) bad.push([a.t, b.t]); }
            return { bad, words: text.map(x => x.t).join(' '), file: document.querySelector('.share a[download]').download, png: ${!!process.env.KEEP} ? c.toDataURL('image/jpeg', .6) : '' }`);
          if (got.png) (await import('node:fs')).writeFileSync(`${process.env.KEEP}/${name}-${style}-${shape}.jpg`, Buffer.from(got.png.split(',')[1], 'base64'));
          out[name].bad.push(...got.bad.map(b => [style, shape, ...b])); out[name].file.push(got.file); if (shape === 'Story') out[name].said.push(got.words.includes('went to the last ball')); } }""")
    foot = "IPL AI Analyst and The Dugout. {} Zero excuses."
    rules = {"short": "6 balls. Two wickets.", "long": "6 balls. Two wickets.", "wide": "6 balls. Two wickets.", "tie": "18 balls. One wicket.", "review": "30 balls. Five wickets."}
    for name, got in r.items():
        assert got["bad"] == [], (name, got["bad"])
        assert got["foot"] == foot.format(rules[name]) and got["file"] == ["scorecard-story.png", "scorecard-square.png", "scorecard-square.png", "scorecard-story.png"], (name, got)
        tense = name in ("short", "long", "wide")
        assert got["last"] == tense and got["said"] == [tense, tense], (name, got)


def test_the_download_link_works_while_a_new_picture_is_being_drawn(tmp_path):
    links = json.loads(subprocess.run(["node", "--input-type=module", "-"], input=f"import * as R from {json.dumps(RECORD)};{LINKS}", capture_output=True, text=True, encoding="utf-8", check=True).stdout)
    r = drive(tmp_path, f"const link = {json.dumps(links['short'])};" + r"""
      await cmd('Page.navigate', { url: site + '/result.html#r=' + link }); await until(`document.querySelector('.share-pic img')`);
      const size = async url => (await cmd('Runtime.evaluate', { expression: `fetch(${JSON.stringify(url)}).then(r => r.blob()).then(b => b.size, () => 0)`, awaitPromise: true })).result.result.value;
      // Download must not move: with the page at its end, and with the buttons in the middle of the screen
      const old = await js(`return document.querySelector('.share a[download]').href`), moves = [];
      const pick = n => js(`window.last = document.querySelector('.share a[download]').href; [...document.querySelectorAll('.share .tabs button')].find(b => b.innerText === '${n}').click()`), top = () => js(`return document.querySelector('.share a[download]').getBoundingClientRect().top`);
      await pick('Square'); await nap(50); out.during = await size(await js(`return document.querySelector('.share a[download]').href`)) > 1000; await until(`document.querySelector('.share a[download]').href !== last`); out.after = await size(old) > 1000;
      for (const width of [1280, 390]) { await cmd('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: width < 500 });
        for (const place of [`scrollTo({ top: 1e6, behavior: 'instant' })`, `document.querySelector('.share-do').scrollIntoView({ block: 'center', behavior: 'instant' })`]) for (const n of ['Story', 'Square']) {
          await js(place); await nap(250); const y = await top(); await pick(n); await until(`document.querySelector('.share a[download]').href !== last && document.querySelector('.share-pic img').complete`); await nap(150); moves.push(Math.round(await top() - y)); } }
      out.moves = moves;""")
    assert r == {"during": True, "after": True, "moves": [0] * 8}


def test_download_pressed_while_switching_saves_the_chosen_picture_once(tmp_path):
    links = json.loads(subprocess.run(["node", "--input-type=module", "-"], input=f"import * as R from {json.dumps(RECORD)};{LINKS}", capture_output=True, text=True, encoding="utf-8", check=True).stdout)
    r = drive(tmp_path, f"const link = {json.dumps(links['short'])};" + r"""
      await cmd('Page.navigate', { url: site + '/result.html#r=' + link }); await until(`document.querySelector('.share-pic img')`);
      // every download the page really starts, with the size of the picture in it
      await js(`window.saved = []; addEventListener('click', e => { const a = e.target.closest('a[download]'); if (!a || e.defaultPrevented) return; e.preventDefault(); const i = new Image(); i.onload = () => saved.push([a.download, i.naturalWidth, i.naturalHeight]); i.src = a.href; })`);
      const tap = names => js(`for (const n of ${JSON.stringify(names)}) { if (n === 'Download picture') document.querySelector('.share a[download]').click(); else [...document.querySelectorAll('.share .tabs button')].find(b => b.innerText === n).click(); }`), shot = async names => { await js(`saved.length = 0`); for (const n of names) { await tap([n]); await nap(8); } await until(`saved.length`); await nap(1500); return js(`return saved`); };
      const D = 'Download picture';
      const url = () => js(`return document.querySelector('.share a[download]').href`), late = async gap => { await js(`saved.length = 0`); const u = await url(); await tap([(await js(`return document.querySelector('.share-pic img').className`)) === 'story' ? 'Square' : 'Story']); await tap([D]); await until(`document.querySelector('.share a[download]').href !== '${u}'`); await nap(gap); await tap([D]); await nap(700); return js(`return saved.length`); };
      out.late = []; for (const gap of [0, 60, 150, 250, 310, 400]) out.late.push(await late(gap)); await tap(['Square']); await nap(1200);
      // away and back before the other picture is there: the one on the page is saved, then the same one is drawn anew under a new address
      await js(`saved.length = 0`); const u = await url(); for (const n of ['Story', 'Square', D]) { await tap([n]); await nap(8); } await until(`document.querySelector('.share a[download]').href !== '${u}'`); await tap([D]); await nap(700); out.anew = await js(`return saved.length`); await nap(700);
      // drawing takes a second here, so every press below comes while the chosen picture is not there yet
      await js(`const real = document.fonts.load; document.fonts.load = async function (...a) { await new Promise(r => setTimeout(r, 1000)); return real.apply(this, a); }`);
      out.square = await shot(['Square', D]); out.story = await shot(['Story', D]); out.rapid = await shot(['Square', 'Story', 'Square', 'Story', 'Square', D]); out.twice = await shot(['Story', D, D]); out.changed = await shot(['Square', D, 'Story']); out.back = await shot(['Square', 'Story', D, 'Square', 'Story']); out.calm = await shot([D]);""")
    square, story = [["scorecard-square.png", 1080, 1080]], [["scorecard-story.png", 1080, 1920]]
    assert r == {"square": square, "story": story, "rapid": square, "twice": story, "changed": story, "back": story, "calm": story, "late": [1] * 6, "anew": 1}


def test_a_picture_does_not_wait_for_an_idle_moment(tmp_path):
    """After a real click Chrome holds toBlob back for a second or more. A click made by a script does not show it."""
    links = json.loads(subprocess.run(["node", "--input-type=module", "-"], input=f"import * as R from {json.dumps(RECORD)};{LINKS}", capture_output=True, text=True, encoding="utf-8", check=True).stdout)
    r = drive(tmp_path, f"const link = {json.dumps(links['short'])};" + r"""
      await cmd('Page.navigate', { url: site + '/result.html#r=' + link }); await until(`document.querySelector('.share-pic img')`);
      await js(`document.querySelector('.share-do').scrollIntoView({ block: 'center', behavior: 'instant' }); window.idle = 0; window.took = []; const real = HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob = function (...a) { idle++; return real.apply(this, a); };
        let at; addEventListener('click', () => { at = performance.now(); }, true); new MutationObserver(() => took.push(performance.now() - at)).observe(document.querySelector('.share-pic img'), { attributeFilter: ['src'] })`);
      for (const [i, n] of ['Square', 'Scorecard', 'Story', 'Newspaper'].entries()) { await js(`[...document.querySelectorAll('.share .tabs button')].find(b => b.innerText === '${n}').id = 'now${i}'`); await press('#now' + i, 'left'); await until(`took.length > ${i}`); }
      out.idle = await js(`return idle`); out.took = await js(`return took`);""")
    print(r["took"])
    assert r["idle"] == 0 and len(r["took"]) == 4


def test_the_finish_screen_draws_its_picture_once():
    game = Path(__file__).resolve().parent.parent / "src" / "game" / "GameApp.jsx"
    assert "const card = useMemo(" in game.read_text(encoding="utf-8")


def test_every_letter_shape_a_picture_uses_is_loaded_first():
    text = (Path(__file__).resolve().parent.parent / "src" / "shared" / "share.js").read_text(encoding="utf-8")
    loaded = set(re.findall(r"'(\d+) \d+px (\w+)'", text.split("FONTS = [")[1].split("]")[0]))
    used = set(re.findall(r"(\d00) (?:#|\d+|\$\{[^}]*\})px (\w+)", text.split("export const STYLES")[1].split("FONTS = [")[1].split("]", 1)[1]))
    assert used and used <= loaded


def test_a_whole_first_name_stays_between_the_sleeves(tmp_path):
    names = ["Ann", "Wwwwwwwwwwwwwwwwww", "Mmmmmmmmmmmmmmmmmm", "Venkatanarasimharaj", "Christopher Lee", "\u0c35\u0c46\u0c02\u0c15\u0c1f\u0c47\u0c36\u0c4d", "\u00c9lodie"]
    r = drive(tmp_path, f"const names = {json.dumps(names)};" + r"""
      await cmd('Page.navigate', { url: site + '/profile.html' }); await until(`document.readyState === 'complete'`); out.names = [];
      for (const name of names) { await js(`window.old = true; localStorage.player = ${JSON.stringify(JSON.stringify({ name: '@', team: 'mi', number: '188' })).replace('@', name)}`); await cmd('Page.reload'); await until(`!window.old && document.fonts.check('700 14px Barlow') && [...document.querySelectorAll('.jersey text')].some(t => t.getComputedTextLength() > 8 && t.textContent && !/^[0-9]+$/.test(t.textContent))`);
        out.names.push(await js(`const t = [...document.querySelectorAll('.jersey text')].find(t => t.textContent && !/^[0-9]+$/.test(t.textContent)); return [t.textContent, t.getComputedTextLength() <= 71]`)); }""")
    assert r["names"] == [[n.split(" ")[0].upper(), True] for n in names]
