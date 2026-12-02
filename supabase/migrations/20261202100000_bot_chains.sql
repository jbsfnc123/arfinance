-- Fase 101 — Tools Support › BOT (khusus Super Admin): Rangkaian & Jadwal bot cloud.
-- Rangkaian = urutan job bot cloud (tahap awal hanya edi.gr / edi.kwitansi, tanpa aksi tulis di EDI) + hari & jam WIB.
-- pg_cron memanggil private.bot_schedule_tick() tiap 5 menit: rangkaian jatuh tempo → baris bot_runs (trigger 'schedule')
-- → pg_net POST ke /api/bot/scheduled (header rahasia dari Vault) → route memicu workflow GitHub (ARBOT) seperti run manual.
-- Rahasia hanya di Vault (dibuat acak di database, tidak pernah keluar); route meneruskan header ke bot_sched_claim.
-- Tanpa DROP/DELETE data lama. Rollback: supabase/rollback/20261202100000_bot_chains_down.sql.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create table public.bot_chains (
  id            bigint generated always as identity primary key,
  name          text not null check (length(trim(name)) between 1 and 80),
  jobs          jsonb not null,
  days          smallint[] not null default '{1,2,3,4,5}',
  run_time      text not null check (run_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  enabled       boolean not null default true,
  dry_run       boolean not null default false,
  last_fired_on date,
  created_by    uuid not null default auth.uid() references public.profiles (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (cardinality(days) between 1 and 7 and days <@ '{1,2,3,4,5,6,7}'::smallint[])
);
comment on table public.bot_chains is 'Tools Support › BOT (Fase 101): rangkaian job bot cloud + jadwal hari/jam WIB (khusus Super Admin).';

-- Job yang boleh dijadwalkan: tanpa aksi tulis di EDI (sama dengan aturan rangkaian AR Bot lokal).
create or replace function private.bot_chain_jobs_ok(p_jobs jsonb)
returns boolean
language sql immutable set search_path = ''
as $$
  select jsonb_typeof(p_jobs) = 'array' and jsonb_array_length(p_jobs) between 1 and 5
    and not exists (
      select 1 from jsonb_array_elements(p_jobs) j
      where jsonb_typeof(j) <> 'object'
         or coalesce(j->>'id', '') not in ('edi.gr', 'edi.kwitansi')
         or (j ? 'params' and jsonb_typeof(j->'params') <> 'object'));
$$;
alter table public.bot_chains add constraint bot_chains_jobs_ok check (private.bot_chain_jobs_ok(jobs));

create or replace function private.bot_chains_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  -- Jadwal diubah → boleh jalan lagi hari ini bila jam barunya belum lewat (tick yang menentukan).
  if tg_op = 'UPDATE' and (new.run_time is distinct from old.run_time or new.days is distinct from old.days) then
    new.last_fired_on := null;
  end if;
  return new;
end $$;
create trigger bot_chains_touch before update on public.bot_chains for each row execute function private.bot_chains_touch();

alter table public.bot_chains enable row level security;
create policy "SA baca rangkaian bot" on public.bot_chains for select to authenticated using (private.is_sa());
create policy "SA tambah rangkaian bot" on public.bot_chains for insert to authenticated with check (private.is_sa());
create policy "SA ubah rangkaian bot" on public.bot_chains for update to authenticated using (private.is_sa()) with check (private.is_sa());
create policy "SA hapus rangkaian bot" on public.bot_chains for delete to authenticated using (private.is_sa());
revoke all on public.bot_chains from anon, authenticated;
grant select, insert, delete on public.bot_chains to authenticated;
grant update (name, jobs, days, run_time, enabled, dry_run) on public.bot_chains to authenticated;

-- bot_runs: asal run (rangkaian & pemicu).
alter table public.bot_runs add column if not exists chain_id bigint references public.bot_chains (id) on delete set null;
alter table public.bot_runs add column if not exists trigger text not null default 'manual' check (trigger in ('manual', 'schedule'));
create index if not exists bot_runs_chain on public.bot_runs (chain_id) where chain_id is not null;

-- Antrean bersama: kunci, bersihkan run basi, satu run aktif. p_raise=false → null bila masih ada run aktif (tick).
create or replace function private.bot_run_enqueue(p_jobs jsonb, p_dry_run boolean, p_by uuid, p_chain bigint, p_trigger text, p_raise boolean)
returns bigint
language plpgsql volatile security definer set search_path = ''
as $$
declare v_id bigint; v_active bigint;
begin
  perform pg_advisory_xact_lock(hashtext('public.bot_runs'));
  update public.bot_runs set status = 'failed', finished_at = now(),
         error = coalesce(error, 'Kedaluwarsa: bot tidak melapor')
   where (status = 'queued' and requested_at < now() - interval '30 minutes')
      or (status = 'running' and coalesce(started_at, requested_at) < now() - interval '60 minutes');
  select id into v_active from public.bot_runs where status in ('queued', 'running') order by id limit 1;
  if v_active is not null then
    if p_raise then
      raise exception 'Masih ada run BOT yang berjalan (#%). Tunggu sampai selesai atau batalkan.', v_active using errcode = 'P0001';
    end if;
    return null;
  end if;
  insert into public.bot_runs (jobs, dry_run, requested_by, chain_id, trigger)
  values (p_jobs, coalesce(p_dry_run, false), p_by, p_chain, p_trigger)
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function private.bot_run_enqueue(jsonb, boolean, uuid, bigint, text, boolean) from public, anon, authenticated;

-- Jalankan sekarang (Super Admin). Browser lalu memicu lewat /api/bot/dispatch (peminta = pengguna ini).
create or replace function public.bot_chain_run_now(p_chain bigint, p_dry_run boolean default false)
returns bigint
language plpgsql volatile security definer set search_path = ''
as $$
declare c public.bot_chains;
begin
  if not private.is_sa() then raise exception 'Akses ditolak: khusus Super Admin' using errcode = '42501'; end if;
  select * into c from public.bot_chains where id = p_chain;
  if c.id is null then raise exception 'Rangkaian tidak ditemukan' using errcode = 'P0002'; end if;
  return private.bot_run_enqueue(c.jobs, p_dry_run, (select auth.uid()), c.id, 'manual', true);
end;
$$;
revoke execute on function public.bot_chain_run_now(bigint, boolean) from public, anon;
grant execute on function public.bot_chain_run_now(bigint, boolean) to authenticated;

-- ── Penjadwal ───────────────────────────────────────────────────────────────────────────────────────────────
create or replace function private.bot_vault(p_name text)
returns text language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = p_name limit 1;
$$;
revoke execute on function private.bot_vault(text) from public, anon, authenticated;

-- Tiap 5 menit (pg_cron). Satu rangkaian per tick; bila ada run lain berjalan, dicoba lagi tick berikutnya (hari yang sama).
create or replace function private.bot_schedule_tick()
returns bigint
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_now timestamp := now() at time zone 'Asia/Jakarta';
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  c public.bot_chains; v_run bigint; v_url text; v_secret text;
begin
  select * into c from public.bot_chains
   where enabled and extract(isodow from v_now)::smallint = any(days)
     and to_char(v_now, 'HH24:MI') >= run_time and (last_fired_on is null or last_fired_on < v_today)
   order by run_time, id limit 1;
  if c.id is null then return null; end if;
  v_run := private.bot_run_enqueue(c.jobs, c.dry_run, c.created_by, c.id, 'schedule', false);
  if v_run is null then return null; end if;
  update public.bot_chains set last_fired_on = v_today where id = c.id;
  v_url := private.bot_vault('bot_app_url'); v_secret := private.bot_vault('bot_cron_secret');
  if v_url is null or v_secret is null then
    update public.bot_runs set status = 'failed', finished_at = now(), error = 'Penjadwal belum dikonfigurasi (Vault)' where id = v_run;
    return v_run;
  end if;
  perform net.http_post(
    url := v_url || '/api/bot/scheduled',
    body := jsonb_build_object('id', v_run),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-bot-cron', v_secret),
    timeout_milliseconds := 30000);
  return v_run;
end;
$$;
revoke execute on function private.bot_schedule_tick() from public, anon, authenticated;

-- Route /api/bot/scheduled: verifikasi rahasia (Vault) → ambil run terjadwal yang masih queued / tandai gagal.
create or replace function private.bot_secret_ok(p_secret text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v text := private.bot_vault('bot_cron_secret');
begin
  return v is not null and p_secret is not null and length(p_secret) = length(v)
     and extensions.digest(p_secret, 'sha256') = extensions.digest(v, 'sha256');
end $$;
revoke execute on function private.bot_secret_ok(text) from public, anon, authenticated;

create or replace function public.bot_sched_claim(p_id bigint, p_secret text)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not private.bot_secret_ok(p_secret) then raise exception 'Akses ditolak' using errcode = '42501'; end if;
  return exists (select 1 from public.bot_runs where id = p_id and status = 'queued' and trigger = 'schedule');
end;
$$;
create or replace function public.bot_sched_fail(p_id bigint, p_secret text, p_error text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not private.bot_secret_ok(p_secret) then raise exception 'Akses ditolak' using errcode = '42501'; end if;
  update public.bot_runs set status = 'failed', finished_at = now(), error = left(coalesce(p_error, 'Gagal memicu bot'), 500)
   where id = p_id and status = 'queued' and trigger = 'schedule';
end;
$$;
revoke execute on function public.bot_sched_claim(bigint, text) from public;
revoke execute on function public.bot_sched_fail(bigint, text, text) from public;
grant execute on function public.bot_sched_claim(bigint, text) to anon, authenticated;
grant execute on function public.bot_sched_fail(bigint, text, text) to anon, authenticated;

-- Riwayat: ikut kirim rangkaian & pemicu.
create or replace function public.bot_runs_recent(p_limit integer default 20)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.has_menu('rek.mitra10') then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.id desc) from (
      select r.id, r.jobs, r.dry_run, r.status, r.requested_at, r.started_at, r.finished_at, r.result, r.log_tail, r.error,
             r.progress, r.chain_id, r.trigger, ch.name as chain_name,
             r.requested_by = auth.uid() as mine, coalesce(p.display_name, '-') as requested_name
        from public.bot_runs r left join public.profiles p on p.id = r.requested_by
        left join public.bot_chains ch on ch.id = r.chain_id
       order by r.id desc limit least(greatest(coalesce(p_limit, 20), 1), 100)) x), '[]'::jsonb);
end;
$$;

select cron.schedule('bot-schedule-tick', '*/5 * * * *', 'select private.bot_schedule_tick()');
