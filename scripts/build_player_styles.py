"""Batting hand and bowling style of every IPL 2027 squad player, from Wikipedia infoboxes.

    python scripts/build_player_styles.py      # needs data/ipl.duckdb, data/people.csv and the internet

Writes configs/player_styles.json. Cricsheet records neither. "checked" means the page's Cricinfo number
is the one Cricsheet has for that player, so it is not a namesake. Players without a page are left out.
Takes about 5 minutes, because Wikipedia limits how fast it can be read. Corrections go into MANUAL below, not into the JSON file.
"""
import csv
import glob
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request

import duckdb

OUT = "configs/player_styles.json"
API = "https://en.wikipedia.org/w/api.php?"
# Cricsheet name -> Wikipedia title, where the display name is not enough
TITLES: dict[str, str] = {}
MANUAL: dict[str, dict] = {
    "M Tiwari": {"hand": "R", "bowling": "Right-arm medium-fast", "kind": "pace", "page": "https://www.delhicapitals.in/players/124649-madhav-tiwari-profile"},
    "Ashok Sharma": {"hand": "R", "bowling": "Right-arm medium-fast", "kind": "pace", "page": "https://www.aajtak.in/live-score/cricket/ashok-sharma-profile-91316"},
    "Yash Raj Punja": {"hand": "R", "bowling": "Legbreak googly", "kind": "leg", "page": "https://www.espncricinfo.com/cricketers/yash-raj-punja-1515186"},
    "Brijesh Sharma": {"hand": "R", "bowling": "Right-arm medium", "kind": "pace", "page": "https://www.aajtak.in/live-score/cricket/brijesh-sharma-profile-133689"},
    "Shivang Kumar": {"hand": "R", "bowling": "Left-arm wrist spin", "kind": "off", "page": "https://www.wisden.com/series/ipl-2026/cricket-news/who-is-shivang-kumar-srhs-debuting-left-arm-wrist-spinner-who-can-hit-big-ipl-2026"},
    "R Smaran": {"hand": "L", "bowling": "Right-arm off break", "kind": "off", "page": "https://www.espncricinfo.com/cricketers/ravichandran-smaran-1327722"},
    "SU Parakh": {"hand": "L", "bowling": "Leg break", "kind": "leg", "page": "https://www.wisden.com/players/sahil-parakh-114374"},
    "T Vijay": {"hand": "R", "bowling": "Right-arm off break", "kind": "off", "page": "https://www.espncricinfo.com/cricketers/tripurana-vijay-1292527"},
    "Krish Bhagat": {"hand": "R", "bowling": "Right-arm medium", "kind": "pace", "page": "https://www.espncricinfo.com/cricketers/krish-bhagat-1454586"},
    "Abhinandan Singh": {"hand": "R", "bowling": "Right-arm medium-fast", "kind": "pace", "page": "https://www.wisden.com/players/abhinandan-singh-126643"},
    "Yash Thakur": {"hand": "R", "bowling": "Right-arm fast-medium", "kind": "pace", "page": "https://www.espncricinfo.com/cricketers/yash-thakur-1070196"},
    "SR Dubey": {"hand": "R", "bowling": "Left-arm medium-fast", "kind": "pace", "page": "https://www.espncricinfo.com/cricketers/saurabh-dubey-1206492"},
}


def call(**q) -> dict:
    url = API + urllib.parse.urlencode({"format": "json", "formatversion": 2, **q})
    for wait in (1, 10, 30):
        time.sleep(wait)                                   # at most one request a second
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "cricket-styles/0.1"}), timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code != 429:
                raise
            time.sleep(min(60, int(e.headers.get("Retry-After") or 0)))
    raise RuntimeError("Wikipedia is still limiting requests; try again later")


def pages(titles: list[str]) -> dict[str, tuple[str, str]]:
    """{asked title: (page title, wikitext of the opening section)}"""
    out = {}
    for i in range(0, len(titles), 40):
        q = call(action="query", prop="revisions", rvprop="content", rvslots="main", rvsection=0, redirects=1,
                 titles="|".join(titles[i:i + 40]))["query"]
        moved = {m["from"]: m["to"] for k in ("normalized", "redirects") for m in q.get(k, [])}
        text = {p["title"]: p["revisions"][0]["slots"]["main"]["content"] for p in q["pages"] if "revisions" in p}
        for t in titles[i:i + 40]:
            end = t
            while end in moved:
                end = moved[end]
            if end in text:
                out[t] = (end, text[end])
    return out


