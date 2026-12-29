-- Proof, not product: people who watch, live reactions and banter, added to the rooms as they are. Run by tests/rooms.mjs on top of the real migration.
-- It only adds: two tables, a column, policies and functions, and new insides for private.tell. Seats, entries and the players' channel stay as they are,
-- so a crowd can neither take a place, nor change a score, nor hold up a ball.
alter table public.rooms add column stand uuid not null default gen_random_uuid();      -- the watchers' own live channel
create table public.watchers (room uuid not null references public.rooms (id) on delete cascade, who uuid not null references auth.users (id) on delete cascade, name text not null, primary key (room, who));
create table public.banter (id bigint generated always as identity primary key, room uuid not null references public.rooms (id) on delete cascade, who uuid references auth.users (id) on delete set null, at timestamptz not null default clock_timestamp(), say text not null check (char_length(say) between 1 and 140));
alter table public.watchers enable row level security;
alter table public.banter enable row level security;
revoke all on public.watchers, public.banter from public, anon, authenticated;
grant select on public.watchers, public.banter to authenticated;

create function private.watches(in_room uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.watchers w join public.rooms r on r.id = w.room where w.room = in_room and w.who = auth.uid() and r.dies_at > now())
$$;
create function private.stands(channel text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.rooms r where 'stand:' || r.stand = channel and private.watches(r.id))
$$;
grant execute on function private.watches(uuid), private.stands(text) to authenticated;
create policy "watchers read the entries" on public.events for select to authenticated using (private.watches(room));
create policy "watchers hear the stand" on realtime.messages for select to authenticated using (extension = 'broadcast' and private.stands(realtime.topic()));
create policy "everybody there sees who watches" on public.watchers for select to authenticated using (private.here(room) or private.watches(room));
create policy "everybody there reads the banter" on public.banter for select to authenticated using (private.here(room) or private.watches(room));

create or replace function private.tell(r public.rooms, what text, body jsonb) returns void language sql security definer set search_path = '' as $$
  select realtime.send(body, what, 'room:' || r.topic, true);
  select realtime.send(body, what, 'stand:' || r.stand, true) where what in ('entry', 'reaction', 'banter')
$$;

create function public.react(in_room uuid, what text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  if not (private.here(in_room) or private.watches(in_room)) or what is null or what not in ('clap', 'fire', 'laugh', 'bat') then return jsonb_build_object('why', 'no'); end if;
  if private.too_many('react', 10, 100, '10 seconds') then return jsonb_build_object('why', 'slow'); end if;
  select * into r from public.rooms where id = in_room; perform private.tell(r, 'reaction', jsonb_build_object('who', auth.uid(), 'what', what));   -- floats past, not kept
  return jsonb_build_object('ok', true);
end $$;
create function public.say(in_room uuid, words text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  if not (private.here(in_room) or private.watches(in_room)) then return jsonb_build_object('why', 'no'); end if;
  if private.too_many('say', 10, 100, '1 minute') then return jsonb_build_object('why', 'slow'); end if;
  insert into public.banter (room, who, say) values (in_room, auth.uid(), left(words, 140));
  select * into r from public.rooms where id = in_room; perform private.tell(r, 'banter', '{}');
  return jsonb_build_object('ok', true);
end $$;
revoke execute on function public.react(uuid, text), public.say(uuid, text) from public, anon;
grant execute on function public.react(uuid, text), public.say(uuid, text) to authenticated;
