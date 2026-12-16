// @vitest-environment happy-dom
// Fase 93: BotJobForm (tab BOT / popover Kertas Kerja) — Uji Coba tanpa konfirmasi, Jalankan job tulis wajib konfirmasi,
// akun terpilih ikut param, tombol terkunci saat ada run aktif. LocalTable exportExtra: tercentang vs semua baris tampil.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count, getItemKey }: { count: number; getItemKey: (i: number) => string | number }) => ({
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, key: getItemKey(index), start: index * 34, end: (index + 1) * 34 })),
    getTotalSize: () => count * 34, measure: () => {}, measureElement: () => {},
  }),
}));
vi.mock("@/lib/local/store", () => ({ patchLocal: vi.fn(), ensure: vi.fn(async () => {}), useDataset: () => ({ data: null }) }));
const downloadXlsx = vi.fn(async (..._a: unknown[]) => {});
vi.mock("@/lib/xlsx-client", () => ({ downloadXlsx: (...a: unknown[]) => downloadXlsx(...a) }));

import { BotJobForm } from "./bot-job-form";
import { BotProgress } from "./bot-progress";
import { useHistoryShown } from "./m10-bot";
import type { Bot } from "./use-bot";
import { LocalTable } from "@/lib/local/table";
import { TargetMark } from "@/components/target-mark";
import type { BotRun } from "@/lib/modules/m10/bot";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;
beforeEach(() => { sessionStorage.clear(); host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const mkBot = (o: Partial<Bot> = {}) => ({
  runs: [] as BotRun[], active: null, loaded: true, error: null, busy: false,
  request: vi.fn(async () => 7), cancel: vi.fn(), reload: vi.fn(), ...o,
}) as unknown as Bot & { request: ReturnType<typeof vi.fn> };
const btn = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label))!;
const click = async (el: HTMLElement) => { await act(async () => { el.click(); }); };

