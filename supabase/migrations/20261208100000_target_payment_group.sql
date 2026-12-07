-- Fase 108: Payment Group dari file Excel target (kolom "Payment Group") disimpan di ar_targets dan ikut ke sumber periode
-- Collection (tab Detail Business Partner Outstanding: kolom Group). Fungsi lama di-patch dari definisi LIVE (sudah berisi
-- hook closing) — gagal bila pola tidak ditemukan, agar tidak diam-diam tidak berubah.
alter table public.ar_targets add column if not exists payment_group text;

do $mig$
declare d text; n text;
begin
  -- 1. ar_target_replace: simpan payment_group (kosong → null).
  d := pg_get_functiondef('public.ar_target_replace(text,jsonb,text)'::regprocedure);
  n := regexp_replace(d, 'branch, no_sj\)(\s+select distinct on)', 'branch, no_sj, payment_group)\1');
  n := regexp_replace(n, 'a\.no_sj\)(\s+from jsonb_to_recordset)', 'a.no_sj),' || E'\n' || '    nullif(trim(r.payment_group), '''')\1');
  n := replace(n, 'branch text, no_sj text)', 'branch text, no_sj text, payment_group text)');
  if n = d or (length(n) - length(replace(n, 'payment_group', ''))) / length('payment_group') <> 3 then
    raise exception 'ar_target_replace: pola tidak ditemukan';
  end if;
  execute n;

  -- 2. Sumber periode Collection (bulan open; v1 = periode dengan aging beku).
  foreach n in array array['private.collection_source(text,date)', 'private.collection_source_v1(text,date)'] loop
    d := pg_get_functiondef(n::regprocedure);
    d := regexp_replace(d, '(business_partner,due_date,branch,no_sj)(\s+from public\.ar_targets)', '\1,payment_group\2');
    if position('no_sj,payment_group' in d) = 0 then raise exception '%: pola target tidak ditemukan', n; end if;
    execute d;
  end loop;

  -- 3. Dataset lokal target.
  d := pg_get_functiondef('public.pack_targets()'::regprocedure);
  n := regexp_replace(d, 'branch, no_sj(\s+from public\.ar_targets)', 'branch, no_sj, payment_group\1');
  n := replace(n, '''branch'', ''no_sj'']', '''branch'', ''no_sj'', ''payment_group'']');
  if (length(n) - length(replace(n, 'payment_group', ''))) / length('payment_group') <> 2 then
    raise exception 'pack_targets: pola tidak ditemukan';
  end if;
  execute n;
end
$mig$;

-- Cache sumber bulan open (private.collection_source_cache) TIDAK dihapus: dibangun ulang sendiri saat cut off / data
-- berubah; sampai saat itu kolom Group memakai Payment Group dari aging (cadangan di evaluator).
