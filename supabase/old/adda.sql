-- Auction Adda watch parties. People read only parties they are in and write nothing directly: joining goes through adda_enter,
-- everything else through the "adda" edge function. Uses public.too_many from the matches migration.

create table public.adda_rooms (
  code text primary key check (code ~ '^[A-Z]{6}$'),
  host uuid not null references auth.users (id) on delete cascade,
  made timestamptz not null default now()
);
create table public.adda_members (
  room text not null references public.adda_rooms (code) on delete cascade,
  who uuid not null references auth.users (id) on delete cascade,
  removed boolean not null default false,       -- by the host: may not read or come back
  primary key (room, who)
);
create table public.adda_events (
  room text not null references public.adda_rooms (code) on delete cascade,
  seq integer not null check (seq between 1 and 6100),
  by text not null,
  at bigint not null,
  b jsonb not null check (pg_column_size(b) < 32000),
  primary key (room, seq)
);
create table public.adda_nonces (room text not null references public.adda_rooms (code) on delete cascade, nonce uuid not null, primary key (room, nonce));
-- Predictions that are not locked yet. Nobody but the function can read them.
create table public.adda_secrets (room text primary key references public.adda_rooms (code) on delete cascade, body jsonb not null, version integer not null);

create function public.adda_in(room_code text) returns boolean
language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.adda_members where room = room_code and who = auth.uid() and not removed) $$;

alter table public.adda_rooms enable row level security;
alter table public.adda_members enable row level security;
alter table public.adda_events enable row level security;
alter table public.adda_nonces enable row level security;      -- no policy: nobody reads it
alter table public.adda_secrets enable row level security;     -- no policy: nobody reads it
create policy "guests read their party" on public.adda_events for select to authenticated using (public.adda_in(room));
revoke all on public.adda_rooms, public.adda_members, public.adda_events, public.adda_nonces, public.adda_secrets from anon, authenticated;
grant select on public.adda_events to authenticated;

create function public.adda_enter(room_code text, make boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.adda_rooms;
begin
  if auth.uid() is null or room_code !~ '^[A-Z]{6}$' then return jsonb_build_object('why', 'bad'); end if;
  if public.too_many('adda', 40, interval '10 minutes') then return jsonb_build_object('why', 'slow'); end if;
  select * into r from public.adda_rooms where code = room_code for update;
  if not found then
    if not make then return jsonb_build_object('why', 'none'); end if;
    insert into public.adda_rooms (code, host) values (room_code, auth.uid()) on conflict do nothing returning * into r;
    if r.code is null then return jsonb_build_object('why', 'taken'); end if;
  elsif make and r.host <> auth.uid() then return jsonb_build_object('why', 'taken'); end if;
  if exists (select 1 from public.adda_members where room = r.code and who = auth.uid() and removed) then return jsonb_build_object('why', 'removed'); end if;
  if not exists (select 1 from public.adda_members where room = r.code and who = auth.uid()) then
    if (select count(*) from public.adda_members where room = r.code) >= 40 then return jsonb_build_object('why', 'full'); end if;
    insert into public.adda_members (room, who) values (r.code, auth.uid());
  end if;
  return jsonb_build_object('host', r.host = auth.uid(), 'now', floor(extract(epoch from now()) * 1000)::bigint);
end $$;

-- 'ok', 'again' (this action is already in) or 'late' (something else got in first: decide again). The events and the sealed predictions change together.
create function public.adda_add(room_code text, next_seq integer, action uuid, what jsonb, hidden jsonb, was integer) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.adda_rooms where code = room_code for update;
  if not found then return 'late'; end if;
  if exists (select 1 from public.adda_nonces where room = room_code and nonce = action) then return 'again'; end if;
  if next_seq <> (select coalesce(max(seq), 0) + 1 from public.adda_events where room = room_code) then return 'late'; end if;
  if was <> coalesce((select version from public.adda_secrets where room = room_code), 0) then return 'late'; end if;
  insert into public.adda_nonces (room, nonce) values (room_code, action);
  insert into public.adda_events (room, seq, by, at, b)
    select room_code, next_seq + (i - 1)::integer, e ->> 'by', (e ->> 'at')::bigint, e -> 'b' from jsonb_array_elements(what) with ordinality as t (e, i);
  update public.adda_members set removed = true where room = room_code and who::text in (select e -> 'b' ->> 'who' from jsonb_array_elements(what) e where e -> 'b' ->> 'k' = 'kick');
  insert into public.adda_secrets (room, body, version) values (room_code, hidden, 1) on conflict (room) do update set body = excluded.body, version = public.adda_secrets.version + 1;
  return 'ok';
end $$;

revoke execute on function public.adda_in(text), public.adda_enter(text, boolean), public.adda_add(text, integer, uuid, jsonb, jsonb, integer) from public, anon, authenticated;
grant execute on function public.adda_in(text), public.adda_enter(text, boolean) to authenticated;
grant execute on function public.adda_add(text, integer, uuid, jsonb, jsonb, integer) to service_role;
grant select on public.adda_rooms, public.adda_members, public.adda_events, public.adda_secrets to service_role;
alter publication supabase_realtime add table public.adda_events;

create policy "guests hear their party" on realtime.messages for select to authenticated using (realtime.topic() like 'adda:%' and public.adda_in(replace(realtime.topic(), 'adda:', '')));
create policy "guests react in their party" on realtime.messages for insert to authenticated with check (realtime.topic() like 'adda:%' and public.adda_in(replace(realtime.topic(), 'adda:', '')));

-- Meme pictures: a private bucket. Small JPEGs only, named by party code, readable and writable only by people in that party, never replaced.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('adda', 'adda', false, 120000, array['image/jpeg']) on conflict (id) do nothing;
create policy "guests see their party's pictures" on storage.objects for select to authenticated using (bucket_id = 'adda' and public.adda_in(split_part(name, '/', 1)));
create policy "guests add pictures to their party" on storage.objects for insert to authenticated with check (bucket_id = 'adda' and name ~ '^[A-Z]{6}/[0-9a-f]{64}\.jpg$' and public.adda_in(split_part(name, '/', 1)));
