// @vitest-environment happy-dom
// Fase 126: Dashboard Collection hanya menampilkan collection yang diizinkan akun; Super Admin semua.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

const h = vi.hoisted(() => ({ period: null as unknown }));
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count, getItemKey }: { count: number; getItemKey: (i: number) => string | number }) => ({
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, key: getItemKey(index), start: index * 34, end: (index + 1) * 34 })),
    getTotalSize: () => count * 34, measure: () => {}, measureElement: () => {},
  }),
}));
vi.mock("./use-period", () => ({ useCollectionPeriod: () => h.period }));
vi.mock("./closing-controls", () => ({ ClosingControls: () => null }));
vi.mock("@/components/chart", () => ({ Chart: () => null }));

import { DashboardView } from "./dashboard-view";
import { clearViewState } from "@/lib/ui/view-state";
import type { DashScope } from "@/lib/modules/collection/dash-scope";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const t = (invoice_no: string, bp: string, coll: string) => ({ month: "2026-12", invoice_no, no_sj: null, business_partner: bp, marketing: "Mkt A",
  collection_name: coll, branch: "JKT", due_date: "2026-12-01", target: 5000, payment_group: "G" });
const line = (invoice_no: string, open_amt: number) => ({ line_no: 1, invoice_no, open_amt, due_date: null, no_sj: null, payment_group: null });
const source = {
  schemaVersion: 1, month: "2026-12", cutoff: "2026-12-20", settings: {}, payments: [], notes: [], promises: [],
  targets: [t("Y1", "Toko Yovita", "Yovita Ulfa"), t("Y2", "Toko Yovita", "Yovita Ulfa"), t("L1", "Toko Letitia", "Letitia")],
  aging: { lines: [line("Y1", 2000), line("L1", 4000)], asOf: "", verified: true, fileName: "", uploadedAt: "2026-12-20T00:00:00Z", snapshotId: 1 },
};
let host: HTMLDivElement, root: Root;
beforeEach(() => {
  clearViewState(); localStorage.clear();
  h.period = { data: { source, months: ["2026-12"], status: "open", revision: 0 }, loading: false, error: null, reload: () => {} };
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const open = (scope: DashScope = { kind: "all" }) => act(async () => { root.render(<DashboardView scope={scope} />); });
const text = () => host.textContent!;

describe("Dashboard Collection per akun", () => {
  it("akun Yovita Ulfa: hanya data Yovita (nama dicocokkan tanpa beda huruf), chip collection tampil", async () => {
    await open({ kind: "names", names: ["yovita ulfa"] });
    expect(text()).toContain("Collection: yovita ulfa");
    expect(text()).toContain("Toko Yovita");
    expect(text()).not.toContain("Toko Letitia");
    expect(text()).not.toContain("Letitia");
  });

  it("Super Admin / Semua collection: seluruh data, tanpa chip", async () => {
    await open();
    expect(text()).toContain("Toko Yovita");
    expect(text()).toContain("Toko Letitia");
    expect(host.querySelector("h1")!.parentElement!.textContent).not.toContain("Collection:");
  });

  it("belum diberi collection: tidak tampil data, ada pesan", async () => {
    await open({ kind: "none" });
    expect(text()).toContain("Akun ini belum diberi akses collection");
    expect(text()).not.toContain("Toko Yovita");
  });

  it("collection tanpa target bulan ini: pesan khusus", async () => {
    await open({ kind: "names", names: ["Angela Julieta"] });
    expect(text()).toContain("pada collection Anda");
    expect(text()).not.toContain("Toko Yovita");
  });
});
