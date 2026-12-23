import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Fase 125: sisa hak akses menu lama (rek.mutasi / coll.payhist / lap.presentasi) dibuang dari RLS & fungsi AR Workspace.
// Skema tiruan berisi fungsi & aturan baca versi lama; peran & menu dibaca dari private.ctx.
const MIGRATION = "supabase/migrations/20261223110000_menu_refs_cleanup.sql";
const OLD = /(rek\.mutasi|coll\.payhist|lap\.presentasi)/;

const BEFORE = `
create schema private; create schema auth;
create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create table private.ctx(kind text, menus text[], coll text); insert into private.ctx values ('sa', '{}', null);
create function private.my_kind() returns text language sql as $$ select kind from private.ctx $$;
create function private.is_sa() returns boolean language sql as $$ select kind = 'sa' from private.ctx $$;
create function private.has_menu(m text) returns boolean language sql as $$ select kind = 'sa' or m = any (menus) from private.ctx $$;
create function private.is_ctrl() returns boolean language sql as $$ select coalesce(kind in ('sa', 'ctrl'), false) from private.ctx $$;
create function private.my_collection() returns text language sql as $$ select coll from private.ctx $$;
create function private.can_see_collection(c text) returns boolean language sql as $$ select c = coll from private.ctx $$;
create function private.my_collection_invoices() returns table(invoice_no text) language sql as $$ select null::text where false $$;
create function private.collection_month(p text) returns void language sql as $$ select $$;
create function private.pack(q text, cols text[]) returns jsonb language plpgsql as $$
  declare r jsonb; begin execute 'select coalesce(jsonb_agg(t), ''[]'') from (' || q || ') t' into r; return r; end $$;
create function private.dict(q text, b boolean) returns jsonb language plpgsql as $$
  declare r jsonb; begin execute 'select coalesce(jsonb_agg(t), ''[]'') from (' || q || ') t' into r; return r; end $$;

create table erp_invoices(invoice_no text primary key, invoice_date date, amount numeric, bp_key text, due_date date, payment_term text, bp_name text, bp_location text);
create table erp_payments(id bigserial primary key, invoice_no text, payment_date date, amount numeric);
create table ar_aging_snapshots(id bigserial primary key, month text, created_at timestamptz default now());
create table ar_aging_lines(snapshot_id bigint, line_no int, invoice_no text, payment_group text, marketing text, collection_name text, sales_name text,
  bp_key text, business_partner text, tax_name text, invoice_date date, due_date date, open_amt numeric, cur_0_30 numeric, cur_31_60 numeric,
  due_1_7 numeric, due_8_30 numeric, due_31_60 numeric, due_61_90 numeric, due_90 numeric, days int, branch text, no_po text, no_sj text);
create table ar_aging_org_snapshots(id bigserial primary key, organization text, month text, as_of date, created_at timestamptz default now());
create table ar_aging_org_lines (like ar_aging_lines);
create table ar_targets(month text, invoice_no text, target numeric, marketing text, collection_name text, business_partner text,
  due_date date, branch text, no_sj text, payment_group text);
create table ar_invoices(invoice_no text, marketing text, collection_name text, business_partner text, due_date date, no_sj text);
create table collection_periods(month text primary key, status text default 'open');
create table data_versions(key text primary key, updated_at timestamptz default now());
create table import_log(id bigserial, module text, kind text, file_name text, months text[], rows int, user_id uuid);
create table profile_menus(user_id uuid, submenu_id text);

alter table erp_invoices enable row level security; alter table erp_payments enable row level security; alter table ar_aging_lines enable row level security;
create policy "baca baris aging" on ar_aging_lines for select using (private.can_see_collection(collection_name) or private.has_menu('rek.mitra10') or private.has_menu('lap.presentasi') or private.has_menu('dash.mitra10'));
create policy "baca invoice erp" on erp_invoices for select using (private.has_menu('rek.mutasi') or private.has_menu('lap.presentasi') or private.has_menu('rek.marketplace'));
create policy "baca payment erp" on erp_payments for select using (private.has_menu('rek.mutasi') or private.has_menu('lap.presentasi') or private.has_menu('rek.marketplace'));

-- Fungsi versi lama (potongan menu yang relevan saja)
create function private.can_upload(p_kind text) returns boolean language sql as $$
  select case p_kind when 'aging' then private.has_menu('set.update') or private.has_menu('lap.presentasi')
    when 'erp' then private.has_menu('rek.mutasi') or private.has_menu('rek.marketplace') else false end $$;
create function public.ar_target_replace(p_month text, p_rows jsonb, p_file_name text) returns integer language plpgsql as $$
  begin if not private.has_menu('rek.mutasi') then raise exception 'x'; end if; return 0; end $$;
create function public.pack_targets() returns jsonb language plpgsql as $$ begin perform private.has_menu('rek.mutasi'); return '{}'; end $$;
create function public.pack_aging() returns jsonb language plpgsql as $$ begin perform private.has_menu('lap.presentasi'); return '{}'; end $$;
create function public.pack_aging_orgs() returns jsonb language plpgsql as $$ begin perform private.has_menu('lap.presentasi'); return '{}'; end $$;
create function public.pack_erp() returns jsonb language plpgsql as $$ begin perform private.has_menu('coll.payhist'); return '{}'; end $$;

insert into erp_invoices values ('INV1', '2026-12-01', 100, 'C1', '2026-12-31', 'Net 30', 'Toko A', 'Jakarta');
insert into erp_payments(invoice_no, payment_date, amount) values ('INV1', '2026-12-10', 100);
insert into ar_targets(month, invoice_no, target) values ('2026-12', 'INV1', 100);
insert into ar_aging_snapshots(month) values ('2026-12');
insert into ar_aging_lines(snapshot_id, line_no, invoice_no, collection_name, open_amt) values (1, 1, 'INV1', 'Andi', 100);
insert into data_versions(key) values ('ar_targets');
insert into profile_menus values ('00000000-0000-0000-0000-000000000001', 'rek.mutasi'), ('00000000-0000-0000-0000-000000000002', 'coll.payhist');
create role app_user; grant usage on schema private, auth to app_user; grant select on all tables in schema public, private to app_user; grant update on private.ctx to app_user;
`;

