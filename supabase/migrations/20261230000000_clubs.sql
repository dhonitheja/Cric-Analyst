-- Clubs and Auction Adda on the rooms of 20261229000000_rooms.sql. It only adds: that file stays as it was installed.
-- The rules of a club and of an auction are in src/community and src/adda; the server function "act" (supabase/functions/act) applies them before anything
-- is written. This file gives that function what it needs: one look at a room, several entries written together, and limits that hold whatever it does.

/* ---------- who is here now ---------- */
-- Every open window asks how things stand about three times a minute (enter_room). That is what "here" means, so nobody can claim it for somebody else.
alter table public.members add column seen timestamptz not null default now();                -- no grant: browsers learn who is here, not when they last were

create or replace function public.enter_room(in_room uuid, this_tab uuid, after integer default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.rooms; m public.members; t timestamptz := clock_timestamp();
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
  if m.seen < t - interval '5 seconds' then                      -- not at every question: it costs a write
    update public.members set seen = t where room = in_room and who = auth.uid() and seat is not null;
    if m.seen < t - interval '50 seconds' then perform private.tell(r, 'members', '{}'); end if;      -- somebody is back: the others need not wait for their next question
  end if;
  return jsonb_build_object('kind', r.kind, 'seat', m.seat, 'host', r.host, 'topic', r.topic, 'last', r.last_seq, 'mine', m.tab is not distinct from this_tab, 'free', m.tab is null, 'turn', m.turn,
    'size', r.size, 'banned', (select coalesce(jsonb_agg(who), '[]') from public.members where room = r.id and banned), 'now', (extract(epoch from clock_timestamp()) * 1000)::bigint,
    'people', (select jsonb_agg(jsonb_build_object('who', who, 'name', name, 'here', who = auth.uid() or seen > t - interval '50 seconds') order by seat) from public.members where room = r.id and seat is not null));
end $$;

/* ---------- the captain, or the host ---------- */
-- Handing over. And if the host of a party is gone for five minutes, or the captain of a club for thirty days, somebody who is there may step in:
-- otherwise one closed laptop ends the evening for everybody.
create function public.pass_host(in_room uuid, person uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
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

-- When the host goes, whoever has been here longest takes over. The old link goes with the old host: the new one could not see it, let alone cancel it.
-- When nobody is left there is no new host, and the link still lets the friends back in.
create or replace function private.moved() returns trigger language plpgsql security definer set search_path = '' as $$
declare r public.rooms; heir uuid;
begin
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and old.seat is null) then
    if new.seat is not null then select * into r from public.rooms where id = new.room; perform private.tell(r, 'members', '{}'); end if;
    return null;
  end if;
  if old.seat is null or (tg_op = 'UPDATE' and new.seat is not null) then return null; end if;
  select * into r from public.rooms where id = old.room for update;
  if not found then return null; end if;                        -- the whole room is being deleted
  if r.host is null or r.host = old.who then
    select who into heir from public.members where room = r.id and seat is not null order by joined, seat limit 1;
    if heir is not null then update public.invites set cancelled_at = clock_timestamp() where room = r.id and cancelled_at is null; end if;
  else heir := r.host; end if;
  update public.rooms set topic = gen_random_uuid(), host = heir where id = r.id;
  perform private.tell(r, 'moved', '{}');                       -- said under the old name, without the new one
  return null;
end $$;

/* ---------- counters ---------- */
-- One row for each person or network and stretch of time, however often they call. private.tries keeps a row for each call: right for rare ones, not for these.
create table private.pace (whose bytea not null, what text not null, ends timestamptz not null, n integer not null, primary key (whose, what, ends));
alter table private.pace enable row level security;             -- no policy: nobody reads it
-- Counts, or says true and counts nothing when that would be more than "most" in this stretch.
create function private.paced(for_whom bytea, what_for text, span interval, more integer, most integer) returns boolean language plpgsql security definer set search_path = '' as $$
declare used integer;
begin
  insert into private.pace as p values (for_whom, what_for, date_bin(span, clock_timestamp(), 'epoch') + span, more)
    on conflict on constraint pace_pkey do update set n = p.n + excluded.n where p.n + excluded.n <= most returning n into used;
  if used = more then delete from private.pace where ctid = any (array(select ctid from private.pace where ends < clock_timestamp() for update skip locked)); end if;
  return used is null;
end $$;

/* ---------- a cheer ---------- */
-- It floats past and is not kept. The live service keeps a copy for some days, so there is a limit for a day too.
create function public.cheer(in_room uuid, what text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.rooms; me bytea := uuid_send(auth.uid()); home bytea := private.net();
begin
  if not private.here(in_room) or what is null or not what = any (array['🔥', '😂', '👏', '😭', '🤡', '💰', '🍿', '🔨']) then return jsonb_build_object('why', 'no'); end if;
  if private.paced(me, 'cheer', '10 seconds', 1, 10) or private.paced(home, 'cheer', '10 seconds', 1, 200)
    or private.paced(me, 'cheers', '1 day', 1, 1000) or private.paced(home, 'cheers', '1 day', 1, 10000) then return jsonb_build_object('why', 'slow'); end if;
  select * into r from public.rooms where id = in_room;
  perform private.tell(r, 'cheer', jsonb_build_object('who', auth.uid(), 'what', what));
  return jsonb_build_object('ok', true);
end $$;

/* ---------- what only the server function may do ---------- */
-- One look at a room before judging an action: who sits where, what is hidden, whether this action is in already, and the entries after a number.
create function public.act_view(in_room uuid, person uuid, action uuid, after integer) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('kind', r.kind, 'host', r.host, 'last', r.last_seq, 'now', (extract(epoch from clock_timestamp()) * 1000)::bigint,
    'seated', (select jsonb_agg(who) from public.members where room = r.id and seat is not null), 'banned', (select coalesce(jsonb_agg(who), '[]') from public.members where room = r.id and banned),
    'here', (select coalesce(jsonb_agg(who), '[]') from public.members where room = r.id and seat is not null and seen > clock_timestamp() - interval '60 seconds'),
    'done', (select seq from public.events where room = r.id and who = person and request = action), 'hidden', (select body from public.secrets where room = r.id),
    'events', (select coalesce(jsonb_agg(e order by e.seq), '[]') from (select seq, who, at, body from public.events where room = r.id and seq > after order by seq limit 1000) e))
  from public.rooms r where r.id = in_room and r.dies_at > now() and exists (select 1 from public.members where room = r.id and who = person and seat is not null)
$$;

-- The salted hash of an address, for a function that saw the address itself. private.net() does the same with the caller's own.
create function private.net_of(address text) returns bytea language plpgsql stable security definer set search_path = '' as $$
declare a inet;
begin
  begin a := address::inet; exception when others then a := null; end;
  if family(a) = 6 then a := network(set_masklen(a, 64)); end if;
  if a is null then return '\x00'; end if;
  return (select sha256(salt || convert_to(host(a), 'UTF8')) from private.settings);
end $$;
create or replace function private.net() returns bytea language plpgsql stable security definer set search_path = '' as $$
begin
  return private.net_of(nullif(current_setting('request.headers', true), '')::jsonb ->> 'cf-connecting-ip'); exception when others then return '\x00';
end $$;

-- A club may live for years on 10 MB. When it is getting full, old small talk is emptied. The numbers stay, so nobody's list has a hole.
-- ponytail: emptied entries still count when somebody opens the club. Past about 10,000 entries a club wants a saved summary to start from.
create function private.thin(in_room uuid) returns void language sql security definer set search_path = '' as $$
  update public.events set body = '{"k":"old"}' where room = in_room and body ->> 'k' in ('say', 'react', 'vote', 'del') and seq < (select last_seq - 1500 from public.rooms where id = in_room);
  update public.rooms set bytes = (select coalesce(sum(octet_length(body::text)), 0) from public.events where room = in_room) where id = in_room
$$;

-- All of an action's entries or none of them, each under the limits of add_event, and 600 a minute for each network: many accounts can sit behind one address. what: a list of one to three. as_host: the action was judged as the host's;
-- if that has changed since, it is judged again.
create function public.add_events(in_room uuid, person uuid, from_tab uuid, action uuid, at_seq integer, what jsonb, hidden jsonb, as_host boolean, address text) returns jsonb language plpgsql security definer set search_path = '' as $$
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

/* ---------- a deleted account ---------- */
-- Its entries stay, or a sale made by a host who is gone would vanish from everybody's list. The name goes, and in place of the account stands its old
-- number, which now belongs to nobody.
create function private.unnamed() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.who is null and old.who is not null then
    new.body := new.body || jsonb_build_object('was', old.who) || case new.body ->> 'k' when 'me' then '{"name": "Guest", "nick": ""}'::jsonb when 'enter' then '{"name": "Guest"}'::jsonb else '{}'::jsonb end;
  end if;
  return new;
end $$;
create trigger unnamed before update of who on public.events for each row execute function private.unnamed();

/* ---------- who may call what ---------- */
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.here(uuid), private.hears(text), private.my_rooms() to authenticated;
revoke execute on function public.pass_host(uuid, uuid), public.cheer(uuid, text), public.act_view(uuid, uuid, uuid, integer), public.add_events(uuid, uuid, uuid, uuid, integer, jsonb, jsonb, boolean, text) from public, anon, authenticated;
grant execute on function public.pass_host(uuid, uuid), public.cheer(uuid, text) to authenticated;
grant execute on function public.act_view(uuid, uuid, uuid, integer), public.add_events(uuid, uuid, uuid, uuid, integer, jsonb, jsonb, boolean, text) to service_role;
