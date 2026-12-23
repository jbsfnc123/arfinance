-- Fase 125: rapikan sisa hak akses menu lama di database (setelah Fase 123).
-- Menu Mutasi Bank (rek.mutasi), History Pembayaran (coll.payhist) dan Presentasi AR (lap.presentasi) sudah tidak ada di
-- AR Workspace. rek.mutasi / coll.payhist kini hanya hak membuka Dashboard AR (dashboard.tangki.space, data di D1), jadi
-- baris profile_menus-nya TETAP; yang dibuang hanya pemakaiannya di aturan baca (RLS) & fungsi AR Workspace.
--   1. RLS ar_aging_lines tanpa lap.presentasi; erp_invoices & erp_payments hanya rek.marketplace (Super Admin lolos lewat has_menu).
--   2. can_upload: aging tanpa lap.presentasi; erp = set.update (Pusat Upload Data) atau rek.marketplace.
--   3. ar_target_replace, pack_targets tanpa rek.mutasi; pack_aging(_orgs) tanpa lap.presentasi;
--      pack_erp tanpa rek.mutasi / lap.presentasi / cabang coll.payhist.
-- Definisi lain disalin persis dari database live (23-12-2026). Aman dijalankan ulang.
begin;

-- ── 1. Aturan baca (RLS) ─────────────────────────────────────────
alter policy "baca baris aging" on public.ar_aging_lines
  using (private.can_see_collection(collection_name) or private.has_menu('rek.mitra10') or private.has_menu('dash.mitra10'));
alter policy "baca invoice erp" on public.erp_invoices using (private.has_menu('rek.marketplace'));
alter policy "baca payment erp" on public.erp_payments using (private.has_menu('rek.marketplace'));

-- ── 2. Hak upload ────────────────────────────────────────────────
create or replace function private.can_upload(p_kind text)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select case p_kind
    when 'aging' then private.has_menu('set.update') or private.has_menu('rek.mitra10')
    when 'erp'   then private.has_menu('set.update') or private.has_menu('rek.marketplace')
    else false end;
$function$;

-- ── 3. Target bulanan ────────────────────────────────────────────
create or replace function public.ar_target_replace(p_month text, p_rows jsonb, p_file_name text)
 returns integer
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_count integer;
begin
  if not (private.is_ctrl() and private.has_menu('set.target')) then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  if p_month !~ '^\d{4}-\d{2}$' then
    raise exception 'Format bulan harus YYYY-MM' using errcode = '22023';
  end if;

  perform private.collection_month(p_month);
  -- Lock order matches closing and normal DML before locking the period.
  lock table public.ar_targets in row exclusive mode;
  insert into public.collection_periods(month) values(p_month) on conflict do nothing;
  perform 1 from public.collection_periods where month=p_month for update;
  if exists(select 1 from public.collection_periods where month=p_month and status='closed') then
    raise exception 'Target bulan ini sudah Closed' using errcode='55000'; end if;
  delete from public.ar_targets where month = p_month;

  insert into public.ar_targets
    (month, invoice_no, target, marketing, collection_name, business_partner, due_date, branch, no_sj, payment_group)
  select distinct on (r.invoice_no)
    p_month, r.invoice_no, r.target,
    coalesce(nullif(trim(r.marketing), ''), a.marketing),
    coalesce(nullif(trim(r.collection_name), ''), a.collection_name),
    coalesce(nullif(trim(r.business_partner), ''), a.business_partner),
    coalesce(r.due_date, a.due_date),
    nullif(trim(r.branch), ''),
    coalesce(nullif(trim(r.no_sj), ''), a.no_sj),
    nullif(trim(r.payment_group), '')
  from jsonb_to_recordset(p_rows) as r(
    invoice_no text, target numeric, marketing text, collection_name text,
    business_partner text, due_date date, branch text, no_sj text, payment_group text)
  left join public.ar_invoices a on a.invoice_no = r.invoice_no
  where nullif(trim(r.invoice_no), '') is not null and r.target is not null
  order by r.invoice_no;
  get diagnostics v_count = row_count;

  update public.data_versions set updated_at = now() where key = 'ar_targets';
  insert into public.import_log (module, kind, file_name, months, rows, user_id)
  values ('collection', 'target', p_file_name, array[p_month], v_count, (select auth.uid()));
  return v_count;
end;
$function$;

create or replace function public.pack_targets()
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare v_where text;
begin
  if private.is_ctrl() or private.my_kind() = 'coll' then
    v_where := 'true';
  elsif private.my_kind() = 'coll' then
    v_where := format('collection_name = %L', coalesce(private.my_collection(), ''));
  else
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  return jsonb_build_object('targets', private.pack(
    'select month, invoice_no, target, marketing, collection_name, business_partner, due_date, branch, no_sj, payment_group
     from public.ar_targets where ' || v_where || ' order by month, invoice_no',
    array['month', 'invoice_no', 'target', 'marketing', 'collection_name', 'business_partner', 'due_date', 'branch', 'no_sj', 'payment_group']));
end;
$function$;

