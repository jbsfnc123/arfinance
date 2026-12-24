import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Fase 126: kolom profiles.dash_collections + fungsi collection_names() (pilihan collection di Akun & PIN, khusus Super Admin).
const MIGRATION = "supabase/migrations/20261224100000_dash_collections.sql";

const BEFORE = `
create schema private;
create table private.ctx(kind text); insert into private.ctx values ('sa');
create function private.is_sa() returns boolean language sql as $$ select kind = 'sa' from private.ctx $$;
create role anon; create role authenticated;
create table public.profiles(id uuid primary key, display_name text);
create table public.ar_targets(month text, invoice_no text, collection_name text);
create table public.ar_aging_snapshots(id bigserial primary key, month text);
create table public.ar_aging_lines(snapshot_id bigint, invoice_no text, collection_name text);
insert into public.ar_targets values ('2026-11', 'T0', 'Letitia'), ('2026-12', 'T1', 'Yovita Ulfa'), ('2026-12', 'T2', ' yovita ulfa '),
  ('2026-12', 'T3', 'Angela Julieta'), ('2026-12', 'T4', null), ('2026-12', 'T5', '  ');
insert into public.ar_aging_snapshots(month) values ('2026-11'), ('2026-12');
insert into public.ar_aging_lines values (1, 'L0', 'Hanya Snapshot Lama'), (2, 'L1', 'Jenni Taharuddin'), (2, 'L2', 'LETITIA');
`;

let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(BEFORE);
  const m = readFileSync(MIGRATION, "utf8");
  await db.exec(m);
  await db.exec(m); // bisa dijalankan ulang
}, 60_000);
afterAll(async () => { await db?.close(); });

describe("Fase 126: dash_collections", () => {
  it("kolom text[] baru di profiles, kosong = null", async () => {
    const c = await db.query<{ data_type: string }>(
      "select data_type from information_schema.columns where table_name = 'profiles' and column_name = 'dash_collections'");
    expect(c.rows).toEqual([{ data_type: "ARRAY" }]);
    await db.query("insert into public.profiles(id, display_name) values (gen_random_uuid(), 'A')");
    await db.query("update public.profiles set dash_collections = '{*}'");
    expect((await db.query<{ v: string[] }>("select dash_collections as v from public.profiles")).rows[0].v).toEqual(["*"]);
  });

  it("collection_names: unik tanpa beda huruf, target semua bulan + aging snapshot terbaru, urut abjad", async () => {
    const r = await db.query<{ v: string[] }>("select public.collection_names() as v");
    expect(r.rows[0].v).toEqual(["Angela Julieta", "Jenni Taharuddin", "LETITIA", "Yovita Ulfa"]);
  });

  it("collection_names menolak selain Super Admin", async () => {
    await db.query("update private.ctx set kind = 'ctrl'");
    await expect(db.query("select public.collection_names()")).rejects.toThrow(/Akses ditolak/);
    await db.query("update private.ctx set kind = 'sa'");
  });
});
