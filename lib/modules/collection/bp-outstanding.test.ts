import { describe, expect, it } from "vitest";
import { bpDetail, bpFilterOptions, bpOutstanding, type OpenInvoice } from "./spv-summary";
import { computeSpvSummary } from "./closing-v1/summary";

// Fase 89: kartu Business Partner Outstanding di Dashboard Collection (invoice target bulan terpilih).
const inv = (bp: string, sisa: number, days: number | null, mkt = "Mkt A", coll = "Coll X"): OpenInvoice => ({ bp, mkt, coll, sisa, days });
const LIST = [
  inv("Toko A", 1_000_000, 10), inv("Toko A", 500_000, -3, "Mkt B"),
  inv("Toko B", 3_000_000, -1, "Mkt A", "Coll Y"),
  inv("Toko C", 2_000_000, 40), inv("Toko D", 700_000, null),
];

describe("Business Partner Outstanding", () => {
  it("All: semua BP outstanding, urut outstanding terbesar; overdue = days > 0, lainnya not overdue", () => {
    const r = bpOutstanding(LIST, { mode: "all" });
    expect(r.rows.map((x) => [x.bp, x.outstanding, x.overdue, x.notOverdue, x.count])).toEqual([
      ["Toko B", 3_000_000, 0, 3_000_000, 1], ["Toko C", 2_000_000, 2_000_000, 0, 1],
      ["Toko A", 1_500_000, 1_000_000, 500_000, 2], ["Toko D", 700_000, 0, 700_000, 1],
    ]);
    expect(r.rows.find((x) => x.bp === "Toko A")?.marketing).toBe("Mkt A, Mkt B");
    expect(r.marketingList).toEqual(["Mkt A", "Mkt B"]);
    expect(r.collectionList).toEqual(["Coll X", "Coll Y"]);
  });
  it("Overdue: hanya BP ber-overdue, urut overdue; Not Overdue: urut nilai belum jatuh tempo", () => {
    expect(bpOutstanding(LIST, { mode: "overdue" }).rows.map((x) => x.bp)).toEqual(["Toko C", "Toko A"]);
    expect(bpOutstanding(LIST, { mode: "not" }).rows.map((x) => x.bp)).toEqual(["Toko B", "Toko D", "Toko A"]);
  });
  it("filter Marketing / Collection di tingkat invoice", () => {
    expect(bpOutstanding(LIST, { mode: "all", mkt: "Mkt B" }).rows).toEqual([
      { bp: "Toko A", marketing: "Mkt B", collection: "Coll X", count: 1, outstanding: 500_000, overdue: 0, notOverdue: 500_000 },
    ]);
    expect(bpOutstanding(LIST, { mode: "all", coll: "Coll Y" }).rows.map((x) => x.bp)).toEqual(["Toko B"]);
  });
  it("evaluator v1 mengisi openInvoices dari invoice target belum lunas (tanpa mengubah angka lama)", () => {
    const t = (invoice_no: string, target: number, due: string) => ({ id: 1, month: "2026-11", invoice_no, no_sj: null, business_partner: "Toko A",
      marketing: "Mkt A", collection_name: "Coll X", branch: null, due_date: due, target }) as never;
    const line = (invoice_no: string, open_amt: number) => ({ line_no: 1, invoice_no, open_amt, due_date: null, no_sj: null }) as never;
    const s = computeSpvSummary({ month: "2026-11", today: "2026-11-25", targets: [t("I1", 100, "2026-11-20"), t("I2", 5000, "2026-11-30"), t("I3", 9000, "2026-11-01")],
      ar: [], promises: [], notes: [], lastTagihanUpdate: null, agingAll: [line("I2", 5000), line("I3", 9000)] });
    expect(s.openInvoices).toEqual([
      { bp: "Toko A", mkt: "Mkt A", coll: "Coll X", sisa: 5000, days: -5, group: "" },
      { bp: "Toko A", mkt: "Mkt A", coll: "Coll X", sisa: 9000, days: 24, group: "" },
    ]);
    expect(s.sisa).toBe(14000);
  });
});