let db: PGlite;
const as = (kind: string, menus: string[] = [], coll: string | null = null) =>
  db.query("update private.ctx set kind = $1, menus = $2, coll = $3", [kind, menus, coll]);
const ok = async (sql: string) => { await db.query(sql); return true; };
const denied = async (sql: string) => db.query(sql).then(() => false, (e: Error) => /Akses ditolak/.test(e.message));

beforeAll(async () => {
  db = new PGlite();
  await db.exec(BEFORE);
  const m = readFileSync(MIGRATION, "utf8");
  await db.exec(m);
  await db.exec(m); // bisa dijalankan ulang
}, 60_000);
afterAll(async () => { await db?.close(); });

describe("Fase 125: sisa hak akses menu lama", () => {
  it("tidak ada fungsi maupun aturan baca yang masih memakai rek.mutasi / coll.payhist / lap.presentasi", async () => {
    const fns = await db.query<{ proname: string; prosrc: string }>(
      "select proname, prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private')");
    expect(fns.rows.filter((f) => OLD.test(f.prosrc)).map((f) => f.proname)).toEqual([]);
    const pol = await db.query<{ policyname: string; qual: string }>("select policyname, qual from pg_policies");
    expect(pol.rows).toHaveLength(3);
    expect(pol.rows.filter((p) => OLD.test(p.qual))).toEqual([]);
  });

  it("baris profile_menus (hak Dashboard AR) tetap", async () => {
    const r = await db.query<{ n: number }>("select count(*)::int as n from profile_menus where submenu_id in ('rek.mutasi', 'coll.payhist')");
    expect(r.rows[0].n).toBe(2);
  });

  it("can_upload: erp lewat Pusat Upload Data / Marketplace; menu lama tidak lagi", async () => {
    const can = async (kind: string) => (await db.query<{ v: boolean }>("select private.can_upload($1) as v", [kind])).rows[0].v;
    await as("ctrl", ["set.update"]);
    expect([await can("erp"), await can("aging"), await can("target")]).toEqual([true, true, false]);
    await as("ctrl", ["rek.marketplace"]);
    expect(await can("erp")).toBe(true);
    await as("ctrl", ["rek.mutasi", "lap.presentasi"]);
    expect([await can("erp"), await can("aging")]).toEqual([false, false]);
  });

  it("pack_erp / pack_targets / pack_aging: collection & controller tetap boleh; menu lama saja ditolak", async () => {
    await as("coll", [], "Andi");
    expect(await ok("select public.pack_erp()")).toBe(true);
    expect(await ok("select public.pack_targets()")).toBe(true);
    expect(await ok("select public.pack_aging()")).toBe(true);
    await as("ctrl");
    const erp = (await db.query<{ v: { invoices: unknown[]; payments: unknown[] } }>("select public.pack_erp() as v")).rows[0].v;
    expect([erp.invoices.length, erp.payments.length]).toEqual([1, 1]);
    await as("ext", ["rek.marketplace"]);
    expect(await ok("select public.pack_erp()")).toBe(true);
    await as("ext", ["coll.payhist", "rek.mutasi", "lap.presentasi"]);
    expect(await denied("select public.pack_erp()")).toBe(true);
    expect(await denied("select public.pack_targets()")).toBe(true);
    expect(await denied("select public.pack_aging()")).toBe(true);
    expect(await denied("select public.pack_aging_orgs()")).toBe(true);
  });

  it("ar_target_replace: controller + Upload Target; rek.mutasi saja ditolak", async () => {
    await as("ctrl", ["rek.mutasi"]);
    expect(await denied(`select public.ar_target_replace('2026-12', '[]'::jsonb, 'x.xlsx')`)).toBe(true);
    await as("ctrl", ["set.target"]);
    const r = await db.query<{ n: number }>(`select public.ar_target_replace('2026-12', '[{"invoice_no":"INV2","target":50}]'::jsonb, 'x.xlsx') as n`);
    expect(r.rows[0].n).toBe(1);
  });

  it("RLS: erp hanya Marketplace (atau Super Admin); aging tanpa Presentasi", async () => {
    await db.exec("set role app_user");
    try {
      const n = async (t: string) => (await db.query<{ n: number }>(`select count(*)::int as n from ${t}`)).rows[0].n;
      await as("ctrl", ["rek.mutasi", "lap.presentasi", "coll.payhist"]);
      expect([await n("erp_invoices"), await n("erp_payments"), await n("ar_aging_lines")]).toEqual([0, 0, 0]);
      await as("ctrl", ["rek.marketplace"]);
      expect([await n("erp_invoices"), await n("erp_payments")]).toEqual([1, 1]);
      await as("sa");
      expect(await n("erp_invoices")).toBe(1);
      await as("coll", [], "Andi");
      expect(await n("ar_aging_lines")).toBe(1);
    } finally {
      await db.exec("reset role");
    }
  });
});
