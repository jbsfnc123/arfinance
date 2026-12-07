-- Rollback Fase 108: kembalikan fungsi tanpa payment_group (pola kebalikan migrasi), lalu buang kolomnya.
do $mig$
declare d text; n text;
begin
  d := pg_get_functiondef('public.ar_target_replace(text,jsonb,text)'::regprocedure);
  d := replace(d, 'branch, no_sj, payment_group)', 'branch, no_sj)');
  d := regexp_replace(d, ',\s+nullif\(trim\(r\.payment_group\), ''''\)', '');
  d := replace(d, 'branch text, no_sj text, payment_group text)', 'branch text, no_sj text)');
  execute d;
  foreach n in array array['private.collection_source(text,date)', 'private.collection_source_v1(text,date)'] loop
    execute replace(pg_get_functiondef(n::regprocedure), 'no_sj,payment_group', 'no_sj');
  end loop;
  d := pg_get_functiondef('public.pack_targets()'::regprocedure);
  d := replace(replace(d, 'branch, no_sj, payment_group', 'branch, no_sj'), '''no_sj'', ''payment_group'']', '''no_sj'']');
  execute d;
end
$mig$;
alter table public.ar_targets drop column if exists payment_group;
