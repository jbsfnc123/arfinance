// Fase 101: Rangkaian & Jadwal bot cloud — validasi, jadwal berikutnya (WIB), label.
import { describe, expect, it } from "vitest";
import {
  chainJobsLabel, daysLabel, emptyChain, hasWriteJob, jobLabel, newChainJob, nextRun, nextRunLabel, normalizeParams, scheduleLabel, toRow, validateChain, wib,
} from "./chains";

// 2026-12-02 (Rabu) 08:30 WIB = 01:30 UTC
const RABU_0830 = new Date("2026-12-02T01:30:00Z");
const base = { days: [1, 2, 3, 4, 5], run_time: "08:50", enabled: true, last_fired_on: null as string | null };

describe("Rangkaian bot cloud", () => {
  it("validasi: nama, job yang boleh, hari, jam", () => {
    expect(validateChain({ ...emptyChain(), name: "Harian" })).toBeNull();
    expect(validateChain({ ...emptyChain(), name: " " })).toMatch(/nama/);
    expect(validateChain({ ...emptyChain(), name: "x", jobs: [] })).toMatch(/minimal satu job/);
    expect(validateChain({ ...emptyChain(), name: "x", jobs: [{ id: "edi.upload-faktur" }] })).toMatch(/tidak bisa dijadwalkan/);
    expect(validateChain({ ...emptyChain(), name: "x", jobs: [newChainJob("edi.outbox-invoice"), newChainJob("jasper.aging")] })).toBeNull();
    expect(validateChain({ ...emptyChain(), name: "x", days: [] })).toMatch(/hari/);
    expect(validateChain({ ...emptyChain(), name: "x", run_time: "24:00" })).toMatch(/HH:MM/);
    expect(toRow({ ...emptyChain(), name: "  A ", days: [5, 1, 1], jobs: [{ id: "edi.kwitansi" }] }))
      .toEqual({ name: "A", jobs: [{ id: "edi.kwitansi", params: { push: true, month: "current" } }], days: [1, 5], run_time: "08:00", enabled: true, dry_run: false });
  });
  it("opsi per job: hanya kunci relevan, nilai dibatasi, akun dirapikan", () => {
    expect(normalizeParams("edi.invoice-inbox", { inboxMode: "new", limit: 999, accounts: [" pengu338", "PENGU338", ""], push: true, days: 5 }))
      .toEqual({ accounts: ["PENGU338"], inboxMode: "new", limit: 200 });
    expect(normalizeParams("edi.gr", { days: 0 })).toEqual({ push: true, days: 1 });
    expect(normalizeParams("jasper.sj-update", { days: 500, accounts: ["X"], push: false })).toEqual({ push: false, days: 92 });
    expect(normalizeParams("jasper.aging", { statement: "prev_month_end" })).toEqual({ push: true, statement: "prev_month_end", orgs: ["PT. Penguin Trading"] });
    // Fase 112: Organization dirapikan (hanya yang dikenal, urutan baku)
    expect(normalizeParams("jasper.aging", { orgs: ["PT. Penguin Yakin Terjamin", "x", "PT. Penguin Trading"] }).orgs).toEqual(["PT. Penguin Trading", "PT. Penguin Yakin Terjamin"]);
    expect(jobLabel({ id: "jasper.aging", params: { orgs: ["PT. Penguin Trading", "PT. Penguin Trans Nusantara"] } })).toBe("Aging (hari ini, Trading + Trans Nusantara)");
    expect(normalizeParams("edi.outbox-invoice", { push: true, accounts: ["pengu614"] })).toEqual({ accounts: ["PENGU614"] });
    expect(jobLabel({ id: "edi.invoice-inbox", params: { inboxMode: "new", limit: 5, accounts: ["A", "B"] } })).toBe("Inbox (New, maks 5, 2 akun)");
    expect(jobLabel({ id: "jasper.aging", params: { statement: "prev_month_end", push: false } })).toBe("Aging (akhir bulan lalu, tanpa kirim)");
    expect(jobLabel(newChainJob("jasper.send-invoice"))).toBe("Send Invoice");
    expect(hasWriteJob([newChainJob("edi.gr")])).toBe(false);
    expect(hasWriteJob([newChainJob("edi.gr"), newChainJob("edi.outbox-invoice")])).toBe(true);
  });
  it("WIB tanpa bergantung zona perangkat", () => {
    expect(wib(RABU_0830)).toEqual({ date: "2026-12-02", isoDow: 3, hm: "08:30" });
    expect(wib(new Date("2026-12-06T18:00:00Z"))).toEqual({ date: "2026-12-07", isoDow: 1, hm: "01:00" }); // Senin 01.00 WIB
  });
  it("jadwal berikutnya sama dengan aturan tick", () => {
    expect(nextRun(base, RABU_0830)).toEqual({ date: "2026-12-02", time: "08:50", due: false });
    expect(nextRun({ ...base, run_time: "08:00" }, RABU_0830)).toEqual({ date: "2026-12-02", time: "08:00", due: true });
    expect(nextRun({ ...base, last_fired_on: "2026-12-02" }, RABU_0830)).toEqual({ date: "2026-12-03", time: "08:50", due: false });
    expect(nextRun({ ...base, days: [1], last_fired_on: null }, RABU_0830)?.date).toBe("2026-12-07");
    expect(nextRun({ ...base, enabled: false }, RABU_0830)).toBeNull();
    // Jumat sudah jalan → Senin berikutnya
    expect(nextRun({ ...base, last_fired_on: "2026-12-04" }, new Date("2026-12-04T05:00:00Z"))?.date).toBe("2026-12-07");
  });
  it("label", () => {
    expect(daysLabel([1, 2, 3, 4, 5])).toBe("Sen–Jum");
    expect(daysLabel([1, 3, 5])).toBe("Sen, Rab, Jum");
    expect(daysLabel([1, 2, 3, 4, 5, 6, 7])).toBe("Setiap hari");
    expect(scheduleLabel(base)).toBe("Sen–Jum 08.50 WIB");
    expect(chainJobsLabel([{ id: "edi.gr" }, { id: "edi.kwitansi" }])).toBe("Receiving (30 hari) › Kwitansi");
    expect(nextRunLabel(base, RABU_0830)).toBe("Hari ini 08.50");
    expect(nextRunLabel({ ...base, last_fired_on: "2026-12-02" }, RABU_0830)).toBe("Besok 08.50");
    expect(nextRunLabel({ ...base, run_time: "08:00" }, RABU_0830)).toBe("Menunggu giliran (08.00)");
    expect(nextRunLabel({ ...base, days: [1] }, RABU_0830)).toBe("Sen 07-12 08.50");
    expect(nextRunLabel({ ...base, enabled: false }, RABU_0830)).toBe("Nonaktif");
  });
});
