import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Fase 128: collection_period_get & collection_closing_source hanya mengirim target collection akun (profiles.dash_collections).
const MIGRATION = "supabase/migrations/20261225090000_dash_scope_server.sql";
const U = { ulfa: "00000000-0000-0000-0000-000000000001", all: "00000000-0000-0000-0000-000000000002",
  none: "00000000-0000-0000-0000-000000000003", ghost: "00000000-0000-0000-0000-000000000009" };

const tgt = (inv: string, coll: string | null) => ({ invoice_no: inv, collection_name: coll, target: 100 });
const SOURCE = JSON.stringify({ schemaVersion: 1, month: "2026-12",
  targets: [tgt("Y1", "Yovita Ulfa"), tgt("L1", "Letitia"), tgt("Y2", " YOVITA ULFA "), tgt("N1", null)],
  aging: { lines: [{ invoice_no: "Y1", open_amt: 50 }, { invoice_no: "L1", open_amt: 70 }] }, payments: [], notes: [], promises: [] });

const BEFORE = `
create schema private; create schema auth; create role anon; create role authenticated;
create table private.ctx(uid uuid, kind text); insert into private.ctx values (null, 'sa');
create function auth.uid() returns uuid language sql as $$ select uid from private.ctx $$;
create function private.is_sa() returns boolean language sql as $$ select kind = 'sa' from private.ctx $$;
create function private.collection_read_allowed() returns boolean language sql as $$ select true $$;
create function private.collection_manage_allowed() returns boolean language sql as $$ select kind in ('sa', 'ctrl') from private.ctx $$;
create function private.collection_month(p text) returns date language sql as $$ select (p || '-01')::date $$;
create function private.collection_source_cached(p_month text, p_cutoff date) returns jsonb language sql as $$ select '${SOURCE}'::jsonb $$;
create table public.profiles(id uuid primary key, dash_collections text[]);
insert into public.profiles values ('${U.ulfa}', '{yovita ulfa}'), ('${U.all}', '{*}'), ('${U.none}', null);
create table public.ar_targets(month text);
create table public.collection_periods(month text primary key, status text, revision int);
create table public.collection_closings(id bigserial primary key, month text, revision int, source jsonb, closed_at timestamptz, closed_by text);
create table public.collection_closing_log(id bigserial primary key, month text, revision int, action text, reason text, at timestamptz, actor text);
insert into public.collection_periods values ('2026-11', 'closed', 1);
insert into public.collection_closings(month, revision, source) values ('2026-11', 1, '${SOURCE}'::jsonb);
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

const as = (uid: string | null, kind: string) => db.query("update private.ctx set uid = $1, kind = $2", [uid, kind]);
type Src = { targets: { invoice_no: string }[]; aging: { lines: unknown[] } };
const period = async (month: string) => (await db.query<{ v: { source: Src } }>("select public.collection_period_get($1) as v", [month])).rows[0].v.source;
const closing = async () => (await db.query<{ v: Src }>("select public.collection_closing_source('2026-11', 1) as v")).rows[0].v;
const inv = (s: Src) => s.targets.map((t) => t.invoice_no);

describe("Fase 128: saringan Dashboard Collection di server", () => {
  it("Super Admin: semua target", async () => {
    await as(null, "sa");
    expect(inv(await period("2026-12"))).toEqual(["Y1", "L1", "Y2", "N1"]);
    expect(inv(await closing())).toEqual(["Y1", "L1", "Y2", "N1"]);
  });

  it("akun Yovita Ulfa: hanya target Yovita (tanpa beda huruf & spasi), aging tetap utuh — periode open & closed", async () => {
    await as(U.ulfa, "coll");
    const open = await period("2026-12");
    expect(inv(open)).toEqual(["Y1", "Y2"]);
    expect(open.aging.lines).toHaveLength(2);
    expect(inv(await period("2026-11"))).toEqual(["Y1", "Y2"]);
    expect(inv(await closing())).toEqual(["Y1", "Y2"]);
  });

  it("Semua collection = semua; belum diatur / profil tidak ada = tidak ada target", async () => {
    await as(U.all, "ctrl");
    expect(inv(await period("2026-12"))).toHaveLength(4);
    await as(U.none, "coll");
    expect(inv(await period("2026-12"))).toEqual([]);
    expect(inv(await closing())).toEqual([]);
    await as(U.ghost, "coll");
    expect(inv(await period("2026-12"))).toEqual([]);
  });

  it("fungsi bantu private tidak bisa dipanggil anon", async () => {
    const r = await db.query<{ v: boolean }>("select has_function_privilege('anon', 'private.scope_source(jsonb)', 'execute') as v");
    expect(r.rows[0].v).toBe(false);
  });
});
