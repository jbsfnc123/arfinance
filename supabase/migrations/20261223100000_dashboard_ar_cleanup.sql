-- Fase 123: Mutasi Bank vs Realisasi & History Pembayaran BP pindah ke Dashboard AR (dashboard.tangki.space,
-- Cloudflare D1); Presentasi AR dihapus tanpa ekspor (keputusan user 23-12-2026).
--  1. Fungsi arsip / cadangan / pembersihan / hapus-upload ditulis ulang tanpa bank_mutations, deck_derived,
--     kategori 'mutasi_bank' dan dataset 'mutasi'. Hak baca arsip tidak lagi memakai menu yang sudah pindah.
--  2. Fungsi, view & tabel Mutasi + Presentasi di-drop. 5 rekening bank sudah disalin ke D1 dashboard-ar-production.
--  3. Token versi 'mutasi' & 'deck' dan centang menu 'lap.presentasi' dihapus. Menu 'rek.mutasi' & 'coll.payhist'
--     TETAP di profile_menus / role_menus: dipakai Dashboard AR untuk hak akses (dicentang di Akun & PIN).
-- Dijalankan user di SQL Editor (satu transaksi). Aman diulang (if exists / create or replace).

begin;

-- ── 1. Fungsi yang ditulis ulang ────────────────────────────────────────────

