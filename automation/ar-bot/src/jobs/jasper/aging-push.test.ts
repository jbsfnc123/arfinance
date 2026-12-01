// Fase 100: hasil kirim Aging per bulan (mode Akhir bulan).
import { describe, expect, it } from "vitest";
import { classifyPush, isClosedPeriod, monthName, pushSummary } from "./aging-push";
import { monthEndCutoffs } from "~/shared/catalog";

describe("Aging akhir bulan → AR Workspace", () => {
  it("klasifikasi: sukses, periode Closed (ditolak database), galat lain", () => {
    expect(classifyPush("2026-11-30")).toEqual({ date: "2026-11-30", status: "sent" });
    const closed = classifyPush("2026-10-31", new Error("Periode Collection sudah Closed. Pilih periode Open.\nDETAIL"));
    expect(closed).toMatchObject({ status: "closed", message: "Periode Collection sudah Closed. Pilih periode Open." });
    expect(classifyPush("2026-09-30", new Error("Tanggal laporan mendahului tanggal invoice dalam file"))).toMatchObject({ status: "failed" });
    expect(isClosedPeriod("periode collection sudah closed")).toBe(true);
  });
  it("ringkasan: terkirim, Closed hanya diunduh, gagal kirim → job gagal", () => {
    const ok = pushSummary([classifyPush("2026-10-31", new Error("Periode Collection sudah Closed.")), classifyPush("2026-11-30"), classifyPush("2026-12-01")]);
    expect(ok).toEqual({ text: "terkirim 2 (Nov 2026, Des 2026) · Closed (hanya diunduh): Okt 2026", pushed: true, failed: false });
    const bad = pushSummary([classifyPush("2026-08-31", new Error("koneksi putus"))]);
    expect(bad).toEqual({ text: "gagal kirim: Agu 2026 — koneksi putus", pushed: false, failed: true });
    expect(pushSummary([])).toEqual({ text: "", pushed: false, failed: false });
    expect(monthName("2026-01-31")).toBe("Jan 2026");
  });
  it("cut off = akhir bulan, bulan berjalan = hari ini (bulan Collection = bulan cut off)", () => {
    const c = monthEndCutoffs(2026, [12, 2, 11], "2026-12-01");
    expect(c).toEqual(["2026-02-28", "2026-11-30", "2026-12-01"]);
    expect(c.every((d) => d.slice(0, 7) <= "2026-12")).toBe(true);
  });
});
