import { describe, expect, it } from "vitest";
import { bpDetail, bpFilterOptions, bpOutstanding, focusOk, type BpFocus } from "./spv-summary";
import { computeSpvSummary } from "./closing-v1/summary";
import { AGING_BUCKETS } from "./aging";

// Fase 119: isi tabel dari klik KPI / Aging / 10 BP harus sama dengan angka yang diklik.
const CUT = "2026-12-20";
const t = (invoice_no: string, bp: string, due: string | null, target = 5000) => ({ month: "2026-12", invoice_no, no_sj: null, business_partner: bp,
  marketing: "Mkt A", collection_name: "Coll X", branch: "JKT", due_date: due, target, payment_group: "G" }) as never;
const line = (invoice_no: string, open_amt: number) => ({ line_no: 1, invoice_no, open_amt, due_date: null, no_sj: null, payment_group: null }) as never;
const pr = (id: number, invoice_no: string, promise_date: string) => ({ id, invoice_no, promise_date });
const d = computeSpvSummary({ month: "2026-12", today: CUT, ar: [], lastTagihanUpdate: null,
  targets: [t("A1", "Toko A", "2026-12-25"), t("A2", "Toko A", "2026-12-01"), t("B1", "Toko B", "2026-11-01"), t("B2", "Toko B", "2026-08-01"),
    t("C1", "Toko C", "2026-12-01"), t("C2", "Toko C", null)],
  agingAll: [line("A1", 1100), line("A2", 2200), line("B1", 3300), line("B2", 4400), line("C1", 900), line("C2", 5500), line("Z9", 9999)],
  // C1 lunas (≤ 1.000) walau berjadwal; Z9 bukan target; A2 dijadwalkan ulang → jadwal terakhir yang berlaku.
  promises: [pr(1, "A1", "2026-12-20"), pr(2, "A2", "2026-12-28"), pr(3, "A2", "2026-12-19"), pr(4, "B1", "2027-01-05"), pr(5, "C1", "2026-12-10"), pr(6, "Z9", "2026-12-30")] as never,
  notes: [{ id: 1, invoice_no: "B2", kategori: "Case" }, { id: 2, invoice_no: "C1", kategori: "Case" }, { id: 3, invoice_no: "Z9", kategori: "Case" }, { id: 4, invoice_no: "A1", kategori: "Reminder" }] as never });
const list = (focus: BpFocus, bp = "") => bpDetail(d.targetInvoices!, { mode: "all", focus, cutoff: CUT, bp });
const nos = (focus: BpFocus, bp = "") => list(focus, bp).map((r) => r.invoice_no).sort();
const sum = (rows: { sisa: number }[]) => rows.reduce((a, r) => a + r.sisa, 0);

describe("focus Business Partner Outstanding", () => {
  it("Jadwal Bayar = KPI (jumlah & nominal); akan datang + lewat = semua; hari cut off = akan datang", () => {
    const all = list({ k: "jadwal", v: "" });
    expect([all.length, sum(all)]).toEqual([d.forecastCount, d.forecast]);
    expect(nos({ k: "jadwal", v: "" })).toEqual(["A1", "A2", "B1"]);
    expect(nos({ k: "jadwal", v: "next" })).toEqual(["A1", "B1"]);
    expect(nos({ k: "jadwal", v: "late" })).toEqual(["A2"]);
  });
  it("Aging: tiap kelompok = kartu Aging Sisa Tagihan", () => {
    for (const b of AGING_BUCKETS) {
      const rows = list({ k: "aging", v: b });
      expect([b, rows.length, sum(rows)]).toEqual([b, d.agData[b].count, d.agData[b].nominal]);
    }
    expect(nos({ k: "aging", v: "31-60 Hari" })).toEqual(["B1"]);
  });
  it("10 BP: jumlah & total per BP, tanpa Lunas", () => {
    for (const o of d.topOverdue) { const rows = list({ k: "open" }, o.bp); expect([o.bp, rows.length, sum(rows)]).toEqual([o.bp, o.count, o.total]); }
    expect(nos({ k: "open" }, "Toko C")).toEqual(["C2"]);
  });
  it("Case: hanya target belum lunas; angka lama caseData tidak berubah", () => {
    expect(nos({ k: "case" })).toEqual(["B2"]);
    expect(d.caseData).toEqual({ count: 3, nom: 5300 }); // rumus v1: termasuk catatan di luar target & sisa kecil
  });
  it("berlaku juga untuk Summary, opsi dropdown, dan digabung filter lain", () => {
    const f: BpFocus = { k: "jadwal", v: "" };
    const open = d.targetInvoices!.filter((r) => focusOk(r, f, CUT));
    expect(bpOutstanding(open, { mode: "all" }).rows.map((r) => [r.bp, r.count, r.outstanding])).toEqual([["Toko A", 2, 3300], ["Toko B", 1, 3300]]);
    expect(bpFilterOptions(d.targetInvoices!, { mode: "all", focus: f, cutoff: CUT }, "bp", false)).toEqual(["Toko A", "Toko B"]);
    expect(bpDetail(d.targetInvoices!, { mode: "overdue", focus: f, cutoff: CUT }).map((r) => r.invoice_no)).toEqual(["B1", "A2"]);
  });
});
