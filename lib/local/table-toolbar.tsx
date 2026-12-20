"use client";

import { useLayoutEffect, useRef } from "react";
import { btnGhost, inputCls } from "@/components/ui";
import { Icon } from "@/components/icons";
import { MenuButton, PopoverButton, type MenuEntry } from "@/components/menu-button";

// Toolbar ringkas LocalTable (layout="compact", Fase 114): satu baris utama + panel Filter + chip filter aktif, dan bilah
// pilihan melayang di bawah layar. Hanya tampilan — cari/filter/urut/centang tetap dihitung LocalTable.

/** Filter milik halaman (mis. rentang tanggal) yang sedang aktif. `quick` = kontrolnya sudah terlihat di baris utama → tanpa label, tetap ikut "Hapus semua". */
export type FilterChip = { key: string; label: string; clear: () => void; quick?: boolean };
type Select = { k: string; l: string; value: string; opts: { value: string; count: number }[] };

/** Label + kontrol di panel Filter (dipakai juga oleh isi `panel` halaman). */
export function PanelField({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={`min-w-0 ${wide ? "sm:col-span-2" : ""}`}>
      <div className="mb-1 text-[12px] font-medium text-fg-2">{label}</div>
      {children}
    </div>
  );
}

export function TableToolbar(p: {
  title: string; search: React.ReactNode; quick?: React.ReactNode;
  /** Filter yang selalu terlihat di baris utama. */
  main: Select[];
  selects: Select[]; onSelect: (k: string, v: string) => void; panel?: React.ReactNode;
  chips: FilterChip[]; dirty: boolean; onClearAll: () => void;
  count: React.ReactNode; wrap: boolean; onWrap: () => void;
  columns: { k: string; label: string; visible: boolean }[] | null; onColumns: (hidden: string[]) => void;
  onAdd?: () => void; extra?: React.ReactNode; onExport?: () => void;
}) {
  // Baris utama yang padat (ada kontrol `quick`): tombol pelengkap diringkas di layar < 1536 px.
  const tight = !!p.quick;
  const hasPanel = p.selects.length > 0 || !!p.panel;
  const filterCount = p.chips.filter((c) => c.key !== "sort").length;
  const hidden = p.columns?.filter((c) => !c.visible).map((c) => c.k) ?? [];
  const oneLeft = !!p.columns && p.columns.length - hidden.length <= 1;
  const view: MenuEntry[] = [
    { key: "wrap", label: "Teks penuh", hint: "Teks panjang dibungkus ke beberapa baris", checked: p.wrap, keepOpen: true, onSelect: p.onWrap },
    ...(p.columns ?? []).map((c, i): MenuEntry => ({
      key: c.k, label: c.label, checked: c.visible, keepOpen: true, disabled: c.visible && oneLeft, section: i === 0 ? "Kolom yang tampil" : undefined,
      onSelect: () => p.onColumns(c.visible ? [...hidden, c.k] : hidden.filter((k) => k !== c.k)),
    })),
    ...(p.columns ? [{ key: "all", label: "Tampilkan semua kolom", icon: "visibility", section: true as const, disabled: !hidden.length, keepOpen: true, onSelect: () => p.onColumns([]) }] : []),
  ];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label={`Toolbar ${p.title}`}>
        {p.search}
        {p.quick}
        {p.main.map((s) => (
          <MenuButton key={s.k} label={s.value ? `${s.l}: ${s.value}` : s.l} panelLabel={`Filter ${s.l}`} active={!!s.value} width={190} entries={[
            { key: "", label: "Semua", checked: !s.value, onSelect: () => p.onSelect(s.k, "") },
            ...s.opts.map((o) => ({ key: o.value, label: o.value, meta: o.count.toLocaleString("id-ID"), checked: s.value === o.value, onSelect: () => p.onSelect(s.k, o.value) })),
          ]} />
        ))}
        {hasPanel && (
          <PopoverButton label="Filter" icon="tune" badge={filterCount} active={filterCount > 0} panelLabel={`Filter ${p.title}`} width={460} panelCls="px-3.5 pt-3.5">
            {(close) => (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  {p.selects.map((s) => (
                    <PanelField key={s.k} label={s.l}>
                      <select value={s.value} onChange={(e) => p.onSelect(s.k, e.target.value)} className={inputCls} aria-label={`Filter ${s.l}`}>
                        <option value="">Semua ({s.opts.length})</option>
                        {s.opts.map((o) => <option key={o.value} value={o.value}>{o.value} ({o.count.toLocaleString("id-ID")})</option>)}
                      </select>
                    </PanelField>
                  ))}
                  {p.panel}
                </div>
                <div className="sticky bottom-0 -mx-3.5 mt-3 flex justify-between gap-2 border-t border-hairline bg-surface px-3.5 py-2.5">
                  <button type="button" className={btnGhost} disabled={!p.dirty} onClick={p.onClearAll}>Hapus semua</button>
                  <button type="button" className={btnGhost} onClick={close}>Selesai</button>
                </div>
              </>
            )}
          </PopoverButton>
        )}
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <span className="whitespace-nowrap text-[13px] tabular-nums text-fg-2" aria-live="polite">{p.count}</span>
          <MenuButton short={tight ? "" : undefined} label="Tampilan" icon="view_column" entries={view} width={270} panelLabel={`Tampilan ${p.title}`}
            title={`Tampilan: Teks penuh & kolom${hidden.length ? ` (${hidden.length} tersembunyi)` : ""}`} />
          {p.onAdd && <button type="button" className={btnGhost} onClick={p.onAdd}><Icon name="add" size={16} />Tambah baris</button>}
          {p.extra}
          {p.onExport && <button type="button" className={btnGhost} aria-label="Excel" title="Unduh Excel" onClick={p.onExport}><Icon name="download" size={16} /><span className={tight ? "max-2xl:hidden" : ""}>Excel</span></button>}
        </span>
      </div>
      {p.chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter aktif">
          {p.chips.map((c) => (
            <span key={c.key} className="inline-flex max-w-full items-center gap-0.5 rounded-full bg-selection pl-2.5 text-[12px] text-accent">
              <span className="truncate">{c.label}</span>
              <button type="button" aria-label={`Hapus filter ${c.label}`} onClick={c.clear}
                className="inline-flex size-6 items-center justify-center rounded-full hover:bg-fg/10 pointer-coarse:size-11">
                <Icon name="close" size={12} />
              </button>
            </span>
          ))}
          <button type="button" className="px-1.5 py-0.5 text-[12px] text-fg-2 hover:text-fg hover:underline pointer-coarse:min-h-11" onClick={p.onClearAll}>Hapus semua</button>
        </div>
      )}
    </div>
  );
}

