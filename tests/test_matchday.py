"""Toss and teams: what the key-holding function lets through, and how real names meet our squads."""
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

# The shape is the provider's published example; the names are ours.
SETUP = """
const data = JSON.parse(fs.readFileSync(%s, 'utf8'));
const names = t => Object.values(data.teams[t].players).map(p => p.name);
const line = (t, id, n = 16) => names(t).slice(0, n).map((fullname, i) => ({ fullname, lineup: { team_id: id, captain: i === 0, wicketkeeper: false, substitution: i > 10 } }));
const fixture = { id: 7, localteam_id: 4, visitorteam_id: 1976, starting_at: '2027-03-31T14:00:00.000000Z', toss_won_team_id: 4, elected: 'bowling', venue: { city: 'Chandigarh' }, lineup: [...line('pbks', 4), ...line('gt', 1976)] };
"""


def js(body):
    fn = (ROOT / "netlify" / "functions" / "match-day.mjs").as_uri()
    page = (ROOT / "src" / "analyst" / "matchday.js").as_uri()
    code = f"import fs from 'node:fs'; import * as F from {json.dumps(fn)}; import * as M from {json.dumps(page)};" + SETUP % json.dumps(str(ROOT / "public" / "data.json")) + f"console.log(JSON.stringify(await (async () => {{ {body} }})()));"
    run = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8")
    assert run.returncode == 0, run.stderr
    return json.loads(run.stdout.splitlines()[-1]), run.stderr


def test_a_named_team_is_read():
    (m,), _ = js("return F.tidy([fixture], '2027-03-31');")
    assert m["teams"] == ["pbks", "gt"] and m["toss"] == {"won": "pbks", "chose": "bowl"}
    assert [(len(t["xi"]), len(t["subs"])) for t in m["named"]] == [(11, 5), (11, 5)]


def test_no_toss_part_teams_and_other_days_are_not_guessed():
    r, _ = js("""const early = { ...fixture, toss_won_team_id: null, elected: null, lineup: line('pbks', 4, 10) };
        return [F.tidy([early], '2027-03-31')[0], F.tidy([fixture], '2027-04-01'), F.tidy([{ ...fixture, localteam_id: 99 }], '2027-03-31')];""")
    assert r[0]["toss"] is None and r[0]["named"] == [None, None] and r[1:] == [[], []]


def test_the_key_never_leaves_the_function():
    r, log = js("""const sent = [], out = [], ask = async () => { const x = await F.default(); return [x.status, x.headers.get('netlify-cdn-cache-control'), await x.text(), x.headers.get('vercel-cdn-cache-control')]; };
        delete process.env.SPORTMONKS_TOKEN; out.push(await ask());
        process.env.SPORTMONKS_TOKEN = 'secret-key';
        globalThis.fetch = async u => { sent.push(String(u)); return Response.json({ data: [fixture] }); }; out.push(await ask());
        globalThis.fetch = async u => { throw new Error('could not reach ' + u); }; out.push(await ask());
        globalThis.fetch = async () => new Response('secret-key', { status: 401 }); out.push(await ask());
        return [out, sent];""")
    out, sent = r
    assert [x[0] for x in out] == [200, 200, 502, 502] and "secret-key" in sent[0]
    assert "secret-key" not in json.dumps(out) + log
    assert json.loads(out[0][2]) == {"connected": False} and "no-store" in out[0][1] and "s-maxage=120" in out[1][1]
    assert out[0][3] == "no-store" and out[1][3] == "public, s-maxage=120, stale-while-revalidate=120"      # Vercel reads its own name for it


def test_names_meet_our_squads():
    r, _ = js("""const p = { a: { name: 'Mohammed Shami' }, b: { name: 'Rahul Chahar' }, c: { name: 'Ravi Singh' }, d: { name: 'Rinku Singh' } };
        return ['Mohd Shami', 'rahul  chahar', 'R Singh', 'Someone Else', ''].map(n => M.findPlayer(p, n));""")
    assert r == ["a", "b", None, None, None]


def test_each_side_is_compared_for_its_own_toss():
    r, _ = js("""const m = M.sample(data); return [m.teams.map(t => M.batsFirst(m, t)), m.teams.map(t => M.compare(data, m, t).named),
        m.teams.map((t, i) => data.teams[t].sheets[''][i ? 'BOWL_FIRST' : 'BAT_FIRST'].xi), M.batsFirst({ toss: null }, 'mi')];""")
    first, named, xi, none = r
    assert first == [True, False] and none is None
    for n, model in zip(named, xi):
        assert len(n["xi"]) == 11 and n["starts"] == 9 and n["missing"] == model[9:] and not n["unknown"]


def test_the_season_gives_results_only_when_they_are_known():
    r, log = js("""const S = await import(%s), done = { ...fixture, status: 'Finished', winner_team_id: 1976, runs: [{ inning: 2, score: 190 }, { inning: 1, score: 187 }] };
        const list = S.season([done, { ...done, status: '2nd Innings' }, { ...done, status: 'Aban.', winner_team_id: null }, { ...done, status: 'Postp.' }, { ...done, runs: undefined, lineup: [] }, { ...done, localteam_id: 99 }]);
        process.env.SPORTMONKS_TOKEN = 'secret-key'; const pages = [];
        globalThis.fetch = async u => { const page = +new URL(u).searchParams.get('page'); pages.push(page); return Response.json({ data: page > 2 ? [] : [{ ...done, id: page }] }); };
        const all = await (await S.default()).json(); globalThis.fetch = async u => { throw new Error('no ' + u); }; const bad = await S.default();
        return [list.map(m => m.result && [m.result.toss, m.result.win, m.result.score, Object.keys(m.result.xi).length]), list[0].starts === Date.UTC(2027, 2, 31, 14), pages, all.matches.length, bad.status, await bad.text()];""" % json.dumps((ROOT / "netlify" / "functions" / "season.mjs").as_uri()))
    assert r[0] == [["pbks", "gt", 187, 2], None, ["pbks", "none", 187, 2], ["pbks", "gt", None, 0]] and r[1]
    assert r[2:5] == [[1, 2, 3], 2, 502] and "secret-key" not in r[5] + log