def bowling_kind(style: str) -> str | None:
    """pace, or the way spin turns to a right-hander: "off" (into them) or "leg" (away)."""
    s = style.lower().replace("-", " ")
    left = "left arm" in s or "slow left" in s
    if re.search(r"unorthodox|wrist|chinaman|googly", s) and left:
        return "off"
    if "orthodox" in s:
        return "leg"
    if re.search(r"leg ?(break|spin)|googly", s):
        return "leg"
    if re.search(r"off ?(break|spin)", s):
        return "off"
    return "pace" if re.search(r"fast|medium|seam|pace", s) else None


def infobox(text: str) -> dict | None:
    if not re.search(r"infobox cricketer", text, re.I):
        return None
    def get(key):
        m = re.search(rf"\|\s*{key}\s*=([^\n]*)", text)
        s = re.sub(r"<ref.*?(/>|</ref>)|<!--.*?-->|\{\{.*?\}\}", "", m[1]) if m else ""
        return re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", s).split("<br")[0].split("}}")[0].split("</")[0].strip()
    hand = get("batting").lower()
    return {"hand": "L" if "left" in hand else "R" if "right" in hand else None,
            "bowling": get("bowling"), "kind": bowling_kind(get("bowling")), "role": get("role")}


def main() -> None:
    squad = {p["name"]: p["display_name"] for f in glob.glob("configs/squads/ipl_2027/*.json")
             for p in json.load(open(f, encoding="utf-8"))["players"]}
    ids = dict(duckdb.connect("data/ipl.duckdb", read_only=True).execute(
        "SELECT player, any_value(player_id) FROM match_players GROUP BY 1").fetchall())
    with open("data/people.csv", encoding="utf-8") as f:
        cricinfo = {r["identifier"]: {r[k] for k in ("key_cricinfo", "key_cricinfo_2", "key_cricinfo_3") if r[k]}
                    for r in csv.DictReader(f)}

    by_number = {x: pid for pid, xs in cricinfo.items() for x in xs}

    def match(name, page):
        if not (page and (box := infobox(page[1]))):
            return None
        known = cricinfo.get(ids.get(name), set())
        found = set(re.findall(r"cricinfo[^\s|}]*?(\d{5,})", page[1]))
        if known and found and not known & found:
            return None                                    # a namesake
        pid = ids.get(name) or next((by_number[x] for x in sorted(found) if x in by_number), None)
        return {**box, "page": page[0], "checked": bool(known & found), **({"id": pid} if pid else {})}

    out, todo, searched = {}, list(squad), []
    for title in (lambda n: TITLES.get(n, squad[n]), lambda n: f"{squad[n]} (cricketer)"):
        got = pages([title(n) for n in todo])
        out |= {n: m for n in todo if (m := match(n, got.get(title(n))))}
        todo = [n for n in todo if n not in out]
    for n in todo:                                         # last try: search
        found = call(action="query", generator="search", gsrsearch=f"{squad[n]} cricketer", gsrlimit=4, prop="revisions",
                     rvprop="content", rvslots="main", rvsection=0).get("query", {}).get("pages", [])
        hits = [(h["title"], h["revisions"][0]["slots"]["main"]["content"]) for h in sorted(found, key=lambda h: h["index"])
                if squad[n].split()[0].lower() in h["title"].lower() and "revisions" in h]
        if m := next((m for h in hits if (m := match(n, h))), None):
            out[n] = m; searched.append((n, m["page"]))
    for n, m in MANUAL.items():
        out[n] = {**out.get(n, {}), **m, **({"id": ids[n]} if n in ids else {})}
    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        json.dump(dict(sorted(out.items())), f, indent=1, ensure_ascii=False)
    print(f"{len(out)} of {len(squad)} players, {sum(m.get('checked', False) for m in out.values())} checked by Cricinfo number")
    print("no page:", [n for n in squad if n not in out])
    print("found by search:", searched)
    print("no hand:", [n for n, m in out.items() if not m.get("hand")])
    print("bowling not understood:", [(n, m["bowling"]) for n, m in out.items() if m.get("bowling") and not m.get("kind")])


if __name__ == "__main__":
    main()