-- ── 4. Paket Aging ───────────────────────────────────────────────
create or replace function public.pack_aging()
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  v_kind text := private.my_kind();
  v_all boolean;
  v_snap public.ar_aging_snapshots;
  v_where text;
begin
  v_all := v_kind in ('sa', 'ctrl', 'coll') or private.has_menu('rek.mitra10') or private.has_menu('tukar.rkm')
    or (v_kind is distinct from 'coll' and (private.has_menu('dash.tukar') or private.has_menu('tukar.ekspedisi')));
  if not v_all and v_kind is distinct from 'coll' then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  select * into v_snap from public.ar_aging_snapshots order by month desc limit 1;
  v_where := format('snapshot_id = %s', coalesce(v_snap.id, -1))
    || case when v_all then '' else format(' and collection_name = %L', coalesce(private.my_collection(), '')) end;
  return jsonb_build_object(
    'month', v_snap.month, 'uploadedAt', v_snap.created_at,
    'lines', private.pack(
      'select line_no, invoice_no, payment_group, marketing, collection_name, sales_name, bp_key, business_partner,
              tax_name, invoice_date, due_date, open_amt, cur_0_30, cur_31_60, due_1_7, due_8_30, due_31_60,
              due_61_90, due_90, days, branch, no_po, no_sj
       from public.ar_aging_lines where ' || v_where || ' order by line_no',
      array['line_no', 'invoice_no', 'payment_group', 'marketing', 'collection_name', 'sales_name', 'bp_key',
            'business_partner', 'tax_name', 'invoice_date', 'due_date', 'open_amt', 'cur_0_30', 'cur_31_60',
            'due_1_7', 'due_8_30', 'due_31_60', 'due_61_90', 'due_90', 'days', 'branch', 'no_po', 'no_sj']));
end;
$function$;

create or replace function public.pack_aging_orgs()
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  v_kind text := private.my_kind();
  v_all boolean;
  v_out jsonb := '{}'::jsonb;
  s public.ar_aging_org_snapshots;
  v_where text;
begin
  v_all := v_kind in ('sa', 'ctrl', 'coll') or private.has_menu('rek.mitra10') or private.has_menu('tukar.rkm')
    or (v_kind is distinct from 'coll' and (private.has_menu('dash.tukar') or private.has_menu('tukar.ekspedisi')));
  if not v_all and v_kind is distinct from 'coll' then
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  for s in select distinct on (organization) * from public.ar_aging_org_snapshots order by organization, month desc loop
    v_where := format('snapshot_id = %s', s.id)
      || case when v_all then '' else format(' and collection_name = %L', coalesce(private.my_collection(), '')) end;
    v_out := v_out || jsonb_build_object(s.organization, jsonb_build_object(
      'month', s.month, 'uploadedAt', s.created_at, 'asOf', s.as_of,
      'lines', private.pack(
        'select line_no, invoice_no, payment_group, marketing, collection_name, sales_name, bp_key, business_partner,
                tax_name, invoice_date, due_date, open_amt, cur_0_30, cur_31_60, due_1_7, due_8_30, due_31_60,
                due_61_90, due_90, days, branch, no_po, no_sj
         from public.ar_aging_org_lines where ' || v_where || ' order by line_no',
        array['line_no', 'invoice_no', 'payment_group', 'marketing', 'collection_name', 'sales_name', 'bp_key',
              'business_partner', 'tax_name', 'invoice_date', 'due_date', 'open_amt', 'cur_0_30', 'cur_31_60',
              'due_1_7', 'due_8_30', 'due_31_60', 'due_61_90', 'due_90', 'days', 'branch', 'no_po', 'no_sj'])));
  end loop;
  return jsonb_build_object('orgs', v_out);
end;
$function$;

-- ── 5. Paket ERP ─────────────────────────────────────────────────
create or replace function public.pack_erp()
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare v_where text;
begin
  if private.is_ctrl() or private.my_kind() = 'coll' or private.has_menu('rek.marketplace') then
    v_where := 'true';
  elsif private.my_kind() = 'coll' then
    v_where := 'invoice_no in (select invoice_no from private.my_collection_invoices())';
  else
    raise exception 'Akses ditolak' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'invoices', private.pack(
      'select invoice_no, invoice_date, amount, bp_key, due_date,
              dense_rank() over (order by coalesce(payment_term, '''')) - 1 as t,
              dense_rank() over (order by coalesce(bp_name, ''''), coalesce(bp_location, '''')) - 1 as l
       from public.erp_invoices where ' || v_where || ' order by invoice_date, invoice_no',
      array['invoice_no', 'invoice_date', 'amount', 'bp_key', 'due_date', 't', 'l']),
    'terms', private.dict('select distinct coalesce(payment_term, '''') as a, ''''::text as b from public.erp_invoices where ' || v_where, false),
    'labels', private.dict('select distinct coalesce(bp_name, '''') as a, coalesce(bp_location, '''') as b from public.erp_invoices where ' || v_where, true),
    'payments', private.pack('select invoice_no, payment_date, amount from public.erp_payments where ' || v_where || ' order by payment_date, id',
      array['invoice_no', 'payment_date', 'amount']));
end;
$function$;

commit;
