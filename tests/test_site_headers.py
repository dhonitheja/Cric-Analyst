"""What the host is told to send with every page, and what the pages may contact."""
import base64
import hashlib
import json
import re
import subprocess
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGES = sorted(ROOT.glob("*.html"))
HEADERS = next(h["values"] for h in tomllib.loads((ROOT / "netlify.toml").read_text(encoding="utf-8"))["headers"] if h["for"] == "/*")
RULES = {r.split()[0]: r.split()[1:] for r in HEADERS["Content-Security-Policy-Report-Only"].split(";")}
VERCEL = json.loads((ROOT / "vercel.json").read_text(encoding="utf-8"))


def node(code: str):
    r = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=60, cwd=ROOT)
    assert r.returncode == 0, r.stderr[-2000:]
    return json.loads(r.stdout)


def test_the_policy_allows_each_page_its_own_small_script_and_no_other():
    assert len(PAGES) == 8 and "'unsafe-inline'" not in RULES["script-src"]
    found = {s for p in PAGES for s in re.findall(r"<script>(.*?)</script>", p.read_text(encoding="utf-8"), re.S)}
    assert {f"'sha256-{base64.b64encode(hashlib.sha256(s.encode()).digest()).decode()}'" for s in found} == {r for r in RULES["script-src"] if "sha256" in r}
    built = [p for p in (ROOT / "dist").glob("*.html")]
    assert all(s in found for p in built for s in re.findall(r"<script>(.*?)</script>", p.read_text(encoding="utf-8"), re.S))


def test_the_policy_allows_every_outside_address_the_site_uses_and_no_more():
    links, weather = ((ROOT / f).as_uri() for f in ("src/adda/links.js", "src/analyst/weather.js"))
    got = node(f"""import * as L from {json.dumps(links)}; import {{ forecastUrl }} from {json.dumps(weather)};
      const all = Object.keys(L.KINDS).filter(k => k !== 'link').map(kind => ({{ kind, id: '12345678901' }})), of = f => [...new Set(all.map(f).filter(Boolean).map(u => new URL(u).origin))];
      console.log(JSON.stringify({{ frames: of(L.frame), asks: [...of(L.about), new URL(forecastUrl('mumbai', '2027-01-01')).origin] }}))""")
    assert set(RULES["frame-src"]) == {*got["frames"], "https://app.netlify.com"}      # the last one is the host's own badge
    assert set(RULES["connect-src"]) == {"'self'", *got["asks"]}


def test_playing_with_friends_cannot_open_while_the_policy_blocks_its_servers():
    if "PAUSED = true" not in (ROOT / "src/shared/paused.js").read_text(encoding="utf-8"):
        assert any("supabase" in x for x in RULES["connect-src"]) and "https://challenges.cloudflare.com" in RULES["script-src"]


def test_nobody_can_frame_the_site_and_old_browsers_are_told_too():
    assert "frame-ancestors 'none'" in HEADERS["Content-Security-Policy"] and HEADERS["X-Frame-Options"] == "DENY"
    assert HEADERS["X-Content-Type-Options"] == "nosniff" and HEADERS["Referrer-Policy"] == "strict-origin-when-cross-origin"


def test_vercel_sends_the_same_rules_as_netlify_and_enforces_them():
    sent = {h["source"]: {x["key"]: x["value"] for x in h["headers"]} for h in VERCEL["headers"]}
    ours, policy = sent["/(.*)"], sent["/(.*)"].pop("Content-Security-Policy")
    assert ours == {k: v for k, v in HEADERS.items() if not k.startswith("Content-Security-Policy")}
    rules = {r.split()[0]: r.split()[1:] for r in policy.split(";")}
    assert rules.pop("frame-ancestors") == ["'none'"]
    assert rules == {k: [x for x in v if x != "https://app.netlify.com"] for k, v in RULES.items()}      # that badge exists on Netlify only
    assert sent["/assets/(.*)"] == {"Cache-Control": "public, max-age=31536000, immutable"}


def test_every_page_and_function_has_its_address_on_vercel():
    assert {(r["source"], r["destination"]) for r in VERCEL["rewrites"]} == {(f"/{p.stem}", f"/{p.name}") for p in PAGES if p.stem != "index"}
    # /game/ would look for its files in the wrong folder. Only our own names: a rule for any name could be made to lead to another site.
    assert "trailingSlash" not in VERCEL and {(r["source"], r["destination"]) for r in VERCEL["redirects"]} == {(r["source"] + "/", r["source"]) for r in VERCEL["rewrites"]}
    assert VERCEL["outputDirectory"] == "dist"
    assert json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["engines"]["node"] == "22.x"
    assert {p.name for p in (ROOT / "api").iterdir() if p.name != "_vercel.mjs"} == {p.name for p in (ROOT / "netlify/functions").glob("*.mjs")}
    start = json.loads((ROOT / "public/adda.webmanifest").read_text(encoding="utf-8"))["start_url"]
    assert start.removeprefix(".") in {r["source"] for r in VERCEL["rewrites"]}


def test_a_wrong_address_gets_our_own_page_and_a_way_home():
    page = (ROOT / "dist/404.html").read_text(encoding="utf-8")
    assert "Gully Cric" in page and 'href="/"' in page and "<script" not in page and not re.search(r'(?:src|href)="(?!/)', page)


def test_codes_are_never_put_in_the_part_of_an_address_that_servers_see():
    for f in (ROOT / "src").rglob("*.js*"):
        assert not re.search(r"[?](room|host|watch|club)=\$", f.read_text(encoding="utf-8")), f


def test_every_foot_leads_to_the_privacy_page():
    feet = [foot for f in (ROOT / "src").rglob("*.jsx") for foot in re.findall(r'<footer.*?</footer>', f.read_text(encoding="utf-8"), re.S)]
    assert len(feet) >= 4 and all('href="privacy.html"' in foot for foot in feet)
    for f in ("GameApp.jsx", "Finish.jsx"):   # the game has no foot: its first and last screens carry the link
        assert 'href="privacy.html"' in (ROOT / "src/game" / f).read_text(encoding="utf-8")


def test_the_site_functions_turn_away_other_methods_and_made_up_addresses_before_asking_anyone():
    files = {f"{host} {k}": (ROOT / f"{host}/{k}.mjs").as_uri() for host in ("netlify/functions", "api") for k in ("match-day", "season", "auction-live")}
    got = node(f"""process.env.SPORTMONKS_TOKEN = 'x'; process.env.AUCTION_FEED_URL = 'https://feed.test/'; let asked = 0; globalThis.fetch = async () => {{ asked++; throw new Error('no'); }}; console.error = () => {{}}; const out = {{}};
      for (const [k, f] of Object.entries({json.dumps(files)})) {{ const it = (await import(f)).default, run = it.fetch ?? it, at = async (method, q = '') => {{ asked = 0; const r = await run(new Request('https://x.test/api/' + k.split(' ')[1] + q, {{ method }})); return [r.status, asked > 0]; }};
        out[k] = [await at('GET'), await at('HEAD'), await at('POST'), await at('PUT'), await at('DELETE'), await at('GET', '?a=1')]; }}
      console.log(JSON.stringify(out))""")
    assert len(got) == 6
    for k, answers in got.items():
        assert answers == [[502, True], [502, True], [405, False], [405, False], [405, False], [400, False]], k
