// @vitest-environment happy-dom
// Fase 124: angka Dashboard Mitra10 bisa diklik → Kertas Kerja / Receiving tersaring; Kertas Kerja › BOT › Isi No Invoice
// langsung jalan per akun Username berurutan, yang gagal mengganti daftar tab BOT › Isi No Invoice.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { BotRun } from "@/lib/modules/m10/bot";

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count, getItemKey }: { count: number; getItemKey: (i: number) => string | number }) => ({
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, key: getItemKey(index), start: index * 34, end: (index + 1) * 34 })),
    getTotalSize: () => count * 34, measure: () => {}, measureElement: () => {},
  }),
}));
const h = vi.hoisted(() => ({
  toast: vi.fn(), kv: new Map<string, unknown>(), id: 0,
  saveInvoices: vi.fn<(rows: unknown[]) => Promise<void>>(async () => {}),
  bot: null as unknown as Record<string, unknown>,
  row: (id: number, o: object) => ({
    id, username: "JKT00001", bp_short: "MITRA10", business_partner: "MITRA10 X", invoice_no: `INV${id}`, invoice_date: "2026-12-01", due_date: null, open_amt: 100 * id,
    no_po: `PO${id}`, no_sj: `SJ${id}`, gr: "Done", tukar_faktur: "Done", selisih: 0, keterangan: "", ket_isi: "", tanda: "Normal", kuitansi_no: "", tf_date: null,
    jadwal_bayar: null, status: "Outstanding", lama_tf: null, ...o,
  }),
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ rpc: vi.fn() }) }));
vi.mock("@/lib/local/store", () => ({ optimistic: vi.fn(), patchLocal: vi.fn(), ensure: vi.fn(async () => {}), useDataset: () => ({ data: null }) }));
vi.mock("@/lib/local/target-link", () => {
  const has = () => false;
  return { useTargetLink: () => ({ ready: false, label: "", has }) };
});
vi.mock("@/lib/local/kv", () => ({
  kvGet: async (k: string) => (h.kv.has(k) ? structuredClone(h.kv.get(k)) : null),
  kvSet: async (k: string, v: unknown) => { h.kv.set(k, structuredClone(v)); },
  kvDel: async (k: string) => { h.kv.delete(k); },
}));
vi.mock("@/lib/ui/use-row-marks", () => ({ useRowMarks: () => ({ map: new Map(), setMarks: vi.fn() }) }));
vi.mock("@/lib/modules/remarks", () => ({ setRemarks: vi.fn(async () => {}) }));
vi.mock("@/components/toast", () => ({ useToast: () => h.toast }));
vi.mock("./use-bot", () => ({ useBot: () => h.bot }));
vi.mock("./m10-bot", () => ({ M10Bot: () => null }));
vi.mock("./m10-upload", () => ({ M10Upload: () => null }));
vi.mock("./faktur-local", () => ({
  importPo: vi.fn(), toPoRows: () => [], loadInvoices: vi.fn(async () => []), saveInvoices: h.saveInvoices,
  EMPTY_SHEET: { source: null, createdAt: null, totalPages: 0, items: [] }, loadSheet: vi.fn(async () => ({ source: null, createdAt: null, totalPages: 0, items: [] })),
  loadPo: vi.fn(async () => null), loadPdf: vi.fn(async () => null), saveSheet: vi.fn(async () => {}), replaceSheet: vi.fn(), clearSheet: vi.fn(),
}));
vi.mock("@/lib/bot/arbot-local", () => ({ sendToLocalArBot: vi.fn(), localSendText: () => "ok" }));
vi.mock("./use-m10", () => {
  const computed = {
    gr: [{ id: 1, gr_no: "GR1", gr_date: "2026.12.05", check_status: "Done", po_no: "PO1" }, { id: 2, gr_no: "GR2", gr_date: "2026.11.05", check_status: "Check", po_no: "PO9" }],
    kwitansi: [], worksheet: [
      h.row(1, { tukar_faktur: "Pending", jadwal_bayar: "2026-12-15" }),
      h.row(2, { gr: "Pending", tukar_faktur: "Pending", username: "BDG00002", invoice_date: "2026-11-01", tanda: "LTKP" }),
      h.row(3, { invoice_date: "2026-12-10", selisih: 500 }),
      h.row(4, { invoice_date: "2026-12-10", tukar_faktur: "Pending" }),
    ],
  };
  const m = { computed, schedule: [], agingLines: [], lastAging: null, loading: false, error: null, flags: { setFlags: vi.fn() } };
  return { useM10: () => m };
});

