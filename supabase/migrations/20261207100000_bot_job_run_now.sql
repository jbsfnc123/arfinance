-- Fase 107 — Tools Support › BOT › Daftar Job: jalankan satu job bot cloud secara manual (Super Admin), dengan opsi job.
-- Validasi job sama dengan rangkaian (private.bot_chain_jobs_ok: 7 job EDI + Jaspersoft); antrean bersama bot_run_enqueue.
-- Tanpa DROP/DELETE data. Rollback: supabase/rollback/20261207100000_bot_job_run_now_down.sql.
create or replace function public.bot_job_run_now(p_jobs jsonb, p_dry_run boolean default false)
returns bigint
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not private.is_sa() then raise exception 'Akses ditolak: khusus Super Admin' using errcode = '42501'; end if;
  if not private.bot_chain_jobs_ok(p_jobs) or octet_length(p_jobs::text) > 100000 then
    raise exception 'Permintaan job tidak valid' using errcode = '22023';
  end if;
  return private.bot_run_enqueue(p_jobs, p_dry_run, (select auth.uid()), null, 'manual', true);
end;
$$;
revoke execute on function public.bot_job_run_now(jsonb, boolean) from public, anon;
grant execute on function public.bot_job_run_now(jsonb, boolean) to authenticated;
