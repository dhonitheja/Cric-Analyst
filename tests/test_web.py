"""The website's data must be as legal as the solver's answers, for every player ruled out."""
import json
import re
from pathlib import Path

import pytest

from cricket_ai.solver import PHASE_OVERS
from scripts.export_web import TEAMS, legal_order

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
ENGINE = ROOT / "src" / "engine"
STYLES = ROOT / "src" / "styles"
ANALYST = ROOT / "src" / "analyst"
DIST = ROOT / "dist"
DATA = json.loads((PUBLIC / "data.json").read_text(encoding="utf-8"))
SHEETS = [(t, out, sc, s) for t, team in DATA["teams"].items()
          for out, pair in team["sheets"].items() for sc, s in pair.items()]


def test_every_absence_is_solved():
    for key, path in TEAMS.items():
        squad = {p["name"] for p in json.loads(Path(path).read_text(encoding="utf-8"))["players"] if p["available"]}
        assert set(DATA["teams"][key]["players"]) == squad
        rated = {p for p, q in DATA["teams"][key]["players"].items() if q["rated"]}
        assert set(DATA["teams"][key]["sheets"]) == rated | {""}


def test_only_players_with_ipl_data_are_picked():
    for team, _, _, s in SHEETS:
        assert all(DATA["teams"][team]["players"][p]["rated"] for p in [*s["xi"], s["impact"]])


@pytest.mark.parametrize("key,size,overseas,captain", [
    ("csk", 25, 6, "RD Gaikwad"), ("dc", 25, 7, "KL Rahul"), ("gt", 25, 7, "Shubman Gill"), ("kkr", 25, 8, "BA Stokes"),
    ("lsg", 25, 6, "N Pooran"), ("mi", 24, 7, "RG Sharma"), ("pbks", 25, 8, "SS Iyer"), ("rcb", 25, 8, "RM Patidar"),
    ("rr", 25, 8, "R Parag"), ("srh", 25, 8, "PJ Cummins")])
def test_squads_are_ipl_2027(key, size, overseas, captain):
    """Totals as reported after the December 2026 auction. Nobody is both in the squad and gone."""
    team = DATA["teams"][key]
    P = team["players"]
    assert team["season"] == "2027" and len(P) == size and sum(p["overseas"] for p in P.values()) == overseas
    assert [p for p in P if P[p]["captain"]] == [captain]
    assert not {p["name"] for p in P.values()} & set(team["left"])


@pytest.mark.parametrize("team,out,scenario,s", SHEETS, ids=[f"{t}-{o or 'all'}-{sc}" for t, o, sc, _ in SHEETS])
def test_sheet_is_legal(team, out, scenario, s):
    P = DATA["teams"][team]["players"]
    twelve = {*s["xi"], s["impact"]}
    after = twelve - {s["replaced"]}
    fielding, batting = (after, set(s["xi"])) if scenario == "BAT_FIRST" else (set(s["xi"]), after)
    assert len(s["xi"]) == 11 and len(twelve) == 12 and s["replaced"] in s["xi"] and out not in twelve
    assert sum(P[p]["overseas"] for p in twelve) <= 4
    assert set(s["order"]) == batting and len(s["order"]) == 11
    assert any(P[p]["keeper"] for p in fielding) and sum(P[p]["bowls"] for p in fielding) >= 6
    assert all(p in s["overs"] or p in s["order"][:7] for p in twelve)                      # nobody is a passenger
    if scenario == "BAT_FIRST":
        assert sum(s["overs"][s["impact"]].values()) >= 2                                      # he comes on to bowl
    captain = next(p for p in P if P[p]["captain"])
    assert captain == out or (captain in s["xi"] and captain != s["replaced"])
    q = s["sequence"]
    assert len(q) == 20 and set(q) <= fielding and all(a != b for a, b in zip(q, q[1:]))
    assert all(q.count(p) <= 4 and P[p]["bowls"] for p in q)
    start = 0
    for ph, n in PHASE_OVERS.items():
        assert all(q[start:start + n].count(p) == o[ph] for p, o in s["overs"].items())
        start += n


