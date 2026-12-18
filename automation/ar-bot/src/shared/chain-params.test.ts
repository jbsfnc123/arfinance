// Fase 103: opsi per job Rangkaian & Jadwal AR Bot (sama dengan Tools Support › BOT).
import { describe, expect, it } from "vitest";
import { CHAIN_JOB_IDS, chainJobLabel, initialChainParams, isWriteJob, normalizeChainParams, prevMonthEnd, resolveRelative } from "./chain-params";
import type { EdiAccount } from "./types";

const ACC: EdiAccount[] = [
  { id: "a1", label: "Toko A", username: "PENGU338", active: true },
  { id: "a2", label: "", username: "PENGU614", active: true },
  { id: "a3", label: "Toko C", username: "PENGU683", active: false },
];
const IDS = ACC.map((a) => a.id);

describe("opsi rangkaian AR Bot", () => {
  it("job rangkaian: semua kecuali Upload Faktur; Inbox/Outbox = aksi tulis", () => {
    expect(CHAIN_JOB_IDS).not.toContain("edi.upload-faktur");
    expect(CHAIN_JOB_IDS).toContain("edi.invoice-inbox");
    expect(isWriteJob("edi.outbox-invoice")).toBe(true);
    expect(isWriteJob("edi.gr")).toBe(false);
  });
  it("normalisasi: kunci relevan, batas nilai, akun hanya id dikenal (urut daftar)", () => {
    expect(normalizeChainParams("edi.invoice-inbox", { inboxMode: "new", limit: 999, accounts: ["a2", "x", "a1"], push: true, days: 3 }, IDS))
      .toEqual({ accounts: ["a1", "a2"], inboxMode: "new", limit: 200 });
    expect(normalizeChainParams("edi.gr", { days: 0 }, IDS)).toEqual({ push: true, accounts: [], days: 1 });
    expect(normalizeChainParams("jasper.sj", { days: 500, push: true }, IDS)).toEqual({ days: 92 });
    expect(normalizeChainParams("jasper.aging", { statement: "prev_month_end", push: false }, IDS)).toEqual({ push: false, statement: "prev_month_end", orgs: ["PT. Penguin Trading"] });
    expect(normalizeChainParams("jasper.aging", { orgs: ["PT. Penguin Trans Nusantara", "?"] }, IDS).orgs).toEqual(["PT. Penguin Trans Nusantara"]);
    expect(normalizeChainParams("jasper.invoice-by-date", { month: "previous" }, IDS)).toEqual({ push: false, month: "previous" });
  });
  it("rangkaian lama tanpa params memakai pengaturan job tersimpan (tanpa tanggal mutlak)", () => {
    expect(initialChainParams("edi.gr", undefined, { push: false, accounts: ["a3"], start: "2026-01-01" }, IDS)).toEqual({ push: false, accounts: ["a3"], days: 30 });
    expect(initialChainParams("edi.invoice-inbox", { inboxMode: "new", accounts: [] }, { accounts: ["a1"], inboxMode: "completed" }, IDS))
      .toEqual({ accounts: [], inboxMode: "new", limit: 0 });
  });
  it("periode relatif → tanggal saat berjalan", () => {
    const T = "2026-03-05";
    expect(resolveRelative("edi.gr", { days: 7, push: true }, T)).toMatchObject({ start: "2026-02-26", end: T });
    expect(resolveRelative("edi.gr", { days: 7, start: "2026-01-01", end: "2026-01-31" }, T)).toMatchObject({ start: "2026-01-01" });
    expect(resolveRelative("edi.kwitansi", { month: "previous" }, T)).toMatchObject({ start: "2026-02-01", end: "2026-02-28" });
    expect(resolveRelative("jasper.invoice-by-date", { month: "current" }, T).start).toBeUndefined();
    expect(resolveRelative("jasper.aging", { statement: "prev_month_end" }, T).cutoffs).toEqual(["2026-02-28"]);
    expect(resolveRelative("jasper.aging", { statement: "today" }, T).cutoffs).toBeUndefined();
    expect(prevMonthEnd("2026-01-10")).toBe("2025-12-31");
  });
  it("label ringkas", () => {
    expect(chainJobLabel("edi.invoice-inbox", { inboxMode: "new", limit: 5, accounts: ["a1", "a2"] }, ACC)).toBe("Invoice Inbox (New, maks 5, Toko A, PENGU614)");
    expect(chainJobLabel("edi.gr", { days: 30, accounts: ["a1", "a2", "a3"], push: false }, ACC)).toBe("GR Report (30 hari, 3 akun, tanpa kirim)");
    expect(chainJobLabel("jasper.aging", { statement: "prev_month_end", push: true }, ACC)).toBe("Aging (akhir bulan lalu)");
    expect(chainJobLabel("jasper.aging", { orgs: ["PT. Penguin Yakin Terjamin"] }, ACC)).toContain("Yakin Terjamin");
    expect(chainJobLabel("jasper.send-invoice", undefined, ACC)).toBe("Jadwal TF");
  });
});
