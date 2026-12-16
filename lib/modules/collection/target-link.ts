// Fase 111: relasi data Target (ar_targets) ↔ Aging lewat Invoice No.
// Dipakai untuk penanda "Target" di Daftar Tagihan & Mitra10 Kertas Kerja.
import { monthLabel } from "@/lib/format";

type TargetLike = { month: string; invoice_no: string | null };

export const normInvoice = (inv: string | null | undefined) => (inv ?? "").trim().toUpperCase();

/** Bulan target yang berlaku: bulan berjalan bila sudah diupload; bila belum, bulan target terbaru ≤ bulan berjalan. */
export function targetMonthFor(targets: readonly TargetLike[], today: string): string | null {
  const cur = today.slice(0, 7);
  let best: string | null = null;
  for (const t of targets) {
    const m = t.month?.slice(0, 7);
    if (!m || m > cur) continue;
    if (m === cur) return cur;
    if (!best || m > best) best = m;
  }
  return best;
}

/** Invoice No (trim + huruf besar) yang ada di target bulan `month`. */
export function targetInvoiceSet(targets: readonly TargetLike[], month: string | null): Set<string> {
  const s = new Set<string>();
  if (!month) return s;
  for (const t of targets) if (t.month?.slice(0, 7) === month) { const k = normInvoice(t.invoice_no); if (k) s.add(k); }
  return s;
}

export const isTargetInvoice = (inv: string | null | undefined, set: ReadonlySet<string>) => {
  const k = normInvoice(inv);
  return !!k && set.has(k);
};

/** Teks tooltip/filter, mis. "Target Desember 2026" atau "Target November 2026 (target Desember 2026 belum diupload)". */
export function targetLabel(month: string | null, today: string): string {
  if (!month) return "Belum ada target";
  const cur = today.slice(0, 7);
  return month === cur ? `Target ${monthLabel(month)}` : `Target ${monthLabel(month)} (target ${monthLabel(cur)} belum diupload)`;
}
