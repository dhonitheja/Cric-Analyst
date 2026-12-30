"""The three functions as Vercel runs them: what each answer may be kept for, and that no key ever leaves."""
import json
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
KEYS = "process.env.SPORTMONKS_TOKEN = process.env.AUCTION_FEED_TOKEN = 'secret-key'; process.env.AUCTION_FEED_URL = 'https://feed.test/secret-path';"
NAMES = ("match-day", "season", "auction-live")


def ask(name, setup=""):
    code = f"""import run from {json.dumps((ROOT / 'api' / f'{name}.mjs').as_uri())}; for (const k of ['SPORTMONKS_TOKEN', 'AUCTION_FEED_URL', 'AUCTION_FEED_TOKEN']) delete process.env[k];
        {setup}
        const r = await run.fetch(new Request('https://site.test/api/{name}')); console.log(JSON.stringify([r.status, Object.fromEntries(r.headers), await r.text()]));"""
    r = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr[-1500:]
    return (*json.loads(r.stdout.splitlines()[-1]), r.stderr)


@pytest.mark.parametrize("name, off, keep", [("match-day", {"connected": False}, "public, s-maxage=120, stale-while-revalidate=120"),
                                             ("season", {"connected": False}, "public, s-maxage=300, stale-while-revalidate=300"), ("auction-live", {"off": True}, "public, s-maxage=3")])
def test_answers_are_kept_by_vercel_and_only_good_ones(name, off, keep):
    status, _, body, _ = ask(name)
    assert status == 200 and json.loads(body) == off
    status, headers, body, _ = ask(name, KEYS + "globalThis.fetch = async () => Response.json({ data: [], at: '2027-01-01T00:00:00Z', sold: [] });")
    assert status == 200 and headers["vercel-cdn-cache-control"] == keep and "netlify-cdn-cache-control" not in headers
    for fail in ("async u => { throw new Error('could not reach ' + u); }", "async () => new Response('secret-key', { status: 401 })"):
        status, headers, body, log = ask(name, f"{KEYS} globalThis.fetch = {fail};")
        assert status == 502 and headers["cache-control"] == headers["vercel-cdn-cache-control"] == "no-store" and "netlify-cdn-cache-control" not in headers
        assert "secret" not in json.dumps(headers) + body + log


def test_no_server_key_is_named_in_the_built_pages():
    built = "".join(p.read_text(encoding="utf-8", errors="ignore") for p in (ROOT / "dist").rglob("*") if p.suffix in {".js", ".html", ".css", ".webmanifest"})
    assert built and not [w for w in ("SERVICE_ROLE", "SUPABASE_SECRET", "SPORTMONKS_TOKEN", "AUCTION_FEED_", "sb_secret_") if w in built]
