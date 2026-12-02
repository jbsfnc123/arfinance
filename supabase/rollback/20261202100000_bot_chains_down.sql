-- Rollback Fase 101 (Rangkaian & Jadwal bot cloud). Jalankan manual di SQL Editor bila perlu.
-- bot_runs_recent kembali ke versi Fase 94: jalankan ulang bagian fungsinya dari 20261127130000_bot_progress.sql.
select cron.unschedule('bot-schedule-tick');
drop function if exists public.bot_sched_fail(bigint, text, text);
drop function if exists public.bot_sched_claim(bigint, text);
drop function if exists private.bot_secret_ok(text);
drop function if exists private.bot_schedule_tick();
drop function if exists private.bot_vault(text);
drop function if exists public.bot_chain_run_now(bigint, boolean);
drop function if exists private.bot_run_enqueue(jsonb, boolean, uuid, bigint, text, boolean);
alter table public.bot_runs drop column if exists trigger;
alter table public.bot_runs drop column if exists chain_id;
drop table if exists public.bot_chains;
drop function if exists private.bot_chains_touch();
drop function if exists private.bot_chain_jobs_ok(jsonb);
-- Rahasia Vault (opsional): delete from vault.secrets where name in ('bot_cron_secret', 'bot_app_url');