describe("BotJobForm", () => {
  it("Uji Coba langsung dikirim (dry run) tanpa konfirmasi", async () => {
    const bot = mkBot();
    act(() => root.render(<BotJobForm id="edi.gr" bot={bot} users={["U1", "U2"]} />));
    await click(btn("Uji Coba"));
    expect(bot.request).toHaveBeenCalledTimes(1);
    const req = bot.request.mock.calls[0][0];
    expect(req.dryRun).toBe(true);
    expect(req.jobs[0].id).toBe("edi.gr");
    expect(req.jobs[0].params.accounts).toBeUndefined();
    expect(req.jobs[0].params.push).toBe(true);
  });

  it("job baca (Receiving) Jalankan tanpa konfirmasi; akun terpilih ikut", async () => {
    const bot = mkBot();
    act(() => root.render(<BotJobForm id="edi.kwitansi" bot={bot} users={["U1", "U2"]} />));
    await click(btn("U2"));
    await click(btn("Jalankan"));
    expect(bot.request.mock.calls[0][0]).toMatchObject({ dryRun: false, jobs: [{ id: "edi.kwitansi", params: { accounts: ["U2"] } }] });
  });

  it("job tulis (Outbox) Jalankan → konfirmasi dulu", async () => {
    const bot = mkBot();
    act(() => root.render(<BotJobForm id="edi.outbox-invoice" bot={bot} users={[]} />));
    await click(btn("Jalankan"));
    expect(bot.request).not.toHaveBeenCalled();
    expect(document.body.textContent).toMatch(/Create Kuitansi/);
    const dlg = document.querySelector('[role="dialog"]')!;
    await click([...dlg.querySelectorAll("button")].find((b) => b.textContent === "Jalankan")!);
    expect(bot.request.mock.calls[0][0]).toMatchObject({ dryRun: false, jobs: [{ id: "edi.outbox-invoice" }] });
  });

  it("compact (popover): konfirmasi di tempat", async () => {
    const bot = mkBot();
    act(() => root.render(<BotJobForm id="edi.invoice-inbox" bot={bot} users={[]} compact />));
    await click(btn("Jalankan"));
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
    await click(btn("Ya, jalankan"));
    expect(bot.request).toHaveBeenCalledTimes(1);
  });

  it("ada run aktif → tombol terkunci", () => {
    const active = { id: 9, status: "running" } as BotRun;
    act(() => root.render(<BotJobForm id="edi.gr" bot={mkBot({ active, runs: [] })} users={[]} />));
    expect(btn("Uji Coba").disabled).toBe(true);
    expect(btn("Jalankan").disabled).toBe(true);
    expect(document.body.textContent).toMatch(/Run #9 sedang berjalan/);
  });
});

describe("LocalTable exportExtra", () => {
  type Row = { id: number; inv: string };
  const ROWS: Row[] = [{ id: 1, inv: "A" }, { id: 2, inv: "B" }, { id: 3, inv: "C" }];
  it("menerima baris tercentang & semua baris tampil; dirender sebelum tombol Excel", async () => {
    const seen: [number, number][] = [];
    act(() => root.render(<LocalTable title="T" stateKey="xt" rows={ROWS} cols={[{ k: "inv", l: "Inv" }]} rowKey={(r) => r.id} selectable search={["inv"]}
      exportExtra={(sel, shown) => { seen.push([sel.length, shown.length]); return <button type="button">Import to BOT</button>; }} />));
    expect(seen.at(-1)).toEqual([0, 3]);
    const btns = [...host.querySelectorAll("button")].map((b) => b.textContent?.trim());
    expect(btns.indexOf("Import to BOT")).toBe(btns.findIndex((t) => t === "Excel") - 1);
    await click(host.querySelector<HTMLInputElement>('tbody input[type="checkbox"]')!);
    expect(seen.at(-1)).toEqual([1, 3]);
  });
});

describe("Fase 105: centang sambil diseret (LocalTable)", () => {
  type Row = { id: number; inv: string };
  const ROWS: Row[] = [1, 2, 3, 4, 5].map((id) => ({ id, inv: `INV${id}` }));
  const seen: number[][] = [];
  const mount = () => act(() => root.render(<LocalTable title="T" stateKey="xdrag" rows={ROWS} cols={[{ k: "inv", l: "Inv" }]} rowKey={(r) => r.id} selectable search={["inv"]}
    exportExtra={(sel) => { seen.push(sel.map((r) => r.id)); return null; }} />));
  const cell = (i: number) => host.querySelectorAll<HTMLTableCellElement>("tbody tr td:first-child")[i];
  const down = (i: number) => act(() => { cell(i).dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 })); });
  // React onMouseEnter = pasangan mouseout/mouseover dengan relatedTarget.
  const enter = (from: number, to: number) => act(() => {
    cell(from).dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: cell(to) }));
    cell(to).dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: cell(from) }));
  });
  const up = () => act(() => { window.dispatchEvent(new MouseEvent("mouseup")); });
  it("tekan di kolom centang lalu seret → baris yang dilewati ikut dicentang; seret dari baris tercentang → hapus centang", () => {
    mount();
    down(0); enter(0, 1); enter(1, 2); up();
    expect(seen.at(-1)).toEqual([1, 2, 3]);
    enter(2, 3); // tanpa tombol ditekan: tidak berubah
    expect(seen.at(-1)).toEqual([1, 2, 3]);
    down(1); enter(1, 2); up();
    expect(seen.at(-1)).toEqual([1]);
    down(4); up(); // klik tunggal tetap mencentang satu baris
    expect(seen.at(-1)).toEqual([1, 5]);
  });
});

describe("Fase 104: tanda ✔ No PO hanya tampilan", () => {
  it("sel menampilkan ✔, Excel & pencarian memakai nilai No PO polos", async () => {
    type Row = { id: number; no_po: string };
    const rows: Row[] = [{ id: 1, no_po: "APO1" }, { id: 2, no_po: "APO9" }];
    const has = new Set(["APO1"]);
    act(() => root.render(<LocalTable title="KK" stateKey="xpo" rows={rows} rowKey={(r) => r.id} search={["no_po"]}
      cols={[{ k: "no_po", l: "No PO", render: (r) => <>{r.no_po}{has.has(r.no_po) && <span aria-label="ada di Receiving">✔</span>}</> }]} />));
    const cells = [...host.querySelectorAll("tbody td")].map((t) => t.textContent?.trim());
    expect(cells).toContain("APO1✔");
    expect(cells).toContain("APO9");
    downloadXlsx.mockClear();
    await click(btn("Excel"));
    const aoa = downloadXlsx.mock.calls[0][2] as unknown[][];
    expect(aoa).toEqual([["No PO"], ["APO1"], ["APO9"]]);
  });
});

