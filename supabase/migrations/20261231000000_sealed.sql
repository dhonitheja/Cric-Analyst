-- Follows 20261230000000_clubs.sql, which stays as it was installed. Install this first and the server function "act" straight after it.
-- 1. Calls on real matches in a club are kept here until they close. 2. A long auction can always be finished. 3. An invitation is not used up by people who
-- leave again. 4. A club whose captain is gone waits seven days. 5. One network cannot fill the database.

/* ---------- 1. sealed calls ---------- */
-- One row for each person and match. Everybody reads their own and nobody else's, the captain included. "act" copies them to the list when they close.
create table public.calls (
  room uuid not null references public.rooms (id) on delete cascade,
  match text not null check (char_length(match) <= 40),
  who uuid not null references auth.users (id) on delete cascade,
  body jsonb not null check (octet_length(body::text) <= 1500),
  primary key (room, match, who)
);
create index calls_who on public.calls (who);
alter table public.calls enable row level security;
create policy "everybody reads their own calls" on public.calls for select to authenticated using (who = (select auth.uid()) and room = any (array(select private.my_rooms())));
revoke all on public.calls from public, anon, authenticated;
grant select on public.calls to authenticated;

-- For the server function alone: all calls on one match.
create function public.calls_of(in_room uuid, in_match text) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(who, body), '{}') from public.calls where room = in_room and match = in_match
$$;

/* ---------- 2. a long auction can always be finished ---------- */
-- What friends write stops at "most". The host's desk may go on for "spare" more bytes, and what ends a sale or the day a little further still.
alter table private.kinds add column spare integer not null default 0;
update private.kinds set spare = 1000000 where kind in ('party', 'club');

-- Does this entry carry an auction on? In a party the same kinds as DESK in src/adda/engine.js, and anybody's page may open the predictions when their time is up.
-- In a club the hammer and the end of a mock auction, and the calls that have closed.
create function private.desk(r public.rooms, person uuid, what jsonb) returns boolean language sql immutable set search_path = '' as $$
  select case r.kind when 'party' then what ->> 'k' = 'open' or (r.host is not distinct from person and what ->> 'k' in ('room', 'mute', 'pause', 'end', 'purse', 'lot', 'cancel', 'bid', 'sold', 'unsold', 'fix', 'drop'))
    when 'club' then what ->> 'k' in ('gone', 'close-sale', 'calls') else false end
$$;

