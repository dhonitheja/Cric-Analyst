-- Takes back what the three files in migrations (rooms, clubs and sealed) and schedule.sql made, all of it or nothing. IT DELETES EVERY ROOM. For the test project, by hand.
-- First, in the dashboard under Storage: empty the bucket "rooms" and delete it. SQL can remove the list of files, but not the files.
-- It leaves the guest accounts and the extensions pg_cron and pg_net. After it, the migrations can be installed again.
begin;
do $$ begin
  if exists (select 1 from storage.objects where bucket_id = 'rooms') then raise exception 'There are still pictures. Empty the bucket "rooms" in the dashboard first.'; end if;
  if to_regclass('cron.job') is not null then perform cron.unschedule(jobid) from cron.job where jobname = 'tidy'; end if;
  if to_regclass('supabase_migrations.schema_migrations') is not null then delete from supabase_migrations.schema_migrations where name in ('rooms', 'clubs', 'sealed'); end if;
end $$;
drop policy if exists "members hear their room" on realtime.messages;
drop policy if exists "members see their room's pictures" on storage.objects;
drop table if exists public.calls, public.events, public.secrets, public.invites, public.members, public.tries, public.rooms cascade;
drop function if exists public.create_room(text, text), public.join_room(text, text), public.enter_room(uuid, uuid, integer), public.leave_room(uuid), public.remove_member(uuid, uuid),
  public.change_invite(uuid, boolean), public.add_event(uuid, uuid, uuid, uuid, integer, jsonb, jsonb), public.rooms_to_delete(uuid[], integer), public.forget_guests(integer),
  public.pass_host(uuid, uuid), public.cheer(uuid, text), public.act_view(uuid, uuid, uuid, integer), public.calls_of(uuid, text), public.add_events(uuid, uuid, uuid, uuid, integer, jsonb, jsonb, boolean, text);
drop schema if exists private cascade;
commit;
