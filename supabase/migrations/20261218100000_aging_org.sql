-- Fase 112: Aging per Organization.
-- Tabel Aging lama (ar_aging_snapshots/lines) tetap = PT. Penguin Trading dan semua konsumennya
-- (Dashboard Collection, Mitra10, RKM, closing, dst.) tidak berubah. Organization lain disimpan di
-- tabel terpisah dan hanya dibaca Collection › Daftar Tagihan (hanya lihat) lewat pack_aging_orgs().

create table if not exists public.ar_aging_org_snapshots (
  id bigint generated always as identity primary key,
  organization text not null check (organization in ('PT. Penguin Trans Nusantara', 'PT. Penguin Yakin Terjamin')),
  month char(7) not null,
  as_of date,
  report_date date,
  file_name text,
  row_count integer not null default 0,
  total_open numeric not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (organization, month)
);

create table if not exists public.ar_aging_org_lines (like public.ar_aging_lines including defaults);
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ar_aging_org_lines_pkey') then
    alter table public.ar_aging_org_lines add constraint ar_aging_org_lines_pkey primary key (snapshot_id, line_no);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ar_aging_org_lines_snapshot_fkey') then
    alter table public.ar_aging_org_lines add constraint ar_aging_org_lines_snapshot_fkey
      foreign key (snapshot_id) references public.ar_aging_org_snapshots(id) on delete cascade;
  end if;
end $$;
create index if not exists ar_aging_org_lines_invoice on public.ar_aging_org_lines (snapshot_id, invoice_no);
create index if not exists ar_aging_org_lines_coll on public.ar_aging_org_lines (snapshot_id, collection_name);

-- Hanya lewat RPC security definer.
alter table public.ar_aging_org_snapshots enable row level security;
alter table public.ar_aging_org_lines enable row level security;
revoke all on public.ar_aging_org_snapshots, public.ar_aging_org_lines from anon, authenticated;

insert into public.data_versions (key, updated_at) values ('aging_org', now()) on conflict (key) do nothing;

-- Simpan batch upload Aging (kind 'aging', meta.organization = org lain) ke tabel org.
-- Tanpa efek samping Aging lama: tidak menyentuh Mitra10, RKM, last_tagihan_update, periode Collection.
create or replace function public.aging_org_commit(p_batch uuid)
returns jsonb
language plpgsql security definer set search_path = '' set enable_nestloop = off
as $$
declare
  b private.upload_batches;
  v_org text; v_as_of date; v_month text; v_snap bigint; v_rows integer; v_total numeric;
