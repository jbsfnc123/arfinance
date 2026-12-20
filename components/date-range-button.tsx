"use client";

import { PopoverButton } from "@/components/menu-button";
import { PanelField } from "@/lib/local/table-toolbar";
import { btnGhost, inputCls } from "@/components/ui";
import { fmtDate } from "@/lib/format";

type Range = { label: string; from: string; to: string };

/** Isian rentang tanggal (Dari … s/d …) untuk panel Filter. Nilai ISO; kosong = tidak dibatasi. */
export function DateRange({ label, from, to, setFrom, setTo }: Range & { setFrom: (v: string) => void; setTo: (v: string) => void }) {
  return (
    <PanelField label={label} wide>
      <span className="flex items-center gap-2 text-sm">
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputCls} min-w-0 flex-1`} aria-label={`${label} dari`} />
        <span className="text-fg-2">s/d</span>
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${inputCls} min-w-0 flex-1`} aria-label={`${label} sampai`} />
      </span>
    </PanelField>
  );
}

/** Rentang tanggal ringkas untuk tombol: "01/12/26 – 20/12/26". */
export function shortRange(from: string, to: string) {
  const s = (iso: string) => fmtDate(iso).replace(/\/20(\d\d)$/, "/$1");
  return from && to ? `${s(from)} – ${s(to)}` : from ? `≥ ${s(from)}` : to ? `≤ ${s(to)}` : "";
}

/** Satu tombol toolbar yang membuka isian rentang tanggal dan menampilkan rentang yang aktif. */
export function DateRangeButton({ label, from, to, onChange }: Range & { onChange: (from: string, to: string) => void }) {
  return (
    <PopoverButton label={shortRange(from, to) || label} icon="event" active={!!(from || to)} title={`Filter ${label}`} panelLabel={`Filter ${label}`} width={330} panelCls="p-3.5">
      {(close) => (
        <>
          <DateRange label={label} from={from} to={to} setFrom={(v) => onChange(v, to)} setTo={(v) => onChange(from, v)} />
          <div className="mt-3 flex justify-between">
            <button type="button" className={btnGhost} disabled={!from && !to} onClick={() => onChange("", "")}>Hapus</button>
            <button type="button" className={btnGhost} onClick={close}>Selesai</button>
          </div>
        </>
      )}
    </PopoverButton>
  );
}