import { Mitra10View } from "./mitra10-view";
import { M10Dashboard } from "./m10-dashboard";
import { FakturPanel } from "./faktur-panel";
import { loadInvoices } from "./faktur-local";
import type { FillQueueApi } from "./use-fill-queue";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;
const mkBot = (runs: BotRun[] = []) => ({
  runs, active: runs.find((r) => r.status === "queued" || r.status === "running") ?? null, loaded: true, error: null, busy: false,
  request: h.bot?.request ?? vi.fn(async () => ++h.id), cancel: vi.fn(async () => ({})), reload: vi.fn(),
});
beforeEach(() => {
  sessionStorage.clear(); localStorage.clear(); vi.clearAllMocks(); h.kv.clear(); h.id = 0;
  h.bot = null as unknown as Record<string, unknown>;
  h.bot = mkBot();
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const render = () => act(() => root.render(<Mitra10View />));
const mount = async () => { render(); await flush(); };
const flush = async () => { for (let i = 0; i < 12; i++) await act(async () => { await Promise.resolve(); }); };
const activeTab = () => host.querySelector("[role=tab][aria-selected=true]")?.textContent ?? "";
const invs = () => [...host.querySelectorAll("tbody tr[data-index]")].map((r) => r.textContent!.match(/INV\d/)![0]).sort();
const drillBtn = (labelStart: string) => {
  const b = [...host.querySelectorAll<HTMLButtonElement>("button[aria-label]")].find((x) => x.getAttribute("aria-label")!.startsWith(labelStart) && x.getAttribute("aria-label")!.includes("buka data tersaring"));
  if (!b) throw new Error(`tombol ${labelStart} tidak ada`);
  return b;
};
function goDash() {
  const t = [...host.querySelectorAll<HTMLElement>("[role=tab]")].find((x) => x.textContent?.includes("Dashboard"))!;
  act(() => t.click());
}
const click = (b: HTMLElement) => act(() => b.click());
const run = (id: number, account: string, status: BotRun["status"], items: { invoice: string; status: string; ok: boolean }[]): BotRun => ({
  id, jobs: [{ id: "edi.upload-faktur", params: { mode: "fill", accounts: [account] } }], dry_run: false, status, requested_at: new Date().toISOString(),
  started_at: null, finished_at: null, result: { items }, log_tail: null, error: null, mine: true, requested_name: "x",
});

describe("Dashboard Mitra10 bisa diklik (Fase 124)", () => {
  it("Detail harian 01/12 Pending 1 → Kertas Kerja hanya invoice itu; jumlah baris = angka yang diklik", async () => {
    await mount();
    const b = drillBtn("Pending 01/12/2026");
    expect(b.textContent).toBe("1");
    click(b);
    expect(activeTab()).toContain("Kertas Kerja");
    expect(invs()).toEqual(["INV1"]);
    expect(host.textContent).toContain("01/12/26 – 01/12/26");
  });

  it("klik lain menimpa saringan sebelumnya: Siap TT, Done bulanan, Selisih, LTKP, GR pending, Jadwal Bayar", async () => {
    await mount();
    const cases: [string, string[]][] = [
      ["Siap TT 10/12/2026", ["INV4"]],
      ["Done Desember 2026", ["INV3"]],
      ["Selisih tidak nol", ["INV3"]],
      ["LTKP", ["INV2"]],
      ["GR pending", ["INV2"]],
      ["Invoice outstanding", ["INV1", "INV2", "INV3", "INV4"]],
      ["Pending November 2026", ["INV2"]],
    ];
    for (const [label, want] of cases) {
      goDash();
      click(drillBtn(label));
      expect([label, invs()]).toEqual([label, want]);
    }
  });

  it("Receiving perlu dicek → tab Receiving dengan filter Check (rentang GR Date dikosongkan)", async () => {
    sessionStorage.setItem("view:mitra10:gr:from", JSON.stringify("2026-12-01"));
    await mount();
    click(drillBtn("Receiving perlu dicek"));
    expect(activeTab()).toContain("Receiving");
    const t = [...host.querySelectorAll("tbody tr[data-index]")].map((r) => r.textContent ?? "");
    expect(t).toHaveLength(1);
    expect(t[0]).toContain("GR2");
  });

  it("angka 0 tidak bisa diklik; RKM (tanpa onDrill) tidak punya angka tertaut", async () => {
    await mount();
    expect(() => drillBtn("Tolakan")).toThrow();
    act(() => root.render(<M10Dashboard stateKey="rkm" showJadwal={false} m={{ computed: { worksheet: [h.row(1, {})], gr: [], kwitansi: [] } as never, agingLines: [], schedule: [], lastAging: null }} />));
    expect(host.querySelectorAll("button[aria-label*='buka data tersaring']")).toHaveLength(0);
  });
});

describe("Kertas Kerja › BOT › Isi No Invoice (Fase 124)", () => {
  async function openKk() {
    sessionStorage.setItem("view:mitra10:tab", JSON.stringify("kk"));
    render();
    await flush();
  }
  const fillBtn = () => [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim().startsWith("Isi No Invoice"))!;
  const req = (i: number) => (h.bot.request as ReturnType<typeof vi.fn>).mock.calls[i][0] as { jobs: { params: { accounts: string[]; items: { invoice: string }[] } }[]; dryRun: boolean };

  it("langsung jalan per akun berurutan; yang gagal mengganti daftar tab BOT › Isi No Invoice", async () => {
    await openKk();
    await act(async () => { fillBtn().click(); });
    await flush();
    expect(h.bot.request).toHaveBeenCalledTimes(1);
    expect(req(0).dryRun).toBe(false);
    expect(req(0).jobs[0].params.accounts).toEqual(["BDG00002"]);
    expect(req(0).jobs[0].params.items.map((i) => i.invoice)).toEqual(["INV2"]);

    // Run akun pertama berjalan → tombol nonaktif, label antrean di progres.
    h.bot = mkBot([run(1, "BDG00002", "running", [])]);
    render(); await flush();
    expect(fillBtn().disabled).toBe(true);
    expect(host.textContent).toContain("Run 1/2 · BDG00002 · 1 invoice");

    // Run akun pertama selesai → akun kedua diminta.
    h.bot = mkBot([run(1, "BDG00002", "success", [{ invoice: "INV2", status: "Filled", ok: true }])]);
    render(); await flush();
    expect(h.bot.request).toHaveBeenCalledTimes(2);
    expect(req(1).jobs[0].params.accounts).toEqual(["JKT00001"]);
    expect(req(1).jobs[0].params.items.map((i) => i.invoice)).toEqual(["INV1", "INV3", "INV4"]);

    // Run akun kedua selesai dengan satu gagal & satu tidak diproses → daftar tab BOT diganti yang gagal saja.
    h.bot = mkBot([run(2, "JKT00001", "failed", [{ invoice: "INV1", status: "Filled", ok: true }, { invoice: "INV3", status: "Not Found in Draft", ok: false }]),
      run(1, "BDG00002", "success", [{ invoice: "INV2", status: "Filled", ok: true }])]);
    render(); await flush();
    expect(h.bot.request).toHaveBeenCalledTimes(2);
    expect(h.saveInvoices).toHaveBeenCalledTimes(1);
    expect(h.saveInvoices.mock.calls[0][0]).toEqual([
      { invoice: "INV3", no_po: "PO3", no_sj: "SJ3", open_amt: 300, checked: true, status: "Not Found in Draft", username: "JKT00001" },
      { invoice: "INV4", no_po: "PO4", no_sj: "SJ4", open_amt: 400, checked: true, status: "Tidak diproses (Gagal)", username: "JKT00001" },
    ]);
    expect(sessionStorage.getItem("view:mitra10:bot:faktur-mode")).toBe(JSON.stringify("fill"));
    expect(h.toast.mock.calls.at(-1)![0]).toContain("2 terisi, 2 gagal");
    expect(fillBtn().disabled).toBe(false);
  });

  it("hanya baris tercentang yang dikirim; semua berhasil → daftar tab BOT tidak diubah", async () => {
    sessionStorage.setItem("view:table:m10-kk:sel", JSON.stringify([1]));
    await openKk();
    await act(async () => { fillBtn().click(); });
    await flush();
    expect(h.bot.request).toHaveBeenCalledTimes(1);
    expect(req(0).jobs[0].params).toMatchObject({ accounts: ["JKT00001"], items: [{ invoice: "INV1" }] });
    h.bot = mkBot([run(1, "JKT00001", "success", [{ invoice: "INV1", status: "Filled", ok: true }])]);
    render(); await flush();
    expect(h.saveInvoices).not.toHaveBeenCalled();
    expect(h.toast.mock.calls.at(-1)![0]).toContain("1 invoice terisi");
  });

  it("run dibatalkan → antrean berhenti, akun berikutnya tidak dijalankan", async () => {
    await openKk();
    await act(async () => { fillBtn().click(); });
    await flush();
    h.bot = mkBot([{ ...run(1, "BDG00002", "cancelled", []), result: null }]);
    render(); await flush();
    expect(h.bot.request).toHaveBeenCalledTimes(1);
    const rows = h.saveInvoices.mock.calls[0][0] as { invoice: string; status: string }[];
    expect(rows.map((r) => [r.invoice, r.status])).toEqual([
      ["INV2", "Tidak diproses (run dibatalkan)"], ["INV1", "Tidak diproses (antrean dihentikan)"],
      ["INV3", "Tidak diproses (antrean dihentikan)"], ["INV4", "Tidak diproses (antrean dihentikan)"],
    ]);
  });
});

describe("tab BOT › Isi No Invoice dengan kolom Akun (Fase 124)", () => {
  it("baris ber-Akun tampil dengan kolom Akun; Uji Coba memakai antrean per akun (baris tanpa Akun ikut akun terpilih)", async () => {
    vi.mocked(loadInvoices).mockResolvedValue([
      { invoice: "INV3", no_po: "PO3", no_sj: "SJ3", open_amt: 300, checked: true, status: "Not Found in Draft", username: "JKT00001" },
      { invoice: "INV9", no_po: "PO9", no_sj: "SJ9", open_amt: 900, checked: true, status: "Ready" },
    ]);
    const start = vi.fn(async () => ({ queue: { steps: [{}, {}], results: [] }, breakdown: "BDG00002: 1 · JKT00001: 1" }));
    const fill = { queue: null, running: false, version: 0, start, stop: vi.fn() } as unknown as FillQueueApi;
    sessionStorage.setItem("view:mitra10:bot:faktur-mode", JSON.stringify("fill"));
    await act(async () => { root.render(<FakturPanel bot={h.bot as never} users={["BDG00002", "JKT00001"]} fill={fill} />); });
    await flush();
    const head = [...host.querySelectorAll("thead th")].map((t) => t.textContent);
    expect(head).toContain("Akun");
    const rows = [...host.querySelectorAll("tbody tr")].map((r) => r.textContent ?? "");
    expect(rows[0]).toContain("JKT00001");
    expect(rows[1]).toContain("BDG00002");
    const uji = [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.includes("Uji Coba"))!;
    await act(async () => { uji.click(); });
    expect(start).toHaveBeenCalledWith([
      { username: "JKT00001", invoice: "INV3", no_po: "PO3", no_sj: "SJ3", open_amt: 300 },
      { username: "BDG00002", invoice: "INV9", no_po: "PO9", no_sj: "SJ9", open_amt: 900 },
    ], { source: "bot", dryRun: true });
    expect(h.bot.request).not.toHaveBeenCalled();
  });
});
