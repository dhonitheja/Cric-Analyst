-- Matches between friends, scored by the server. Players can read only matches they are in, and can write nothing directly:
-- rooms are made and joined through the functions below, and every ball goes through the "referee" edge function.

create table public.rooms (
  code text primary key check (code ~ '^[A-Z]{6}$'),
  seed integer not null default floor(random() * 2147483647)::integer,
  host uuid not null references auth.users (id) on delete cascade,
  guest uuid references auth.users (id) on delete set null,
  made timestamptz not null default now()
);
create index rooms_host on public.rooms (host, made);

create table public.watchers (
  room text not null references public.rooms (code) on delete cascade,
  who uuid not null references auth.users (id) on delete cascade,
  primary key (room, who)
);

create table public.room_events (
  room text not null references public.rooms (code) on delete cascade,
  seq integer not null check (seq between 1 and 4000),
  nonce uuid not null,
  body jsonb not null check (pg_column_size(body) < 16000),
  made timestamptz not null default now(),
  primary key (room, seq),
  unique (room, nonce)                       -- the same action sent twice counts once
);

-- Finished matches are kept when their room is tidied away.
create table public.results (
  id text primary key,
  host uuid references auth.users (id) on delete set null,
  guest uuid references auth.users (id) on delete set null,
  card jsonb not null,
  made timestamptz not null default now()
);
create index results_host on public.results (host, made desc);
create index results_guest on public.results (guest, made desc);

create table public.tries (who uuid not null, what text not null, made timestamptz not null default now());
create index tries_who on public.tries (who, what, made);

/* ---------- who may see what ---------- */
create function public.seat_in(room_code text) returns smallint
language sql stable security definer set search_path = '' as $$
  select case
    when r.host = auth.uid() then 0
    when r.guest = auth.uid() then 1
    when exists (select 1 from public.watchers w where w.room = r.code and w.who = auth.uid()) then 2
  end::smallint from public.rooms r where r.code = room_code
$$;

alter table public.rooms enable row level security;
alter table public.watchers enable row level security;
alter table public.room_events enable row level security;
alter table public.results enable row level security;
alter table public.tries enable row level security;            -- no policy: nobody reads it

create policy "people in the match read its room" on public.rooms for select to authenticated using (public.seat_in(code) is not null);
create policy "people in the match read its balls" on public.room_events for select to authenticated using (public.seat_in(room) is not null);
create policy "players read their own results" on public.results for select to authenticated using ((select auth.uid()) in (host, guest));

revoke all on public.rooms, public.watchers, public.room_events, public.results, public.tries from anon, authenticated;
grant select on public.rooms, public.room_events, public.results to authenticated;

/* ---------- making and joining ---------- */
-- Counts an attempt and says whether there were too many.
create function public.too_many(what_for text, most integer, inside interval) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text || what_for));
  delete from public.tries where who = auth.uid() and what = what_for and made < now() - inside;
  if (select count(*) from public.tries where who = auth.uid() and what = what_for) >= most then return true; end if;
  insert into public.tries (who, what) values (auth.uid(), what_for);
  return false;
end $$;

-- Wrong codes and limits come back as "why", not as errors: an error would undo the count of attempts.
create function public.make_room(room_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  if auth.uid() is null or room_code !~ '^[A-Z]{6}$' then return jsonb_build_object('why', 'bad'); end if;
  select * into r from public.rooms where code = room_code;
  if found then
    if r.host = auth.uid() then return jsonb_build_object('seat', 0, 'seed', r.seed); end if;
    return jsonb_build_object('why', 'taken');
  end if;
  if public.too_many('make', 20, interval '1 hour') then return jsonb_build_object('why', 'slow'); end if;
  delete from public.rooms where host = auth.uid() and made < now() - interval '2 days';
  insert into public.rooms (code, host) values (room_code, auth.uid()) on conflict do nothing returning * into r;
  if r.code is null then return jsonb_build_object('why', 'taken'); end if;
  return jsonb_build_object('seat', 0, 'seed', r.seed);
end $$;

create function public.join_room(room_code text, only_watch boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  if auth.uid() is null or room_code !~ '^[A-Z]{6}$' then return jsonb_build_object('why', 'bad'); end if;
  if public.too_many('join', 30, interval '10 minutes') then return jsonb_build_object('why', 'slow'); end if;
  select * into r from public.rooms where code = room_code and made > now() - interval '1 day' for update;
  if not found then return jsonb_build_object('why', 'none'); end if;
  if r.host = auth.uid() then return jsonb_build_object('seat', 0, 'seed', r.seed); end if;
  if r.guest = auth.uid() then return jsonb_build_object('seat', 1, 'seed', r.seed); end if;
  if only_watch then
    if not exists (select 1 from public.watchers where room = r.code and who = auth.uid()) and (select count(*) from public.watchers where room = r.code) >= 8 then return jsonb_build_object('why', 'full'); end if;
    insert into public.watchers (room, who) values (r.code, auth.uid()) on conflict do nothing;
    return jsonb_build_object('seat', 2, 'seed', r.seed);
  end if;
  if r.guest is not null then return jsonb_build_object('why', 'full'); end if;
  update public.rooms set guest = auth.uid() where code = r.code;
  delete from public.watchers where room = r.code and who = auth.uid();
  return jsonb_build_object('seat', 1, 'seed', r.seed);
end $$;

/* ---------- only the referee writes ---------- */
-- 'ok', 'again' (this action is already in), 'late' (another ball got in first: judge it again) or 'slow'.
create function public.add_event(room_code text, next_seq integer, action uuid, what jsonb) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.rooms where code = room_code for update;
  if not found then return 'late'; end if;
  if exists (select 1 from public.room_events where room = room_code and nonce = action) then return 'again'; end if;
  if next_seq <> (select coalesce(max(seq), 0) + 1 from public.room_events where room = room_code) then return 'late'; end if;
  if (select count(*) from public.room_events where room = room_code and made > now() - interval '10 seconds') >= 40 then return 'slow'; end if;
  insert into public.room_events (room, seq, nonce, body) values (room_code, next_seq, action, what);
  return 'ok';
end $$;

revoke execute on function public.seat_in(text), public.too_many(text, integer, interval), public.make_room(text), public.join_room(text, boolean), public.add_event(text, integer, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.seat_in(text), public.make_room(text), public.join_room(text, boolean) to authenticated;
grant execute on function public.add_event(text, integer, uuid, jsonb) to service_role;
grant select on public.rooms, public.room_events to service_role;
grant select, insert, update on public.results to service_role;

alter publication supabase_realtime add table public.room_events;

-- Live presence and reactions use private channels, open only to people in that match. Watchers may do both.
create policy "people in the match hear it" on realtime.messages for select to authenticated using (public.seat_in(replace(realtime.topic(), 'match:', '')) is not null);
create policy "people in the match react" on realtime.messages for insert to authenticated with check (public.seat_in(replace(realtime.topic(), 'match:', '')) is not null);
