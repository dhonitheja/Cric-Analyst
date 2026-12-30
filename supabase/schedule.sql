-- Run once by hand in the project's SQL editor, after the function "tidy" is deployed. Once a day it deletes rooms whose time is up.
-- First store two values under Integrations, Vault, in the dashboard, not here: "project_url", and "tidy_key", the value of
-- a secret key made only for this job and named "tidy" (Settings, API Keys). The function accepts no other key.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('tidy', '17 21 * * *', $$
  select net.http_post(url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/tidy', timeout_milliseconds := 60000,
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'tidy_key')))
$$);
-- To see whether it ran: select status, start_time, return_message from cron.job_run_details order by start_time desc limit 5;
-- and its answer:        select status_code, content from net._http_response order by created desc limit 5;
