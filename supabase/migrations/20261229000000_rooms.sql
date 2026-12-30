-- Rooms kept by the server: friends' matches, clubs and Auction Adda parties. One rule: a browser asks, the server decides, everybody hears
-- the same numbered list. Browsers can read the rooms they are in and write nothing. Tested in tests/test_rooms.py on a real PostgreSQL.

create schema private;                       -- not reachable through the site's API
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

/* ---------- tables ---------- */
create table private.kinds (
  kind text primary key,
  size smallint not null,                    -- people
  keep interval not null,                    -- a room is deleted this long after its last entry or newcomer
  invited interval not null,                 -- how long an invitation works
  most integer not null,                     -- bytes of entries. The Free plan's whole database holds 500 MB
  unique (kind, size)
);
insert into private.kinds values
  ('match', 2, '30 days', '24 hours', 2000000),
  ('club', 10, '12 months', '7 days', 10000000),
  ('party', 20, '30 days', '24 hours', 5000000);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  size smallint not null,
  host uuid references auth.users (id) on delete set null,
  topic uuid not null unique default gen_random_uuid(),         -- the live channel's name. A new one whenever somebody goes
  last_seq integer not null default 0,
  bytes integer not null default 0,                             -- of entries, for the limit of its kind
  made timestamptz not null default now(),
  dies_at timestamptz not null,
  unique (id, size),
  foreign key (kind, size) references private.kinds (kind, size)
);
create index rooms_dies on public.rooms (dies_at);

-- A seat is a place in the room. Too many people cannot be stored, whatever a function does wrong: seats are unique and below the size.
create table public.members (
  room uuid not null,
  who uuid not null references auth.users (id) on delete cascade,
  size smallint not null,
  seat smallint check (seat >= 0 and seat < size),              -- null: not here now
  name text not null check (char_length(name) between 1 and 24), -- the only place for names. Entries say "who", so a deleted account takes its name along
  tab uuid,                                                     -- the window that plays. One person, one seat, one window
  turn integer not null default 0,                              -- how often that has changed
  banned boolean not null default false,
  joined timestamptz not null default now(),
  primary key (room, who),
  unique (room, seat),
  check (not banned or seat is null),
  foreign key (room, size) references public.rooms (id, size) on delete cascade
);
create index members_who on public.members (who);

create table public.invites (
  hash bytea primary key,                                       -- the invitation itself is shown once and never stored
  room uuid not null references public.rooms (id) on delete cascade,
  expires_at timestamptz not null,
  uses_left smallint not null check (uses_left >= 0),
  cancelled_at timestamptz
);
create index invites_room on public.invites (room);

create table public.events (
  room uuid not null references public.rooms (id) on delete cascade,
  seq integer not null check (seq > 0),
  who uuid references auth.users (id) on delete set null,
  request uuid not null,
  at timestamptz not null default clock_timestamp(),
  body jsonb not null check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 4000),
  primary key (room, seq),
  unique (room, who, request)                                   -- the same action sent twice counts once
);
create index events_pace on public.events (who, at);

-- What nobody may know yet: the match's randomness and sealed predictions. No browser can read it.
create table public.secrets (room uuid primary key references public.rooms (id) on delete cascade, body jsonb not null check (octet_length(body::text) <= 8000));

-- What one person wrote in a day, for the limit.
create table private.days (who uuid not null, day date not null, entries integer not null, bytes integer not null, primary key (who, day));

-- Attempts, for the limits. "net" stands for the caller's network: a salted hash, never the address. Deleted after a day.
create table public.tries (who uuid not null, net bytea not null, what text not null, at timestamptz not null default clock_timestamp());
create index tries_who on public.tries (who, what, at);
create index tries_net on public.tries (net, what, at);
create table private.settings (
  salt bytea not null default uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()),
  most_bytes bigint not null default 350000000                  -- a brake: above this the database takes no new rooms, so that those there keep working. Raise it with a larger plan
);
insert into private.settings default values;

/* ---------- who may read what ---------- */
create function private.here(in_room uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members m join public.rooms r on r.id = m.room where m.room = in_room and m.who = auth.uid() and m.seat is not null and r.dies_at > now())
$$;
-- For the rules on tables: asked once for each request, not once for each row. Otherwise any guest could keep the server busy by asking for everything.
create function private.my_rooms() returns setof uuid language sql stable security definer set search_path = '' as $$
  select m.room from public.members m join public.rooms r on r.id = m.room where m.who = auth.uid() and m.seat is not null and r.dies_at > now()
