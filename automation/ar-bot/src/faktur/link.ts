// Fase 97/98 — "Import to AR BOT" AR Workspace → AR Bot lokal (langsung dari browser ke 127.0.0.1).
// Data PO (Invoice No, No PO, No SJ, Open Amt) diterapkan otomatis seperti Excel PO: dicocokkan ke daftar faktur (pilih cepat),
// mengganti sheet Invoice (mode Isi No Invoice), dan disimpan sebagai "data PO terakhir" → ikut diterapkan saat PDF baru dipecah.
import { P, readJson, writeAtomic } from "~/core/paths";
import path from "node:path";
import { applyPoList, type FakturItem, type PoRow } from "@/lib/modules/m10/faktur";
import { listFakturAccounts, loadManifest, saveManifest } from "./store";
import { saveInvoices, type InvoiceRow } from "./invoices";

/**
 * Origin AR Workspace yang boleh memakai jalur link (persis; pola preview *.vercel.app sengaja TIDAK diizinkan).
 * Domain produksi = tangki.space (Vercel proyek arfinance): portal + ar. / ap. (www. hanya redirect). arfinance-eight.vercel.app
 * sudah bukan milik proyek → dikeluarkan (Fase 99) agar tidak bisa dipakai pihak lain.
 */
export const LINK_ORIGINS = ["https://tangki.space", "https://ar.tangki.space", "https://ap.tangki.space", "http://localhost:3000", "http://localhost:3100"];
export function linkOrigins(env = process.env.ARBOT_LINK_ORIGINS) {
  const extra = (env ?? "").split(",").map((s) => s.trim().replace(/\/+$/, "")).filter((s) => /^https?:\/\/[^/\s]+$/.test(s));
  return [...LINK_ORIGINS, ...extra];
}
export const linkOriginOk = (origin: string | undefined, allowed = linkOrigins()) => !!origin && allowed.includes(origin);

export const MAX_LINK_ROWS = 20_000;
const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "").trim().slice(0, 200);

/** Baris kiriman → PoRow bersih (No Invoice kosong dibuang). Galat bila bukan daftar atau terlalu banyak. */
export function cleanLinkRows(raw: unknown): PoRow[] {
  if (!Array.isArray(raw)) throw new Error("Data tidak valid: 'rows' harus berupa daftar.");
  if (raw.length > MAX_LINK_ROWS) throw new Error(`Terlalu banyak baris (${raw.length}); maksimal ${MAX_LINK_ROWS}.`);
  const out: PoRow[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const invoice = str(o.invoice);
    if (!invoice) continue;
    const amt = Number(o.open_amt);
    out.push({ invoice, no_po: str(o.no_po), no_sj: str(o.no_sj), open_amt: Number.isFinite(amt) ? amt : 0 });
  }
  return out;
}

/** Sheet Invoice dari data PO — semantik sama dengan importPo AR Workspace (No Invoice ganda: baris terakhir, semua Ready). */
export function invoicesFromPo(rows: PoRow[]): InvoiceRow[] {
  const by = new Map<string, InvoiceRow>();
  for (const r of rows) by.set(r.invoice.toUpperCase(), { invoice: r.invoice, no_po: r.no_po, no_sj: r.no_sj, open_amt: r.open_amt, checked: true, status: "Ready" });
  return [...by.values()];
}

// ── Data PO terakhir (Import to BOT / Excel PO / Tempel PO) ────────────────────────────────────────
export type PoSource = { at: string; source: string; rows: PoRow[] };
const PO_FILE = () => path.join(P.work, "faktur-po.json");
export const loadPoSource = () => readJson<PoSource>(PO_FILE());
export const savePoSource = (s: PoSource) => writeAtomic(PO_FILE(), JSON.stringify(s));

/** Terapkan data PO terakhir ke daftar faktur baru (PDF baru dipecah). */
export function withSavedPo(items: FakturItem[]) {
  const po = loadPoSource();
  return po?.rows.length ? applyPoList(items, po.rows, { select: true }).items : items;
}

export const LINK_SOURCE = "AR Workspace (Import to AR BOT)";

/** Terapkan kiriman Import to BOT: simpan data PO, cocokkan ke daftar faktur, ganti sheet Invoice. */
export function applyLinkedPo(raw: unknown) {
  const rows = cleanLinkRows(raw);
  if (!rows.length) throw new Error("Tidak ada baris berisi No Invoice.");
  const at = new Date().toISOString();
  savePoSource({ at, source: LINK_SOURCE, rows });
  // Fase 106: daftar faktur per akun → data PO diterapkan ke setiap akun yang punya data (cocok per No Invoice).
  let matched = 0, fakturItems = 0;
  for (const acc of listFakturAccounts()) {
    const man = loadManifest(acc);
    if (!man.items.length) continue;
    const r = applyPoList(man.items, rows, { select: true });
    matched += r.matched; fakturItems += man.items.length;
    saveManifest(acc, { ...man, items: r.items });
  }
  const invoices = invoicesFromPo(rows);
  saveInvoices({ source: LINK_SOURCE, createdAt: at, items: invoices });
  return { rows: rows.length, matched, fakturItems, invoices: invoices.length, at };
}
