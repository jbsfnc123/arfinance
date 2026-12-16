import { describe, expect, it } from "vitest";
import { isTargetInvoice, targetInvoiceSet, targetLabel, targetMonthFor } from "./target-link";

const T = [
  { month: "2026-11", invoice_no: "SI-1" },
  { month: "2026-12", invoice_no: " si-2 " },
  { month: "2026-12", invoice_no: "SI-3" },
  { month: "2027-01", invoice_no: "SI-4" },
];

describe("Fase 111: relasi Target ↔ Aging", () => {
  it("bulan target = bulan berjalan bila ada, selain itu bulan terbaru ≤ bulan berjalan", () => {
    expect(targetMonthFor(T, "2026-12-16")).toBe("2026-12");
    expect(targetMonthFor(T.filter((t) => t.month !== "2026-12"), "2026-12-16")).toBe("2026-11");
    expect(targetMonthFor(T, "2026-10-01")).toBeNull();
    expect(targetMonthFor([], "2026-12-16")).toBeNull();
  });

  it("Set Invoice No per bulan (trim + huruf besar); dicocokkan tanpa beda huruf/spasi", () => {
    const s = targetInvoiceSet(T, "2026-12");
    expect([...s].sort()).toEqual(["SI-2", "SI-3"]);
    expect(isTargetInvoice("si-2", s)).toBe(true);
    expect(isTargetInvoice(" SI-3 ", s)).toBe(true);
    expect(isTargetInvoice("SI-1", s)).toBe(false);
    expect(isTargetInvoice("", s)).toBe(false);
    expect(targetInvoiceSet(T, null).size).toBe(0);
  });

  it("label menyebut bulan & fallback", () => {
    expect(targetLabel("2026-12", "2026-12-16")).toBe("Target Desember 2026");
    expect(targetLabel("2026-11", "2026-12-01")).toBe("Target November 2026 (target Desember 2026 belum diupload)");
    expect(targetLabel(null, "2026-12-01")).toBe("Belum ada target");
  });
});
