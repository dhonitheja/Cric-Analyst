"""The pictures and links people send: drawn in a real browser, in both styles and shapes, with short and very long names."""
import json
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
