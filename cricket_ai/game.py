"""Serve the two-player cricket game to people on the same Wi-Fi.

    python -m cricket_ai.game            # then open the address it prints

The server only passes messages between the two players of a room and keeps them, so a refreshed page can catch up.
All cricket is in web/sim.js. Standard library only: messages arrive by POST and go out as server-sent events.
"""
import argparse
import json
import secrets
import socket
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

WEB = Path(__file__).resolve().parent.parent / "web"
LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ"          # no I, L or O, which are easy to misread
MAX_BODY, MAX_MESSAGES, MAX_ROOMS, IDLE = 64_000, 4_000, 40, 3 * 3600


class Room:
    def __init__(self):
        self.seed = secrets.randbelow(2**31)
        self.tokens: list[str] = []            # one secret per seat
        self.log: list[str] = []
        self.here = [0, 0]                     # open pages per seat
        self.used = time.time()
        self.changed = threading.Condition()


class Rooms:
    def __init__(self):
        self.all: dict[str, Room] = {}
        self.lock = threading.Lock()

    def create(self) -> tuple[str, str] | None:
        with self.lock:
            now = time.time()
            self.all = {c: r for c, r in self.all.items() if any(r.here) or now - r.used < IDLE}
            if len(self.all) >= MAX_ROOMS:
                return None
            code = next(c for c in iter(lambda: "".join(secrets.choice(LETTERS) for _ in range(4)), None) if c not in self.all)
            self.all[code] = Room()
        return code, self.join(code)

    def join(self, code: str) -> str | None:
        """A token for the next free seat, or None when the room is missing or full."""
        room = self.all.get(code)
        if room is None:
            return None
        with room.changed:
            if len(room.tokens) == 2:
                return None
            room.tokens.append(secrets.token_urlsafe(12))
            room.changed.notify_all()
            return room.tokens[-1]


class Handler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    disable_nagle_algorithm = True             # small messages must leave at once

    def __init__(self, *args, rooms: Rooms, **kw):
        self.rooms = rooms
        super().__init__(*args, **kw)

    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def list_directory(self, path):
        self.send_error(404)

    def reply(self, status: int, body: dict):
        raw = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def seat(self, query: dict) -> tuple[Room | None, int]:
        room, token = self.rooms.all.get(query.get("room", "")), query.get("token", "")
        for i, t in enumerate(room.tokens if room else []):
            if secrets.compare_digest(t.encode(), token.encode()):
                return room, i
        return None, -1

    def do_POST(self):
        try:
            size = int(self.headers.get("Content-Length", ""))
        except ValueError:
            size = -1
        if not 0 <= size <= MAX_BODY:
            self.close_connection = True       # the body was not read, so this connection cannot be reused
            return self.reply(413, {"error": "Message too large."})
        raw = self.rfile.read(size)
        # Browsers only let another site send JSON after asking permission, which this server never gives.
        if self.headers.get_content_type() != "application/json":
            return self.reply(415, {"error": "Send JSON."})
        url = urlsplit(self.path)
        query = {k: v[0] for k, v in parse_qs(url.query).items()}
        if url.path == "/api/create":
            made = self.rooms.create()
            if not made:
                return self.reply(503, {"error": "Too many matches are open. Try again later."})
            return self.reply(200, {"room": made[0], "token": made[1], "seat": 0, "address": address(self.server.server_port)})
        if url.path == "/api/join":
            code = query.get("room", "")
            token = self.rooms.join(code)
            if not token:
                full = code in self.rooms.all
                return self.reply(409 if full else 404, {"error": "That match already has two players." if full else "No match has that code."})
            return self.reply(200, {"room": code, "token": token, "seat": 1})
        if url.path == "/api/send":
            room, seat = self.seat(query)
            if room is None:
                return self.reply(403, {"error": "You are not in this match."})
            try:
                message = json.loads(raw)
                assert isinstance(message, dict)
            except (ValueError, AssertionError, RecursionError):
                return self.reply(400, {"error": "Not a message."})
            with room.changed:
                if len(room.log) >= MAX_MESSAGES:
                    return self.reply(409, {"error": "This match is full. Start a new one."})
                room.log.append(json.dumps(message | {"by": seat}))
                room.used = time.time()
                room.changed.notify_all()
            return self.reply(200, {})
        self.reply(404, {"error": "Not found."})

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path != "/api/events":
            return super().do_GET()
        room, seat = self.seat({k: v[0] for k, v in parse_qs(url.query).items()})
        if room is None:
            return self.reply(403, {"error": "You are not in this match."})
        last = self.headers.get("Last-Event-ID", "")
        self.close_connection = True
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        self.stream(room, seat, int(last) + 1 if last.isdecimal() else 0)

    def stream(self, room: Room, seat: int, sent: int):
        """Everything said so far, then each new message as it comes. who: which seats are taken and connected."""
        with room.changed:
            room.here[seat] += 1
            room.changed.notify_all()
        who, first = None, True
        try:
            while True:
                with room.changed:
                    state = lambda: [len(room.tokens), *(n > 0 for n in room.here)]
                    room.changed.wait_for(lambda: len(room.log) > sent or state() != who, timeout=None if first else 5)
                    new, now, total = room.log[sent:], state(), len(room.log)
                out = ""
                if first:
                    out += f"event: start\ndata: {json.dumps({'seed': room.seed, 'seat': seat, 'old': total})}\n\n"
                for i, m in enumerate(new, sent):
                    out += f"id: {i}\ndata: {m}\n\n"
                if now != who:
                    out += f"event: who\ndata: {json.dumps(now)}\n\n"
                self.wfile.write((out or ": still here\n\n").encode())
                who, sent, first = now, max(sent, total), False
        except OSError:                        # the page was closed
            pass
        finally:
            with room.changed:
                room.here[seat] -= 1
                room.changed.notify_all()


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, request, client_address):
        pass                                   # a phone that drops off Wi-Fi is not worth a traceback


def address(port: int) -> str:
    """This computer's address on the Wi-Fi. Connecting a UDP socket sends nothing; it only picks the route."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect(("192.0.2.1", 9))
            host = s.getsockname()[0]
        except OSError:
            host = "127.0.0.1"
    return f"http://{host}:{port}/game.html"


def make_server(host: str, port: int) -> Server:
    return Server((host, port), partial(Handler, rooms=Rooms(), directory=str(WEB)))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--port", type=int, default=5520)
    ap.add_argument("--only-here", action="store_true", help="accept players on this computer only")
    a = ap.parse_args()
    server = make_server("127.0.0.1" if a.only_here else "0.0.0.0", a.port)
    print(f"On this computer: http://127.0.0.1:{a.port}/game.html", flush=True)
    if not a.only_here:
        print(f"For your friend, on the same Wi-Fi: {address(a.port)}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
