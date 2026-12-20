// @vitest-environment happy-dom
// Fase 114: toolbar Mitra10 yang ringkas — semua fitur lama tetap ada di letak barunya (panel Filter, chip, menu Tampilan,
// Kirim ke BOT, dan bilah pilihan) dan memanggil aksi yang sama dengan baris yang sama.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count, getItemKey }: { count: number; getItemKey: (i: number) => string | number }) => ({
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, key: getItemKey(index), start: index * 34, end: (index + 1) * 34 })),
    getTotalSize: () => count * 34, measure: () => {}, measureElement: () => {},
  }),
}));
const h = vi.hoisted(() => ({
  setFlags: vi.fn(), setRemarks: vi.fn(async () => {}), setMarks: vi.fn(), toast: vi.fn(), tlReady: true,
  importPo: vi.fn(async (rows: unknown[]) => ({ rows: rows.length, fakturItems: 0, matched: 0 })),
  sendToLocalArBot: vi.fn(async (rows: unknown[]) => ({ status: "ok", rows: rows.length })),
  row: (id: number, o: object) => ({
    id, username: "JKT00001", bp_short: "MITRA10", business_partner: "MITRA10 X", invoice_no: `INV${id}`, invoice_date: "2026-12-01", due_date: null, open_amt: 100 * id,
    no_po: `PO${id}`, no_sj: `SJ${id}`, gr: "Done", tukar_faktur: "Done", selisih: 0, keterangan: "", ket_isi: "", tanda: "Normal", kuitansi_no: "", tf_date: null,
    jadwal_bayar: null, status: "Outstanding", ...o,
  }),
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ rpc: vi.fn() }) }));
vi.mock("@/lib/local/store", () => ({ optimistic: vi.fn(), patchLocal: vi.fn(), ensure: vi.fn(async () => {}), useDataset: () => ({ data: null }) }));
vi.mock("@/lib/local/target-link", () => {
  const has = (i: string) => i === "INV1"; // identitas tetap, seperti hook aslinya (useCallback)
  return { useTargetLink: () => ({ ready: h.tlReady, label: "Target Des", has }) };
});
vi.mock("@/lib/ui/use-row-marks", () => ({ useRowMarks: () => ({ map: new Map(), setMarks: h.setMarks }) }));
vi.mock("@/lib/modules/remarks", () => ({ setRemarks: h.setRemarks }));
vi.mock("@/components/toast", () => ({ useToast: () => h.toast }));
vi.mock("./use-bot", () => ({ useBot: () => ({}) }));
vi.mock("./bot-header", () => ({ BotHeader: () => null }));
vi.mock("./m10-bot", () => ({ M10Bot: () => null }));
vi.mock("./m10-dashboard", () => ({ M10Dashboard: () => null }));
vi.mock("./m10-upload", () => ({ M10Upload: () => null }));
vi.mock("./faktur-local", () => ({ importPo: h.importPo, toPoRows: (rows: { invoice_no: string }[]) => rows.map((r) => ({ invoice: r.invoice_no })) }));
vi.mock("@/lib/bot/arbot-local", () => ({ sendToLocalArBot: h.sendToLocalArBot, localSendText: () => "ok" }));
vi.mock("./use-m10", () => {
  const computed = {
    gr: [{ id: 1, gr_no: "GR1", gr_date: "2026.12.05", check_status: "Done" }, { id: 2, gr_no: "GR2", gr_date: "2026.11.05", check_status: "Check" }],
    kwitansi: [], worksheet: [
      h.row(1, { tukar_faktur: "Pending", jadwal_bayar: "2026-12-15" }),
      h.row(2, { gr: "Pending", tukar_faktur: "Pending", username: "BDG00002", invoice_date: "2026-11-01", tanda: "LTKP" }),
      h.row(3, { keterangan: "cek", ket_isi: "cek", invoice_date: "2026-12-10" }),
    ],
  };
  const m = { computed, schedule: [], loading: false, error: null, flags: { setFlags: h.setFlags } };
  return { useM10: () => m };
});