-- As in 20261229000000_rooms.sql, with more space and a longer day for the desk, and a way in for somebody new when the room is full of words.
create or replace function public.add_event(in_room uuid, person uuid, from_tab uuid, action uuid, at_seq integer, what jsonb, hidden jsonb default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.rooms; m public.members; k private.kinds; n integer; t timestamptz; big integer := octet_length(what::text); desk boolean; space bigint;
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
  desk := private.desk(r, person, what); select * into k from private.kinds where kind = r.kind;
  if exists (select 1 from private.days where who = person and day = (t at time zone 'utc')::date and (entries >= case when desk then 12000 else 3000 end or bytes + big > case when desk then 4000000 else 2000000 end)) then return jsonb_build_object('how', 'enough'); end if;
  space := k.most::bigint + case when desk then k.spare + case when what ->> 'k' in ('open', 'cancel', 'sold', 'unsold', 'end', 'close-sale') then 200000 else 0 end else 0 end;
  if r.bytes + big > space and not (r.kind = 'party' and what ->> 'k' = 'me' and r.bytes + big <= k.most::bigint + k.spare and not exists (select 1 from public.events where room = r.id and who = person and body ->> 'k' = 'me'))
    then return jsonb_build_object('how', 'full'); end if;
  insert into public.events (room, seq, who, request, at, body) values (r.id, at_seq, person, action, t, what);
  insert into private.days as d values (person, (t at time zone 'utc')::date, 1, big) on conflict (who, day) do update set entries = d.entries + 1, bytes = d.bytes + big;
  update public.rooms set last_seq = at_seq, bytes = r.bytes + big, dies_at = now() + k.keep where id = r.id;
  if hidden is not null then insert into public.secrets (room, body) values (r.id, hidden) on conflict (room) do update set body = excluded.body; end if;
  perform private.tell(r, 'entry', jsonb_build_object('seq', at_seq, 'who', person, 'at', t, 'body', what));
  return jsonb_build_object('how', 'ok', 'seq', at_seq);
end $$;

-- As in 20261230000000_clubs.sql, and new: 30 MB a day from one network (the desk 40), so that many guest accounts behind one address cannot fill the database;
-- five entries at once in place of three;
-- and what is hidden in a club: {match, body} is this person's call, {match} alone means that all of them are on the list now.
create or replace function public.add_events(in_room uuid, person uuid, from_tab uuid, action uuid, at_seq integer, what jsonb, hidden jsonb, as_host boolean, address text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.rooms; got jsonb; n integer := jsonb_array_length(what); home bytea := private.net_of(address); size integer := octet_length(what::text) + coalesce(octet_length(hidden::text), 0);
begin
  if n is null or n not between 1 and 5 then return jsonb_build_object('how', 'no'); end if;
  if exists (select 1 from jsonb_array_elements(what) x where octet_length(x::text) > 3900) then return jsonb_build_object('how', 'long'); end if;      -- the table takes 4,000: "unnamed" below needs the rest
  select * into r from public.rooms where id = in_room for update;
  if not found then return jsonb_build_object('how', 'no'); end if;
  if (r.host is not distinct from person) <> as_host and not exists (select 1 from public.events where room = in_room and who = person and request = action) then return jsonb_build_object('how', 'late', 'seq', r.last_seq); end if;
  if (select p.n from private.pace p where whose = home and p.what = 'entries' and ends > clock_timestamp()) >= 600 then return jsonb_build_object('how', 'slow'); end if;
  if (select p.n from private.pace p where whose = home and p.what = 'bytes' and ends > clock_timestamp()) + size > (case when private.desk(r, person, what -> 0) then 40000000 else 30000000 end) then return jsonb_build_object('how', 'crowded'); end if;
  begin
    for i in 0 .. n - 1 loop
      got := public.add_event(in_room, person, from_tab, case i when 0 then action else gen_random_uuid() end, at_seq + i, what -> i, case when i = 0 and r.kind <> 'club' then hidden end);
      if got ->> 'how' <> 'ok' then raise exception 'stop' using errcode = 'P0777'; end if;
    end loop;
    if r.kind = 'club' and hidden ? 'body' then
      insert into public.calls (room, match, who, body) values (in_room, hidden ->> 'match', person, hidden -> 'body') on conflict (room, match, who) do update set body = excluded.body;
    elsif r.kind = 'club' and hidden ? 'match' then delete from public.calls where room = in_room and match = hidden ->> 'match'; end if;
  exception when sqlstate 'P0777' then return got; end;          -- and everything written in this block is taken back
  perform private.paced(home, 'entries', '1 minute', n, 700); perform private.paced(home, 'bytes', '1 day', size, 100000000);
  if r.kind = 'club' and r.bytes > 4000000 and at_seq % 100 = 0 then perform private.thin(in_room); end if;
  return got;
end $$;

/* ---------- 3. invitations ---------- */
-- A link lets in as many people as there are seats. Whoever leaves gives their use back with their seat, and coming back takes one again: so a link never
-- runs out while a seat is free, and never lets in more than the seats either.
create function private.used() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select kind from public.rooms where id = old.room) = 'match' then return null; end if;      -- the link to a match is for one person
  if tg_op = 'UPDATE' and old.seat is null and new.seat is not null then      -- somebody new is counted by join_room, and somebody who comes back is counted here
    update public.invites set uses_left = greatest(uses_left - 1, 0) where room = old.room and cancelled_at is null;
  elsif old.seat is not null and (tg_op = 'DELETE' or new.seat is null) then
    update public.invites set uses_left = greatest(uses_left, least(uses_left + 1, old.size - 1)) where room = old.room and cancelled_at is null;
  end if;
  return null;
end $$;
create trigger used after delete or update of seat on public.members for each row execute function private.used();

/* ---------- 4. a captain who does not come back ---------- */
-- As in 20261230000000_clubs.sql, with seven days for a club in place of thirty: a captain who lost the browser's data cannot come back at all.
create or replace function public.pass_host(in_room uuid, person uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.rooms; away interval;
begin
  if auth.uid() is null or not private.here(in_room) then return jsonb_build_object('why', 'no'); end if;
  if private.too_many('pass', 20, 200, '10 minutes') then return jsonb_build_object('why', 'slow'); end if;
  select * into r from public.rooms where id = in_room for update;
  if r.host = person then return jsonb_build_object('ok', true); end if;                       -- asked twice, or already so: nobody needs to hear it
  select clock_timestamp() - seen into away from public.members where room = r.id and who = r.host;
  if r.host is distinct from auth.uid() and not (person = auth.uid() and away > case r.kind when 'club' then interval '7 days' else interval '5 minutes' end) then return jsonb_build_object('why', 'no'); end if;
  if not exists (select 1 from public.members where room = r.id and who = person and seat is not null) then return jsonb_build_object('why', 'no'); end if;
  update public.rooms set host = person where id = r.id;
  update public.invites set cancelled_at = clock_timestamp() where room = r.id and cancelled_at is null;      -- the link is in the old captain's browser: the new one makes their own
  perform private.tell(r, 'members', '{}');
  return jsonb_build_object('ok', true);
end $$;

/* ---------- who may call what ---------- */
revoke execute on function private.desk(public.rooms, uuid, jsonb), private.used() from public, anon, authenticated;
revoke execute on function public.calls_of(uuid, text) from public, anon, authenticated;
grant execute on function public.calls_of(uuid, text) to service_role;
