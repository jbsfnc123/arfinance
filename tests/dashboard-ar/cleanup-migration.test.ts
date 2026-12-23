import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CLEANUP_CATEGORIES } from "../../lib/modules/cleanup";

// Fase 123: migrasi pembersihan Mutasi/History/Presentasi dijalankan pada skema tiruan (tabel & fungsi lama ada,
// data contoh fiktif). Fungsi bantu private.* diganti stub yang membaca peran dari private.ctx.
const MIGRATION = "supabase/migrations/20261223100000_dashboard_ar_cleanup.sql";

const BEFORE = `
create schema private; create schema auth;
create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create table private.ctx(kind text, menus text[]); insert into private.ctx values ('sa', '{}');
create function private.my_kind() returns text language sql as $$ select kind from private.ctx $$;
create function private.has_menu(m text) returns boolean language sql as $$ select m = any (menus) from private.ctx $$;
create function private.is_ctrl() returns boolean language sql as $$ select kind in ('sa', 'ctrl') from private.ctx $$;
create function private.is_sa() returns boolean language sql as $$ select kind = 'sa' from private.ctx $$;
create function private.archive_admin() returns boolean language sql as $$ select kind = 'sa' from private.ctx $$;
create function private.archive_kept_months() returns text[] language sql as $$ select array['2026-12'] $$;
create function private.aging_invoice_keys() returns table(invoice_key text) language sql as $$ select null::text where false $$;
create function private.aging_remark_refs() returns table(ref text) language sql as $$ select null::text where false $$;
create function private.sj_aging_keys() returns table(sj_key text) language sql as $$ select null::text where false $$;
create function private.upload_lock(d text, p text) returns text language sql as $$ select null::text $$;

create table erp_payments(id bigserial primary key, invoice_no text, payment_date date, amount numeric, payment_doc text);
create table erp_invoices(invoice_no text primary key, invoice_date date, amount numeric, bp_name text);
create table ar_aging_snapshots(id bigserial primary key, month text, report_date date, as_of date, created_at timestamptz default now());
create table ar_aging_lines(snapshot_id bigint, line_no int, open_amt numeric);
create table collection_periods(month text, status text, aging_data jsonb);
create table ar_targets(month text, invoice_no text, target numeric);
create table archive_index(id bigserial primary key, dataset text, period text, rows int, created_at timestamptz default now(),
  superseded_by bigint, purged_at timestamptz, purged_rows int, db_rows int, db_amount numeric, file_name text);
create table cleanup_log(at timestamptz default now(), by_user uuid, mode text, category text, rows int, detail jsonb);
create table profiles(id uuid, display_name text);
create table data_versions(key text primary key, updated_at timestamptz default now());
create table profile_menus(user_id uuid, submenu_id text);
create table role_menus(role_id int, submenu_id text);
create table invoice_remarks(ref text, no_sj text, invoice_no text, keterangan text, updated_at timestamptz);
create table invoice_exchanges(id bigserial, invoice_no text, metode text, resi text, kurir text, tanggal date);
create table courier_updates(id bigserial, invoice_no text, status text, kurir text, kode text, tanggal_tukar date);
create table courier_schedules(invoice_no text, business_partner text, send_date date, open_amt numeric);
create table notes(id bigserial, invoice_no text, kategori text, isi text, created_at timestamptz);
create table payment_promises(id bigserial, invoice_no text, isi text, promise_date date);
create table tax_invoice_holds(id bigserial, invoice_no text, bp_value text, created_at timestamptz);
create table private.upload_batches(id uuid, file_name text, kind text, created_at timestamptz);
create table private.upload_rows(batch uuid);
create table sj_receipts(sj_key text, sj_no text, receiver text, file_name text, receive_date date);
create table import_log(id bigserial, file_name text, kind text, module text, rows int, at timestamptz);
create table private.login_attempts(id bigserial, ip text, success boolean, at timestamptz);
create table private.name_lookups(id bigserial, ip text, at timestamptz);
create table m10_kwitansi(kuitansi_date date, total_net numeric);
create table m10_gr(created_at timestamptz);
create table email_sales_marks(sale_date date);
create table coretax_batches(id bigserial primary key, created_at timestamptz);
create table coretax_lines(batch_id bigint, tax_base numeric);
create table rkm_gr(jumlah numeric);
create table rkm_kwitansi(jumlah_faktur_pajak numeric);
create table so_master(grand_total numeric);
create table mp_order_index(id int);

-- Objek Mutasi & Presentasi yang akan di-drop (fiktif)
create table bank_accounts(code text primary key, last4 text, sort int, active boolean);
create table bank_mutations(id bigserial primary key, account text references bank_accounts(code), tx_date date, amount numeric, keterangan text, catatan text);
create table bank_mutation_exclusions(account text, tx_date date, amount numeric, keterangan text, catatan text, note text);
create view v_bank_mutations as select m.*, false as excluded, null::text as excluded_note from bank_mutations m;
create table deck_months(month text primary key, data text);
create table deck_state(id int, state jsonb);
create function mutasi_import(p_sheets jsonb, p_file_name text) returns integer language sql as $$ select 0 $$;
create function mutasi_set_excluded(p_ids bigint[], p_excluded boolean, p_note text) returns integer language sql as $$ select 0 $$;
create function pack_mutasi() returns jsonb language sql as $$ select '{}'::jsonb $$;
create function pack_erp_recent() returns jsonb language sql as $$ select '{}'::jsonb $$;
create function deck_month_save(p_month text, p_data text, p_filled integer, p_total integer, p_file text, p_upload boolean) returns void language sql as $$ select $$;
create function deck_month_delete(p_month text) returns void language sql as $$ select $$;

insert into bank_accounts values ('BANK-1111', '1111', 1, true);
insert into bank_mutations(account, tx_date, amount) values ('BANK-1111', '2026-11-03', 500);
insert into deck_months values ('2026-10', 'x');
insert into data_versions(key) values ('mutasi'), ('deck'), ('erp'), ('aging');
insert into profile_menus values ('00000000-0000-0000-0000-000000000001', 'lap.presentasi'), ('00000000-0000-0000-0000-000000000001', 'rek.mutasi'),
  ('00000000-0000-0000-0000-000000000002', 'coll.payhist'), ('00000000-0000-0000-0000-000000000002', 'coll.tagihan');
insert into role_menus values (1, 'lap.presentasi'), (1, 'coll.payhist');
insert into erp_payments(invoice_no, payment_date, amount) values ('INV-A', '2026-10-05', 100);
insert into ar_targets values ('2026-09', 'INV-A', 100);
insert into collection_periods values ('2026-09', 'closed', '{}');
`;

