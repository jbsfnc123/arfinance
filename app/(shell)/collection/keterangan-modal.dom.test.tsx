// @vitest-environment happy-dom
// Fase 118: jendela Keterangan Daftar Tagihan — simpan, gagal simpan (pesan + tulisan tetap), hapus, dan tutup saat belum disimpan.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { enrichRow, type CollectionRow, type RawRow } from "@/lib/modules/collection/view-model";

const h = vi.hoisted(() => ({ toast: vi.fn(), setRemarks: vi.fn(async (...args: unknown[]) => { void args; }) }));
vi.mock("@/components/toast", () => ({ useToast: () => h.toast }));
vi.mock("@/lib/modules/remarks", () => ({ setRemarks: h.setRemarks }));

import { KeteranganModal } from "./keterangan-modal";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const row = (n: number, keterangan: string | null) => enrichRow({
  invoice_no: `INV${n}`, payment_group: "PG", marketing: "M", collection_name: "Andi", business_partner: "Toko", bp_value: "", invoice_date: "2026-11-01",
  due_date: "2026-12-01", open_amt: 5000, no_po: "", no_sj: `SJ${n}`, catatan: null, janji_bayar: null, metode_tukar: null, tanggal_tukar: null, keterangan, resi: null, foto_path: null,
} as RawRow, "2026-12-20");

let host: HTMLDivElement, root: Root, data: CollectionRow[];
const onClose = vi.fn(), onSaved = vi.fn();
const patch = (inv: string[], fn: (r: CollectionRow) => CollectionRow) => { data = data.map((r) => (inv.includes(r.invoice_no) ? fn(r) : r)); };
beforeEach(() => { vi.clearAllMocks(); h.setRemarks.mockImplementation(async () => {}); host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const open = (rows: CollectionRow[]) => { data = rows; return act(async () => { root.render(<KeteranganModal rows={rows} patch={patch} onClose={onClose} onSaved={onSaved} />); }); };
const area = () => host.querySelector("textarea")!;
const type = (v: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area(), v);
  area().dispatchEvent(new Event("input", { bubbles: true }));
});
const button = (t: string) => [...host.querySelectorAll("button")].find((b) => b.textContent!.trim() === t)!;
const click = (t: string) => act(async () => { button(t).click(); });
const key = (k: string) => act(async () => { area().dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })); });

describe("KeteranganModal", () => {
  it("satu invoice: isi lama tampil, Enter menyimpan, baris baru jadi spasi", async () => {
    await open([row(1, "lama")]);
    expect(area().value).toBe("lama");
    expect(button("Simpan").disabled).toBe(true); // belum ada perubahan
    await type("teks  panjang \n kedua");
    await key("Enter");
    expect(h.setRemarks).toHaveBeenCalledWith([{ no_sj: "SJ1", invoice_no: "INV1" }], "teks  panjang kedua", "collection");
    expect(data[0].keterangan).toBe("teks  panjang kedua");
    expect(onClose).toHaveBeenCalledOnce();
    expect(h.toast).toHaveBeenCalledWith("Keterangan disimpan untuk SJ1.", "success");
  });
  it("gagal simpan: pesan tampil, tulisan tetap, isi tabel kembali, bisa dicoba lagi", async () => {
    h.setRemarks.mockRejectedValueOnce(new Error("Akses ditolak"));
    await open([row(1, "lama"), row(2, "")]);
    await type("baru");
    await click("Simpan");
    expect(host.querySelector('[role="alert"]')!.textContent).toContain("Akses ditolak");
    expect(area().value).toBe("baru");
    expect(data.map((r) => r.keterangan || "")).toEqual(["lama", ""]);
    expect(onClose).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
    await click("Simpan");
    expect(data.map((r) => r.keterangan)).toEqual(["baru", "baru"]);
    expect(onSaved).toHaveBeenCalledOnce();
  });
  it("banyak invoice: mulai kosong, peringatan yang akan diganti, kosong = hapus", async () => {
    await open([row(1, "a"), row(2, null)]);
    expect(area().value).toBe("");
    expect(host.textContent).toContain("1 invoice sudah punya keterangan dan akan diganti");
    await key("Enter"); // Enter di kotak kosong tidak menghapus massal
    expect(h.setRemarks).not.toHaveBeenCalled();
    await click("Hapus keterangan");
    expect(h.setRemarks.mock.calls[0][1]).toBe("");
    expect(h.toast).toHaveBeenCalledWith("Keterangan dihapus untuk 2 invoice.", "success");
  });
  it("Esc: langsung tutup bila tidak berubah, tanya dulu bila ada tulisan baru", async () => {
    await open([row(1, "lama")]);
    await key("Escape");
    expect(onClose).toHaveBeenCalledOnce();
    await type("ubah");
    await key("Escape");
    expect(onClose).toHaveBeenCalledOnce();
    expect(host.textContent).toContain("Tulisan belum disimpan");
    await click("Lanjut menulis");
    expect(area().value).toBe("ubah");
    await key("Escape");
    await click("Buang");
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(h.setRemarks).not.toHaveBeenCalled();
  });
});
