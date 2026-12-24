// @vitest-environment happy-dom
// Fase 127: teks tabel Daftar Tagihan bisa diblok & di-copy (seperti Mitra10); centang hanya lewat sel kotak centang.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count, getItemKey }: { count: number; getItemKey: (i: number) => string | number }) => ({
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, key: getItemKey(index), start: index * 34, end: (index + 1) * 34 })),
    getTotalSize: () => count * 34, measure: () => {}, measureElement: () => {},
  }),
}));
vi.mock("@/lib/ui/fill-height", () => ({ useFillHeight: () => {} }));
vi.mock("@/lib/ui/view-state", () => ({ useScrollMemory: () => {} }));

import { RowsTable } from "./rows-table";
import type { CollectionRow } from "@/lib/modules/collection/view-model";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const row = (invoice_no: string, business_partner: string) => ({
  invoice_no, business_partner, payment_group: "G", marketing: "Mkt", collection_name: "Yovita Ulfa", bp_value: "", invoice_date: null,
  due_date: null, open_amt: 1000, no_po: "", no_sj: "", catatan: "", janji_bayar: null, metode_tukar: null, tanggal_tukar: null,
  keterangan: "ket", ket_tukar: "", resi: "", foto_path: null, receive_sj: "", receive_sj_date: null, days: null, aging: "-", search: "",
}) as CollectionRow;
const rows = [row("INV1", "Toko A"), row("INV2", "Toko B"), row("INV3", "Toko C")];
const onEdit = vi.fn();

function Harness() {
  const [selection, setSelection] = useState<string[]>([]);
  return <RowsTable rows={rows} columns={["invoice_no", "business_partner", "keterangan"]} loading={false}
    selection={selection} setSelection={setSelection} onEditKeterangan={onEdit} />;
}

let host: HTMLDivElement, root: Root;
beforeEach(async () => {
  onEdit.mockReset();
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<Harness />); });
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const sel = () => [...host.querySelectorAll<HTMLInputElement>("tbody input[type=checkbox]")]
  .filter((c) => c.checked).map((c) => c.getAttribute("aria-label")!.replace("Pilih ", ""));
const tr = (i: number) => host.querySelectorAll<HTMLTableRowElement>("tbody tr[data-index]")[i];
const fire = (el: EventTarget, type: string, init: MouseEventInit = {}) =>
  act(async () => { el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init })); });
const cellOf = (i: number, text: string) => [...tr(i).querySelectorAll("td")].find((td) => td.textContent === text)!;

describe("Daftar Tagihan: copy teks & centang", () => {
  it("baris tidak lagi select-none; tekan di sel data tidak mencentang", async () => {
    expect(tr(0).className).not.toContain("select-none");
    await fire(cellOf(0, "Toko A"), "mousedown");
    await fire(window, "mouseup");
    expect(sel()).toEqual([]);
  });

  it("sel centang: tekan mencentang, seret ikut mencentang, tekan lagi menghapus", async () => {
    const box = (i: number) => tr(i).querySelector("td")!;
    expect(box(0).className).toContain("select-none");
    await fire(box(0), "mousedown");
    await fire(tr(1), "mouseover"); // React onMouseEnter ← mouseover
    await fire(window, "mouseup");
    expect(sel()).toEqual(["INV1", "INV2"]);
    await fire(tr(2), "mouseover"); // setelah mouseup tidak ikut
    expect(sel()).toEqual(["INV1", "INV2"]);
    await fire(box(0), "mousedown");
    await fire(window, "mouseup");
    expect(sel()).toEqual(["INV2"]);
  });

  it("tombol kanan di sel centang tidak mengubah centang", async () => {
    await fire(tr(0).querySelector("td")!, "mousedown", { button: 2 });
    expect(sel()).toEqual([]);
  });

  it("klik dua kali sel Keterangan tetap membuka editor", async () => {
    await fire(cellOf(1, "ket"), "dblclick");
    expect(onEdit).toHaveBeenCalledWith(rows[1]);
  });
});
