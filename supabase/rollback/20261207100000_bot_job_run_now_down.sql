-- Rollback Fase 107.
drop function if exists public.bot_job_run_now(jsonb, boolean);
