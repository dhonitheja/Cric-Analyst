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
STEPS = sorted((ROOT / "supabase/migrations").glob("*.sql"))
SQL = Path(os.environ.get("ROOMS_SQL", STEPS[0]))


@pytest.fixture(scope="module")
def client():
    """Started first and read last: most of it is waiting."""
    return subprocess.Popen(["node", ROOT / "tests/rooms_client.mjs"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", cwd=ROOT)


@pytest.fixture(scope="module")
def r(tmp_path_factory, client):
    if not (MODULES / "embedded-postgres").exists():
        pytest.skip("embedded-postgres is not installed")
    whole = tmp_path_factory.mktemp("sql") / "all.sql"          # every step, as a project gets them. Another file is tested alone
    whole.write_text("\n".join(p.read_text(encoding="utf-8") for p in ([SQL] if "ROOMS_SQL" in os.environ else STEPS)), encoding="utf-8")
    x = subprocess.run(["node", ROOT / "tests/rooms.mjs", MODULES.as_posix(), whole, tmp_path_factory.mktemp("pg") / "data", ROOT.as_posix()], capture_output=True, text=True, encoding="utf-8", timeout=180)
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
    assert x["backAgain"] == 1 and x["inAndOut"] == 1, "coming back takes no use from the others"
    assert x["guessing"] == x["flood"] == "slow" and x["odd"] == "bad"


def test_outsiders_read_nothing_and_no_browser_writes(r):
    x, no = r["outsiders"], "no: permission denied"
    assert x["member"][:2] + x["member"][3:4] == [1, 2, 1] and all(x["member"][i].startswith(no) for i in (2, 4, 5))
    assert x["outsider"][:2] + x["outsider"][3:4] == [0, 0, 0] and all(x["outsider"][i].startswith(no) for i in (2, 4, 5))
    assert all(y.startswith(no) for y in x["anon"]) and all(x["writes"]) and x["untouched"] and x["pictures"] == [1, 0]
    assert x["noRls"] == x["writable"] == x["loose"] == [] and x["calls"] == {"anon": [], "guest": ["change_invite", "cheer", "create_room", "enter_room", "hears", "here", "join_room", "leave_room", "my_rooms", "pass_host", "remove_member"]}


def test_only_members_hear_a_room_and_a_removed_person_hears_nothing(r):
    x = r["outsiders"]
    assert x["hear"] == [True, 0, 0] and x["private"]
    assert x["after"] == [0, 0, 0, True, True, 0] and x["told"] == "{}", "the new channel's name is not told on the old one"


def test_entries_are_numbered_by_the_server_and_count_once(r):
    x = r["entries"]
    assert x["first"] == {"how": "ok", "seq": 1} and x["again"] == {"how": "again", "seq": 1} and x["late"]["how"] == x["gap"]["how"] == "late" and x["outsider"] == {"how": "no"}
    assert x["tabs"] == ["elsewhere", "elsewhere", "again"], "the server itself refuses a window that was replaced"
    assert x["numbers"] == list(range(2, 12)) and x["whole"] and x["live"] and x["fast"] == "slow" and x["big"] == "no:"
    assert x["newcomer"] == [700, 700, 4], "a newcomer reads each entry once, 200 at a time"


def test_rooms_are_deleted_in_time_with_everything_in_them(r):
    x = r["time"]
    assert {y["kind"]: y["days"] for y in x["keep"]} in ({"match": 30, "party": 30, "club": 365}, {"match": 30, "party": 30, "club": 366})
    assert x["renewed"] == 30 and x["closed"] == ["no", "gone", 0, "no"] and x["due"] and x["left"] == [1] * 5
    assert x["deletedHost"] and x["anonymised"] == 1


def test_the_script_for_the_real_project_waits_for_limits_and_cleans_up(r):
    x = r["script"]
    assert x["wrong"] == [1, True] * 3 and x["code"] == 0 and x["said"].count("PASS") == 6 and "FAIL" not in x["said"] and x["waited"] and x["left"] == 0, x["said"]
    code, said = x["brief"]
    assert code == 0 and said.count("PASS") == 18 and "FAIL" not in said and said.count("SKIP") == 1, said


def test_undo_leaves_nothing_behind_and_can_be_followed_by_a_new_installation(r):
    assert r["undo"] == {"kept": True, "still": 1, "extra": [], "missing": [], "again": 1}, "all of it or nothing, and not while there are pictures"


def test_the_third_step_alone_can_be_taken_back_and_put_on_again(r):
    assert r["unseal"] == {"early": 'The step "sealed" is not installed here. Nothing was changed.', "changed": True, "extra": [], "missing": [], "same": True}


def test_limits_count_the_network_too_and_never_keep_an_address(r):
    x = r["limits"]
    assert x["college"] == ["gone", "slow", "slow", "gone"], "the 200th try, one too many, the same with a made-up address, and somebody on another network"
    assert x["ipv6"] == [True, True] and x["unknown"] and x["address"] == 0 and x["forgotten"] == 0
    assert x["name"] == "Asha" and x["names"] == ["Guest", "Guest", "Guest", "x" * 24, "నేను రవి", "Guest", "Guest", "Guest", "क्\u200dष"]


def test_nobody_can_fill_the_database_or_keep_it_busy(r):
    x = r["limits"]
    assert x["pace"] == [48, "slow"] and x["tally"] == {"entries": 12, "bytes": 12 * len('{"k": "x"}')}, "a person 12 entries in 10 seconds, a room 48"
    assert x["day"] == ["enough", "enough", "ok"] and x["space"] == ["full", "no: "] and x["brake"] == ["busy", 32], "a full database takes no new rooms and keeps the old ones going"
    assert x["everything"] == [0, True, True], "a stranger who asks for everything is told quickly that there is nothing"


def test_guest_accounts_without_a_room_are_deleted(r):
    assert r["limits"]["guests"] == [2, 5], "not those in a room, not permanent accounts, not new ones, not one used today"


def test_the_real_client_on_a_bad_line(client):
    said, errors = client.communicate(timeout=60)
    assert client.returncode == 0, errors
    x = json.loads(said.strip().splitlines()[-1])
    assert x["offline"] == [False, "live", "ok"], "opened without a line, it still plays when the line is back"
    assert x["closedOnce"] == ["live", 1, True, True] and x["oldNews"] == [False, "ok"]
    assert x["opened"] == ["elsewhere", "B"] and x["hanging"] == ["live", "ok"], "a window opened long ago does not push a newer one aside, and a request that hangs is given up"
    assert x["maybe"] == [{"how": "elsewhere", "maybe": True}, {"how": "elsewhere", "maybe": False}], "an action that went out without an answer is not called undone"
    assert x["closing"][0] <= 8 and x["closing"][1] <= 3, "a server that closes the channel again and again is not flooded"
    assert x["account"] == ["try again", "old", "new"], "a bad line never replaces somebody's account"
    assert x["loud"] == []


def test_a_lost_connection_loses_and_doubles_nothing(r):
    x = r["windows"]
    assert x["cut"] == "connecting" and x["held"] == 1 and x["sentLater"] == "ok" and x["caughtUp"] == [452, 452]
    assert x["noAnswer"] == "again" and x["once"] == 1, "two answers were lost, and the action still counts once"
    assert x["jumbled"] == 459, "live messages lost, doubled and out of order"


def test_only_one_window_of_a_person_plays(r):
    x = r["windows"]
    assert x["older"] == "elsewhere" and x["newer"] == "ok" and x["asleep"] == ["live", "ok", "elsewhere"] and x["ghosts"] == 0
    assert x["lateRetry"] == [True, False, True], "a request repeated after its answer was lost takes nothing back"
    assert x["oneOfMany"] == 1 and x["seats"] == [0, 1]
    assert x["removed"] == [1, "closed"] and x["closed"]


def test_joining_over_a_slow_line_costs_at_most_two_copies(r):
    """The same limit as test_joining_over_a_slow_network_costs_at_most_two_copies, for the new rooms. That one stays until clubs and parties use them."""
    assert 1 <= r["windows"]["copies"] <= 2.00


def test_watching_reactions_and_banter_can_be_added_later(r):
    x = r["later"]
    assert x["same"] and x["next"] == "ok" and x["untouched"] == [2, [0, 1], "ok"], "the players notice nothing"
    assert x["fanReads"] == 2 and x["fanActs"] == ["no", "no", "full"], "watchers see the match and cannot touch it"
    assert x["cheer"] == [True, True, "no", "no"] and x["banter"] == [1, 1, 0] and x["hear"] == [True, 0, 0, True] and x["said"] == ["banter", "entry", "reaction"] and x["gone"] == 0


def test_guests_and_invitation_links():
    code = f"import {{ guest }} from {json.dumps((ROOT / 'src/rooms/guest.js').as_uri())}; import {{ invitationIn, invitationLink }} from {json.dumps((ROOT / 'src/rooms/invite.js').as_uri())};" + """
      let session = null, made = 0, line = Promise.resolve(); Object.defineProperty(globalThis, 'navigator', { value: { locks: { request: (_, f) => (line = line.then(f)) } }, configurable: true });
      const db = { auth: { getSession: async () => ({ data: { session } }), signInAnonymously: async ({ options }) => { await new Promise(r => setTimeout(r, 20)); if (options.captchaToken !== 'token') return { error: new Error('captcha') }; const user = { id: `g${++made}` }; session = { user }; return { data: { user } }; } } };
      const both = await Promise.all([guest(db, async () => 'token'), guest(db, async () => 'token')]), i = 'ab'.repeat(16); session = null; const refused = await guest(db, async () => 'wrong').then(() => 'in', e => e.message);
      const link = invitationLink('https://x.test/game.html?a=1#old', i); console.log(JSON.stringify([both, made, refused, link, invitationIn(new URL(link).hash), ['#invite=QWERTY', '#room=QWERTY', '', `#invite=${i}x`].map(invitationIn)]));"""
    x = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert x.returncode == 0, x.stderr
    i = "ab" * 16
    assert json.loads(x.stdout) == [["g1", "g1"], 1, "captcha", f"https://x.test/game.html?a=1#invite={i}", i, [None] * 4]


def test_creating_and_joining_a_club_is_ready_and_refuses_while_paused():
    code = f"import {{ createClub, joinClub }} from {json.dumps((ROOT / 'src/rooms/club.js').as_uri())};" + """
      const db = why => { const asked = []; return { asked, auth: { getSession: async () => { asked.push('session'); return { data: { session: { user: { id: 'g1' } } } }; } }, rpc: async (f, a) => { asked.push([f, a]); return why === 'down' ? { error: new Error('down') } : { data: why ? { why } : { room: 'r', seat: 0, topic: 't' } }; } }; };
      const human = async () => 'token', link = `https://x.test/community.html#invite=${'ab'.repeat(16)}`, no = e => e.message, shut = db(), open = db();
      const paused = [await createClub(shut, human, { name: 'Asha' }).catch(no), await joinClub(shut, human, { link, name: 'Asha' }).catch(no), shut.asked];
      const made = await createClub(open, human, { name: 'Asha' }, false), joined = await joinClub(open, human, { link: ` ${link} `, name: 'Dev' }, false), old = db(), wrong = [];
      for (const l of ['', 'QWERTY', 'https://x.test/community.html#join-QWERTY', link + 'x']) wrong.push((await joinClub(old, human, { link: l, name: 'Dev' }, false)).say.slice(0, 17));
      const said = []; for (const w of ['slow', 'busy', 'full', 'gone', 'removed', 'bad', 'new reason']) said.push((await createClub(db(w), human, { name: 'A' }, false)).say);
      console.log(JSON.stringify({ paused, made, joined, asked: open.asked.filter(Array.isArray), wrong, old: old.asked, said, down: await createClub(db('down'), human, { name: 'A' }, false).catch(no) }));"""
    x = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert x.returncode == 0, x.stderr
    r = json.loads(x.stdout)
    assert r["paused"] == ["paused", "paused", []], "nothing may be sent while paused"
    assert r["made"] == r["joined"] == {"room": "r", "seat": 0, "topic": "t"}
    assert r["asked"] == [["create_room", {"what_kind": "club", "my_name": "Asha"}], ["join_room", {"invitation": "ab" * 16, "my_name": "Dev"}]]
    assert r["wrong"] == ["That is not an in"] * 4 and r["old"] == [] and all(r["said"]) and r["said"][5] == r["said"][6] and r["down"] == "down"


def test_the_new_rooms_are_behind_one_switch_and_not_in_the_built_site():
    """The pages for them are in src. ROOMS is null, so the build leaves them out. dev/friends.mjs sets it in its own server, and nothing else does."""
    config = (ROOT / "vite.config.js").read_text(encoding="utf-8")
    assert "dev/" not in config and "rooms" not in config
    used = [p for p in (ROOT / "src").rglob("*.js*") if p.parent.name != "rooms" and re.search(r"rooms/(room|guest|club|live|useRoom)", p.read_text(encoding="utf-8"))]
    assert sorted(p.name for p in used) == ["Adda.jsx", "Clubhouse.jsx", "useHall.js"]
    switch = (ROOT / "src/shared/paused.js").read_text(encoding="utf-8")
    assert "export const PAUSED = true;" in switch and "export const ROOMS = null;" in switch
    assert "ROOMS ? <Clubhouse /> : PAUSED ? <Closed />" in (ROOT / "src/community/main.jsx").read_text(encoding="utf-8") and "!ROOMS && PAUSED ? <Closed />" in (ROOT / "src/adda/main.jsx").read_text(encoding="utf-8")
    built = [p for p in (ROOT / "dist").rglob("*") if p.suffix in {".js", ".html"}]
    assert built and [p.name for p in built if re.search(rb"enter_room|create_room|leave_room|pass_host|what_kind|turnstile|rooms-invites|local-publishable", p.read_bytes())] == []


def test_pictures_go_before_their_room_and_one_failure_holds_up_nobody():
    code = f"import {{ tidy }} from {json.dumps((ROOT / 'supabase/functions/tidy/tidy.js').as_uri())};" + """
      const make = stuck => { const files = { a: Array.from({ length: 1500 }, (_, i) => ({ name: `${i}.jpg` })), b: [] }, rooms = ['a', 'b'], log = [];
        return { files, rooms, log, rpc: async (name, a) => (name === 'forget_guests' ? { data: 3 } : { data: rooms.filter(r => !a.but.includes(r)) }), storage: { from: () => ({ list: async (r, { limit }) => ({ data: files[r].slice(0, limit) }), remove: async p => { if (stuck === 'error') return { error: { message: 'down' } }; if (!stuck) files.a.splice(0, p.length); log.push(p.length); return { data: p }; } }) },
          from: () => ({ delete: () => ({ eq: async (k, id) => { log.push(id); rooms.splice(rooms.indexOf(id), 1); return {}; } }) }) }; };
      const db = make(), done = await tidy(db), out = [done, db.log, db.rooms]; for (const how of ['error', 'silent']) { const d = make(how); out.push([await tidy(d).then(() => 'fine', e => e.message), d.rooms]); } console.log(JSON.stringify(out));"""
    x = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=30)
    assert x.returncode == 0, x.stderr
    failed = "1 rooms could not be deleted, 1 were: "
    assert json.loads(x.stdout) == [{"rooms": 2, "pictures": 1500, "guests": 3}, [1000, 500, "a", "b"], [], [failed + "down", ["a"]], [failed + "a picture is still there after deleting it", ["a"]]]


def test_stopping_the_script_by_hand_deletes_every_account():
    code = """
      import http from 'node:http'; let made = 0; const there = new Set();
      const server = http.createServer(async (q, a) => { let t = ''; for await (const c of q) t += c; let out = {};
        if (q.method === 'DELETE') there.delete(q.url.split('/').at(-1)); else if (q.url.endsWith('/admin/users')) { await new Promise(r => setTimeout(r, 30)); there.add(`u${++made}`); out = { id: `u${made}` }; if (made === 7) setTimeout(() => process.emit('SIGINT'), 45); }
        else if (q.url.endsWith('generate_link')) out = { hashed_token: 't' }; else out = { access_token: 'x' }; a.end(JSON.stringify(out)); });
      await new Promise(r => server.listen(0, '127.0.0.1', r)); Object.assign(process.env, { SUPABASE_URL: `http://127.0.0.1:${server.address().port}`, SUPABASE_PUBLISHABLE_KEY: 'open', SUPABASE_SECRET_KEY: 'secret' }); process.argv[2] = '127';
      process.on('exit', c => console.log(JSON.stringify([c, made >= 7 && made < 12, there.size])));""" + f" await import({json.dumps((ROOT / 'scripts/seat_race.mjs').as_uri())});"
    x = subprocess.run(["node", "--input-type=module", "-"], input=code, capture_output=True, text=True, encoding="utf-8", timeout=30, cwd=ROOT)
    assert json.loads(x.stdout.strip().splitlines()[-1]) == [1, True, 0], x.stdout + x.stderr


def test_no_secret_key_is_in_the_repository_or_the_built_site():
    tracked = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split("\0")
    files = [ROOT / f for f in tracked if f and not f.endswith((".png", ".jpg", ".woff2", ".zip", ".ico"))] + [p for p in (ROOT / "dist").rglob("*") if p.suffix in {".js", ".html", ".css", ".json"}]
    found = [str(p) for p in files if p.is_file() and re.search(rb"sb_secret_[A-Za-z0-9_-]{10}|eyJhbGciOi[\w-]{10,}\.[\w-]{20,}\.", p.read_bytes())]
    assert found == []


def test_the_old_server_code_cannot_be_deployed_by_accident():
    """Supabase's tools take what is in migrations and functions. The old code lives elsewhere, for its tests only."""
    assert sorted(p.name for p in (ROOT / "supabase/migrations").iterdir()) == ["20261229000000_rooms.sql", "20261230000000_clubs.sql", "20261231000000_sealed.sql"] and sorted(p.name for p in (ROOT / "supabase/functions").iterdir()) == ["act", "tidy"]
    assert "[A-Z]{6}" not in SQL.read_text(encoding="utf-8")