let db: PGlite;
const rows = async <T>(s: string) => (await db.query<T>(s)).rows;
const one = async <T>(s: string) => (await rows<T>(s))[0];

beforeAll(async () => {
  db = new PGlite();
  await db.exec(BEFORE);
  const sql = readFileSync(MIGRATION, "utf8");
  await db.exec(sql);
  await db.exec(sql); // aman diulang
}, 30000);
afterAll(async () => { await db?.close(); });

describe("migrasi Fase 123 (Dashboard AR)", () => {
  it("tabel, view & fungsi Mutasi/Presentasi hilang", async () => {
    const t = await rows<{ relname: string }>(`select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and relname ~ '^(bank_|deck_|v_bank)'`);
    expect(t).toEqual([]);
    const f = await rows<{ proname: string }>(`select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and proname in ('mutasi_import', 'mutasi_set_excluded', 'pack_mutasi', 'pack_erp_recent', 'deck_month_save', 'deck_month_delete')`);
    expect(f).toEqual([]);
  });

  it("token versi & centang Presentasi dihapus; hak menu Dashboard AR tetap", async () => {
    expect((await rows<{ key: string }>("select key from data_versions order by key")).map((r) => r.key)).toEqual(["aging", "erp"]);
    expect((await rows<{ submenu_id: string }>("select submenu_id from profile_menus order by 1")).map((r) => r.submenu_id))
      .toEqual(["coll.payhist", "coll.tagihan", "rek.mutasi"]);
    expect((await rows<{ submenu_id: string }>("select submenu_id from role_menus")).map((r) => r.submenu_id)).toEqual(["coll.payhist"]);
  });

  it("pembersihan: kategori mutasi_bank ditolak; ringkasan berjalan & sama dengan katalog aplikasi", async () => {
    await expect(db.query("select * from private.cleanup_candidates('mutasi_bank', '2026-12-01')")).rejects.toThrow(/Kategori tidak dikenal/);
    const o = await one<{ v: { categories: { category: string }[] } }>("select public.cleanup_overview('2026-12-01') v");
    expect(o.v.categories.map((c) => c.category)).toEqual(CLEANUP_CATEGORIES.map((c) => c.key));
    expect(await one<{ n: number }>("select public.cleanup_delete('erp_pembayaran', array['1'], '2026-12-01') n")).toEqual({ n: 1 });
  });

  it("hapus-upload & arsip tanpa dataset Mutasi", async () => {
    expect(await one("select private.upload_ds('mutasi') v")).toEqual({ v: null });
    expect((await one<{ v: { label: string } }>("select private.upload_ds('erp_payments') v")).v.label).toBe("Pelunasan / Pembayaran ERP");
    const ov = await one<{ v: { dataset: string }[] }>("select public.upload_data_overview() v");
    expect(ov.v.map((d) => d.dataset)).not.toContain("mutasi");
    expect(ov.v).toHaveLength(13);
    await expect(db.query("select * from private.archive_rows('bank_mutations', '2026-11')")).rejects.toThrow(/Dataset arsip tidak dikenal/);
    const cand = await one<{ v: { dataset: string; period: string }[] }>("select public.archive_candidates() v");
    expect(cand.v.map((c) => `${c.dataset}:${c.period}`)).toEqual(["ar_targets:2026-09"]);
    expect(await one("select private.backup_table_list() @> array['erp_payments'] v")).toEqual({ v: false });
  });

  it("hak baca arsip tidak lagi lewat menu yang pindah ke Dashboard AR", async () => {
    await db.exec("update private.ctx set kind = 'viewer', menus = array['rek.mutasi', 'coll.payhist', 'lap.presentasi']");
    for (const ds of ["erp_payments", "erp_invoices", "ar_targets", "bank_mutations"])
      expect(await one(`select private.archive_can_read('${ds}') v`), ds).toEqual({ v: false });
    await db.exec("update private.ctx set menus = array['bill.email']");
    expect(await one("select private.archive_can_read('erp_invoices') v")).toEqual({ v: true });
    await db.exec("update private.ctx set kind = 'sa', menus = '{}'");
  });
});