$$;
create function private.hears(channel text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.rooms r where 'room:' || r.topic = channel and private.here(r.id))
$$;

alter table public.rooms enable row level security;
alter table public.members enable row level security;
alter table public.invites enable row level security;            -- no policy: nobody reads it
alter table public.events enable row level security;
alter table public.secrets enable row level security;            -- no policy: nobody reads it
alter table public.tries enable row level security;              -- no policy: nobody reads it
alter table private.kinds enable row level security;             -- no policy: nobody reads it
alter table private.settings enable row level security;          -- no policy: nobody reads it
alter table private.days enable row level security;              -- no policy: nobody reads it
create policy "members read their room" on public.rooms for select to authenticated using (id = any (array(select private.my_rooms())));
create policy "members see each other" on public.members for select to authenticated using (room = any (array(select private.my_rooms())));
create policy "members read the entries" on public.events for select to authenticated using (room = any (array(select private.my_rooms())));

revoke all on public.rooms, public.members, public.invites, public.events, public.secrets, public.tries from public, anon, authenticated;
grant select on public.rooms, public.events to authenticated;
grant select (room, who, seat, name, joined) on public.members to authenticated;
grant select, delete on public.rooms to service_role;
grant select on public.members, public.events, public.secrets, public.tries to service_role;

-- Listening only. There is no policy for sending, so nobody can speak on a channel except the database.
create policy "members hear their room" on realtime.messages for select to authenticated using (extension = 'broadcast' and (select private.hears(realtime.topic())));

-- Pictures: a private place, <room>/<hash>.jpg. Members may look. Only server functions put anything there.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('rooms', 'rooms', false, 120000, array['image/jpeg']) on conflict (id) do nothing;
create policy "members see their room's pictures" on storage.objects for select to authenticated
  using (bucket_id = 'rooms' and split_part(name, '/', 1) = any (array(select r::text from private.my_rooms() r)));

/* ---------- parts used below ---------- */
-- The only way anything is said aloud. Later listeners, such as people watching, are added here and nowhere else.
create function private.tell(r public.rooms, what text, body jsonb) returns void language sql security definer set search_path = '' as $$
  select realtime.send(body, what, 'room:' || r.topic, true)
$$;

-- The caller's network. "cf-connecting-ip" is written by Cloudflare in front of Supabase and replaces whatever a caller sends; the first address in
-- "x-forwarded-for" could be made up. One home has a whole /64 of IPv6 addresses, so that counts as one. Unknown: everybody unknown shares one limit.
create function private.net() returns bytea language plpgsql stable security definer set search_path = '' as $$
declare a inet;
begin
  begin a := (nullif(current_setting('request.headers', true), '')::jsonb ->> 'cf-connecting-ip')::inet; exception when others then a := null; end;
  if family(a) = 6 then a := network(set_masklen(a, 64)); end if;
  if a is null then return '\x00'; end if;
  return (select sha256(salt || convert_to(host(a), 'UTF8')) from private.settings);
end $$;

-- Counts an attempt and says whether there were too many, by this person or from this network: new guest accounts are easy to make.
-- ponytail: the network's count takes no lock, so calls at the same instant can pass it by a few. A lock would make a whole college wait in line.
create function private.too_many(what_for text, most integer, most_net integer, inside interval) returns boolean language plpgsql security definer set search_path = '' as $$
declare n bytea := private.net(); since timestamptz := clock_timestamp() - inside;
begin
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || what_for, 0));
  if (select count(*) from public.tries where who = auth.uid() and what = what_for and at > since) >= most
    or (select count(*) from public.tries where net = n and what = what_for and at > since) >= most_net then return true; end if;
  insert into public.tries (who, net, what) values (auth.uid(), n, what_for);
  return false;
end $$;

-- A name as others may see it: without line breaks, invisible signs or signs that turn the text around. Two joining signs that Telugu and Hindi need may stay,
-- but not alone.
create function private.name(given text) returns text language sql immutable set search_path = '' as $$
  select case when n ~ '[^ \u200c\u200d\ufe00-\ufe0f]' then n else 'Guest' end from (select btrim(left(btrim(regexp_replace(regexp_replace(coalesce(given, ''),
    '[\u0001-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u180b-\u180e\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\u2800\u3164\ufeff\uffa0\U000e0000-\U000e0fff]', '', 'g'),
    '[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]', ' ', 'g')), 24)) n) x
$$;

