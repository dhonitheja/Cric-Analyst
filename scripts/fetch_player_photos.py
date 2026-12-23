"""Freely licensed player photos from Wikipedia and Wikimedia Commons -> public/photos/ and public/photos.json.

A photo is used only if all of these hold (docs/research/website-plan.md, "Player photos"):
  - it is the main picture of the player's own Wikipedia article (`page` in configs/player_styles.json);
  - its title, description or categories on Commons name the player;
  - its licence is CC BY, CC BY-SA, CC0, public domain or GODL-India, with no licence check still open;
  - it has a known author, who is not the IPL, the BCCI or a team.
This checks what the source says, not the face: a person must still look at every new photo before it is published.
To drop a wrong one, add the player to SKIP and run again. Takes about a minute.

    python scripts/fetch_player_photos.py
"""
import html
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PHOTOS, INDEX = ROOT / "public" / "photos", ROOT / "public" / "photos.json"
UA = "IPL-AI-Analyst/0.1 (educational static demo)"
SKIP = {                                                 # Cricsheet name -> why its photo must not be used
    **dict.fromkeys(("Auqib Nabi", "PD Salt", "Sameer Rizvi"), "more than one person in the picture"),
}
LICENCE = re.compile(r"(CC BY(-SA)? \d\.\d( \w\w)?|CC0|Public domain|GODL-India)", re.I)
NOT_FREE = re.compile(r"\bipl\b|ipl$|bcci|knight riders|super kings|royals|sunrisers|indians|capitals|titans|super giants|punjab kings|challengers", re.I)
EXT = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}


def get(url: str) -> bytes:
    for wait in (5, 20, 0):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=30) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code not in (429, 503) or not wait:
                raise
            time.sleep(wait)


def ask(host: str, titles: list[str], size: int, **params):
    """Yield (page, renames) for each batch of titles."""
    for i in range(0, len(titles), size):
        q = urllib.parse.urlencode({"action": "query", "format": "json", "formatversion": 2, "titles": "|".join(titles[i:i + size]), **params})
        yield json.loads(get(f"https://{host}/w/api.php?{q}"))["query"]
        time.sleep(.5)


def text(s) -> str:
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", str(s or ""))).split())


def lead_pictures(pages: list[str]) -> dict[str, str]:
    """Wikipedia article -> the Commons file it opens with."""
    out = {}
    for q in ask("en.wikipedia.org", pages, 50, prop="pageimages", piprop="name", pilimit=50, redirects=1):
        moved = {x["from"]: x["to"] for k in ("normalized", "redirects") for x in q.get(k, [])}
        files = {x["title"]: x.get("pageimage") for x in q["pages"]}
        for page in pages:
            t = page
            while t in moved:
                t = moved[t]
            if files.get(t):
                out[page] = "File:" + files[t].replace("_", " ")
    return out


def problem(info: dict, names: list[str]) -> str | None:
    """Why this Commons file may not be used for a player with these names, or None."""
    if not info.get("imageinfo"):
        return "not on Commons"
    meta = {k: text(v.get("value")) for k, v in info["imageinfo"][0]["extmetadata"].items()}
    cats = " ; ".join(c["title"] for c in info.get("categories", []))
    says = f"{info['title']} {meta.get('ImageDescription', '')} {cats}".lower()
    if info["imageinfo"][0]["mime"] not in EXT:
        return "not a photo file"
    if not LICENCE.fullmatch(meta.get("LicenseShortName", "")):
        return f"licence: {meta.get('LicenseShortName') or 'none given'}"
    if re.search(r"review needed|deletion|copyright violation|no permission", cats, re.I):
        return "licence not confirmed yet"
    if not meta.get("Artist") or "unknown" in meta["Artist"].lower():
        return "unknown author"
    if NOT_FREE.search(meta["Artist"]):
        return f"from the IPL or a team ({meta['Artist']})"
    if not any(all(w in says for w in n.lower().split()) for n in names):
        return "the source does not name the player"
    return None


def main() -> None:
    styles = json.loads((ROOT / "configs/player_styles.json").read_text(encoding="utf-8"))
    teams = json.loads((ROOT / "public/data.json").read_text(encoding="utf-8"))["teams"]
    players = {p: q["name"] for t in teams.values() for p, q in t["players"].items()}
    page = {p: styles[p]["page"] for p in players if styles.get(p, {}).get("page") and styles[p].get("id")}
    lead = lead_pictures(sorted(set(page.values())))
    info = {x["title"]: x for q in ask("commons.wikimedia.org", sorted(set(lead.values())), 25, prop="imageinfo|categories", cllimit=500,
                                       iiprop="url|mime|extmetadata", iiurlwidth=250) for x in q["pages"]}
    PHOTOS.mkdir(exist_ok=True)
    out = {}
    for p in sorted(players):
        f = info.get(lead.get(page.get(p)))
        if not f:
            continue
        why = SKIP.get(p) or problem(f, [players[p], page[p].split(" (")[0]])
        if why:
            print(f"skipped {players[p]}: {why}")
            continue
        i, meta = f["imageinfo"][0], f["imageinfo"][0]["extmetadata"]
        file = f"photos/{styles[p]['id']}{EXT[i['mime']]}"
        if not (ROOT / "web" / file).exists():
            (ROOT / "web" / file).write_bytes(get(i.get("thumburl") or i["url"]))
            time.sleep(.3)
        author = text(meta["Artist"]["value"])
        out[p] = {"file": file, "author": "Bollywood Hungama" if "bollywoodhungama" in author else author, "licence": text(meta["LicenseShortName"]["value"]),
                  "terms": meta.get("LicenseUrl", {}).get("value", "").replace("http:", "https:"), "source": i["descriptionurl"]}
    keep = {q["file"].split("/")[1] for q in out.values()}
    for old in PHOTOS.iterdir():
        if old.name not in keep:
            old.unlink()
    INDEX.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{len(out)} of {len(players)} players have a photo; the rest show initials")


if __name__ == "__main__":
    main()
