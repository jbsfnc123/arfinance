-- Fase 128: saringan Dashboard Collection pindah ke server.
-- Akun selain Super Admin hanya menerima target collection yang dicentang di Akun & PIN (profiles.dash_collections,
-- Fase 126): {'*'} = semua; daftar nama = hanya itu (tanpa beda huruf besar/kecil & spasi tepi); null / kosong /
-- profil tidak ada = tidak ada target. Aging, pembayaran, catatan & Jadwal Bayar tidak diubah (pencarian sisa/revisi
-- butuh seluruh aging) — aturannya sama dengan saringan tampilan lib/modules/collection/dash-scope.ts.
-- Closing (collection_closing_preview / collection_close) tidak diubah: tetap atas seluruh data, khusus Controller.
-- Aman dijalankan ulang.
begin;

-- null = semua collection; array (boleh kosong) = nama collection (huruf kecil) yang boleh dilihat.
create or replace function private.dash_scope()
 returns text[]
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare v text[];
begin
  if private.is_sa() then return null; end if;
  select p.dash_collections into v from public.profiles p where p.id = auth.uid();
  if v is not null and '*' = any (v) then return null; end if;
  return coalesce((select array_agg(distinct lower(trim(x))) from unnest(v) x where nullif(trim(x), '') is not null), '{}');
end;
$function$;

-- Sumber periode yang hanya memuat target collection akun ini (urutan dipertahankan).
create or replace function private.scope_source(src jsonb)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare s text[] := private.dash_scope();
begin
  if s is null or src is null or jsonb_typeof(src -> 'targets') is distinct from 'array' then return src; end if;
  return jsonb_set(src, '{targets}', coalesce((
    select jsonb_agg(t.v order by t.i)
    from jsonb_array_elements(src -> 'targets') with ordinality as t(v, i)
    where lower(trim(t.v ->> 'collection_name')) = any (s)
  ), '[]'::jsonb));
end;
$function$;

revoke all on function private.dash_scope() from public, anon;
revoke all on function private.scope_source(jsonb) from public, anon;

CREATE OR REPLACE FUNCTION public.collection_period_get(p_month text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.collection_periods; c public.collection_closings; src jsonb;
begin
 if not private.collection_read_allowed() then raise exception 'Akses ditolak' using errcode='42501'; end if;
 perform private.collection_month(p_month);
 select * into p from public.collection_periods where month=p_month;
 if p.status='closed' then
   select * into c from public.collection_closings where month=p_month and revision=p.revision;
   if c.id is null then raise exception 'Snapshot closing tidak ditemukan'; end if;
   src:=c.source;
 else src:=private.collection_source_cached(p_month,(now() at time zone 'Asia/Jakarta')::date); end if;
 return jsonb_build_object('month',p_month,'status',coalesce(p.status,'open'),'revision',coalesce(p.revision,0),
   'canManage',private.collection_manage_allowed(),'canReopen',private.is_sa(),'source',private.scope_source(src),
   'closedAt',c.closed_at,'closedBy',c.closed_by,
   'months',(select coalesce(jsonb_agg(month order by month desc),'[]'::jsonb) from (select distinct month::text from public.ar_targets union select month from public.collection_periods) m),
   'history',(select coalesce(jsonb_agg(to_jsonb(h) order by h.id desc),'[]'::jsonb) from (
      select id,revision,action,reason,at,actor from public.collection_closing_log where month=p_month order by id desc limit 50) h));
end $function$;

CREATE OR REPLACE FUNCTION public.collection_closing_source(p_month text, p_revision integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare src jsonb;
begin
 if not private.collection_read_allowed() then raise exception 'Akses ditolak' using errcode='42501'; end if;
 select source into src from public.collection_closings where month=p_month and revision=p_revision;
 if src is null then raise exception 'Versi closing tidak ditemukan'; end if;
 return private.scope_source(src);
end $function$;

commit;
