// @vitest-environment happy-dom
// Fase 117: Daftar Tagihan — strip KPI Aging, toolbar satu baris + panel Filter, dan Organization sesuai collection.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { CollectionRow } from "@/lib/modules/collection/view-model";

const TN = "PT. Penguin Trans Nusantara", YT = "PT. Penguin Yakin Terjamin", PT = "PT. Penguin Trading";
const h = vi.hoisted(() => {
  const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const line = (i: number, coll: string, pre: string, due: number) => ({
    line_no: i, invoice_no: `${pre}${i}`, payment_group: `PG${i % 2}`, marketing: "01-Traditional", collection_name: coll, bp_key: "B", business_partner: `Toko ${i}`,
    invoice_date: day(-30 * i), due_date: day(due), open_amt: 5000 * i, no_po: "", no_sj: "",
  });
  const channel = { on: () => channel, subscribe: () => channel };
  const data: Record<string, unknown> = {
    aging: { lines: [line(1, "Letitia", "T", 20), line(2, "Letitia", "T", -10), line(3, "Letitia", "T", -45), line(4, "Letitia", "T", -90), line(5, "Yovita", "T", 5)], uploadedAt: null },
    agingOrgs: { orgs: { "PT. Penguin Trans Nusantara": { lines: [line(1, "Letitia", "N", -5), line(2, "Yovita", "N", 5)] },
      // Baris Letitia di Yakin Terjamin ada, tetapi ≤ Rp 1.000 → tidak lolos aturan Daftar Tagihan.
      "PT. Penguin Yakin Terjamin": { lines: [line(1, "Yovita", "Y", 5), { ...line(2, "Letitia", "Y", 5), open_amt: 500 }] } } },
    activity: { notes: [{ id: 1, invoice_no: "T2", kategori: "Case", isi: "x" }], promises: [], exchanges: [] },
    settings: { collection_filter: { after: "2000-01-01" } }, sjReceive: { rows: [] },
  };
  const entries: Record<string, unknown> = {};
  for (const k of Object.keys(data)) entries[k] = { data: data[k], loading: false, error: null, reload: async () => {} };
  return {
    entries, tl: { ready: true, label: "Target", has: (i: string) => i === "T2" }, rm: { map: new Map<string, string>() },
    client: { channel: () => channel, removeChannel: () => {} }, replace: vi.fn(), router: null as unknown, rows: [] as unknown[],
  };
});
vi.mock("@/lib/local/store", () => ({ useDataset: (k: string) => h.entries[k] }));
vi.mock("@/lib/local/target-link", () => ({ useTargetLink: () => h.tl }));
vi.mock("@/lib/modules/remarks", async (orig) => ({ ...(await orig<object>()), useRemarks: () => h.rm }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => h.client }));
vi.mock("next/navigation", () => ({ useRouter: () => (h.router ??= { replace: h.replace }) }));
vi.mock("@/components/payment-history-modal", () => ({ PaymentHistoryModal: () => null }));
vi.mock("./action-bar", () => ({ ActionBar: () => null }));
vi.mock("./rows-table", () => ({ RowsTable: (p: { rows: unknown[] }) => { h.rows = p.rows; return null; } }));