describe("Fase 111: ikon Target di sel centang + filter Target", () => {
  it("ikon hanya di baris Target; filter Target / Non Target menyaring; Excel tanpa kolom bantu", async () => {
    type Row = { id: number; inv: string; target: "Target" | "Non Target" };
    const rows: Row[] = [{ id: 1, inv: "SI1", target: "Target" }, { id: 2, inv: "SI2", target: "Non Target" }, { id: 3, inv: "SI3", target: "Target" }];
    act(() => root.render(<LocalTable title="KK" stateKey="xtarget" rows={rows} rowKey={(r) => r.id} search={["inv"]} selectable
      cols={[{ k: "inv", l: "Invoice" }]} filters={[{ k: "target", l: "Target", options: ["Target", "Non Target"] }]}
      selectMark={(r) => (r.target === "Target" ? <TargetMark label="Target Desember 2026" /> : null)} />));
    const marks = [...host.querySelectorAll("tbody [data-target-mark]")];
    expect(marks).toHaveLength(2);
    expect(marks[0].getAttribute("title")).toBe("Termasuk Target Desember 2026");
    // Ikon berada di sel centang (sel yang sama dengan kotak centang).
    expect(marks[0].closest("td")?.querySelector("input[type=checkbox]")).not.toBeNull();
    const sel = host.querySelector<HTMLSelectElement>("select[aria-label=\"Filter Target\"]")!;
    const pick = (v: string) => act(() => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(sel, v); sel.dispatchEvent(new Event("change", { bubbles: true })); });
    const invs = () => [...host.querySelectorAll("tbody tr[data-index]")].map((tr) => tr.textContent?.trim());
    pick("Non Target");
    expect(invs()).toEqual(["SI2"]);
    pick("Target");
    expect(invs()).toEqual(["SI1", "SI3"]);
    downloadXlsx.mockClear();
    await click(btn("Excel"));
    expect(downloadXlsx.mock.calls[0][2]).toEqual([["Invoice"], ["SI1"], ["SI3"]]);
  });
});

describe("Fase 94: KPI progres & Riwayat Run", () => {
  it("BotProgress: judul, akun, langkah aktif & hitungan; tidak tampil bila tidak ada run aktif", () => {
    const r = { id: 11, status: "running", dry_run: false, jobs: [{ id: "edi.invoice-inbox", params: { inboxMode: "completed" } }], requested_at: "", started_at: null, finished_at: null,
      progress: { job: "edi.invoice-inbox", steps: ["Login", "Buka Inbox", "Create Invoice"], step: 2, done: 1, total: 10, account: 2, accounts: 4 } } as unknown as BotRun;
    act(() => root.render(<BotProgress run={r} bot={mkBot()} />));
    const kpi = host.querySelector('[aria-label="Progres BOT"]')!;
    expect(kpi.textContent).toMatch(/Inbox Completed.*Akun 2\/4.*Login.*Buka Inbox.*Create Invoice1\/10/);
    expect(kpi.querySelector('[aria-current="step"]')?.textContent).toBe("Create Invoice1/10");
    act(() => root.render(<BotProgress run={null} bot={mkBot()} />));
    expect(host.querySelector('[aria-label="Progres BOT"]')).toBeNull();
  });

  it("Riwayat Run: bawaan tersembunyi, diingat per browser", () => {
    localStorage.clear();
    function H() { const [s, set] = useHistoryShown(); return <button type="button" onClick={() => set(!s)}>{s ? "shown" : "hidden"}</button>; }
    act(() => root.render(<H />));
    expect(host.textContent).toBe("hidden");
    act(() => host.querySelector("button")!.click());
    expect(host.textContent).toBe("shown");
    expect(localStorage.getItem("mitra10:bot:history-shown")).toBe("1");
    act(() => host.querySelector("button")!.click());
    expect(localStorage.getItem("mitra10:bot:history-shown")).toBeNull();
  });
});
