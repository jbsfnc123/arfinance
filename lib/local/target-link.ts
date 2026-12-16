"use client";

import { useCallback, useMemo } from "react";
import { useDataset } from "@/lib/local/store";
import { todayJakarta } from "@/lib/parsers/date";
import { isTargetInvoice, targetInvoiceSet, targetLabel, targetMonthFor } from "@/lib/modules/collection/target-link";

/**
 * Fase 111: relasi Target ↔ Aging untuk tabel berbasis Aging (Daftar Tagihan, Mitra10 Kertas Kerja).
 * ready = false selama memuat atau bila dataset target tidak bisa dibaca → penanda & filter disembunyikan.
 */
export function useTargetLink() {
  const ds = useDataset("targets");
  const today = todayJakarta();
  const targets = ds.data?.targets;
  const month = useMemo(() => (targets ? targetMonthFor(targets, today) : null), [targets, today]);
  const set = useMemo(() => (targets ? targetInvoiceSet(targets, month) : new Set<string>()), [targets, month]);
  const has = useCallback((inv: string | null | undefined) => isTargetInvoice(inv, set), [set]);
  return { ready: !!targets && !ds.error && !!month, month, label: targetLabel(month, today), count: set.size, has };
}