-- 128 random bits, shown once. An earlier invitation to the same room stops working.
create function private.invite(to_room uuid) returns text language plpgsql security definer set search_path = '' as $$
declare token text := encode(substr(sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid())), 1, 16), 'hex');
begin
  update public.invites set cancelled_at = clock_timestamp() where room = to_room and cancelled_at is null;
  insert into public.invites (hash, room, expires_at, uses_left)
    select sha256(convert_to(token, 'UTF8')), r.id, clock_timestamp() + k.invited, r.size - 1 from public.rooms r join private.kinds k using (kind) where r.id = to_room;
  return token;
end $$;

-- Whenever somebody comes or goes, however that happened (leaving, removal, a deleted account). When somebody goes, the live channel gets a new
-- name: permission is checked only on connecting, so the old name could still be heard. Those who stay read the new name from their room.
create function private.moved() returns trigger language plpgsql security definer set search_path = '' as $$
declare r public.rooms; gone uuid;
begin
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and old.seat is null) then
    if new.seat is not null then select * into r from public.rooms where id = new.room; perform private.tell(r, 'members', '{}'); end if;
    return null;
  end if;
  if old.seat is null or (tg_op = 'UPDATE' and new.seat is not null) then return null; end if;
  select * into r from public.rooms where id = old.room for update;
  if not found then return null; end if;                        -- the whole room is being deleted
  gone := old.who;
  update public.rooms set topic = gen_random_uuid(),
    host = case when r.host is null or r.host = gone then (select who from public.members where room = r.id and seat is not null order by seat limit 1) else r.host end
    where id = r.id;
  perform private.tell(r, 'moved', '{}');                       -- said under the old name, without the new one
  return null;
end $$;
create trigger moved after insert or delete or update of seat on public.members for each row execute function private.moved();