// Fase 108: tab Detail — semua invoice target (termasuk lunas), Group = Payment Group file target → aging.
describe("Business Partner Outstanding › Detail", () => {
  const t = (invoice_no: string, target: number, due: string | null, extra: Record<string, unknown> = {}) => ({ month: "2026-11", invoice_no, no_sj: "SJ/1",
    business_partner: "Toko A", marketing: "Mkt A", collection_name: "Coll X", branch: "JKT", due_date: due, target, ...extra }) as never;
  const line = (invoice_no: string, open_amt: number, payment_group: string | null) =>
    ({ line_no: 1, invoice_no, open_amt, due_date: null, no_sj: null, payment_group }) as never;
  const s = computeSpvSummary({ month: "2026-11", today: "2026-11-25",
    targets: [t("I1", 100, "2026-11-20", { payment_group: "01-Retail" }), t("I2", 5000, "2026-11-30"), t("I3", 9000, "2026-11-01", { business_partner: "Toko B", collection_name: "Coll Y" }), t("I4", 800, null)],
    ar: [], promises: [{ id: 1, invoice_no: "I2", promise_date: "2026-11-28" }] as never, notes: [], lastTagihanUpdate: null,
    agingAll: [line("I2", 5000, "02-Proyek"), line("I3", 9000, null), line("I4", 800, "03-Lain")] });
  const list = s.targetInvoices!;

  it("semua target termasuk lunas; status, Amnt = sisa, Group target → aging", () => {
    expect(list.map((r) => [r.invoice_no, r.group, r.status, r.sisa, r.target, r.terkumpul])).toEqual([
      ["I1", "01-Retail", "Lunas", 0, 100, 100],
      ["I2", "02-Proyek", "Not Overdue", 5000, 5000, 0],
      ["I3", "", "Overdue", 9000, 9000, 0],
      ["I4", "03-Lain", "Lunas", 800, 800, 0],
    ]);
    expect(list[1]).toMatchObject({ bp: "Toko A", coll: "Coll X", mkt: "Mkt A", branch: "JKT", no_sj: "SJ/1", due: "2026-11-30", days: -5, promise: "2026-11-28" });
    // Angka lama tidak berubah; total Detail Overdue + Not Overdue = total outstanding Summary.
    expect(s.sisa).toBe(14800);
    const sum = (m: "overdue" | "not") => bpDetail(list, { mode: m }).reduce((a, r) => a + r.sisa, 0);
    const out = bpOutstanding(s.openInvoices!, { mode: "all" }).rows;
    expect(sum("overdue")).toBe(out.reduce((a, r) => a + r.overdue, 0));
    expect(sum("not")).toBe(out.reduce((a, r) => a + r.notOverdue, 0));
  });
  it("bpDetail: mode, Marketing / Collection / BP, urut Amnt terbesar", () => {
    expect(bpDetail(list, { mode: "all" }).map((r) => r.invoice_no)).toEqual(["I3", "I2", "I4", "I1"]);
    expect(bpDetail(list, { mode: "overdue" }).map((r) => r.invoice_no)).toEqual(["I3"]);
    expect(bpDetail(list, { mode: "not" }).map((r) => r.invoice_no)).toEqual(["I2"]);
    expect(bpDetail(list, { mode: "all", bp: "Toko A" }).map((r) => r.invoice_no)).toEqual(["I2", "I4", "I1"]);
    expect(bpDetail(list, { mode: "all", coll: "Coll Y" }).map((r) => r.invoice_no)).toEqual(["I3"]);
    expect(bpDetail(list, { mode: "all", mkt: "Mkt Z" })).toEqual([]);
  });
});

// Fase 109: filter dinamis Business Partner & Group (kedua tab).
describe("Business Partner Outstanding › filter BP & Group", () => {
  const ti = (invoice_no: string, bp: string, group: string, status: "Overdue" | "Not Overdue" | "Lunas", sisa: number, coll = "Coll X") =>
    ({ invoice_no, bp, group, status, sisa, coll, mkt: "Mkt A", branch: "", no_sj: "", due: null, days: null, aging: "-", target: sisa, terkumpul: 0, promise: null });
  const L = [ti("1", "Toko A", "G1", "Overdue", 500), ti("2", "Toko A", "G2", "Not Overdue", 300), ti("3", "Toko B", "G1", "Lunas", 0),
    ti("4", "Toko C", "", "Not Overdue", 900, "Coll Y"), ti("5", "Toko D", "G3", "Lunas", 0, "Coll Y")];

  it("bpDetail & bpOutstanding menyaring per BP dan Group (per invoice)", () => {
    expect(bpDetail(L, { mode: "all", group: "G1" }).map((r) => r.invoice_no)).toEqual(["1", "3"]);
    expect(bpDetail(L, { mode: "all", bp: "Toko A", group: "G2" }).map((r) => r.invoice_no)).toEqual(["2"]);
    const open = [{ ...inv("Toko A", 500, 10), group: "G1" }, { ...inv("Toko A", 300, -1), group: "G2" }, { ...inv("Toko C", 900, null), group: "" }];
    expect(bpOutstanding(open, { mode: "all", group: "G2" }).rows).toEqual([
      { bp: "Toko A", marketing: "Mkt A", collection: "Coll X", count: 1, outstanding: 300, overdue: 0, notOverdue: 300 }]);
    expect(bpOutstanding(open, { mode: "all", bp: "Toko C" }).rows.map((r) => r.bp)).toEqual(["Toko C"]);
  });
  it("opsi dinamis mengikuti filter lain & field satunya; Summary (openOnly) tanpa Lunas; Group kosong dilewati", () => {
    expect(bpFilterOptions(L, { mode: "all" }, "bp", false)).toEqual(["Toko A", "Toko B", "Toko C", "Toko D"]);
    expect(bpFilterOptions(L, { mode: "all" }, "bp", true)).toEqual(["Toko A", "Toko C"]);
    expect(bpFilterOptions(L, { mode: "all" }, "group", false)).toEqual(["G1", "G2", "G3"]);
    expect(bpFilterOptions(L, { mode: "all", group: "G1" }, "bp", false)).toEqual(["Toko A", "Toko B"]);
    expect(bpFilterOptions(L, { mode: "all", bp: "Toko A", group: "G1" }, "group", false)).toEqual(["G1", "G2"]);
    expect(bpFilterOptions(L, { mode: "overdue" }, "bp", true)).toEqual(["Toko A"]);
    expect(bpFilterOptions(L, { mode: "all", coll: "Coll Y" }, "group", false)).toEqual(["G3"]);
  });
});