/**
 * Bilah pilihan di bawah layar (pola Collection › Daftar Tagihan). Kaca berada di lapisan sendiri: backdrop-filter pada
 * leluhur membuat panel `fixed` di HP terkurung di dalam bilah.
 */
export function SelectionBar({ count, hidden, onClear, onHeight, onDelete, children }: {
  count: number; hidden: number; onClear: () => void; onHeight: (h: number) => void; onDelete?: () => void; children?: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const report = useRef(onHeight);
  useLayoutEffect(() => { report.current = onHeight; });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const apply = () => report.current(el.offsetHeight);
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => { ro.disconnect(); report.current(0); };
  }, []);
  return (
    <div ref={ref} role="toolbar" aria-label="Tindakan untuk baris terpilih"
      className="fixed inset-x-0 z-30 mx-auto w-fit max-w-[calc(100%-24px)] px-3.5 py-2.5" style={{ bottom: "calc(var(--dock-reserve) - 12px)" }}>
      <div aria-hidden className="glass drop-in absolute inset-0 -z-10 rounded-2xl" />
      {/* HP: satu baris yang digeser ke samping supaya bilah tidak menutup tabel (panelnya `fixed`, tidak ikut terpotong). */}
      <div className="flex flex-wrap items-center gap-2 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:whitespace-nowrap max-sm:*:shrink-0">
        <span className="text-[13px] tabular-nums" aria-live="polite">
          <b>{count.toLocaleString("id-ID")}</b> dipilih
          {hidden > 0 && <> · <b className="font-medium text-warning">{hidden.toLocaleString("id-ID")} di luar filter</b></>}
        </span>
        <button type="button" aria-label="Batal pilih" title="Batal pilih" onClick={onClear}
          className="mr-1 inline-flex size-7 items-center justify-center rounded-full text-fg-2 hover:bg-fg/10 hover:text-fg pointer-coarse:size-11">
          <Icon name="close" size={16} />
        </button>
        {children}
        {onDelete && <button type="button" className={`${btnGhost} !text-danger`} onClick={onDelete}><Icon name="delete" size={16} />Hapus {count.toLocaleString("id-ID")}</button>}
      </div>
    </div>
  );
}
