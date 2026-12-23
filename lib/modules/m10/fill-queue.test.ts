import { describe, expect, it } from "vitest";
import type { BotRun } from "./bot";
import { drillDay, drillJadwal, drillMonth, drillWrites, monthRange } from "./drill";
import {
  accountBreakdown, applyRunResult, buildFillQueue, failedRows, failStep, fillSummary, findStepRun, fromWorksheet, isBusyError, isDone,
  NO_PO, NO_USER, queueLabel, stopQueue, type FillSource,
} from "./fill-queue";

const src = (username: string, invoice: string, no_po = `PO-${invoice}`): FillSource => ({ username, invoice, no_po, no_sj: `SJ-${invoice}`, open_amt: 100 });
const run = (o: Partial<BotRun>): Pick<BotRun, "id" | "status" | "error" | "result"> => ({ id: 1, status: "success", error: null, result: null, ...o });
const opt = { source: "kk" as const, dryRun: false, now: "2026-12-23T03:00:00.000Z" };

describe("drill (Fase 124)", () => {
  it("monthRange: hari terakhir bulan benar (Februari, kabisat, Desember)", () => {
    expect(monthRange("2026-02")).toEqual(["2026-02-01", "2026-02-28"]);
    expect(monthRange("2028-02")).toEqual(["2028-02-01", "2028-02-29"]);
    expect(monthRange("2026-12")).toEqual(["2026-12-01", "2026-12-31"]);
  });

  it("klik harian / bulanan / jadwal → saringan Kertas Kerja sesuai kolom", () => {
    expect(drillDay("2026-12-12", "pending", "PENGU338")).toEqual({ tab: "kk", user: "PENGU338", from: "2026-12-12", to: "2026-12-12", f: { tukar_faktur: "Pending" } });
    expect(drillDay("2026-12-12", "siap").f).toEqual({ gr: "Done", tukar_faktur: "Pending" });
    expect(drillDay("2026-12-12", "invoice").f).toEqual({});
    expect(drillMonth("2026-11", "done")).toMatchObject({ from: "2026-11-01", to: "2026-11-30", f: { tukar_faktur: "Done" } });
    expect(drillJadwal("2026-12-15")).toEqual({ tab: "kk", user: "", jb: ["2026-12-15"] });
  });

  it("drillWrites: semua saringan Kertas Kerja ditimpa (cari & centang kosong), tab ditulis terakhir", () => {
    const w = drillWrites(drillDay("2026-12-12", "pending"));
    const map = Object.fromEntries(w.map((x) => [x.key, x.value]));
    expect(map).toMatchObject({
      "mitra10:kk:from": "2026-12-12", "mitra10:kk:to": "2026-12-12", "mitra10:kk:user": "", "mitra10:kk:jb": null,
      "table:m10-kk:f": { tukar_faktur: "Pending" }, "table:m10-kk:q": "",
    });
    expect(w.find((x) => x.key === "table:m10-kk:sel")).toMatchObject({ set: true });
    expect(w.at(-1)).toEqual({ key: "mitra10:tab", value: "kk" });
  });

  it("drillWrites Receiving: filter Check, rentang GR Date dikosongkan, tab gr", () => {
    const map = Object.fromEntries(drillWrites({ tab: "gr", f: { check_status: "Check" } }).map((x) => [x.key, x.value]));
    expect(map).toMatchObject({ "mitra10:gr:from": "", "mitra10:gr:to": "", "table:m10-gr:f": { check_status: "Check" }, "mitra10:tab": "gr" });
  });
});

