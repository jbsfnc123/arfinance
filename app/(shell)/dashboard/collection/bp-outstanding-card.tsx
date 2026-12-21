"use client";

// Dashboard Collection › Business Partner Outstanding (Fase 89; tab Summary & Detail Fase 108).
import { useMemo } from "react";
import { LocalTable, type LCol } from "@/lib/local/table";
import { monthLabel, rupiah } from "@/lib/format";
import { bpDetail, bpFilterOptions, bpOutstanding, focusLabel, focusOk, type BpFocus, type BpOutMode, type BpOutRow, type SpvSummary, type TargetInvoice } from "@/lib/modules/collection/spv-summary";
import { cardTitle, inputCls, segGroup, segItem } from "@/components/ui";
import { Icon } from "@/components/icons";
import { todayJakarta } from "@/lib/parsers/date";
import { BP_CARD_ID, useBpFocus } from "./use-bp-focus";

const BP_MODES: { k: BpOutMode; l: string }[] = [{ k: "all", l: "All" }, { k: "overdue", l: "Overdue" }, { k: "not", l: "Not Overdue" }];
const BP_SORT: Record<BpOutMode, keyof BpOutRow & string> = { all: "outstanding", overdue: "overdue", not: "notOverdue" };
const BP_TABS = [{ k: "summary", l: "Summary" }, { k: "detail", l: "Detail" }] as const;

// Fase 108: tab Detail — satu baris per invoice target. Kolom tampil bawaan 6; lainnya di "Kolom tersembunyi".
const DETAIL_COLS: LCol<TargetInvoice>[] = [
  { k: "group", l: "Group", w: 160 },
  { k: "bp", l: "Business Partner", w: 240 },
  { k: "coll", l: "Collection" },
  { k: "invoice_no", l: "Invoice No" },
  { k: "sisa", l: "Amnt (Rp)", n: true, sum: true },
  { k: "status", l: "Status", badge: { Overdue: "bg-danger/15 text-danger", "Not Overdue": "bg-success/15 text-success", Lunas: "bg-surface-2 text-fg-2" } },
  { k: "mkt", l: "Marketing" },
  { k: "branch", l: "Branch" },
  { k: "no_sj", l: "No SJ" },
  { k: "due", l: "Jatuh Tempo", d: true },
  { k: "days", l: "Hari Lewat JT", n: true },
  { k: "aging", l: "Aging" },
  { k: "target", l: "Target (Rp)", n: true, sum: true },
  { k: "terkumpul", l: "Terkumpul (Rp)", n: true, sum: true },
  { k: "promise", l: "Jadwal Bayar", d: true },
];
const DETAIL_HIDDEN = ["mkt", "branch", "no_sj", "due", "days", "aging", "target", "terkumpul", "promise"];
// Fase 119: urutan & kolom bawaan tab Detail per jenis saringan klik (pengaturan kolom pengguna disimpan terpisah per jenis).
const FOCUS_VIEW: Record<BpFocus["k"], { sort: { k: string; dir: 1 | -1 }; show: string[] }> = {
  case: { sort: { k: "sisa", dir: -1 }, show: [] },
  jadwal: { sort: { k: "promise", dir: 1 }, show: ["promise"] },
  aging: { sort: { k: "sisa", dir: -1 }, show: ["due", "days"] },
  open: { sort: { k: "days", dir: -1 }, show: ["due", "days"] },
};
const JADWAL = [{ v: "", l: "Semua" }, { v: "next", l: "Akan datang" }, { v: "late", l: "Lewat jadwal" }] as const;
const sortId = (a: string, b: string) => a.localeCompare(b, "id");

