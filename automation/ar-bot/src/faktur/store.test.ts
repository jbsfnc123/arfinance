// Fase 106: Upload Faktur per akun EDI — data terpisah, unggah ulang mengganti akun itu saja, migrasi data lama.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mergeConfig } from "~/shared/catalog";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "arbot-store-"));
process.env.ARBOT_DATA_DIR = dir;
let S: typeof import("./store");
beforeAll(async () => { S = await import("./store"); });
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const item = (invoice: string, status = "Ready") => ({ index: 1, invoice, faktur: `F-${invoice}`, filename: `${invoice}.pdf`, pages: 1, size: 1, checked: true, status });
const cfg = (pick?: string) => mergeConfig({
  edi: { accounts: [{ id: "a1", label: "A", username: "U1", active: false }, { id: "a2", label: "B", username: "U2", active: true }], loginUrl: "", amountTolerance: 100 },
  jobs: pick ? { "edi.upload-faktur": { accounts: [pick] } } : {},
} as never);

describe("Upload Faktur per akun", () => {
  it("akun aktif: pilihan pengaturan job (bila dikenal), lalu akun aktif pertama", () => {
    expect(S.fakturAccount(cfg("a1"))).toBe("a1");
    expect(S.fakturAccount(cfg("zz"))).toBe("a2");
    expect(S.fakturAccount(cfg())).toBe("a2");
    expect(S.fakturAccount(cfg("a1"), { accounts: ["a2"] })).toBe("a2");
  });
  it("migrasi data lama (satu daftar) ke akun terpilih — sekali", () => {
    const legacy = path.join(dir, "work", "faktur");
    fs.mkdirSync(path.join(legacy, "split"), { recursive: true });
    fs.writeFileSync(path.join(legacy, "split", "INV-1.pdf"), "pdf");
    fs.writeFileSync(path.join(legacy, "manifest.json"), JSON.stringify({ source: "lama.pdf", createdAt: "2026-12-01T02:55:00Z", totalPages: 1, items: [item("INV-1", "Uploaded & Sent")] }));
    expect(S.migrateLegacy("a1")).toBe(true);
    expect(S.migrateLegacy("a1")).toBe(false);
    const m = S.loadManifest("a1");
    expect([m.source, m.account, m.uploadedAt, m.items[0].status]).toEqual(["lama.pdf", "a1", "2026-12-01T02:55:00Z", "Uploaded & Sent"]);
    expect(fs.existsSync(S.splitFile("a1", "INV-1.pdf"))).toBe(true);
    expect(fs.existsSync(path.join(legacy, "manifest.json"))).toBe(false);
  });
  it("data per akun terpisah; unggah ulang (resetSplit + saveManifest) hanya mengganti akun itu", () => {
    const d2 = S.resetSplit("a2");
    fs.writeFileSync(path.join(d2, "INV-5.pdf"), "pdf");
    S.saveManifest("a2", { source: "baru.pdf", createdAt: "x", uploadedAt: "x", totalPages: 1, items: [item("INV-5")] });
    expect(S.loadManifest("a1").items.map((i) => i.invoice)).toEqual(["INV-1"]);
    expect(S.loadManifest("a2").items.map((i) => i.invoice)).toEqual(["INV-5"]);
    S.patchItem("a2", "INV-5", { status: "Not Found in Draft" });
    expect(S.summarize("a2")).toMatchObject({ source: "baru.pdf", total: 1, uploaded: 0, pending: 0, failed: 1 });
    expect(S.summarize("a1")).toMatchObject({ total: 1, uploaded: 1 });
    S.resetSplit("a2"); // unggah ulang a2 → PDF lama a2 dihapus, a1 utuh
    expect(() => S.splitFile("a2", "INV-5.pdf")).toThrow(/tidak ditemukan/);
    expect(fs.existsSync(S.splitFile("a1", "INV-1.pdf"))).toBe(true);
    expect(S.listFakturAccounts().sort()).toEqual(["a1", "a2"]);
    S.clearFaktur("a2");
    expect(S.listFakturAccounts()).toEqual(["a1"]);
    expect(() => S.splitFile("a1", "../../config.json")).toThrow(/tidak ditemukan/);
    expect(() => S.loadManifest("../x")).toThrow(/tidak valid/);
  });
});
