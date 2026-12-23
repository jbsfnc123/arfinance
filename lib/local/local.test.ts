import { describe, expect, it } from "vitest";
import { pack, unpack } from "./pack";
import { tukarDays } from "@/lib/modules/tukar/dashboard";

describe("paket kolumnar", () => {
  it("pack ↔ unpack bolak-balik", () => {
    const rows = [{ a: 1, b: "x", c: null }, { a: 2, b: "y", c: "2026-09-01" }];
    const p = pack(rows);
    expect(p).toEqual({ n: 2, cols: { a: [1, 2], b: ["x", "y"], c: [null, "2026-09-01"] } });
    expect(unpack(p)).toEqual(rows);
    expect(unpack({ n: 0, cols: {} })).toEqual([]);
  });
});

describe("dashboard lokal", () => {
  it("tukar faktur per hari: invoice, BP unik, lokasi unik, filter kolektor", () => {
    const done = [
      { tanggal_tukar: "2026-09-01", kurir: "Abdul", business_partner: "A", kode: "L1" },
      { tanggal_tukar: "2026-09-01", kurir: "Abdul", business_partner: "A", kode: "L2" },
      { tanggal_tukar: "2026-09-01", kurir: "", business_partner: "B", kode: "L1" },
      { tanggal_tukar: "2026-08-30", kurir: "Budi", business_partner: "C", kode: null },
    ];
    const r = tukarDays(done, "2026-09", "");
    expect(r.months).toEqual(["2026-09", "2026-08"]);
    expect(r.kurirs).toEqual(["Abdul", "Budi", "Tanpa Kolektor"]);
    expect(r.days).toHaveLength(30);
    expect(r.days[0]).toEqual({ day: 1, inv: 3, bp: 2, lok: 2 });
    expect(tukarDays(done, "2026-09", "Abdul").days[0]).toEqual({ day: 1, inv: 2, bp: 1, lok: 2 });
  });
});