import { CollectionView } from "./collection-view";
import { clearViewState, writeViewState } from "@/lib/ui/view-state";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;
beforeEach(() => { clearViewState(); h.replace.mockClear(); host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const open = (initial: string) => act(async () => { root.render(<CollectionView initial={initial} preferred={null} />); });
const shown = () => (h.rows as CollectionRow[]).map((r) => r.invoice_no);
const q = <T extends Element = HTMLElement>(s: string) => host.querySelector<T>(s)!;
const org = () => q<HTMLSelectElement>('[aria-label="Organization Aging"]');
const orgOptions = () => [...org().options].map((o) => o.value);
const button = (text: string) => [...host.querySelectorAll("button")].find((b) => b.textContent!.trim().startsWith(text))!;
const click = (el: HTMLElement) => act(async () => { el.click(); });
const choose = (el: HTMLSelectElement, v: string) => act(async () => { el.value = v; el.dispatchEvent(new Event("change", { bubbles: true })); });

describe("Organization mengikuti collection", () => {
  it("Letitia: Yakin Terjamin tidak muncul; Yovita: ketiganya", async () => {
    await open("Letitia");
    expect(orgOptions()).toEqual([PT, TN]);
    await open("Yovita");
    expect(orgOptions()).toEqual([PT, TN, YT]);
  });
  it("ganti Organization tetap di collection yang sama", async () => {
    await open("Letitia");
    await choose(org(), TN);
    expect(h.replace).toHaveBeenLastCalledWith("/collection?c=Letitia");
    expect(q<HTMLSelectElement>('[aria-label="Collection"]').value).toBe("Letitia");
    expect(shown()).toEqual(["N1"]);
    expect(host.textContent).toContain("Hanya lihat");
  });
  it("collection dari tautan tidak ada di Organization terakhir → kembali ke PT. Penguin Trading", async () => {
    writeViewState("collection:org", YT);
    await open("Letitia");
    expect(org().value).toBe(PT);
    expect(shown()).toHaveLength(4);
    await open("Yovita"); // pilihan lama tidak diam-diam aktif lagi
    expect(org().value).toBe(PT);
  });
});

describe("KPI Aging & toolbar", () => {
  it("kartu kategori hilang; strip KPI menyaring & melepas", async () => {
    await open("Letitia");
    const kpi = [...q('[aria-label="KPI Aging"]').querySelectorAll("button")];
    expect(kpi.map((b) => b.querySelectorAll("span span")[1].textContent)).toEqual(["1 inv", "3 inv", "1 inv", "1 inv", "1 inv"]);
    expect(host.textContent).not.toContain("No Respon");
    await click(kpi[1]);
    expect(kpi[1].getAttribute("aria-pressed")).toBe("true");
    expect(shown()).toEqual(["T2", "T3", "T4"]);
    await click(kpi[1]);
    expect(shown()).toHaveLength(4);
  });
  it("panel Filter: Status Catatan & Bulan Jatuh Tempo; Hapus semua membersihkan semua filter", async () => {
    await open("Letitia");
    await choose(q('[aria-label="Payment Group"]'), "PG0");
    expect(shown()).toEqual(["T2", "T4"]);
    await click(button("Filter"));
    const status = q<HTMLSelectElement>('[aria-label="Filter Status Catatan"]');
    expect([...status.options].map((o) => o.textContent)).toContain("Case (1)");
    await choose(status, "Case");
    expect(shown()).toEqual(["T2"]);
    expect(q('[aria-label="Filter aktif"]').textContent).toContain("Status: Case");
    await choose(status, "");
    const due = q<HTMLSelectElement>('[aria-label="Filter Bulan Jatuh Tempo"]');
    await choose(due, (h.rows as CollectionRow[]).find((r) => r.invoice_no === "T4")!.due_date!.slice(0, 7));
    expect(shown()).toEqual(["T4"]);
    await click(button("Hapus semua"));
    expect(shown()).toHaveLength(4);
    expect(q('[aria-label="Filter aktif"]')).toBeNull();
  });
  it("filter Target di baris utama", async () => {
    await open("Letitia");
    await click(button("Target"));
    await click(button("Non Target"));
    expect(shown()).toEqual(["T1", "T3", "T4"]);
    expect(button("Target: Non Target")).toBeTruthy();
  });
  it("menu Tampilan menyembunyikan kolom dengan kunci penyimpanan lama", async () => {
    await open("Letitia");
    await click(q('button[aria-label="Tampilan"]'));
    await click(button("Due Date"));
    expect(JSON.parse(sessionStorage.getItem("view:collection:columns")!)).toEqual(["business_partner", "invoice_no", "invoice_date", "open_amt", "keterangan", "tanggal_tukar"]);
  });
});
