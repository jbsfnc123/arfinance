import { describe, expect, it } from "vitest";
import type { ClosingSource } from "./closing";
import { dashCollectionsSummary, dashCollectionsValue, dashScope, scopeLabel, scopeSource } from "./dash-scope";

const t = (invoice_no: string, collection_name: string | null) => ({ month: "2026-12", invoice_no, target: 100, collection_name }) as ClosingSource["targets"][number];
const src = {
  schemaVersion: 1, month: "2026-12", cutoff: "2026-12-24", aging: { lines: [{ invoice_no: "A1" }, { invoice_no: "B1" }] }, payments: [{ invoice_no: "B1" }],
  notes: [], promises: [], settings: {}, targets: [t("A1", "Yovita Ulfa"), t("A2", " yovita ulfa "), t("B1", "Letitia"), t("C1", null)],
} as unknown as ClosingSource;

describe("dashScope (Fase 126)", () => {
  it("Super Admin selalu semua; '*' = semua; kosong = tidak tampil; daftar nama unik", () => {
    expect(dashScope("sa", null)).toEqual({ kind: "all" });
    expect(dashScope("ctrl", ["*"])).toEqual({ kind: "all" });
    expect(dashScope("ctrl", null)).toEqual({ kind: "none" });
    expect(dashScope("coll", [" ", ""])).toEqual({ kind: "none" });
    expect(dashScope("coll", ["Yovita Ulfa", "Yovita Ulfa ", "Letitia"])).toEqual({ kind: "names", names: ["Yovita Ulfa", "Letitia"] });
  });

  it("scopeSource: hanya target yang disaring (tanpa beda huruf/spasi); aging & pembayaran utuh", () => {
    const s = scopeSource(src, dashScope("coll", ["YOVITA ULFA"]));
    expect(s.targets.map((x) => x.invoice_no)).toEqual(["A1", "A2"]);
    expect(s.aging).toBe(src.aging);
    expect(s.payments).toBe(src.payments);
    expect(scopeSource(src, { kind: "all" })).toBe(src);
    expect(scopeSource(src, { kind: "none" }).targets).toEqual([]);
  });

  it("label & nilai form & ringkasan akun", () => {
    expect(scopeLabel({ kind: "names", names: ["Yovita Ulfa"] })).toBe("Collection: Yovita Ulfa");
    expect(scopeLabel({ kind: "names", names: ["A", "B", "C"] })).toBe("3 collection");
    expect(scopeLabel({ kind: "all" })).toBeNull();
    expect(dashCollectionsValue(true, ["A"])).toEqual(["*"]);
    expect(dashCollectionsValue(false, [" A ", "A", ""])).toEqual(["A"]);
    expect(dashCollectionsValue(false, [])).toBeNull();
    expect(dashCollectionsSummary(["*"])).toBe("Dashboard: semua collection");
    expect(dashCollectionsSummary(["Yovita Ulfa", "Letitia"])).toBe("Dashboard: Yovita Ulfa, Letitia");
    expect(dashCollectionsSummary(null)).toBeNull();
  });
});
