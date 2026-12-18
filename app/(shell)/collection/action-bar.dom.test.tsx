// @vitest-environment happy-dom
// Fase 112: Daftar Tagihan Aging Organization lain = hanya lihat — ActionBar readOnly menyembunyikan tombol tulis, WA/Excel tetap.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { enrichRow, type RawRow } from "@/lib/modules/collection/view-model";

const h = vi.hoisted(() => {
  const range = async () => ({ data: [], error: null });
  const chain = { select: () => chain, order: () => chain, range };
  return { toast: () => {}, client: { from: () => chain, rpc: async () => ({ data: null, error: null }) } };
});
vi.mock("@/lib/supabase/client", () => ({ createClient: () => h.client }));
vi.mock("@/components/toast", () => ({ useToast: () => h.toast }));

import { ActionBar } from "./action-bar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;
beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const raw: RawRow = {
  invoice_no: "INV1", payment_group: "PG1", marketing: "M", collection_name: "Andi", business_partner: "Toko", bp_value: "", invoice_date: "2026-11-01",
  due_date: "2026-12-01", open_amt: 1000, no_po: "", no_sj: "", catatan: null, janji_bayar: null, metode_tukar: null, tanggal_tukar: null, keterangan: null, resi: null, foto_path: null,
};
const ROWS = [enrichRow(raw, "2026-12-18")];

async function render(readOnly: boolean) {
  await act(async () => {
    root.render(<ActionBar collection="Andi" selected={ROWS} columns={[]} clear={() => {}} patch={() => {}} serverTemplate={null} readOnly={readOnly} />);
  });
  return [...host.querySelectorAll("button")].map((b) => b.textContent ?? "");
}

describe("ActionBar Daftar Tagihan — Fase 112 readOnly", () => {
  const WRITE = ["Foto", "Resi", "Catatan", "Keterangan", "Tukar Faktur"];
  it("Organization lain: tombol tulis disembunyikan, WA & Excel tetap", async () => {
    const labels = await render(true);
    for (const w of WRITE) expect(labels.some((l) => l.includes(w))).toBe(false);
    expect(labels.some((l) => /WA/.test(l))).toBe(true);
    expect(labels.some((l) => /Excel|Export/i.test(l))).toBe(true);
  });
  it("PT. Penguin Trading: tombol tulis tetap ada", async () => {
    const labels = await render(false);
    for (const w of WRITE) expect(labels.some((l) => l.includes(w))).toBe(true);
  });
});