begin
  b := private.take_batch(p_batch, 'aging');
  v_org := b.meta->>'organization';
  if v_org is null or v_org not in ('PT. Penguin Trans Nusantara', 'PT. Penguin Yakin Terjamin') then
    raise exception 'Organization Aging tidak dikenal: %', coalesce(v_org, '(kosong)') using errcode = '22023';
  end if;
  if not exists (
    select 1 from private.upload_rows u
    where u.batch = p_batch and (
      nullif(trim(u.data->>'tax_name'), '') is not null
      or coalesce((u.data->>'cur_0_30')::numeric, 0) <> 0 or coalesce((u.data->>'cur_31_60')::numeric, 0) <> 0
      or coalesce((u.data->>'due_1_7')::numeric, 0) <> 0 or coalesce((u.data->>'due_8_30')::numeric, 0) <> 0
      or coalesce((u.data->>'due_31_60')::numeric, 0) <> 0 or coalesce((u.data->>'due_61_90')::numeric, 0) <> 0
      or coalesce((u.data->>'due_90')::numeric, 0) <> 0)
  ) then
    raise exception 'File ini terlihat seperti file Target, bukan Aging (tidak ada kolom Tax Name / umur piutang). Upload lewat Target Bulanan.'
      using errcode = '22023';
  end if;
  select max((u.data->>'invoice_date')::date) into v_as_of from private.upload_rows u where u.batch = p_batch;
  if v_as_of is null then
    raise exception 'Kolom Invoice Date tidak berisi tanggal yang bisa dibaca' using errcode = '22023';
  end if;
  if b.meta ? 'reportDate' then
    v_as_of := (b.meta->>'reportDate')::date;
    if v_as_of is null or v_as_of > (now() at time zone 'Asia/Jakarta')::date then raise exception 'Tanggal laporan Aging tidak valid'; end if;
    if exists (select 1 from private.upload_rows where batch = p_batch and (data->>'invoice_date')::date > v_as_of) then
      raise exception 'Tanggal laporan mendahului tanggal invoice dalam file'; end if;
  end if;
  v_month := to_char(v_as_of, 'YYYY-MM');

  delete from public.ar_aging_org_snapshots where organization = v_org and month = v_month;
  insert into public.ar_aging_org_snapshots (organization, month, as_of, report_date, file_name)
  values (v_org, v_month, v_as_of, case when b.meta ? 'reportDate' then v_as_of end, b.file_name)
  returning id into v_snap;
  insert into public.ar_aging_org_lines (snapshot_id, line_no, payment_group, limit_group, marketing, collection_name,
    sales_name, bp_key, business_partner, tax_name, invoice_no, invoice_date, due_date, open_amt, cur_0_30, cur_31_60,
    due_1_7, due_8_30, due_31_60, due_61_90, due_90, days, branch, follow_up, no_po, no_sj, area)
  select v_snap, u.seq, r.payment_group, r.limit_group, r.marketing, r.collection_name, r.sales_name, r.bp_key,
    r.business_partner, r.tax_name, nullif(trim(r.invoice_no), ''), r.invoice_date, r.due_date, coalesce(r.open_amt, 0),
    coalesce(r.cur_0_30, 0), coalesce(r.cur_31_60, 0), coalesce(r.due_1_7, 0), coalesce(r.due_8_30, 0),
    coalesce(r.due_31_60, 0), coalesce(r.due_61_90, 0), coalesce(r.due_90, 0), r.days, r.branch, r.follow_up,
    r.no_po, r.no_sj, r.area
  from private.upload_rows u
  cross join lateral jsonb_to_record(u.data) as r(payment_group text, limit_group text, marketing text,
    collection_name text, sales_name text, bp_key text, business_partner text, tax_name text, invoice_no text,
    invoice_date date, due_date date, open_amt numeric, cur_0_30 numeric, cur_31_60 numeric, due_1_7 numeric,
    due_8_30 numeric, due_31_60 numeric, due_61_90 numeric, due_90 numeric, days integer, branch text,
    follow_up text, no_po text, no_sj text, area text)
  where u.batch = p_batch;
  get diagnostics v_rows = row_count;
  select coalesce(sum(open_amt), 0) into v_total from public.ar_aging_org_lines where snapshot_id = v_snap;
  update public.ar_aging_org_snapshots set row_count = v_rows, total_open = v_total where id = v_snap;
  delete from private.upload_batches where id = p_batch;

  -- Retensi: 2 bulan terbaru per Organization.
  delete from public.ar_aging_org_snapshots s
  where s.organization = v_org and s.id <> v_snap
    and s.id not in (select id from public.ar_aging_org_snapshots where organization = v_org order by month desc limit 2);

  insert into public.data_versions (key, updated_at) values ('aging_org', now())
  on conflict (key) do update set updated_at = excluded.updated_at;
  insert into public.import_log (module, kind, file_name, months, rows, user_id, file_sha256, detail)
  values ('data', 'aging', b.file_name, array[v_month], v_rows, (select auth.uid()), b.sha256, 'Organization: ' || v_org);
  return jsonb_build_object('rows', v_rows, 'month', v_month, 'asOf', v_as_of, 'totalOpen', v_total, 'organization', v_org);
end;
$$;

-- Aging terbaru tiap Organization lain (kolom baris sama dengan pack_aging). Hak akses = pack_aging.
create or replace function public.pack_aging_orgs()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_kind text := private.my_kind();
  v_all boolean;
  v_out jsonb := '{}'::jsonb;
  s public.ar_aging_org_snapshots;
  v_where text;
begin
  v_all := v_kind in ('sa', 'ctrl', 'coll') or private.has_menu('rek.mitra10') or private.has_menu('tukar.rkm') or private.has_menu('lap.presentasi')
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
$$;

revoke all on function public.aging_org_commit(uuid), public.pack_aging_orgs() from public, anon;
grant execute on function public.aging_org_commit(uuid), public.pack_aging_orgs() to authenticated;