describe("antrean Isi No Invoice (Fase 124)", () => {
  it("dikelompokkan per Username (urut abjad), invoice unik, tanpa Username / No PO langsung gagal", () => {
    const q = buildFillQueue([
      src("PENGU683", "B1"), src("PENGU338", "A1"), src("PENGU683", "B2"), src("PENGU338", "A2"),
      src("PENGU338", "a1"), // ganda (beda huruf) → dilewati
      src("", "X1"), src("PENGU338", "N1", ""), src("PENGU338", ""),
    ], opt);
    expect(q.steps.map((s) => [s.account, s.items.map((i) => i.invoice)])).toEqual([["PENGU338", ["A1", "A2"]], ["PENGU683", ["B1", "B2"]]]);
    expect(q.results.map((r) => [r.invoice, r.status, r.ok])).toEqual([["X1", NO_USER, false], ["N1", NO_PO, false]]);
    expect(accountBreakdown(q)).toBe("PENGU338: 2 · PENGU683: 2");
    expect(queueLabel(q)).toBe("Run 1/2 · PENGU338 · 2 invoice");
  });

  it("kelompok besar dipotong per chunk (bawaan 150)", () => {
    const rows = Array.from({ length: 320 }, (_, i) => src("PENGU338", `I${i}`));
    expect(buildFillQueue(rows, opt).steps.map((s) => s.items.length)).toEqual([150, 150, 20]);
    expect(buildFillQueue(rows.slice(0, 5), { ...opt, chunk: 2 }).steps.map((s) => s.items.length)).toEqual([2, 2, 1]);
  });

  it("fromWorksheet: baris Kertas Kerja → sumber (trim, angka)", () => {
    expect(fromWorksheet([{ username: " PENGU338 ", invoice_no: " INV1 ", no_po: null, no_sj: "SJ", open_amt: null }]))
      .toEqual([{ username: "PENGU338", invoice: "INV1", no_po: "", no_sj: "SJ", open_amt: 0 }]);
  });

  it("hasil run: ok / gagal / tidak diproses, lanjut ke akun berikutnya, lalu selesai", () => {
    let q = buildFillQueue([src("PENGU338", "A1"), src("PENGU338", "A2"), src("PENGU683", "B1")], opt);
    q = { ...q, runId: 11 };
    q = applyRunResult(q, run({ id: 11, status: "failed", result: { items: [{ invoice: "a1", status: "Filled · INV A1", ok: true }] } }));
    expect(q.idx).toBe(1);
    expect(q.runId).toBeNull();
    expect(q.results.map((r) => [r.invoice, r.account, r.ok, r.status])).toEqual([
      ["A1", "PENGU338", true, "Filled · INV A1"], ["A2", "PENGU338", false, "Tidak diproses (Gagal)"],
    ]);
    q = applyRunResult(q, run({ id: 12, status: "failed", error: "Login gagal" }));
    expect(isDone(q)).toBe(true);
    expect(q.results.at(-1)).toMatchObject({ invoice: "B1", account: "PENGU683", ok: false, status: "Tidak diproses (Login gagal)" });
    expect(fillSummary(q)).toEqual({ ok: 1, failed: 2, total: 3 });
    expect(failedRows(q)).toEqual([
      { invoice: "A2", no_po: "PO-A2", no_sj: "SJ-A2", open_amt: 100, checked: true, status: "Tidak diproses (Gagal)", username: "PENGU338" },
      { invoice: "B1", no_po: "PO-B1", no_sj: "SJ-B1", open_amt: 100, checked: true, status: "Tidak diproses (Login gagal)", username: "PENGU683" },
    ]);
    expect(queueLabel(q)).toBeNull();
  });

  it("run masih aktif tidak mengubah antrean", () => {
    const q = { ...buildFillQueue([src("PENGU338", "A1")], opt), runId: 5 };
    expect(applyRunResult(q, run({ id: 5, status: "running" }))).toBe(q);
  });

  it("run dibatalkan → antrean berhenti, sisa akun ikut gagal", () => {
    let q = buildFillQueue([src("PENGU338", "A1"), src("PENGU683", "B1")], opt);
    q = applyRunResult(q, run({ status: "cancelled" }));
    expect(q.stopped).toBe(true);
    expect(isDone(q)).toBe(true);
    expect(q.results.map((r) => r.status)).toEqual(["Tidak diproses (run dibatalkan)", "Tidak diproses (antrean dihentikan)"]);
  });

  it("failStep / stopQueue / isBusyError", () => {
    const q = buildFillQueue([src("PENGU338", "A1"), src("PENGU683", "B1")], opt);
    const f = failStep(q, "akses ditolak");
    expect(f.idx).toBe(1);
    expect(f.results[0].status).toBe("Gagal: akses ditolak");
    const s = stopQueue(f);
    expect(isDone(s) && s.stopped).toBe(true);
    expect(s.results.map((r) => r.invoice)).toEqual(["A1", "B1"]);
    expect(isBusyError("Masih ada run BOT yang berjalan (#12). Tunggu sampai selesai.")).toBe(true);
    expect(isBusyError("Akses ditolak")).toBe(false);
  });

  it("findStepRun: run yang terkirim sebelum id tersimpan dikenali dari akun & waktu", () => {
    const q = { ...buildFillQueue([src("PENGU338", "A1")], opt), reqAt: "2026-12-23T03:00:10.000Z" };
    const mk = (id: number, account: string, at: string, o: Partial<BotRun> = {}) => ({
      id, jobs: [{ id: "edi.upload-faktur", params: { mode: "fill", accounts: [account] } }], dry_run: false, status: "running",
      requested_at: at, started_at: null, finished_at: null, result: null, log_tail: null, error: null, mine: true, requested_name: "x", ...o,
    }) as BotRun;
    expect(findStepRun(q, [mk(3, "PENGU683", "2026-12-23T03:00:11Z"), mk(2, "PENGU338", "2026-12-22T03:00:11Z")])).toBeNull();
    expect(findStepRun(q, [mk(4, "PENGU338", "2026-12-23T03:00:11Z", { mine: false }), mk(3, "PENGU338", "2026-12-23T03:00:11Z")])?.id).toBe(3);
    expect(findStepRun({ ...q, reqAt: null }, [mk(3, "PENGU338", "2026-12-23T03:00:11Z")])).toBeNull();
  });
});