import { Mitra10View } from "./mitra10-view";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;
function open(tab: string) {
  sessionStorage.setItem("mitra10:tab", JSON.stringify(tab));
  act(() => root.render(<Mitra10View />));
  const t = [...host.querySelectorAll<HTMLElement>("[role=tab]")].find((x) => x.textContent?.includes({ kk: "Kertas Kerja", gr: "Receiving" }[tab]!))!;
  act(() => t.click());
}
beforeEach(() => {
  sessionStorage.clear(); localStorage.clear(); vi.clearAllMocks(); h.tlReady = true;
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const q = <T extends HTMLElement>(s: string) => host.querySelector<T>(s);
const btn = (t: string, all = host as ParentNode) => [...all.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim().startsWith(t))!;
const bar = () => q("[aria-label='Tindakan untuk baris terpilih']")!;
const invs = () => [...host.querySelectorAll("tbody tr[data-index]")].map((r) => r.textContent!.match(/INV\d/)![0]).sort();
const tick = (inv: string) => act(() => { [...host.querySelectorAll("tbody tr[data-index]")].find((r) => r.textContent!.includes(inv))!.querySelector<HTMLInputElement>("input[type=checkbox]")!.click(); });
const click = async (el: HTMLElement) => { await act(async () => { el.click(); }); };
const change = (el: HTMLInputElement | HTMLSelectElement, v: string) => act(() => {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
});
const tool = () => q("[role=toolbar][aria-label^='Toolbar']")!;
/** Pilih isi menu filter di baris utama (Receiving / Kwitansi). */
const pickMain = async (label: string, v: string) => {
  await click(btn(label, tool()));
  await click([...host.querySelectorAll<HTMLElement>("[role=menuitemcheckbox]")].find((x) => x.textContent!.startsWith(v))!);
};
const chips = () => [...host.querySelectorAll("[aria-label='Filter aktif'] .truncate")].map((c) => c.textContent);

describe("Kertas Kerja: filter", () => {
  it("baris utama hanya berisi kontrol pokok; filter lain baru muncul di panel", async () => {
    open("kk");
    expect([...host.querySelectorAll("select, input[type=date]")].map((e) => e.getAttribute("aria-label"))).toEqual(["Filter Username"]);
    for (const t of ["Invoice Date", "Siap Kwitansi", "Receiving", "Kwitansi", "Filter", "Tampilan", "Kirim ke BOT", "Excel"]) expect(btn(t, tool()), t).toBeTruthy();
    expect(btn("Litigasi")).toBeFalsy();
    await click(btn("Filter"));
    for (const l of ["Tanda", "Keterangan", "Target"]) expect(q(`select[aria-label="Filter ${l}"]`), l).toBeTruthy();
    expect(q('select[aria-label="Filter Receiving"]')).toBeNull(); // sudah ada di baris utama
    expect(q('[aria-label="Daftar Jadwal Bayar"]')).toBeTruthy();
    expect(q<HTMLSelectElement>('select[aria-label="Filter Tanda"]')!.textContent).toContain("LTKP (1)");
  });

  it.each([["Receiving", "Pending", ["INV2"]], ["Kwitansi", "Done", ["INV3"]]])("%s di baris utama: jumlah terlihat, menyaring, tanpa chip", async (label, v, want) => {
    open("kk");
    await pickMain(label, v);
    expect(invs()).toEqual(want);
    expect(btn(`${label}: ${v}`, tool())).toBeTruthy();
    expect(chips()).toEqual([]);
    await click(btn(label, tool()));
    expect(q("[role=menu]")!.textContent).toContain(`${v}1`); // jumlah invoice per pilihan
    await click(btn("Semua", q("[role=menu]")!));
    expect(invs()).toEqual(["INV1", "INV2", "INV3"]);
  });

  it("Invoice Date di baris utama: rentang tertulis di tombol, Hapus mengosongkan", async () => {
    open("kk");
    await click(btn("Invoice Date", tool()));
    change(q<HTMLInputElement>('input[aria-label="Invoice Date dari"]')!, "2026-12-01");
    change(q<HTMLInputElement>('input[aria-label="Invoice Date sampai"]')!, "2026-12-05");
    expect(invs()).toEqual(["INV1"]);
    expect(btn("01/12/26 – 05/12/26", tool())).toBeTruthy();
    expect(chips()).toEqual([]);
    await click(btn("Hapus"));
    expect(invs()).toEqual(["INV1", "INV2", "INV3"]);
  });

  it.each<[string, string, string[], string]>([
    ['select[aria-label="Filter Tanda"]', "LTKP", ["INV2"], "Tanda: LTKP"],
    ['select[aria-label="Filter Keterangan"]', "cek", ["INV3"], "Keterangan: cek"],
    ['select[aria-label="Filter Target"]', "Target", ["INV1"], "Target: Target"],
  ])("%s menyaring & tampil sebagai chip yang bisa dilepas", async (sel, v, want, chip) => {
    open("kk");
    await click(btn("Filter"));
    change(q<HTMLSelectElement>(sel)!, v);
    expect(invs()).toEqual(want);
    expect(chips()).toEqual([chip]);
    expect(btn("Filter").textContent).toBe("Filter1");
    await click(q(`button[aria-label="Hapus filter ${chip}"]`)!);
    expect(invs()).toEqual(["INV1", "INV2", "INV3"]);
    expect(q("[aria-label='Filter aktif']")).toBeNull();
  });

  it("Username langsung di baris utama, tanpa chip ganda; ikut Hapus semua", async () => {
    open("kk");
    change(q<HTMLSelectElement>('select[aria-label="Filter Username"]')!, "BDG00002");
    expect(invs()).toEqual(["INV2"]);
    expect(chips()).toEqual([]);
    expect(btn("Filter").textContent).toBe("Filter");
    await click(btn("Filter"));
    await click(btn("Hapus semua"));
    expect(invs()).toEqual(["INV1", "INV2", "INV3"]);
    expect(q<HTMLSelectElement>('select[aria-label="Filter Username"]')!.value).toBe("");
  });

  it("Hapus semua membersihkan filter baris utama, panel, halaman & urutan", async () => {
    open("kk");
    await pickMain("Receiving", "Done");
    await click(btn("Invoice Date", tool()));
    change(q<HTMLInputElement>('input[aria-label="Invoice Date dari"]')!, "2026-12-01");
    expect(invs()).toEqual(["INV1", "INV3"]);
    act(() => { document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); });
    await click(btn("Filter"));
    await click(q('[aria-label="Daftar Jadwal Bayar"]')!.querySelectorAll<HTMLInputElement>("input")[1]); // lepas (Tanpa Jadwal)
    expect(invs()).toEqual(["INV1"]);
    change(q<HTMLSelectElement>('select[aria-label="Filter Tanda"]')!, "Normal");
    await click(q("button[aria-label='Urutkan menurut Open Amt']")!);
    expect(chips()).toHaveLength(3); // Jadwal Bayar, Tanda, Urut
    expect(btn("Filter").textContent).toBe("Filter2"); // urutan bukan filter
    await click(btn("Hapus semua"));
    expect(invs()).toEqual(["INV1", "INV2", "INV3"]);
    expect(btn("Invoice Date", tool())).toBeTruthy();
    expect(q("[aria-label='Filter aktif']")).toBeNull();
  });

  it("Siap Kwitansi = Receiving Done + Kwitansi Pending: sinkron dengan kedua menu", async () => {
    open("kk");
    await click(btn("Siap Kwitansi"));
    expect(invs()).toEqual(["INV1"]);
    expect(chips()).toEqual([]);
    expect(btn("Receiving: Done", tool())).toBeTruthy();
    expect(btn("Kwitansi: Pending", tool())).toBeTruthy();
    await pickMain("Kwitansi", "Semua");
    expect(btn("Siap Kwitansi").getAttribute("aria-pressed")).toBe("false");
    expect(btn("Receiving: Done", tool())).toBeTruthy();
  });

  it("filter Target tidak ada selama data target belum siap", async () => {
    h.tlReady = false;
    open("kk");
    await click(btn("Filter"));
    expect(q('select[aria-label="Filter Target"]')).toBeNull();
  });

  it("menu Tampilan: kolom disembunyikan/ditampilkan, Teks penuh, menu tetap terbuka", async () => {
    open("kk");
    const head = () => host.querySelector("thead")!.textContent!;
    expect(head()).not.toContain("Jadwal Bayar"); // tersembunyi bawaan
    await click(btn("Tampilan"));
    const item = (t: string) => [...host.querySelectorAll<HTMLElement>("[role^=menuitem]")].find((x) => x.textContent!.startsWith(t))!;
    expect(item("Jadwal Bayar").getAttribute("aria-checked")).toBe("false");
    await click(item("Jadwal Bayar"));
    expect(head()).toContain("Jadwal Bayar");
    await click(item("Selisih"));
    expect(head()).not.toContain("Selisih");
    await click(item("Tampilkan semua"));
    expect(head()).toContain("Selisih");
    expect(head()).toContain("Kuitansi No");
    await click(item("Teks penuh"));
    expect(item("Teks penuh").getAttribute("aria-checked")).toBe("true");
  });
});

describe("Kertas Kerja: bilah pilihan", () => {
  it("muncul saat mencentang; jumlah di luar filter terlihat; Cari tetap bisa dipakai; × membatalkan", async () => {
    open("kk");
    expect(bar()).toBeNull();
    tick("INV1"); tick("INV2");
    expect(bar().textContent).toContain("2 dipilih");
    change(q<HTMLInputElement>('input[aria-label="Cari di Kertas Kerja"]')!, "INV1");
    await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
    expect(invs()).toEqual(["INV1"]);
    expect(bar().textContent).toContain("1 di luar filter");
    await click(q('button[aria-label="Batal pilih"]')!);
    expect(bar()).toBeNull();
  });

  it.each([["Tandai Tolakan", "tolakan"], ["Tandai LTKP", "ltkp"], ["Tandai Litigasi", "litigasi"], ["Jadikan Normal", null]])("%s", async (label, flag) => {
    open("kk");
    tick("INV1"); tick("INV3");
    await click(btn("Tandai", bar()));
    await click(btn(label, q("[role=menu]")!));
    expect(h.setFlags).toHaveBeenCalledWith(expect.arrayContaining([1, 3]), flag);
    expect(h.setFlags.mock.calls[0][0]).toHaveLength(2);
    expect(bar()).toBeNull();
  });

  it("Keterangan: simpan untuk baris tercentang; kosong = hapus", async () => {
    open("kk");
    tick("INV2");
    await click(btn("Keterangan", bar()));
    change(q<HTMLInputElement>('input[aria-label="Keterangan"]')!, "new inbox");
    await click(btn("Simpan untuk 1"));
    expect(h.setRemarks).toHaveBeenCalledWith([{ no_sj: "SJ2", invoice_no: "INV2" }], "new inbox", "mitra10");
    tick("INV3");
    await click(btn("Keterangan", bar()));
    change(q<HTMLInputElement>('input[aria-label="Keterangan"]')!, "");
    await click(btn("Simpan untuk 1"));
    expect(h.setRemarks).toHaveBeenLastCalledWith([{ no_sj: "SJ3", invoice_no: "INV3" }], "", "mitra10");
  });

  it("Warna baris dari bilah memakai baris tercentang", async () => {
    open("kk");
    tick("INV2");
    await click(btn("Warna baris", bar()));
    await click(q("[role=menu] [role^=menuitem]")!);
    expect(h.setMarks.mock.calls[0][0]).toEqual([2]);
  });

  it("Kirim ke BOT: baris utama = semua baris tampil; bilah = baris tercentang", async () => {
    open("kk");
    await click(btn("Kirim ke BOT"));
    await click(btn("Import to BOT", q("[role=menu]")!));
    expect(h.importPo.mock.calls[0][0]).toHaveLength(3);
    tick("INV2");
    await click(btn("Kirim ke BOT", bar()));
    await click(btn("Import to AR BOT (1)", q("[role=menu]")!));
    expect(h.sendToLocalArBot.mock.calls[0][0]).toEqual([{ invoice: "INV2" }]);
  });

  it("hanya satu panel terbuka; Escape menutup dan fokus kembali ke tombolnya", async () => {
    open("kk");
    const press = async (el: HTMLElement) => { act(() => { el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); }); await click(el); };
    await press(btn("Filter"));
    await press(btn("Tampilan"));
    expect(host.querySelectorAll("[role=dialog]").length).toBe(1);
    act(() => { document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(host.querySelectorAll("[role=dialog]").length).toBe(0);
  });
});

it("Receiving: rentang GR Date di panel + chip; Tambah baris tetap; Hapus lewat bilah dengan konfirmasi", async () => {
  open("gr");
  const n = () => host.querySelectorAll("tbody tr[data-index]").length;
  expect(btn("Tambah baris")).toBeTruthy();
  await click(btn("Filter"));
  change(q<HTMLInputElement>('input[aria-label="GR Date dari"]')!, "2026-12-01");
  expect(n()).toBe(1);
  expect(chips()[0]).toMatch(/^GR Date: sejak/);
  act(() => { host.querySelector<HTMLInputElement>("tbody tr[data-index] input[type=checkbox]")!.click(); });
  const ask = vi.fn(() => false);
  vi.stubGlobal("confirm", ask);
  await click(btn("Hapus 1", bar()));
  expect(ask).toHaveBeenCalledWith("Hapus 1 baris?");
  expect(bar()).toBeTruthy(); // dibatalkan → pilihan tetap
  vi.unstubAllGlobals();
});
