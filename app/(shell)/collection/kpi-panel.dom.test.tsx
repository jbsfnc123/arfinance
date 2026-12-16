// @vitest-environment happy-dom
// Fase 109: Daftar Tagihan › KPI Aging & Rekap — "Rekap Jatuh Tempo · per Payment Group" menggantikan Total Alokasi per Hari.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { KpiPanel } from "./kpi-panel";
import { EMPTY_FILTERS, enrichRow, type RawRow } from "@/lib/modules/collection/view-model";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;
beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const raw = (invoice_no: string, payment_group: string | null, due_date: string | null, open_amt: number): RawRow => ({
  invoice_no, payment_group, marketing: "M", collection_name: "Andi", business_partner: "Toko", bp_value: "", invoice_date: "2026-08-01",
  due_date, open_amt, no_po: "", no_sj: "", catatan: null, janji_bayar: null, metode_tukar: null, tanggal_tukar: null, keterangan: null, resi: null, foto_path: null,
});
const ROWS = [raw("A", "PG1", "2026-09-10", 1000), raw("B", "PG2", "2026-07-01", 5000), raw("C", "PG1", "2026-08-20", 2500),
  raw("D", "PG3", "2026-12-30", 99999), raw("E", null, "2026-09-01", 300)].map((r) => enrichRow(r, "2026-09-25"));

describe("KPI Daftar Tagihan — rekap per Payment Group", () => {
  it("tanpa chart alokasi; urut nominal; total; klik baris = filter Payment Group (toggle)", async () => {
    const setFilters = vi.fn();
    act(() => root.render(<KpiPanel rows={ROWS} filters={EMPTY_FILTERS} setFilters={setFilters} loading={false} />));
    await act(async () => { host.querySelector("button")!.click(); });
    expect(host.textContent).not.toContain("Total Alokasi");
    const table = host.querySelector('table[aria-label="Rekap Jatuh Tempo per Payment Group"]')!;
    const trs = [...table.querySelectorAll("tbody tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent));
    expect(trs.map((r) => [r[0], r[1]])).toEqual([["PG2", "1"], ["PG1", "2"], ["Tanpa Payment Group", "1"], ["Semua Payment Group", "4"]]);
    await act(async () => { (table.querySelector("tbody tr") as HTMLElement).click(); });
    expect(setFilters).toHaveBeenCalledWith({ ...EMPTY_FILTERS, pg: "PG2" });
    act(() => root.render(<KpiPanel rows={ROWS} filters={{ ...EMPTY_FILTERS, pg: "PG2" }} setFilters={setFilters} loading={false} />));
    await act(async () => { (table.isConnected ? table : host.querySelector("table")!).querySelector<HTMLElement>("tbody tr")!.click(); });
    expect(setFilters).toHaveBeenLastCalledWith({ ...EMPTY_FILTERS, pg: "" });
  });
});
