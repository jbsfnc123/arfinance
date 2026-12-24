-- Fase 126: akses Dashboard Collection per collection.
-- profiles.dash_collections: daftar nama collection (dicocokkan dengan ar_targets.collection_name, tanpa beda huruf
-- besar/kecil) yang boleh dilihat akun di Dashboard Collection. {'*'} = semua collection; null / kosong = tidak tampil data.
-- Super Admin selalu melihat semua (kolom diabaikan). Diatur Super Admin di Akun & PIN › Akses menu. Penyaringan
-- dilakukan di tampilan (lib/modules/collection/dash-scope.ts). Aman dijalankan ulang.
begin;

alter table public.profiles add column if not exists dash_collections text[];
comment on column public.profiles.dash_collections is
  'Fase 126: collection yang boleh dilihat di Dashboard Collection. {*} = semua; null/kosong = tidak tampil data. Super Admin diabaikan.';

-- Daftar pilihan nama collection untuk Akun & PIN (hanya Super Admin): semua bulan target + aging snapshot terbaru.
create or replace function public.collection_names()
 returns text[]
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare v_snap bigint;
begin
  if not private.is_sa() then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  select s.id into v_snap from public.ar_aging_snapshots s order by s.month desc limit 1;
  return coalesce((
    select array_agg(n order by lower(n))
    from (
      select distinct on (lower(trim(x.n))) trim(x.n) as n
      from (
        select collection_name as n from public.ar_targets
        union all
        select collection_name from public.ar_aging_lines where snapshot_id = v_snap
      ) x
      where nullif(trim(x.n), '') is not null
      order by lower(trim(x.n)), trim(x.n)
    ) d
  ), '{}');
end;
$function$;

revoke all on function public.collection_names() from public, anon;
grant execute on function public.collection_names() to authenticated;

commit;
