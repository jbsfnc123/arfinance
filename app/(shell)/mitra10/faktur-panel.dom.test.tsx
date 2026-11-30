// @vitest-environment happy-dom
// Fase 96: tab BOT › Upload Faktur Pajak — Ready / Belum Ready (mode Isi No Invoice+Upload FP), filter Status, Excel baris tampil,
// Centang semua hanya baris tampil.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { FakturItem } from "@/lib/modules/m10/faktur";

const it0 = (o: Partial<FakturItem>): FakturItem => ({ index: 1, invoice: "I", faktur: "F", filename: "F.pdf", pages: 1, size: 1, checked: true, status: "Ready", ...o });
const ITEMS = [
  it0({ invoice: "A", faktur: "FA", filename: "FA.pdf", in_po: true, no_po: "PO1", no_sj: "SJ1", open_amt: 1000 }),
  it0({ invoice: "B", faktur: "FB", filename: "FB.pdf", in_po: true, no_po: "PO2", no_sj: "", open_amt: 2000 }),
  it0({ invoice: "C", faktur: "FC", filename: "FC.pdf", in_po: false }),
];
const saveSheet = vi.fn(async () => {});
const downloadXlsx = vi.fn(async () => {});

vi.mock("./faktur-local", () => ({
  EMPTY_SHEET: { source: null, createdAt: null, totalPages: 0, items: [] },
  loadSheet: vi.fn(async () => ({ source: "fp.pdf", createdAt: null, totalPages: 3, items: ITEMS })),
  loadInvoices: vi.fn(async () => []),
  loadPo: vi.fn(async () => ({ at: "2026-11-30T00:00:00Z", rows: [] })),
  loadPdf: vi.fn(async () => null),
  saveSheet: (...a: unknown[]) => saveSheet(...(a as [])),
  saveInvoices: vi.fn(async () => {}),
  replaceSheet: vi.fn(), clearSheet: vi.fn(),
}));
vi.mock("@/lib/xlsx-client", () => ({ downloadXlsx: (...a: unknown[]) => downloadXlsx(...(a as [])) }));

import { FakturPanel } from "./faktur-panel";
import { writeViewState } from "@/lib/ui/view-state";
import type { Bot } from "./use-bot";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;
beforeEach(() => {
  sessionStorage.clear(); saveSheet.mockClear(); downloadXlsx.mockClear();
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const bot = { runs: [], active: null, loaded: true, error: null, busy: false, request: vi.fn(), cancel: vi.fn(), reload: vi.fn() } as unknown as Bot;
const btn = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label))!;
const rowsText = () => [...document.querySelectorAll("tbody tr")].map((r) => r.textContent ?? "");
async function mount(mode: string, status?: string[]) {
  writeViewState("mitra10:bot:faktur-mode", mode, { silent: true });
  writeViewState(`mitra10:bot:faktur-status:${mode}`, status ?? null, { silent: true });
  await act(async () => { root.render(<FakturPanel bot={bot} users={["U1"]} />); });
}

describe("Upload Faktur — Ready / Belum Ready", () => {
  it("Isi No Invoice+Upload FP: hanya data lengkap (cocok PO + No PO + No SJ) yang Ready & masuk antrean", async () => {
    await mount("not_found");
    const t = rowsText();
    expect(t[0]).toContain("Ready");
    expect(t[0]).not.toContain("Belum Ready");
    expect(t[1]).toContain("Belum Ready");
    expect(t[1]).toContain("No SJ kosong");
    expect(t[2]).toContain("PO tidak cocok");
    expect(host.textContent).toContain("Antrean: 1 faktur");
    expect(host.textContent).toContain("2 Belum Ready (tidak ikut antrean)");
  });
  it("mode Upload FP tidak memakai Belum Ready", async () => {
    await mount("draft");
    expect(host.textContent).not.toContain("Belum Ready");
    expect(host.textContent).toContain("Antrean: 3 faktur");
  });
});

describe("Upload Faktur — filter Status & Excel", () => {
  it("filter Belum Ready → hanya baris itu yang tampil & diunduh ke Excel", async () => {
    await mount("not_found", ["Belum Ready"]);
    expect(rowsText().map((r) => r.slice(0, 1))).toEqual(["B", "C"]);
    await act(async () => { btn("Excel").click(); });
    expect(downloadXlsx).toHaveBeenCalledTimes(1);
    const [name, , aoa] = downloadXlsx.mock.calls[0] as unknown as [string, string, unknown[][]];
    expect(name).toBe("BOT Upload Faktur - Isi No Invoice+Upload FP.xlsx");
    expect(aoa[0]).toEqual(["Invoice", "Faktur", "Hal", "No PO", "No SJ", "Open Amt", "Cocok PO", "Status", "Status Tersimpan", "Uji Coba"]);
    expect(aoa.slice(1).map((r) => [r[0], r[6], r[7]])).toEqual([["B", "Ya", "Belum Ready"], ["C", "Tidak", "Belum Ready"]]);
  });
  it("Centang semua hanya mengenai baris yang tampil", async () => {
    await mount("not_found", ["Belum Ready"]);
    const all = document.querySelector<HTMLInputElement>('input[aria-label="Centang semua"]')!;
    await act(async () => { all.click(); });
    const saved = (saveSheet.mock.calls.at(-1) as unknown as [{ items: FakturItem[] }])[0].items;
    expect(saved.map((i) => [i.invoice, i.checked])).toEqual([["A", true], ["B", false], ["C", false]]);
  });
});
