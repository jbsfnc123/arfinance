// @vitest-environment happy-dom
// Fase 108: Business Partner Outstanding — tab Summary & Detail; klik BP di Summary → Detail tersaring; filter bersama.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count, getItemKey }: { count: number; getItemKey: (i: number) => string | number }) => ({
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, key: getItemKey(index), start: index * 34, end: (index + 1) * 34 })),
    getTotalSize: () => count * 34, measure: () => {}, measureElement: () => {},
  }),
}));

import { BpOutstandingCard } from "./bp-outstanding-card";
import { computeSpvSummary } from "@/lib/modules/collection/closing-v1/summary";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;
beforeEach(() => { sessionStorage.clear(); localStorage.clear(); host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const t = (invoice_no: string, bp: string, target: number, due: string, coll = "Coll X") => ({ month: "2026-11", invoice_no, no_sj: null,
  business_partner: bp, marketing: "Mkt A", collection_name: coll, branch: "JKT", due_date: due, target, payment_group: "01-Retail" }) as never;
const line = (invoice_no: string, open_amt: number) => ({ line_no: 1, invoice_no, open_amt, due_date: null, no_sj: null, payment_group: null }) as never;
const D = computeSpvSummary({ month: "2026-11", today: "2026-11-25", ar: [], promises: [], notes: [], lastTagihanUpdate: null,
  targets: [t("I1", "Toko A", 5000, "2026-11-01"), t("I2", "Toko A", 7000, "2026-11-30"), t("I3", "Toko B", 9000, "2026-11-01", "Coll Y"), t("I4", "Toko B", 100, "2026-11-01", "Coll Y")],
  agingAll: [line("I1", 5000), line("I2", 7000), line("I3", 9000)] });

const btn = (label: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === label)!;
const bodyText = () => [...host.querySelectorAll("tbody tr[data-index]")].map((tr) => tr.textContent);
const click = async (el: HTMLElement) => { await act(async () => { el.click(); }); };

describe("Business Partner Outstanding — Summary & Detail", () => {
  it("Summary per BP; Detail berisi semua invoice target (termasuk Lunas) dengan 6 kolom bawaan", async () => {
    act(() => root.render(<BpOutstandingCard d={D} />));
    expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("Summary");
    expect(bodyText()).toHaveLength(2);
    await click(btn("Detail"));
    expect([...host.querySelectorAll("thead th")].map((th) => th.textContent?.trim())).toEqual(
      expect.arrayContaining(["Group", "Business Partner", "Collection", "Invoice No", "Amnt (Rp)", "Status"]));
    expect(host.querySelector("thead")?.textContent).not.toContain("Marketing");
    expect(bodyText()).toHaveLength(4);
    expect(host.textContent).toContain("Lunas");
    expect(host.textContent).toContain("01-Retail");
  });

  it("klik BP di Summary → Detail tersaring ke BP itu; ✕ menghapus filter BP; mode & Collection berlaku", async () => {
    act(() => root.render(<BpOutstandingCard d={D} />));
    await click(btn("Toko A"));
    expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("Detail");
    expect(host.textContent).toContain("BP: Toko A");
    expect(bodyText().map((r) => r?.includes("Toko A"))).toEqual([true, true]);
    await click(btn("Overdue"));
    expect(bodyText()).toHaveLength(1);
    await click(host.querySelector<HTMLButtonElement>('button[aria-label="Hapus filter Business Partner"]')!);
    expect(host.textContent).not.toContain("BP: Toko A");
    expect(bodyText()).toHaveLength(2); // I1 & I3 overdue
    const sel = host.querySelector<HTMLSelectElement>('select[aria-label="Filter Collection"]')!;
    await act(async () => { sel.value = "Coll Y"; sel.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(bodyText()).toHaveLength(1);
    await click(btn("Summary"));
    expect(bodyText().map((r) => r?.includes("Toko B"))).toEqual([true]);
  });
});