@pytest.mark.parametrize("team", TEAMS)
def test_every_left_out_player_has_an_answer(team):
    T = DATA["teams"][team]
    for sc, sheet in T["sheets"][""].items():
        twelve = {*sheet["xi"], sheet["impact"]}
        assert set(T["whyNot"][sc]) == {p for p, q in T["players"].items() if q["rated"]} - twelve
        for p, a in T["whyNot"][sc].items():
            assert a is None or (a["cost"] >= 0 and p in a["in"] and set(a["out"]) <= twelve and len(a["in"]) == len(a["out"]))


def test_fonts_and_share_image_exist_once():
    page = (ROOT / "index.html").read_text(encoding="utf-8")
    font = re.search(r'rel="preload" href="/([^"]+)"', page)[1]
    assert (ROOT / font).exists() and not list((PUBLIC / "fonts").glob("*.woff2"))   # one copy, so one download
    assert 'property="og:image" content="https://' in page and (PUBLIC / "preview.jpg").exists()


def test_every_page_carries_the_name_the_sign_and_the_menu():
    pages = {p.name: p.read_text(encoding="utf-8") for p in ROOT.glob("*.html")}
    assert len(pages) == 8 and all("Gully Cric" in re.search(r"<title>(.*?)</title>", t)[1] and 'href="/logo.svg"' in t for t in pages.values())
    built = [f for f in PUBLIC.parent.joinpath("dist").rglob("*") if f.suffix in {".html", ".js", ".css", ".webmanifest"}]
    assert built and not [f.name for f in built if re.search(r"\bGuly\b", f.read_text(encoding="utf-8"))]      # the name has two Ls
    assert all('og:site_name" content="Gully Cric"' in t for t in pages.values()) and all((PUBLIC / f).exists() for f in ("logo.svg", "icon-192.png"))
    shown = [*pages.values(), *(p.read_text(encoding="utf-8") for p in [*(ROOT / "src").rglob("*.js*"), *PUBLIC.glob("*.webmanifest")])]
    assert not [t[:80] for t in shown if re.search(r"IPL AI Analyst|The Dugout\b", re.sub(r"/\*.*?\*/", "", t, flags=re.S))]
    menu = re.search(r"const PAGES = (.*?);\n", (ROOT / "src/shared/Chrome.jsx").read_text(encoding="utf-8"))[1]
    assert re.findall(r"\['\w+', '([^']+)'", menu) == ["Home", "Play", "IPL Analytics", "Community", "Auction Adda", "Leaderboard"]


def test_nobody_is_in_two_squads():
    names = [p for team in DATA["teams"].values() for p in team["players"]]
    assert len(DATA["teams"]) == 10 and len(names) == len(set(names))


def test_every_pair_of_teams_has_met():
    """The match-up table opens on the most common meeting, so each pairing needs at least one."""
    side = {p: k for k, team in DATA["teams"].items() for p in team["players"]}
    met = {tuple(side[p] for p in pair.split("|")) for pair in DATA["h2h"]}
    assert met == {(a, b) for a in DATA["teams"] for b in DATA["teams"] if a != b}


def test_every_team_has_a_name_and_colours():
    js, stage, css = (
        (ANALYST / "helpers.js").read_text(encoding="utf-8"),
        (ENGINE / "ground.js").read_text(encoding="utf-8"),
        (STYLES / "style.css").read_text(encoding="utf-8"),
    )
    for key in DATA["teams"]:
        assert re.search(rf"\b{key}: '", js) and re.search(rf"\b{key}: {{ shirt", stage)
        assert f"\n[data-team={key}]" in css and f"[data-theme=day][data-team={key}]" in css


def test_legal_order_gives_up_when_impossible():
    assert legal_order({"a": {"PP": 6, "MID": 9, "DEATH": 5}}) is None


def test_page_and_script_agree():
    """No external resources are loaded from another site, and preload/local links exist."""
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    assert not re.findall(r'(?:src|href)="https?://', html)
    if (DIST / "index.html").exists():
        built = (DIST / "index.html").read_text(encoding="utf-8")
        assert not re.findall(r'(?:src|href)="https?://', built)
        for f in re.findall(r'(?:src|href)="\.?/([\w./-]+\.\w+)"', built):
            assert (DIST / f).exists(), f"missing built asset: {f}"


