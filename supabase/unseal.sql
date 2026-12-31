-- Takes back only 20261231000000_sealed.sql, all of it or nothing: the database is then as the two files before it (rooms and clubs) left it. For the test project, by hand.
-- Rooms, people, entries and invitations stay. Calls on matches that have not closed are lost, so make a backup first. supabase/undo.sql is the other one: it deletes every room.
-- First put the server function "act" back to the version from before, because the new one needs what this removes. Tested in tests/test_rooms.py.
begin;
do $$ begin if to_regclass('public.calls') is null then raise exception 'The step "sealed" is not installed here. Nothing was changed.'; end if; end $$;

-- As in 20261229000000_rooms.sql
create or replace function public.add_event(in_room uuid, person uuid, from_tab uuid, action uuid, at_seq integer, what jsonb, hidden jsonb default null) returns jsonb language plpgsql security definer set search_path = '' as $$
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

-- As in 20261230000000_clubs.sql
create or replace function public.add_events(in_room uuid, person uuid, from_tab uuid, action uuid, at_seq integer, what jsonb, hidden jsonb, as_host boolean, address text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.rooms; got jsonb; n integer := jsonb_array_length(what); home bytea := private.net_of(address);
begin
  if n is null or n not between 1 and 3 then return jsonb_build_object('how', 'no'); end if;
  if exists (select 1 from jsonb_array_elements(what) x where octet_length(x::text) > 3900) then return jsonb_build_object('how', 'long'); end if;      -- the table takes 4,000: "unnamed" below needs the rest
  select * into r from public.rooms where id = in_room for update;
  if not found then return jsonb_build_object('how', 'no'); end if;
  if (r.host is not distinct from person) <> as_host and not exists (select 1 from public.events where room = in_room and who = person and request = action) then return jsonb_build_object('how', 'late', 'seq', r.last_seq); end if;
  if (select p.n from private.pace p where whose = home and p.what = 'entries' and ends > clock_timestamp()) >= 600 then return jsonb_build_object('how', 'slow'); end if;
  begin
    for i in 0 .. n - 1 loop
      got := public.add_event(in_room, person, from_tab, case i when 0 then action else gen_random_uuid() end, at_seq + i, what -> i, case i when 0 then hidden end);
      if got ->> 'how' <> 'ok' then raise exception 'stop' using errcode = 'P0777'; end if;
    end loop;
  exception when sqlstate 'P0777' then return got; end;          -- and everything written in this block is taken back
  perform private.paced(home, 'entries', '1 minute', n, 700);
  if r.kind = 'club' and r.bytes > 4000000 and at_seq % 100 = 0 then perform private.thin(in_room); end if;
  return got;
end $$;

create or replace function public.pass_host(in_room uuid, person uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.rooms; away interval;
begin
  if auth.uid() is null or not private.here(in_room) then return jsonb_build_object('why', 'no'); end if;
  if private.too_many('pass', 20, 200, '10 minutes') then return jsonb_build_object('why', 'slow'); end if;
  select * into r from public.rooms where id = in_room for update;
  if r.host = person then return jsonb_build_object('ok', true); end if;                       -- asked twice, or already so: nobody needs to hear it
  select clock_timestamp() - seen into away from public.members where room = r.id and who = r.host;
  if r.host is distinct from auth.uid() and not (person = auth.uid() and away > case r.kind when 'club' then interval '30 days' else interval '5 minutes' end) then return jsonb_build_object('why', 'no'); end if;
  if not exists (select 1 from public.members where room = r.id and who = person and seat is not null) then return jsonb_build_object('why', 'no'); end if;
  update public.rooms set host = person where id = r.id;
  update public.invites set cancelled_at = clock_timestamp() where room = r.id and cancelled_at is null;      -- the link is in the old captain's browser: the new one makes their own
  perform private.tell(r, 'members', '{}');
  return jsonb_build_object('ok', true);
end $$;

drop trigger used on public.members;
drop function private.used(), private.desk(public.rooms, uuid, jsonb), public.calls_of(uuid, text);
drop table public.calls;
alter table private.kinds drop column spare;
do $$ begin if to_regclass('supabase_migrations.schema_migrations') is not null then delete from supabase_migrations.schema_migrations where name = 'sealed'; end if; end $$;
commit;
