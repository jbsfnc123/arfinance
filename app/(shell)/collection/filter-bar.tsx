"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CATEGORY_OPTIONS, categoryCounts, categoryLabel, COLUMN_DEFS, dueLabel, dueRecap, EMPTY_FILTERS, optionCounts, rowsExcept, targetCounts,
  type CollectionRow, type ColumnKey, type Filters,
} from "@/lib/modules/collection/view-model";
import { PanelField, TableToolbar, type FilterChip } from "@/lib/local/table-toolbar";
import { DateRangeButton } from "@/components/date-range-button";
import { inputCls } from "@/components/ui";
import { Icon } from "@/components/icons";

type Props = { rows: CollectionRow[]; filters: Filters; setFilters: (f: Filters) => void };

/** Panel Filter: dihitung hanya saat panel dibuka. Jumlah per pilihan = baris yang lolos filter lain. */
function PanelFilters({ rows, filters, setFilters }: Props) {
  const status = useMemo(() => categoryCounts(rowsExcept(rows, filters, "category")), [rows, filters]);
  const months = useMemo(() => dueRecap(rowsExcept(rows, filters, "due")).months, [rows, filters]);
  const n = (v: number) => v.toLocaleString("id-ID");
  return (
    <>
      <PanelField label="Status Catatan">
        <select value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value as Filters["category"] })} className={inputCls} aria-label="Filter Status Catatan">
          <option value="">Semua</option>
          {CATEGORY_OPTIONS.map((c) => <option key={c} value={c}>{categoryLabel(c)} ({n(status[c].count)})</option>)}
        </select>
      </PanelField>
      <PanelField label="Bulan Jatuh Tempo">
        <select value={filters.due ?? ""} onChange={(e) => setFilters({ ...filters, due: e.target.value || null })} className={inputCls} aria-label="Filter Bulan Jatuh Tempo">
          <option value="">Semua ({months.length})</option>
          {filters.due !== null && !months.some((m) => m.key === filters.due) && <option value={filters.due}>{dueLabel(filters.due)} (0)</option>}
          {months.map((m) => <option key={m.key} value={m.key}>{dueLabel(m.key)} ({n(m.count)})</option>)}
        </select>
      </PanelField>
    </>
  );
}

// Fase 117: toolbar satu baris (pola Kertas Kerja Mitra10). Filter yang sering dipakai tetap di luar; Status Catatan &
// Bulan Jatuh Tempo di panel Filter; kolom & Teks penuh di menu Tampilan.
export function FilterBar(props: Props & {
  columns: ColumnKey[];
  wrap: boolean;
  setWrap: (v: boolean) => void;
  setColumns: (c: ColumnKey[]) => void;
  shown: number;
  loading: boolean;
  /** Fase 111: label target berlaku (mis. "Target Desember 2026"); null = relasi target belum siap → filter disembunyikan. */
  target?: string | null;
}) {
  const { rows, filters, setFilters } = props;
  const [search, setSearch] = useState(filters.search);
  // Filter bisa berubah dari luar (dipulihkan dari state tersimpan / tombol reset) → kotak cari ikut.
  const [seen, setSeen] = useState(filters.search);
  if (filters.search !== seen) { setSeen(filters.search); setSearch(filters.search); }

  // Pencarian ditunda 250 ms seperti versi lama.
  useEffect(() => {
    if (search === filters.search) return;
    const t = setTimeout(() => setFilters({ ...filters, search }), 250);
    return () => clearTimeout(t);
  }, [search, filters, setFilters]);

  const pgOptions = useMemo(() => optionCounts(rows, filters, "pg"), [rows, filters]);
  const bpOptions = useMemo(() => optionCounts(rows, filters, "bp"), [rows, filters]);
  const tCounts = useMemo(() => (props.target ? targetCounts(rows, filters) : null), [rows, filters, props.target]);

  // Label hanya untuk filter yang pilihannya tidak terlihat di baris utama / strip KPI.
  const chips: FilterChip[] = [];
  if (filters.category) chips.push({ key: "category", label: `Status: ${categoryLabel(filters.category)}`, clear: () => setFilters({ ...filters, category: "" }) });
  if (filters.due !== null) chips.push({ key: "due", label: `Jatuh Tempo: ${dueLabel(filters.due)}`, clear: () => setFilters({ ...filters, due: null }) });
  const dirty = !!search || (Object.keys(EMPTY_FILTERS) as (keyof Filters)[]).some((k) => (filters[k] || null) !== (EMPTY_FILTERS[k] || null));
  const on = (v: string) => `${inputCls} max-w-none max-sm:!w-[calc(50%-4px)] sm:!w-44 2xl:!w-56 ${v ? "!border-accent text-accent" : ""}`;

  return (
    <div className="mt-2.5">
      <TableToolbar title="Daftar Tagihan"
        search={(
          <span className="relative inline-flex min-w-24 max-w-64 flex-1 max-sm:max-w-none max-sm:basis-full">
            <Icon name="search" size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-2" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari…" title="Cari invoice, BP, catatan, dan semua kolom lain" aria-label="Cari invoice, BP, catatan" className={`${inputCls} pl-8`} />
          </span>
        )}
        quick={(
          <>
            <select value={filters.pg} onChange={(e) => setFilters({ ...filters, pg: e.target.value })} className={on(filters.pg)} aria-label="Payment Group">
              <option value="">Payment Group ({pgOptions.length})</option>
              {pgOptions.map(([v, n]) => <option key={v} value={v}>{v} ({n})</option>)}
            </select>
            <select value={filters.bp} onChange={(e) => setFilters({ ...filters, bp: e.target.value })} className={on(filters.bp)} aria-label="Business Partner">
              <option value="">Business Partner ({bpOptions.length})</option>
              {bpOptions.map(([v, n]) => <option key={v} value={v}>{v} ({n})</option>)}
            </select>
            <DateRangeButton label="Invoice Date" from={filters.dateFrom} to={filters.dateTo} onChange={(dateFrom, dateTo) => setFilters({ ...filters, dateFrom, dateTo })} />
          </>
        )}
        main={tCounts ? [{
          k: "target", l: "Target", value: filters.target === "target" ? "Target" : filters.target === "non" ? "Non Target" : "",
          opts: [{ value: "Target", count: tCounts.target }, { value: "Non Target", count: tCounts.non }],
        }] : []}
        selects={[]} onSelect={(_, v) => setFilters({ ...filters, target: v === "Target" ? "target" : v === "Non Target" ? "non" : "" })}
        panel={<PanelFilters rows={rows} filters={filters} setFilters={setFilters} />}
        chips={chips} dirty={dirty} onClearAll={() => { setSearch(""); setFilters(EMPTY_FILTERS); }}
        count={props.loading ? "Memuat…" : props.shown === rows.length ? `${rows.length.toLocaleString("id-ID")} invoice` : `${props.shown.toLocaleString("id-ID")} / ${rows.length.toLocaleString("id-ID")}`}
        wrap={props.wrap} onWrap={() => props.setWrap(!props.wrap)}
        columns={COLUMN_DEFS.map((c) => ({ k: c.key, label: c.label, visible: props.columns.includes(c.key) }))}
        // Urutan kolom selalu mengikuti COLUMN_DEFS.
        onColumns={(hidden) => props.setColumns(COLUMN_DEFS.map((c) => c.key).filter((k) => !hidden.includes(k)))}
      />
    </div>
  );
}
