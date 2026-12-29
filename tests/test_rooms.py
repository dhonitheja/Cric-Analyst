"""Rooms kept by the server: seats, invitations, who may read what, entries, and what is deleted when. On a real PostgreSQL, because one connection
cannot show what happens when 50 people join at once.
npm install --no-save embedded-postgres@17.12.0-beta.19, or point REALPG at a node_modules folder that has it. ROOMS_SQL tests another file instead."""
import json
import os
import re
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
MODULES = Path(os.environ.get("REALPG", ROOT / "node_modules")).resolve()
SQL = Path(os.environ.get("ROOMS_SQL", ROOT / "supabase/migrations/20261229000000_rooms.sql"))


@pytest.fixture(scope="module")
def r(tmp_path_factory):
    if not (MODULES / "embedded-postgres").exists():
        pytest.skip("embedded-postgres is not installed")
    x = subprocess.run(["node", ROOT / "tests/rooms.mjs", MODULES.as_posix(), SQL, tmp_path_factory.mktemp("pg") / "data", ROOT / "scripts/seat_race.mjs"], capture_output=True, text=True, encoding="utf-8", timeout=180)
    assert x.returncode == 0, x.stderr
    return json.loads(x.stdout)


def test_fifty_people_joining_at_once_get_exactly_the_free_seats(r):
    assert r["race"] == {"match": {"in": 1, "full": 49, "seats": [0, 1], "left": 199}, "club": {"in": 1, "full": 49, "seats": list(range(10)), "left": 191}, "party": {"in": 19, "full": 31, "seats": list(range(20)), "left": 181}}


def test_one_person_has_one_seat_however_often_they_join(r):
    assert r["same_person"] == {"seats": [1], "again": 1, "all": [0, 1], "uses": 8}
    x = r["leave_and_join"]
    assert x["atMostOne"] and x["sizes"] and x["hostWas"] and x["hostNow"]


def test_invitations_expire_run_out_and_can_be_cancelled(r):
    x = r["invitations"]
    assert x["bits"] == 128 and x["stored"] == 0 and x["life"] == 7 * 24
    assert x["wrong"] == ["gone"] * 3 and x["in"] == 1 and x["next"] == 2
    assert [x[k] for k in ("replaced", "cancelled", "expired", "usedUp")] == ["gone"] * 4
    assert [x[k] for k in ("guest", "notHost", "self")] == ["no"] * 3, "only the host invites and removes"
    assert x["removed"] and x["back"] == x["stillOut"] == "removed" and x["newGuest"] == "gone", "a removed person cannot come back, nor use the old invitation as somebody new"
    assert x["guessing"] == x["flood"] == "slow" and x["odd"] == "bad"


def test_outsiders_read_nothing_and_no_browser_writes(r):
    x, no = r["outsiders"], "no: permission denied"
    assert x["member"][:2] + x["member"][3:4] == [1, 2, 1] and all(x["member"][i].startswith(no) for i in (2, 4, 5))
    assert x["outsider"][:2] + x["outsider"][3:4] == [0, 0, 0] and all(x["outsider"][i].startswith(no) for i in (2, 4, 5))
    assert all(y.startswith(no) for y in x["anon"]) and all(x["writes"]) and x["untouched"] and x["pictures"] == [1, 0]
    assert x["noRls"] == x["writable"] == x["loose"] == [] and x["calls"] == {"anon": [], "guest": ["change_invite", "create_room", "hears", "here", "join_room", "leave_room", "remove_member"]}


def test_only_members_hear_a_room_and_a_removed_person_hears_nothing(r):
    x = r["outsiders"]
    assert x["hear"] == [True, 0, 0] and x["private"]
    assert x["after"] == [0, 0, 0, True, True, 0] and x["told"] == "{}", "the new channel's name is not told on the old one"


def test_entries_are_numbered_by_the_server_and_count_once(r):
    x = r["entries"]
    assert x["first"] == {"how": "ok", "seq": 1} and x["again"] == {"how": "again", "seq": 1} and x["late"]["how"] == x["gap"]["how"] == "late" and x["outsider"] == {"how": "no"}
    assert x["numbers"] == list(range(2, 12)) and x["whole"] and x["live"] and x["fast"] == "slow" and x["big"] == "no:"
    assert x["newcomer"] == [700, 700, 4], "a newcomer reads each entry once, 200 at a time"


def test_rooms_are_deleted_in_time_with_everything_in_them(r):
    x = r["time"]
    assert {y["kind"]: y["days"] for y in x["keep"]} in ({"match": 30, "party": 30, "club": 365}, {"match": 30, "party": 30, "club": 366})
    assert x["renewed"] == 30 and x["closed"] == ["no", "gone", 0, "no"] and x["due"] and x["left"] == [1] * 5
    assert x["deletedHost"] and x["anonymised"] == 1


def test_the_script_for_the_real_project_waits_for_limits_and_cleans_up(r):
    x = r["script"]
    assert x["wrong"] == [1, True] and x["code"] == 0 and x["said"].count("PASS") == 2 and x["waited"] and x["left"] == 0


def test_pictures_go_before_their_room_and_a_failure_keeps_the_room():
    code = f"import {{ tidy }} from {json.dumps((ROOT / 'supabase/functions/tidy/tidy.js').as_uri())};" + """
      const make = stuck => { const files = { a: Array.from({ length: 1500 }, (_, i) => ({ name: `${i}.jpg` })), b: [] }, rooms = ['a', 'b'], log = [];
        return { files, rooms, log, rpc: async () => ({ data: [...rooms] }), storage: { from: () => ({ list: async (r, { limit }) => ({ data: files[r].slice(0, limit) }), remove: async p => { if (stuck === 'error') return { error: { message: 'down' } }; if (!stuck) files.a.splice(0, p.length); log.push(p.length); return { data: p }; } }) },
          from: () => ({ delete: () => ({ eq: async (k, id) => { log.push(id); rooms.splice(rooms.indexOf(id), 1); return {}; } }) }) }; };
      const db = make(), done = await tidy(db), out = [done, db.log, db.rooms]; for (const how of ['error', 'silent']) { const d = make(how); out.push([await tidy(d).then(() => 'fine', e => e.message), d.rooms]); } console.log(JSON.stringify(out));"""
    x = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert x.returncode == 0, x.stderr
    assert json.loads(x.stdout) == [{"rooms": 2, "pictures": 1500}, [1000, 500, "a", "b"], [], ["down", ["a", "b"]], ["a picture is still there after deleting it", ["a", "b"]]]


def test_no_secret_key_is_in_the_repository_or_the_built_site():
    tracked = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split("\0")
    files = [ROOT / f for f in tracked if f and not f.endswith((".png", ".jpg", ".woff2", ".zip", ".ico"))] + [p for p in (ROOT / "dist").rglob("*") if p.suffix in {".js", ".html", ".css", ".json"}]
    found = [str(p) for p in files if p.is_file() and re.search(rb"sb_secret_[A-Za-z0-9_-]{10}|eyJhbGciOi[\w-]{10,}\.[\w-]{20,}\.", p.read_bytes())]
    assert found == []


def test_the_old_server_code_cannot_be_deployed_by_accident():
    """Supabase's tools take what is in migrations and functions. The old code lives elsewhere, for its tests only."""
    assert [p.name for p in (ROOT / "supabase/migrations").iterdir()] == [p.name for p in (ROOT / "supabase/migrations").glob("*_rooms.sql")] and [p.name for p in (ROOT / "supabase/functions").iterdir()] == ["tidy"]
    assert "[A-Z]{6}" not in SQL.read_text(encoding="utf-8")