/* ---------- what a signed-in guest may ask for ---------- */
-- Refusals come back as "why", not as errors: an error would undo the count of attempts.
create function public.create_room(what_kind text, my_name text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  if auth.uid() is null or not exists (select 1 from private.kinds where kind = what_kind) then return jsonb_build_object('why', 'bad'); end if;
  if private.too_many('create', 10, 60, '1 hour') then return jsonb_build_object('why', 'slow'); end if;
  if pg_database_size(current_database()) > (select most_bytes from private.settings) then return jsonb_build_object('why', 'busy'); end if;
  insert into public.rooms (kind, size, host, dies_at) select kind, size, auth.uid(), now() + keep from private.kinds where kind = what_kind returning * into r;
  insert into public.members (room, who, size, seat, name) values (r.id, auth.uid(), r.size, 0, private.name(my_name));
  return jsonb_build_object('room', r.id, 'seat', 0, 'topic', r.topic, 'invite', private.invite(r.id));
end $$;

create function public.join_room(invitation text, my_name text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.rooms; m public.members; i public.invites; free smallint;
begin
  if auth.uid() is null then return jsonb_build_object('why', 'bad'); end if;
  if private.too_many('join', 30, 200, '10 minutes') then return jsonb_build_object('why', 'slow'); end if;
  if invitation is null or invitation !~ '^[0-9a-f]{32}$' then return jsonb_build_object('why', 'gone'); end if;
  -- Everybody who wants a seat waits here, one behind the other. Everything below is read after the wait.
  select * into r from public.rooms where id = (select room from public.invites where hash = sha256(convert_to(invitation, 'UTF8'))) for update;
  if not found or r.dies_at <= clock_timestamp() then return jsonb_build_object('why', 'gone'); end if;
  select * into m from public.members where room = r.id and who = auth.uid();
  if m.banned then return jsonb_build_object('why', 'removed'); end if;
  if m.seat is not null then return jsonb_build_object('room', r.id, 'seat', m.seat, 'topic', r.topic); end if;
  select * into i from public.invites where hash = sha256(convert_to(invitation, 'UTF8'));
  if i.cancelled_at is not null or i.expires_at <= clock_timestamp() then return jsonb_build_object('why', 'gone'); end if;
  select s into free from generate_series(0, r.size - 1) s where not exists (select 1 from public.members where room = r.id and seat = s) order by s limit 1;
  if free is null then return jsonb_build_object('why', 'full'); end if;
  if m.who is null then                                         -- somebody new. Who was here before and left comes back without taking a use from the others
    if i.uses_left < 1 then return jsonb_build_object('why', 'gone'); end if;
    update public.invites set uses_left = uses_left - 1 where hash = i.hash;
  end if;
  update public.rooms set dies_at = now() + (select keep from private.kinds where kind = r.kind), host = coalesce(host, auth.uid()) where id = r.id;
  insert into public.members (room, who, size, seat, name) values (r.id, auth.uid(), r.size, free, private.name(my_name))
    on conflict (room, who) do update set seat = excluded.seat, name = excluded.name, tab = null, joined = now();
  return jsonb_build_object('room', r.id, 'seat', free, 'topic', r.topic);
end $$;

-- Where things stand, for a window that opens, comes back or looks whether it missed something.
-- after: "I want to play, and when I looked, the turn was this". Then this window plays from now on, and any other window or device of the same person only
-- shows the room. If the turn has moved on meanwhile, somebody else took over later, and nothing changes. So a request can be repeated when its answer was
-- lost, and a window that was replaced cannot take the game back without looking first.
create function public.enter_room(in_room uuid, this_tab uuid, after integer default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.rooms; m public.members;
begin
  if not private.here(in_room) or this_tab is null then return jsonb_build_object('why', 'no'); end if;
  if after is not null then
    if private.too_many('enter', 60, 600, '10 minutes') then return jsonb_build_object('why', 'slow'); end if;
    update public.members set tab = this_tab, turn = turn + 1 where room = in_room and who = auth.uid() and seat is not null and turn = after and tab is distinct from this_tab;
    if found then select * into r from public.rooms where id = in_room; perform private.tell(r, 'tab', jsonb_build_object('who', auth.uid(), 'tab', this_tab)); end if;
  end if;
  select * into m from public.members where room = in_room and who = auth.uid() and seat is not null;
  if not found then return jsonb_build_object('why', 'no'); end if;
  select * into r from public.rooms where id = in_room;
  return jsonb_build_object('kind', r.kind, 'seat', m.seat, 'host', r.host, 'topic', r.topic, 'last', r.last_seq, 'mine', m.tab is not distinct from this_tab, 'free', m.tab is null, 'turn', m.turn);
end $$;

create function public.leave_room(from_room uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.rooms where id = from_room for update;
  update public.members set seat = null where room = from_room and who = auth.uid() and seat is not null;
  return jsonb_build_object('ok', found);
end $$;

-- The host removes somebody. The invitation ends too: with it, the same person could come back as a new guest.
create function public.remove_member(from_room uuid, person uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.rooms where id = from_room and host = auth.uid() and dies_at > clock_timestamp() for update;
  if not found or person = auth.uid() then return jsonb_build_object('why', 'no'); end if;
  update public.members set seat = null, banned = true where room = from_room and who = person;
  if not found then return jsonb_build_object('why', 'no'); end if;
  update public.invites set cancelled_at = clock_timestamp() where room = from_room and cancelled_at is null;
  return jsonb_build_object('ok', true);
end $$;

-- A new invitation in place of the last one, or none at all.
create function public.change_invite(to_room uuid, cancel_only boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return jsonb_build_object('why', 'bad'); end if;
  if private.too_many('invite', 20, 100, '1 hour') and not cancel_only then return jsonb_build_object('why', 'slow'); end if;
  perform 1 from public.rooms where id = to_room and host = auth.uid() and dies_at > clock_timestamp() for update;
  if not found then return jsonb_build_object('why', 'no'); end if;
  if not cancel_only then return jsonb_build_object('invite', private.invite(to_room)); end if;
  update public.invites set cancelled_at = clock_timestamp() where room = to_room and cancelled_at is null;
  return jsonb_build_object('ok', true);
end $$;

/* ---------- what only server functions may do ---------- */
-- One entry, judged beforehand by the server function for this kind of room. "at_seq" is the number it judged for.
-- how: 'ok', 'again' (this action is already in, with its number), 'late' (something else got in first: judge again), 'elsewhere' (another window of
-- this person plays now), 'slow' (try again in a moment), 'enough' (for today), 'full' (this room has no space for more entries), or 'no' (not a member).
-- An account must be deleted with its rooms locked first, or by trying again: the deletion and an entry by the same person can wait for each other.
create function public.add_event(in_room uuid, person uuid, from_tab uuid, action uuid, at_seq integer, what jsonb, hidden jsonb default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.rooms; m public.members; n integer; t timestamptz; big integer := octet_length(what::text);
begin
  select * into r from public.rooms where id = in_room for update;
  t := clock_timestamp();                                       -- after the wait, so times never run backwards in a room
  if not found or r.dies_at <= t then return jsonb_build_object('how', 'no'); end if;
  select * into m from public.members where room = r.id and who = person and seat is not null;
  if not found then return jsonb_build_object('how', 'no'); end if;
  select seq into n from public.events where room = r.id and who = person and request = action;
  if found then return jsonb_build_object('how', 'again', 'seq', n); end if;
  if from_tab is null or m.tab is distinct from from_tab then return jsonb_build_object('how', 'elsewhere'); end if;
  if at_seq <> r.last_seq + 1 then return jsonb_build_object('how', 'late', 'seq', r.last_seq); end if;
  if (select count(*) from public.events where who = person and at > t - interval '10 seconds') >= 12              -- a person: a burst. A quarter of what the room may, so that two cannot silence the others
    or exists (select 1 from public.events where room = r.id and seq = r.last_seq - 47 and at > t - interval '10 seconds')   -- a room: 48 in 10 seconds. With 20 people that is 96 live messages a second, and Free allows 100
    then return jsonb_build_object('how', 'slow'); end if;
  if exists (select 1 from private.days where who = person and day = (t at time zone 'utc')::date and (entries >= 3000 or bytes + big > 2000000)) then return jsonb_build_object('how', 'enough'); end if;
  if r.bytes + big > (select most from private.kinds where kind = r.kind) then return jsonb_build_object('how', 'full'); end if;
  insert into public.events (room, seq, who, request, at, body) values (r.id, at_seq, person, action, t, what);
  insert into private.days as d values (person, (t at time zone 'utc')::date, 1, big) on conflict (who, day) do update set entries = d.entries + 1, bytes = d.bytes + big;
  update public.rooms set last_seq = at_seq, bytes = r.bytes + big, dies_at = now() + (select keep from private.kinds where kind = r.kind) where id = r.id;
  if hidden is not null then insert into public.secrets (room, body) values (r.id, hidden) on conflict (room) do update set body = excluded.body; end if;
  perform private.tell(r, 'entry', jsonb_build_object('seq', at_seq, 'who', person, 'at', t, 'body', what));
  return jsonb_build_object('how', 'ok', 'seq', at_seq);
end $$;

-- Rooms whose time is up. The function "tidy" deletes their pictures first, then the rooms: everything else goes with them.
-- but: rooms it has already dealt with, so that one that cannot be deleted does not hold up the others.
create function public.rooms_to_delete(but uuid[] default '{}', most integer default 100) returns setof uuid language plpgsql security definer set search_path = '' as $$
begin
  delete from public.tries where at < clock_timestamp() - interval '1 day';
  delete from public.invites where expires_at < clock_timestamp() - interval '1 day';
  delete from private.days where day < current_date - 1;
  return query select id from public.rooms where dies_at <= clock_timestamp() and id <> all (but) order by dies_at limit most;
end $$;

-- Guest accounts that belong to no room any more, 30 days after they were made. Supabase keeps them for ever otherwise, with the network address of each
-- sign-in. There is nothing on such an account, and the browser gets a new one when it needs it. One that was used in the last day stays: its sign-in would
-- still be believed for up to an hour, for an account that is gone.
create function public.forget_guests(most integer default 1000) returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from auth.users where id in (select u.id from auth.users u where u.is_anonymous and u.created_at < now() - interval '30 days'
    and not exists (select 1 from public.members m where m.who = u.id)
    and not exists (select 1 from auth.sessions s where s.user_id = u.id and greatest(s.updated_at, s.refreshed_at at time zone 'utc') > now() - interval '1 day') order by u.created_at limit most);
  get diagnostics n = row_count; return n;
end $$;

/* ---------- who may call what ---------- */
revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.create_room(text, text), public.join_room(text, text), public.enter_room(uuid, uuid, integer), public.leave_room(uuid),
  public.remove_member(uuid, uuid), public.change_invite(uuid, boolean), public.add_event(uuid, uuid, uuid, uuid, integer, jsonb, jsonb), public.rooms_to_delete(uuid[], integer), public.forget_guests(integer)
  from public, anon, authenticated;
grant execute on function private.here(uuid), private.hears(text), private.my_rooms() to authenticated;
grant execute on function public.create_room(text, text), public.join_room(text, text), public.enter_room(uuid, uuid, integer), public.leave_room(uuid),
  public.remove_member(uuid, uuid), public.change_invite(uuid, boolean) to authenticated;
grant execute on function public.add_event(uuid, uuid, uuid, uuid, integer, jsonb, jsonb), public.rooms_to_delete(uuid[], integer), public.forget_guests(integer) to service_role;