// Fase 89 + 108: Business Partner yang masih outstanding (invoice target bulan terpilih). Tab Summary (per BP) & Detail
// (per invoice, termasuk lunas). Filter All/Overdue/Not Overdue, Marketing & Collection berlaku di kedua tab; klik BP di
// Summary membuka Detail tersaring ke BP itu. Fase 109: filter dinamis Business Partner & Group (kedua tab; opsi mengikuti
// filter lain & tab aktif). Fase 119: saringan dari klik KPI / Aging / 10 BP (useBpFocus) berlaku di kedua tab.
export function BpOutstandingCard({ d, cutoff = todayJakarta(), className }: { d: SpvSummary; /** Tanggal cut off periode (batas "Lewat jadwal"). */ cutoff?: string; className?: string }) {
  const { focus, tab, setTab, mode, setMode, mkt, setMkt, coll, setColl, bp, setBp, group, setGroup, clear, setJadwal } = useBpFocus();
  const f = useMemo(() => ({ mode, mkt, coll, bp, group, focus, cutoff }), [mode, mkt, coll, bp, group, focus, cutoff]);
  const all = d.targetInvoices;
  const open = useMemo(() => (focus ? (all ?? []).filter((r) => focusOk(r, focus, cutoff)) : d.openInvoices ?? []), [focus, all, cutoff, d.openInvoices]);
  const out = useMemo(() => bpOutstanding(open, f), [open, f]);
  const detail = useMemo(() => bpDetail(all ?? [], f), [all, f]);
  const jadwalCount = useMemo(() => (focus?.k !== "jadwal" ? null
    : JADWAL.map((j) => bpDetail(all ?? [], { ...f, focus: { k: "jadwal", v: j.v } }).length)), [all, f, focus]);
  // Opsi dinamis: dari invoice yang lolos filter lain; Summary tanpa Lunas. Nilai terpilih tetap tercantum.
  const openOnly = tab === "summary";
  const keep = (list: string[], v: string) => (v && !list.includes(v) ? [v, ...list] : list);
  const bpList = useMemo(() => keep(bpFilterOptions(all ?? [], f, "bp", openOnly), bp), [all, f, openOnly, bp]);
  const groupList = useMemo(() => keep(bpFilterOptions(all ?? [], f, "group", openOnly), group), [all, f, openOnly, group]);
  // Opsi filter dari semua invoice target (invoice lunas ikut terwakili); data lama tanpa targetInvoices → daftar Summary.
  const mktList = useMemo(() => (all ? [...new Set(all.map((r) => r.mkt))].sort(sortId) : out.marketingList), [all, out.marketingList]);
  const collList = useMemo(() => (all ? [...new Set(all.map((r) => r.coll))].sort(sortId) : out.collectionList), [all, out.collectionList]);
  const summaryCols = useMemo<LCol<BpOutRow>[]>(() => [
    { k: "bp", l: "Business Partner", w: 240, render: (r) => (
      <button type="button" className="max-w-full truncate text-left text-accent hover:underline" title={`Lihat invoice ${r.bp} di tab Detail`}
        onClick={() => { setBp(r.bp); setTab("detail"); }}>{r.bp}</button>
    ) },
    { k: "marketing", l: "Marketing" },
    { k: "collection", l: "Collection" },
    { k: "count", l: "Jml Inv", n: true, sum: true },
    { k: "outstanding", l: "Outstanding (Rp)", n: true, sum: true },
    { k: "overdue", l: "Overdue (Rp)", n: true, sum: true },
    { k: "notOverdue", l: "Not Overdue (Rp)", n: true, sum: true },
  ], [setBp, setTab]);
  const tot = out.rows.reduce((t, r) => t + r.outstanding, 0);
  const amnt = detail.reduce((t, r) => t + r.sisa, 0);
  const view = focus && FOCUS_VIEW[focus.k];
  // Tiap klik = state tabel baru (kata cari/urutan lama tidak ikut menyaring); tanpa saringan klik = kunci lama.
  const keyOf = (base: string) => (focus ? `${base}-${focus.k}-${focus.n}` : `${base}-${mode}`);
  const toolbar = (
    <span className="contents">
      {focus && (
        <button type="button" onClick={clear} title="Lepas saringan ini" aria-label={`Lepas saringan ${focusLabel(focus)}`}
          className="inline-flex min-h-6 items-center gap-1 rounded-full bg-selection py-0.5 pl-2.5 pr-1.5 text-xs font-medium text-accent hover:brightness-95 pointer-coarse:min-h-11 pointer-coarse:px-3">
          {focusLabel(focus)}<Icon name="close" size={13} />
        </button>
      )}
      {focus?.k === "jadwal" && (
        <span className={segGroup} role="group" aria-label="Jadwal Bayar">
          {JADWAL.map((j, i) => (
            <button key={j.v} type="button" aria-pressed={focus.v === j.v} onClick={() => setJadwal(j.v)} className={segItem(focus.v === j.v)}>
              {j.l} <span className="tabular-nums text-fg-2">{jadwalCount![i].toLocaleString("id-ID")}</span>
            </button>
          ))}
        </span>
      )}
      <span className="flex gap-0.5 rounded-[10px] bg-fill-3 p-[3px]" role="group" aria-label="Status jatuh tempo">
        {BP_MODES.map((m) => (
          <button key={m.k} type="button" onClick={() => setMode(m.k)} aria-pressed={mode === m.k}
            className={`rounded-[8px] px-3 py-1 text-xs transition-colors ${mode === m.k ? "bg-surface font-medium text-fg shadow-sm" : "text-fg-2 hover:text-fg"}`}>
            {m.l}
          </button>
        ))}
      </span>
      <select value={mkt} onChange={(e) => setMkt(e.target.value)} className={`${inputCls} !w-auto !py-1 text-xs`} aria-label="Filter Marketing">
        <option value="">Marketing: semua</option>
        {mktList.map((m) => <option key={m}>{m}</option>)}
      </select>
      <select value={coll} onChange={(e) => setColl(e.target.value)} className={`${inputCls} !w-auto !py-1 text-xs`} aria-label="Filter Collection">
        <option value="">Collection: semua</option>
        {collList.map((c) => <option key={c}>{c}</option>)}
      </select>
      <select value={group} onChange={(e) => setGroup(e.target.value)} className={`${inputCls} !w-auto max-w-56 !py-1 text-xs`} aria-label="Filter Group">
        <option value="">Group: semua</option>
        {groupList.map((g) => <option key={g}>{g}</option>)}
      </select>
      <select value={bp} onChange={(e) => setBp(e.target.value)} className={`${inputCls} !w-auto max-w-64 !py-1 text-xs`} aria-label="Filter Business Partner">
        <option value="">Business Partner: semua</option>
        {bpList.map((b) => <option key={b}>{b}</option>)}
      </select>
    </span>
  );
  return (
    <section id={BP_CARD_ID} className={`scroll-mt-3 ${className ?? ""}`} aria-labelledby="bp-out-title">
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 id="bp-out-title" className={cardTitle}>Business Partner Outstanding</h2>
        <span className="flex gap-0.5 rounded-[10px] bg-fill-3 p-[3px]" role="tablist" aria-label="Tampilan Business Partner Outstanding">
          {BP_TABS.map((t) => (
            <button key={t.k} type="button" role="tab" aria-selected={tab === t.k} onClick={() => setTab(t.k)}
              className={`rounded-[8px] px-3 py-1 text-xs transition-colors ${tab === t.k ? "bg-surface font-medium text-fg shadow-sm" : "text-fg-2 hover:text-fg"}`}>
              {t.l}
            </button>
          ))}
        </span>
        <span className="text-xs text-fg-2">
          {tab === "summary"
            ? `${out.rows.length.toLocaleString("id-ID")} BP · outstanding ${rupiah(tot)} · invoice target ${monthLabel(d.month)} yang belum lunas${focus ? ` · ${focusLabel(focus)}` : ""}`
            : `${detail.length.toLocaleString("id-ID")} invoice · Amnt ${rupiah(amnt)} · ${focus ? `target ${monthLabel(d.month)} yang belum lunas` : `semua invoice target ${monthLabel(d.month)}`}`}
        </span>
      </div>
      {tab === "summary" ? (
        <LocalTable title="Business Partner Outstanding - Summary" stateKey={keyOf("dash-coll-bp")} rows={out.rows} cols={summaryCols} rowKey={(r) => r.bp}
          defaultSort={{ k: BP_SORT[mode], dir: -1 }} search={["bp", "marketing", "collection"]} fill={false} maxHeight="max-h-[60vh]"
          emptyText={focus?.k === "case" ? "Belum ada invoice dengan catatan Case." : "Tidak ada Business Partner outstanding."} toolbar={toolbar} />
      ) : (
        <LocalTable title="Business Partner Outstanding - Detail" stateKey={keyOf("dash-coll-bp-detail")} hideKey={focus ? `dash-coll-bp-detail-${focus.k}` : "dash-coll-bp-detail"}
          defaultHidden={view ? DETAIL_HIDDEN.filter((k) => !view.show.includes(k)) : DETAIL_HIDDEN} rows={detail} cols={DETAIL_COLS} rowKey={(r) => r.invoice_no}
          defaultSort={view?.sort ?? { k: "sisa", dir: -1 }} search={["invoice_no", "bp", "group", "coll", "mkt", "no_sj"]} fill={false} maxHeight="max-h-[60vh]"
          emptyText={focus?.k === "case" ? "Belum ada invoice dengan catatan Case." : all ? "Tidak ada invoice target sesuai filter." : "Detail belum tersedia untuk data ini — muat ulang halaman."} toolbar={toolbar} />
      )}
    </section>
  );
}