create or replace function private.archive_can_read(p_dataset text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(private.archive_admin() or private.is_ctrl() or private.has_menu('set.arsip') or case
    when p_dataset in ('erp_payments', 'erp_invoices') then private.my_kind() = 'coll'
      or private.has_menu('rek.marketplace') or private.has_menu('bill.email')
    when p_dataset = 'ar_targets' then private.my_kind() = 'coll'
    else false end, false);
$$;

create or replace function private.archive_rows(p_dataset text, p_period text)
returns table(k text, amount numeric, r jsonb) language plpgsql stable security definer set search_path = '' as $$
declare kept text[] := private.archive_kept_months();
begin
  if p_dataset = 'erp_payments' then
    if p_period = any (kept) then return; end if;
    -- Salinan data invoice ikut disimpan (kolom `invoice`): menu pembaca arsip cukup membaca 1 file per bulan.
    return query select p.id::text, p.amount, to_jsonb(p) || jsonb_build_object('invoice', to_jsonb(e)) from public.erp_payments p
      left join public.erp_invoices e on e.invoice_no = p.invoice_no
      where to_char(p.payment_date, 'YYYY-MM') = p_period;
  elsif p_dataset = 'erp_invoices' then
    if p_period = any (kept) then return; end if;
    return query select e.invoice_no, e.amount, to_jsonb(e) from public.erp_invoices e
      where to_char(e.invoice_date, 'YYYY-MM') = p_period
        and not exists (select 1 from public.erp_payments p where p.invoice_no = e.invoice_no)
        and not exists (select 1 from private.aging_invoice_keys() a where a.invoice_key = e.invoice_no);
  elsif p_dataset = 'aging_snapshot' then
    if p_period = (select s.id::text from public.ar_aging_snapshots s order by s.month desc, s.id desc limit 1) then return; end if;
    if exists (select 1 from public.collection_periods c where c.status <> 'closed' and c.aging_data ->> 'snapshotId' = p_period) then return; end if;
    return query select lpad(l.line_no::text, 8, '0'), l.open_amt, to_jsonb(l) from public.ar_aging_lines l
      where l.snapshot_id::text = p_period;
  elsif p_dataset = 'ar_targets' then
    if not exists (select 1 from public.collection_periods c where c.month = p_period and c.status = 'closed') then return; end if;
    return query select t.invoice_no, t.target, to_jsonb(t) from public.ar_targets t where t.month = p_period;
  else
    raise exception 'Dataset arsip tidak dikenal: %', p_dataset using errcode = '22023';
  end if;
end $$;

create or replace function public.archive_candidates()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb := '[]'::jsonb; ds text; per text; lbl text; n integer; amt numeric;
begin
  if not private.archive_admin() then raise exception 'Akses ditolak: khusus Super Admin' using errcode = '42501'; end if;
  for ds, per, lbl in
    select 'erp_payments', m, null from (select distinct to_char(payment_date, 'YYYY-MM') m from public.erp_payments) x
    union all select 'erp_invoices', m, null from (select distinct to_char(invoice_date, 'YYYY-MM') m from public.erp_invoices) x
    union all select 'aging_snapshot', s.id::text, 'Aging ' || s.month || coalesce(' · ' || to_char(coalesce(s.report_date, s.as_of), 'DD-MM-YYYY'), '')
      from public.ar_aging_snapshots s
    union all select 'ar_targets', m, null from (select distinct month m from public.ar_targets) x
  loop
    select count(*), coalesce(sum(a.amount), 0) into n, amt from private.archive_rows(ds, per) a;
    if n > 0 then
      v := v || jsonb_build_object('dataset', ds, 'period', per, 'label', lbl, 'rows', n, 'amount', amt,
        'archived', (select jsonb_build_object('id', i.id, 'rows', i.rows, 'at', i.created_at) from public.archive_index i
                     where i.dataset = ds and i.period = per and i.superseded_by is null));
    end if;
  end loop;
  return v;
end $$;

create or replace function public.archive_purge(p_id bigint)
returns integer language plpgsql security definer set search_path = '' as $$
declare a public.archive_index; n integer; amt numeric; v_del integer;
begin
  if not private.archive_admin() then raise exception 'Akses ditolak: khusus Super Admin' using errcode = '42501'; end if;
  select * into a from public.archive_index where id = p_id for update;
  if not found then raise exception 'Arsip % tidak ditemukan', p_id using errcode = 'P0002'; end if;
  if a.superseded_by is not null then raise exception 'Arsip % sudah digantikan versi baru', p_id using errcode = '55000'; end if;
  if a.purged_at is not null then return 0; end if;
  select count(*), coalesce(sum(x.amount), 0) into n, amt from private.archive_rows(a.dataset, a.period) x;
  if n <> a.db_rows or amt <> a.db_amount then
    raise exception 'Data % % berubah sejak diarsip (% baris sekarang, % di arsip). Arsipkan ulang.', a.dataset, a.period, n, a.db_rows
      using errcode = '55000';
  end if;
  perform set_config('arsip.purge', 'on', true); -- jalur khusus penjaga target bulan Closed (hanya di transaksi ini)
  if a.dataset = 'erp_payments' then
    delete from public.erp_payments where to_char(payment_date, 'YYYY-MM') = a.period;
  elsif a.dataset = 'erp_invoices' then
    delete from public.erp_invoices where invoice_no in (select x.k from private.archive_rows(a.dataset, a.period) x);
  elsif a.dataset = 'aging_snapshot' then
    delete from public.ar_aging_lines where snapshot_id::text = a.period;
    get diagnostics v_del = row_count;
    delete from public.ar_aging_snapshots where id::text = a.period;
  elsif a.dataset = 'ar_targets' then
    delete from public.ar_targets where month = a.period;
  end if;
  if a.dataset <> 'aging_snapshot' then get diagnostics v_del = row_count; end if;
  perform set_config('arsip.purge', '', true);
  update public.archive_index set purged_at = now(), purged_rows = v_del where id = p_id;
  insert into public.cleanup_log (by_user, mode, category, rows, detail)
    values (auth.uid(), 'arsip', 'arsip:' || a.dataset, v_del, jsonb_build_object('period', a.period, 'archive_id', p_id, 'file', a.file_name));
  return v_del;
end $$;

create or replace function private.backup_table_list()
returns text[] language sql stable security definer set search_path = '' as $$
  select array(select c.relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
      and c.relname not in ('ar_aging_lines', 'ar_aging_snapshots', 'erp_invoices', 'erp_payments', 'ar_targets',
                            'mp_order_index', 'data_versions', 'archive_index')
    order by 1);
$$;

create or replace function private.cleanup_candidates(p_category text, p_cutoff date)
returns table(key text, label text, info text, at date) language plpgsql stable security definer set search_path = '' as $$
begin
  case p_category
  when 'keterangan' then return query
    select r.ref, coalesce(r.no_sj, r.invoice_no, r.ref), r.keterangan, r.updated_at::date from public.invoice_remarks r
    where r.ref not in (select a.ref from private.aging_remark_refs() a);
  when 'tukar_ekspedisi' then return query
    select e.id::text, e.invoice_no, e.metode || coalesce(' · resi ' || e.resi, '') || coalesce(' · ' || e.kurir, ''), e.tanggal
    from public.invoice_exchanges e where upper(trim(e.invoice_no)) not in (select k.invoice_key from private.aging_invoice_keys() k);
  when 'laporan_kolektor' then return query
    select u.id::text, u.invoice_no, u.status || ' · ' || u.kurir || coalesce(' · ' || u.kode, ''), u.tanggal_tukar
    from public.courier_updates u where upper(trim(u.invoice_no)) not in (select k.invoice_key from private.aging_invoice_keys() k);
  when 'jadwal_kolektor' then return query
    select s.invoice_no, s.invoice_no, coalesce(s.business_partner, ''), s.send_date
    from public.courier_schedules s where upper(trim(s.invoice_no)) not in (select k.invoice_key from private.aging_invoice_keys() k);
  when 'catatan' then return query
    select n.id::text, n.invoice_no, n.kategori || ': ' || n.isi, n.created_at::date
    from public.notes n where upper(trim(n.invoice_no)) not in (select k.invoice_key from private.aging_invoice_keys() k);
  when 'janji_bayar' then return query
    select p.id::text, p.invoice_no, coalesce(p.isi, ''), p.promise_date
    from public.payment_promises p where upper(trim(p.invoice_no)) not in (select k.invoice_key from private.aging_invoice_keys() k);
  when 'hold_faktur' then return query
    select h.id::text, h.invoice_no, h.bp_value, h.created_at::date
    from public.tax_invoice_holds h where upper(trim(h.invoice_no)) not in (select k.invoice_key from private.aging_invoice_keys() k);
  when 'staging_upload' then return query
    select b.id::text, coalesce(b.file_name, b.kind), b.kind || ' · ' || (select count(*) from private.upload_rows u where u.batch = b.id) || ' baris', b.created_at::date
    from private.upload_batches b where b.created_at < now() - interval '1 day';
  when 'penerimaan_sj' then return query
    select r.sj_key, r.sj_no, r.receiver || ' · ' || coalesce(r.file_name, ''), r.receive_date
    from public.sj_receipts r where r.sj_key not in (select k.sj_key from private.sj_aging_keys() k);
  when 'riwayat_upload' then return query
    select i.id::text, coalesce(i.file_name, i.kind), i.module || ' · ' || i.kind || ' · ' || coalesce(i.rows, 0) || ' baris', i.at::date
    from public.import_log i where i.at::date < p_cutoff;
  when 'log_login' then return query
    select 'L' || l.id, coalesce(l.ip, '-'), case when l.success then 'login berhasil' else 'login gagal' end, l.at::date
    from private.login_attempts l where l.at::date < p_cutoff
    union all
    select 'N' || n.id, coalesce(n.ip, '-'), 'cek nama', n.at::date from private.name_lookups n where n.at::date < p_cutoff;
  when 'erp_pembayaran' then return query
    select p.id::text, p.invoice_no, coalesce(p.payment_doc, '') || ' · ' || p.amount::text, p.payment_date
    from public.erp_payments p where p.payment_date < p_cutoff;
  when 'erp_invoice' then return query
    select i.invoice_no, i.invoice_no, coalesce(i.bp_name, '') || ' · ' || i.amount::text, i.invoice_date
    from public.erp_invoices i where i.invoice_date < p_cutoff
      and upper(trim(i.invoice_no)) not in (select k.invoice_key from private.aging_invoice_keys() k)
      and not exists (select 1 from public.erp_payments p where p.invoice_no = i.invoice_no and p.payment_date >= p_cutoff);
  else raise exception 'Kategori tidak dikenal: %', p_category using errcode = '22023';
  end case;
end;
$$;

create or replace function public.cleanup_delete(p_category text, p_keys text[], p_cutoff date)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_keys text[]; v_n integer := 0; v_m integer;
begin
  if not private.is_sa() then raise exception 'Akses ditolak: khusus Super Admin' using errcode = '42501'; end if;
  if coalesce(cardinality(p_keys), 0) = 0 then return 0; end if;
  if cardinality(p_keys) > 50000 then raise exception 'Maks. 50.000 baris per penghapusan' using errcode = '22023'; end if;
  select array_agg(c.key) into v_keys from private.cleanup_candidates(p_category, p_cutoff) c where c.key = any (p_keys);
  if v_keys is null then return 0; end if;
  case p_category
  when 'keterangan' then delete from public.invoice_remarks where ref = any (v_keys);
  when 'tukar_ekspedisi' then delete from public.invoice_exchanges where id::text = any (v_keys);
  when 'laporan_kolektor' then delete from public.courier_updates where id::text = any (v_keys);
  when 'jadwal_kolektor' then delete from public.courier_schedules where invoice_no = any (v_keys);
  when 'catatan' then delete from public.notes where id::text = any (v_keys);
  when 'janji_bayar' then delete from public.payment_promises where id::text = any (v_keys);
  when 'hold_faktur' then delete from public.tax_invoice_holds where id::text = any (v_keys);
  when 'penerimaan_sj' then delete from public.sj_receipts where sj_key = any (v_keys);
  when 'staging_upload' then delete from private.upload_batches where id::text = any (v_keys);
  when 'riwayat_upload' then delete from public.import_log where id::text = any (v_keys);
  when 'log_login' then
    delete from private.login_attempts where 'L' || id = any (v_keys);
    get diagnostics v_m = row_count; v_n := v_m;
    delete from private.name_lookups where 'N' || id = any (v_keys);
  when 'erp_pembayaran' then delete from public.erp_payments where id::text = any (v_keys);
  when 'erp_invoice' then delete from public.erp_invoices where invoice_no = any (v_keys);
  end case;
  get diagnostics v_m = row_count;
  v_n := v_n + v_m;
  insert into public.cleanup_log (mode, category, rows, detail)
  values ('manual', p_category, v_n, jsonb_build_object('cutoff', p_cutoff, 'contoh', (select jsonb_agg(k) from (select unnest(v_keys[1:5]) k) x)));
  return v_n;
end;
$$;

create or replace function public.cleanup_overview(p_cutoff date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb := '[]'::jsonb; c text; n bigint;
begin
  if not private.is_sa() then raise exception 'Akses ditolak: khusus Super Admin' using errcode = '42501'; end if;
  foreach c in array array['keterangan', 'tukar_ekspedisi', 'laporan_kolektor', 'jadwal_kolektor', 'catatan', 'janji_bayar',
    'hold_faktur', 'penerimaan_sj', 'staging_upload', 'riwayat_upload', 'log_login', 'erp_pembayaran', 'erp_invoice'] loop
    select count(*) into n from private.cleanup_candidates(c, p_cutoff);
    v := v || jsonb_build_object('category', c, 'count', n);
  end loop;
  return jsonb_build_object('categories', v,
    'agingAt', (select jsonb_build_object('month', month, 'at', created_at) from public.ar_aging_snapshots order by month desc limit 1),
    'log', coalesce((select jsonb_agg(x order by x.at desc) from (
      select l.at, l.mode, l.category, l.rows, l.detail, coalesce(p.display_name, '-') as by_name
      from public.cleanup_log l left join public.profiles p on p.id = l.by_user order by l.at desc limit 50) x), '[]'::jsonb));
end;
$$;

create or replace function private.upload_ds(p_dataset text)
returns jsonb language sql immutable set search_path = '' as $$
  select case p_dataset
    when 'erp_payments' then jsonb_build_object('label', 'Pelunasan / Pembayaran ERP', 'unit', 'Payment date',
      'src', 'public.erp_payments', 'per', 'to_char(payment_date, ''YYYY-MM'')', 'amt', 'amount',
      'del', 'delete from public.erp_payments where to_char(payment_date, ''YYYY-MM'') = %L', 'keys', '["erp"]'::jsonb, 'archive', 'erp_payments')
    when 'erp_invoices' then jsonb_build_object('label', 'Invoice ERP', 'unit', 'Invoice date',
      'src', 'public.erp_invoices', 'per', 'to_char(invoice_date, ''YYYY-MM'')', 'amt', 'amount',
      'del', 'delete from public.erp_invoices where to_char(invoice_date, ''YYYY-MM'') = %L', 'keys', '["erp"]'::jsonb, 'archive', 'erp_invoices')
    when 'targets' then jsonb_build_object('label', 'Target Collection', 'unit', 'Bulan target',
      'src', 'public.ar_targets', 'per', 'month', 'amt', 'target',
      'del', 'delete from public.ar_targets where month = %L', 'keys', '["targets","ar_targets"]'::jsonb, 'archive', 'ar_targets')
    when 'aging' then jsonb_build_object('label', 'Snapshot Aging', 'unit', 'Bulan snapshot',
      'src', 'public.ar_aging_lines l join public.ar_aging_snapshots s on s.id = l.snapshot_id', 'per', 's.month', 'amt', 'l.open_amt',
      'del', 'delete from public.ar_aging_snapshots where month = %L', 'keys', '["aging","ar_invoices"]'::jsonb, 'archive', 'aging_snapshot')
    when 'sj_receipts' then jsonb_build_object('label', 'Penerimaan SJ (Monitor Surat Jalan)', 'unit', 'Receive date',
      'src', 'public.sj_receipts', 'per', 'to_char(receive_date, ''YYYY-MM'')', 'amt', '0',
      'del', 'delete from public.sj_receipts where to_char(receive_date, ''YYYY-MM'') = %L', 'keys', '["sj"]'::jsonb)
    when 'm10_kwitansi' then jsonb_build_object('label', 'Kwitansi Mitra10', 'unit', 'Tanggal kuitansi',
      'src', 'public.m10_kwitansi', 'per', 'coalesce(to_char(kuitansi_date, ''YYYY-MM''), ''(tanpa tanggal)'')', 'amt', 'total_net',
      'del', 'delete from public.m10_kwitansi where coalesce(to_char(kuitansi_date, ''YYYY-MM''), ''(tanpa tanggal)'') = %L', 'keys', '["m10"]'::jsonb)
    when 'm10_gr' then jsonb_build_object('label', 'GR Mitra10 (Receiving)', 'unit', 'Bulan upload',
      'src', 'public.m10_gr', 'per', 'to_char(created_at at time zone ''Asia/Jakarta'', ''YYYY-MM'')', 'amt', '0',
      'del', 'delete from public.m10_gr where to_char(created_at at time zone ''Asia/Jakarta'', ''YYYY-MM'') = %L', 'keys', '["m10"]'::jsonb)
    when 'cbd_sales' then jsonb_build_object('label', 'CBD Sales (Email Customer)', 'unit', 'Tanggal transaksi',
      'src', 'public.email_sales_marks', 'per', 'to_char(sale_date, ''YYYY-MM'')', 'amt', '0',
      'del', 'delete from public.email_sales_marks where to_char(sale_date, ''YYYY-MM'') = %L', 'keys', '["email_customer"]'::jsonb)
    when 'coretax' then jsonb_build_object('label', 'XML CoreTax', 'unit', 'Bulan upload',
      'src', 'public.coretax_lines l join public.coretax_batches b on b.id = l.batch_id',
      'per', 'to_char(b.created_at at time zone ''Asia/Jakarta'', ''YYYY-MM'')', 'amt', 'l.tax_base',
      'del', 'delete from public.coretax_batches where to_char(created_at at time zone ''Asia/Jakarta'', ''YYYY-MM'') = %L', 'keys', '["faktur"]'::jsonb)
    when 'jadwal_kolektor' then jsonb_build_object('label', 'Jadwal Kolektor (Upload Jadwal)', 'unit', 'Semua (diganti utuh setiap upload)',
      'src', 'public.courier_schedules', 'per', '''semua''', 'amt', 'open_amt',
      'del', 'delete from public.courier_schedules where %L = ''semua''', 'keys', '["tukar"]'::jsonb)
    when 'rkm_gr' then jsonb_build_object('label', 'Receiving RKM', 'unit', 'Semua (diganti utuh setiap upload)',
      'src', 'public.rkm_gr', 'per', '''semua''', 'amt', 'jumlah',
      'del', 'delete from public.rkm_gr where %L = ''semua''', 'keys', '["rkm"]'::jsonb)
    when 'rkm_kwitansi' then jsonb_build_object('label', 'Kwitansi RKM', 'unit', 'Semua (diganti utuh setiap upload)',
      'src', 'public.rkm_kwitansi', 'per', '''semua''', 'amt', 'jumlah_faktur_pajak',
      'del', 'delete from public.rkm_kwitansi where %L = ''semua''', 'keys', '["rkm"]'::jsonb)
    when 'so_master' then jsonb_build_object('label', 'SO Master (Cek Harga)', 'unit', 'Semua (diganti utuh setiap upload)',
      'src', 'public.so_master', 'per', '''semua''', 'amt', 'grand_total',
      'del', 'delete from public.so_master where %L = ''semua''', 'keys', '["cekharga"]'::jsonb)
  end
$$;

create or replace function public.upload_data_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d text; ds jsonb; out jsonb := '[]'::jsonb; periods jsonb;
begin
  if not private.archive_admin() then raise exception 'Akses ditolak' using errcode = '42501'; end if;
  foreach d in array array['erp_payments', 'erp_invoices', 'targets', 'aging', 'sj_receipts', 'm10_kwitansi', 'm10_gr',
                           'cbd_sales', 'coretax', 'jadwal_kolektor', 'rkm_gr', 'rkm_kwitansi', 'so_master'] loop
    ds := private.upload_ds(d);
    execute format('select coalesce(jsonb_agg(jsonb_build_object(''period'', p, ''rows'', n, ''amount'', a) order by p desc), ''[]''::jsonb)
                    from (select %s as p, count(*) as n, coalesce(sum(%s), 0) as a from %s group by 1) t where p is not null',
                   ds->>'per', ds->>'amt', ds->>'src') into periods;
    select coalesce(jsonb_agg(x.e || jsonb_build_object('locked', private.upload_lock(d, x.e->>'period'),
        'archived', exists (select 1 from public.archive_index ai where ai.dataset = ds->>'archive' and ai.superseded_by is null
          and ai.period = case when d = 'aging' then (select s.id::text from public.ar_aging_snapshots s where s.month = x.e->>'period')
                               else x.e->>'period' end))), '[]'::jsonb)
      into periods from jsonb_array_elements(periods) x(e);
    out := out || jsonb_build_array(jsonb_build_object('dataset', d, 'label', ds->>'label', 'unit', ds->>'unit',
      'hasAmount', ds->>'amt' <> '0', 'periods', periods));
  end loop;
  return out;
end $$;

-- ── 2. Drop Mutasi & Presentasi ─────────────────────────────────────────────

drop function if exists public.mutasi_import(jsonb, text);
drop function if exists public.mutasi_set_excluded(bigint[], boolean, text);
drop function if exists public.pack_mutasi();
drop function if exists public.pack_erp_recent();
drop function if exists public.deck_month_save(text, text, integer, integer, text, boolean);
drop function if exists public.deck_month_delete(text);

drop view if exists public.v_bank_mutations;
drop table if exists public.bank_mutation_exclusions;
drop table if exists public.bank_mutations;
drop table if exists public.bank_accounts;
drop table if exists public.deck_months;
drop table if exists public.deck_state;

-- ── 3. Token versi & menu ───────────────────────────────────────────────────

delete from public.data_versions where key in ('mutasi', 'deck');
delete from public.profile_menus where submenu_id = 'lap.presentasi';
delete from public.role_menus where submenu_id = 'lap.presentasi';
-- Tidak pernah ada arsip Mutasi Bank (0 baris saat migrasi); baris indeks lama (bila ada) tidak lagi bisa dibaca.
delete from public.archive_index where dataset = 'bank_mutations';

commit;
