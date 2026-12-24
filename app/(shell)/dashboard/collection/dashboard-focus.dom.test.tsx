// @vitest-environment happy-dom
// Fase 119: klik KPI Case / Jadwal Bayar, Aging Sisa Tagihan & 10 BP → tabel Business Partner Outstanding tersaring di tab Detail.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

const h = vi.hoisted(() => ({ period: null as unknown, bar: null as null | ((i: number) => void) }));
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count, getItemKey }: { count: number; getItemKey: (i: number) => string | number }) => ({
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, key: getItemKey(index), start: index * 34, end: (index + 1) * 34 })),
    getTotalSize: () => count * 34, measure: () => {}, measureElement: () => {},
  }),
}));
vi.mock("./use-period", () => ({ useCollectionPeriod: () => h.period }));
vi.mock("./closing-controls", () => ({ ClosingControls: () => null }));
vi.mock("@/components/chart", () => ({ Chart: (p: { onClick?: (i: number) => void }) => { if (p.onClick) h.bar = p.onClick; return null; } }));

import { DashboardView } from "./dashboard-view";
import { clearViewState } from "@/lib/ui/view-state";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const t = (invoice_no: string, bp: string, due: string) => ({ month: "2026-12", invoice_no, no_sj: null, business_partner: bp, marketing: "Mkt A",
  collection_name: "Coll X", branch: "JKT", due_date: due, target: 5000, payment_group: "G" });
const line = (invoice_no: string, open_amt: number) => ({ line_no: 1, invoice_no, open_amt, due_date: null, no_sj: null, payment_group: null });
const source = {
  schemaVersion: 1, month: "2026-12", cutoff: "2026-12-20", settings: {}, payments: [], notes: [] as unknown[],
  targets: [t("A1", "Toko A", "2026-12-25"), t("A2", "Toko A", "2026-12-01"), t("B1", "Toko B", "2026-08-01"), t("B2", "Toko B", "2026-12-01")],
  aging: { lines: [line("A1", 2000), line("A2", 3000), line("B1", 4000)], asOf: "", verified: true, fileName: "", uploadedAt: "2026-12-20T00:00:00Z", snapshotId: 1 },
  promises: [{ id: 1, invoice_no: "A1", promise_date: "2026-12-28" }, { id: 2, invoice_no: "A2", promise_date: "2026-12-10" }],
};
let host: HTMLDivElement, root: Root;
beforeEach(() => {
  clearViewState(); localStorage.clear(); h.bar = null; source.notes = [];
  h.period = { data: { source, months: ["2026-12"], status: "open", revision: 0 }, loading: false, error: null, reload: () => {} };
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const open = () => act(async () => { root.render(<DashboardView scope={{ kind: "all" }} />); });
const click = (el: HTMLElement) => act(async () => { el.click(); });
const button = (text: string) => [...host.querySelectorAll("button")].find((b) => b.textContent!.trim().startsWith(text))!;
const card = () => host.querySelector("#bp-outstanding")!;
const tab = () => card().querySelector('[role="tab"][aria-selected="true"]')!.textContent;
const rows = () => [...card().querySelectorAll("tbody tr[data-index]")].map((r) => /[ABC]\d/.exec(r.textContent!)?.[0]);
const heads = () => card().querySelector("thead")!.textContent!;
const sel = (l: string) => card().querySelector<HTMLSelectElement>(`select[aria-label="${l}"]`)!;
const release = () => card().querySelector<HTMLButtonElement>('button[aria-label^="Lepas saringan"]');

describe("Dashboard Collection → tabel tersaring", () => {
  it("Jadwal Bayar: semua, urut tanggal, kolom jadwal tampil; pilihan akan datang / lewat; klik ulang melepas", async () => {
    await open();
    expect(tab()).toBe("Summary");
    await act(async () => { sel("Filter Business Partner").value = "Toko B"; sel("Filter Business Partner").dispatchEvent(new Event("change", { bubbles: true })); });
    await click(button("Jadwal Bayar"));
    expect(tab()).toBe("Detail");
    expect(sel("Filter Business Partner").value).toBe(""); // filter lama dikosongkan
    expect(rows()).toEqual(["A2", "A1"]);
    expect(heads()).toContain("Jadwal Bayar");
    expect(button("Jadwal Bayar").getAttribute("aria-pressed")).toBe("true");
    expect(button("Akan datang").textContent).toContain("1");
    await click(button("Lewat jadwal"));
    expect(rows()).toEqual(["A2"]);
    await click(button("Akan datang"));
    expect(rows()).toEqual(["A1"]);
    await click(button("Jadwal Bayar"));
    expect(release()).toBeNull();
    expect(rows()).toHaveLength(4); // kembali semua invoice target (termasuk lunas)
  });
  it("Aging: baris keterangan & batang grafik; × melepas; Summary memakai saringan yang sama", async () => {
    await open();
    await click(button(">60 Hari"));
    expect(rows()).toEqual(["B1"]);
    expect(heads()).toContain("Hari Lewat JT");
    await act(async () => { h.bar!(0); });
    expect(rows()).toEqual(["A1"]);
    expect(release()!.textContent).toContain("Aging: Belum Jatuh Tempo");
    await click([...card().querySelectorAll<HTMLButtonElement>('[role="tab"]')][0]);
    expect(card().querySelectorAll("tbody tr[data-index]")).toHaveLength(1);
    expect(card().textContent).toContain("Toko A");
    await click(release()!);
    expect(card().querySelectorAll("tbody tr[data-index]")).toHaveLength(2);
  });
  it("10 BP: invoice belum lunas BP itu, terlama dulu; melepas ikut mengosongkan BP", async () => {
    await open();
    const top = () => [...host.querySelectorAll("section")].find((s) => s.textContent!.startsWith("10 BP"))!;
    const row = (bp: string) => [...top().querySelectorAll("tbody tr")].find((r) => r.textContent!.includes(bp))!;
    await click(row("Toko A").querySelector("button")!); // tombol → baris: hanya sekali jalan
    expect(sel("Filter Business Partner").value).toBe("Toko A");
    expect(rows()).toEqual(["A2", "A1"]);
    await click(row("Toko B") as HTMLElement);
    expect(rows()).toEqual(["B1"]); // B2 lunas tidak ikut
    await click(row("Toko B") as HTMLElement);
    expect(sel("Filter Business Partner").value).toBe("");
    expect(release()).toBeNull();
  });
  it("Case: kosong diberi pesan; bila ada, hanya target belum lunas", async () => {
    await open();
    await click(button("Case"));
    expect(card().textContent).toContain("Belum ada invoice dengan catatan Case.");
    await act(async () => { root.unmount(); });
    clearViewState();
    h.period = { ...(h.period as object), data: { source: { ...source, notes: [{ id: 1, invoice_no: "B1", kategori: "Case" }, { id: 2, invoice_no: "B2", kategori: "Case" }] }, months: ["2026-12"], status: "open", revision: 0 } };
    root = createRoot(host);
    await open();
    expect(button("Case").textContent).toContain("1 inv case");
    await click(button("Case"));
    expect(rows()).toEqual(["B1"]);
  });
});
