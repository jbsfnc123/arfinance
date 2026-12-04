// Fase 97: Import to BOT AR Workspace → AR Bot lokal.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "arbot-link-"));
process.env.ARBOT_DATA_DIR = dir; // sebelum paths.ts dimuat (import dinamis di bawah)
type Link = typeof import("./link");
type Store = typeof import("./store");
type Inv = typeof import("./invoices");
let L: Link, S: Store, I: Inv;
beforeAll(async () => { L = await import("./link"); S = await import("./store"); I = await import("./invoices"); });
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const item = (invoice: string) => ({ index: 1, invoice, faktur: `F-${invoice}`, filename: `${invoice}.pdf`, pages: 1, size: 1, checked: true, status: "Ready" });

describe("origin link", () => {
  it("hanya origin AR Workspace yang persis terdaftar", () => {
    for (const o of ["https://tangki.space", "https://ar.tangki.space", "https://ap.tangki.space", "http://localhost:3100"]) expect(L.linkOriginOk(o)).toBe(true);
    for (const o of [undefined, "", "null", "https://arfinance-eight.vercel.app", "https://arfinance-evil.vercel.app", "https://ar.tangki.space.evil.com",
      "http://ar.tangki.space", "https://evil-tangki.space", "http://127.0.0.1:39271"]) {
      expect(L.linkOriginOk(o)).toBe(false);
    }
    expect(L.linkOrigins("https://ar.example.com/, javascript:x, http://intranet:8080").slice(-2)).toEqual(["https://ar.example.com", "http://intranet:8080"]);
  });
});

describe("data Import to BOT", () => {
  it("cleanLinkRows: trim, angka, buang tanpa No Invoice, tolak bukan daftar", () => {
    expect(L.cleanLinkRows([{ invoice: " A ", no_po: "PO1 ", no_sj: 7, open_amt: "1500.5" }, { invoice: "" }, null, { invoice: "B", open_amt: "x" }]))
      .toEqual([{ invoice: "A", no_po: "PO1", no_sj: "7", open_amt: 1500.5 }, { invoice: "B", no_po: "", no_sj: "", open_amt: 0 }]);
    expect(() => L.cleanLinkRows({})).toThrow(/daftar/);
    expect(() => L.cleanLinkRows(Array(L.MAX_LINK_ROWS + 1).fill({ invoice: "A" }))).toThrow(/maksimal/);
  });
  it("tanpa daftar faktur: sheet Invoice diganti (dedup) & data PO tersimpan", () => {
    const r = L.applyLinkedPo([{ invoice: "inv-1", no_po: "P1", no_sj: "S1", open_amt: 10 }, { invoice: "INV-1", no_po: "P2", no_sj: "S2", open_amt: 20 }, { invoice: "INV-2", no_po: "P3", no_sj: "", open_amt: 5 }]);
    expect(r).toMatchObject({ rows: 3, matched: 0, fakturItems: 0, invoices: 2 });
    const inv = I.loadInvoices();
    expect(inv.source).toBe(L.LINK_SOURCE);
    expect(inv.items.map((i) => [i.invoice, i.no_po, i.checked, i.status])).toEqual([["INV-1", "P2", true, "Ready"], ["INV-2", "P3", true, "Ready"]]);
    expect(L.loadPoSource()?.rows).toHaveLength(3);
  });
  it("dengan daftar faktur: pilih cepat di SEMUA akun yang punya data + PDF baru ikut memakai data PO terakhir", () => {
    S.saveManifest("a1", { source: "a.pdf", createdAt: null, totalPages: 2, items: [item("INV-2"), item("INV-9")] });
    S.saveManifest("a2", { source: "b.pdf", createdAt: null, totalPages: 1, items: [item("INV-7")] });
    const r = L.applyLinkedPo([{ invoice: "INV-2", no_po: "P3", no_sj: "S3", open_amt: 5 }, { invoice: "INV-7", no_po: "P7", no_sj: "S7", open_amt: 7 }]);
    expect(r).toMatchObject({ matched: 2, fakturItems: 3 });
    expect(S.loadManifest("a1").items.map((i) => [i.invoice, i.checked, i.in_po, i.no_po])).toEqual([["INV-2", true, true, "P3"], ["INV-9", false, false, undefined]]);
    expect(S.loadManifest("a2").items.map((i) => [i.invoice, i.no_po])).toEqual([["INV-7", "P7"]]);
    const fresh = L.withSavedPo([item("INV-2"), item("INV-5")]);
    expect(fresh.map((i) => [i.invoice, i.checked, i.no_sj])).toEqual([["INV-2", true, "S3"], ["INV-5", false, undefined]]);
  });
  it("kosong → galat, data lama tidak berubah", () => {
    expect(() => L.applyLinkedPo([{ invoice: " " }])).toThrow(/No Invoice/);
    expect(L.loadPoSource()?.rows).toHaveLength(2);
  });
});
