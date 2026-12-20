"use client";

import { useEffect, useRef, useState } from "react";
import { Popover } from "@/components/popover";
import { Icon } from "@/components/icons";
import { btnGhost } from "@/components/ui";

// Tombol toolbar yang membuka panel (PopoverButton) atau menu (MenuButton). Escape, klik di luar & fokus kembali ke
// tombol ditangani Popover. `up` = terbuka ke atas (bilah pilihan di bawah layar). Di HP panel selebar layar.

const SHEET = "max-sm:fixed max-sm:left-2 max-sm:right-2 max-sm:top-auto max-sm:w-auto max-sm:bottom-[calc(var(--dock-reserve)+8px)] max-sm:max-h-[70dvh]";

export type PopoverButtonProps = {
  label: string; icon?: string; iconCls?: string; badge?: number; active?: boolean; disabled?: boolean; title?: string;
  /** Teks pengganti di layar < 1536 px ("" = ikon saja); nama lengkap tetap terbaca pembaca layar. */
  short?: string;
  up?: boolean; width?: number; haspopup?: "dialog" | "menu"; panelLabel?: string; panelCls?: string;
  children: (close: () => void) => React.ReactNode;
};

export function PopoverButton({ label, icon, iconCls = "", badge = 0, active, disabled, title, short, up, width = 260, haspopup = "dialog", panelLabel, panelCls = "p-2", children }: PopoverButtonProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ right: false, max: 560 });
  const btn = useRef<HTMLButtonElement>(null);
  function toggle() {
    // Tombol dekat tepi kanan layar → panel rata kanan; tinggi = sisa layar di arah panel terbuka (isi bergulir di dalamnya).
    const r = btn.current?.getBoundingClientRect();
    if (r) setPos({ right: r.left + width > window.innerWidth - 12, max: Math.max(200, Math.min(560, (up ? r.top : window.innerHeight - r.bottom) - 18)) });
    setOpen((o) => !o);
  }
  return (
    <span className="relative inline-flex">
      <button ref={btn} type="button" data-popover-anchor className={`${btnGhost} ${active ? "border-accent text-accent" : ""}`}
        aria-haspopup={haspopup} aria-expanded={open} aria-label={short !== undefined ? label : undefined} disabled={disabled} title={title} onClick={toggle}>
        {icon && <Icon name={icon} size={16} className={iconCls} />}{short === undefined ? label : <><span className="max-2xl:hidden">{label}</span>{short && <span className="2xl:hidden">{short}</span>}</>}
        {badge > 0 && <span className="rounded-full bg-accent-fill px-1.5 text-[11px] font-semibold tabular-nums text-on-accent">{badge}</span>}
        <Icon name={up ? "expand_less" : "expand_more"} size={14} />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} label={panelLabel ?? label} style={{ width, "--pop-max": `${pos.max}px` } as React.CSSProperties}
        className={`${pos.right ? "right-0" : "left-0"} ${up ? "bottom-full mb-1.5" : "top-full mt-1.5"} max-h-(--pop-max) overflow-y-auto overscroll-contain ${panelCls} ${SHEET} max-sm:!w-auto`}>
        {children(() => setOpen(false))}
      </Popover>
    </span>
  );
}

export type MenuEntry = {
  key: string; label: string; hint?: string; icon?: string; tone?: string;
  /** Teks kecil rata kanan (mis. jumlah baris). */
  meta?: string;
  /** Ada nilai = butir centang (aria-checked). */
  checked?: boolean; disabled?: boolean;
  /** Menu tetap terbuka setelah dipilih (mis. mencentang beberapa kolom). */
  keepOpen?: boolean;
  /** Garis pemisah (dan judul kecil) sebelum butir ini. */
  section?: string | true;
  onSelect: () => void;
};

export function MenuButton({ entries, ...btn }: Omit<PopoverButtonProps, "children" | "haspopup" | "panelCls"> & { entries: MenuEntry[] }) {
  return (
    <PopoverButton {...btn} haspopup="menu" panelCls="p-1.5">
      {(close) => <MenuList label={btn.panelLabel ?? btn.label} entries={entries} close={close} />}
    </PopoverButton>
  );
}

function MenuList({ label, entries, close }: { label: string; entries: MenuEntry[]; close: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const items = () => [...(ref.current?.querySelectorAll<HTMLElement>("[role^=menuitem]:not([disabled])") ?? [])];
  useEffect(() => { items()[0]?.focus({ preventScroll: true }); }, []);
  const onKey = (e: React.KeyboardEvent) => {
    const els = items(), i = els.indexOf(document.activeElement as HTMLElement);
    const next = e.key === "ArrowDown" ? (i + 1) % els.length : e.key === "ArrowUp" ? (i - 1 + els.length) % els.length
      : e.key === "Home" ? 0 : e.key === "End" ? els.length - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    els[next]?.focus();
  };
  return (
    <div ref={ref} role="menu" aria-label={label} onKeyDown={onKey}>
      {entries.map((m) => (
        <div key={m.key} role="none">
          {m.section && <div role="separator" className="mx-2 my-1 border-t border-hairline" />}
          {typeof m.section === "string" && <p className="px-2.5 pb-1 pt-0.5 text-[11px] text-fg-2">{m.section}</p>}
          <button type="button" role={m.checked === undefined ? "menuitem" : "menuitemcheckbox"} aria-checked={m.checked} disabled={m.disabled}
            onClick={() => { if (!m.keepOpen) close(); m.onSelect(); }}
            className="flex min-h-8 w-full items-center gap-2.5 rounded-[8px] px-2.5 py-1.5 text-left text-[13px] outline-none transition-colors hover:bg-fg/8 focus-visible:bg-fg/8 disabled:opacity-45 pointer-coarse:min-h-11">
            {m.checked !== undefined && (
              <span aria-hidden className="inline-flex w-4 shrink-0 justify-center text-accent">{m.checked && <Icon name="check" size={15} strokeWidth={2.25} />}</span>
            )}
            {m.icon && <Icon name={m.icon} size={16} className={`shrink-0 ${m.tone ?? "text-fg-2"}`} />}
            <span className="min-w-0 flex-1">
              <span className={`block ${m.tone ?? ""}`}>{m.label}</span>
              {m.hint && <span className="block text-[11px] leading-4 text-fg-2">{m.hint}</span>}
            </span>
            {m.meta && <span className="text-[11px] tabular-nums text-fg-2">{m.meta}</span>}
          </button>
        </div>
      ))}
    </div>
  );
}
