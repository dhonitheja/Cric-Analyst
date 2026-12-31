-- The parts of a Supabase project that the migrations stand on, with its default rights: everything new in "public" is open until it is closed.
-- For tests/rooms.mjs and the local server in dev/server.mjs. Never for a real project.
create schema auth; create table auth.users (id uuid primary key, is_anonymous boolean not null default true, created_at timestamptz not null default now()); create table auth.sessions (user_id uuid references auth.users (id) on delete cascade, updated_at timestamptz not null default now(), refreshed_at timestamp);
create function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
create schema realtime; create table realtime.messages (id bigserial, topic text, extension text, event text, payload jsonb, private boolean); alter table realtime.messages enable row level security;
create function realtime.topic() returns text language sql stable as $$ select nullif(current_setting('realtime.topic', true), '') $$;
create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql as $$ insert into realtime.messages (topic, extension, event, payload, private) values (topic, 'broadcast', event, payload, private) $$;
create schema storage; create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]); create table storage.objects (id bigserial, bucket_id text, name text); alter table storage.objects enable row level security;
grant usage on schema public, auth, realtime, storage to anon, authenticated, service_role; grant execute on all functions in schema auth, realtime to public;
grant select, insert on realtime.messages to authenticated; grant select, insert, update, delete on storage.objects to authenticated; grant usage on all sequences in schema realtime, storage to authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role; alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
