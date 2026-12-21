"use client";

import { useViewState } from "@/lib/ui/view-state";
import type { BpFocus, BpOutMode } from "@/lib/modules/collection/spv-summary";

/** Id kartu Business Partner Outstanding (tujuan gulir). */
export const BP_CARD_ID = "bp-outstanding";
export type BpTab = "summary" | "detail";
/** `n` = penanda klik: tiap klik memakai state tabel baru (kata cari, urutan, posisi gulir) → jumlah baris sama dengan angka yang diklik. */
type StoredFocus = BpFocus & { n: number };

/**
 * Fase 119: KPI Case / Jadwal Bayar, Aging Sisa Tagihan & 10 BP → tabel Business Partner Outstanding tersaring.
 * State dibagi lewat view-state, jadi kartu mana pun bisa memakainya dan tetap diingat selama tab terbuka.
 */
export function useBpFocus() {
  const [focus, setFocus] = useViewState<StoredFocus | null>("dash-coll:bp-focus", null);
  const [tab, setTab] = useViewState<BpTab>("dash-coll:bp-tab", "summary");
  const [mode, setMode] = useViewState<BpOutMode>("dash-coll:bp-mode", "all");
  const [mkt, setMkt] = useViewState("dash-coll:bp-mkt", "");
  const [coll, setColl] = useViewState("dash-coll:bp-coll", "");
  const [bp, setBp] = useViewState("dash-coll:bp-bp", "");
  const [group, setGroup] = useViewState("dash-coll:bp-group", "");

  /** Lepas saringan klik; BP dari kartu 10 BP ikut dikosongkan. */
  function clear() {
    if (focus?.k === "open") setBp("");
    setFocus(null);
  }
  /** Saringan ini sedang aktif? (Jadwal Bayar: pilihan akan datang / lewat tetap dihitung aktif.) */
  const isActive = (f: BpFocus, forBp = "") => focus?.k === f.k && (f.k !== "aging" || focus.v === f.v) && (f.k !== "open" || bp === forBp);
  /** Klik sumber: aktifkan (saringan lain dikosongkan, tab Detail, gulir ke tabel) atau lepas bila sudah aktif. */
  function toggle(f: BpFocus, forBp = "") {
    if (isActive(f, forBp)) { clear(); return; }
    setMode("all"); setMkt(""); setColl(""); setGroup(""); setBp(forBp);
    setFocus({ ...f, n: Date.now() });
    setTab("detail");
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() => document.getElementById(BP_CARD_ID)?.scrollIntoView?.({ behavior: calm ? "auto" : "smooth", block: "start" }));
  }
  /** Ganti pilihan Jadwal Bayar tanpa menghapus saringan lain. */
  const setJadwal = (v: "" | "next" | "late") => setFocus((p) => (p?.k === "jadwal" ? { ...p, v } : p));

  return { focus, tab, setTab, mode, setMode, mkt, setMkt, coll, setColl, bp, setBp, group, setGroup, clear, isActive, toggle, setJadwal };
}
