-- Fase 102 — Rangkaian & Jadwal: job Inbox/Outbox (aksi tulis EDI) + Jaspersoft (Aging, Send Invoice, Pengkinian SJ) boleh
-- masuk rangkaian; opsi per job disimpan di params (divalidasi runner cloud). RPC bot_edi_usernames untuk pilihan akun.
-- Tanpa DROP/DELETE data. Rollback: supabase/rollback/20261203100000_bot_chains_jobs_down.sql.

create or replace function private.bot_chain_jobs_ok(p_jobs jsonb)
returns boolean
language sql immutable set search_path = ''
as $$
  select jsonb_typeof(p_jobs) = 'array' and jsonb_array_length(p_jobs) between 1 and 8
    and not exists (
      select 1 from jsonb_array_elements(p_jobs) j
      where jsonb_typeof(j) <> 'object'
         or coalesce(j->>'id', '') not in ('edi.gr', 'edi.kwitansi', 'edi.invoice-inbox', 'edi.outbox-invoice',
                                           'jasper.aging', 'jasper.send-invoice', 'jasper.sj-update')
         or (j ? 'params' and jsonb_typeof(j->'params') <> 'object'));
$$;

-- Username EDI Mitra10 yang dikenal (dari data Kwitansi) — pilihan akun di editor rangkaian (Super Admin).
create or replace function public.bot_edi_usernames()
returns text[]
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_sa() then raise exception 'Akses ditolak: khusus Super Admin' using errcode = '42501'; end if;
  return coalesce((select array_agg(u order by u) from (
    select distinct upper(trim(username)) as u from public.m10_kwitansi where nullif(trim(username), '') is not null) x), '{}');
end;
$$;
revoke execute on function public.bot_edi_usernames() from public, anon;
grant execute on function public.bot_edi_usernames() to authenticated;