def test_fields_shown_are_legal():
    """The 3D fields are for show, but still obey the 30-yard circle and the leg-side rule."""
    js = (ENGINE / "stageController.js").read_text(encoding="utf-8")
    for name, most in (("tight", 2), ("spread", 5)):
        spots = json.loads(re.search(rf"{name}: (\[\[.*?\]\])", js)[1])
        assert len(spots) == 9          # plus the bowler and the keeper
        outside = [(x, z) for x, z in spots if (x**2 + max(abs(z) - 10.06, 0) ** 2) ** .5 > 27.43]
        assert len(outside) <= most
        assert all((x**2 + z**2) ** .5 < 66 for x, z in spots)                 # inside the rope
        assert sum(x > 0 and z < -8.75 for x, z in spots) <= 2                 # behind square on the leg side


def test_all_t20_records_contain_the_ipl_ones():
    ipl, every = DATA["h2h"], DATA["h2hAll"]
    assert len(every) > len(ipl)
    assert all(pair in every and all(a <= b for a, b in zip(r, every[pair])) for pair, r in ipl.items())


def test_run_splits_add_up_to_the_runs():
    known = [p["world"] for t in DATA["teams"].values() for p in t["players"].values() if (p["world"] or {}).get("split")]
    assert len(known) > 200
    assert all(sum(w["split"][1:]) == w["runs"] and 0 <= w["split"][0] <= w["faced"] for w in known)


def test_photos_are_credited_and_complete():
    photos = json.loads((PUBLIC / "photos.json").read_text(encoding="utf-8"))
    players = {p for t in DATA["teams"].values() for p in t["players"]}
    assert photos and set(photos) <= players
    assert {q["file"] for q in photos.values()} == {f"photos/{f.name}" for f in (PUBLIC / "photos").iterdir()}
    assert len({q["file"] for q in photos.values()}) == len(photos)          # never one picture for two players
    for q in photos.values():
        assert q["author"] and "unknown" not in q["author"].lower()
        assert q["source"].startswith("https://commons.wikimedia.org/")
        assert q["licence"] == "Public domain" or q["terms"].startswith("https://")


def test_photo_rules():
    from scripts.fetch_player_photos import problem
    def file(title="File:Asha Rao.jpg", licence="CC BY 4.0", artist="Someone", cats=()):
        return {"title": title, "categories": [{"title": c} for c in cats],
                "imageinfo": [{"mime": "image/jpeg", "extmetadata": {"LicenseShortName": {"value": licence}, "Artist": {"value": artist}}}]}
    ok = ["Asha Rao"]
    assert problem(file(), ok) is None
    for bad in (file(title="File:Wedding.jpg"), file(licence="Fair use"), file(licence="CC BY-NC 4.0"), file(artist="Unknown author"),
                file(artist="Tata Ipl 2022"), file(cats=["Category:License review needed"]), {"title": "File:Asha Rao.jpg"}):
        assert problem(bad, ok)

def test_name_tags_on_the_ground_move_apart_and_stay_near_their_players():
    import subprocess
    code = """globalThis.matchMedia = () => ({ matches: true, addEventListener() {} }); const { spread } = await import(%s);
      const row = (...xs) => xs.map(([x, w, y = 50]) => ({ x, y, w, h: 40 })), done = (l, width) => { spread(l, width); return l.map(t => t.x); };
      console.log(JSON.stringify([done(row([100, 60], [150, 90], [400, 60]), 800), done(row([100, 60], [150, 90, 200]), 800), done(row([40, 60], [90, 60], [400, 60]), 800), done(row([-300, 60], [-280, 60], [400, 60], [900, 60]), 800), done([], 800)]));""" % json.dumps((ENGINE / "stageController.js").as_uri())
    r = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr[-1500:]
    near, rows, edge, outside, none = json.loads(r.stdout)
    assert near == [73, 150, 400] and rows == [100, 150] and none == []      # only the tag that touched another in its row moves
    assert edge == [32, 90, 400] and outside == [-300, -280, 400, 900]      # none is pushed off the screen, and players outside the picture are left alone
