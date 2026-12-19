"use client";

import { useEffect, useRef } from "react";
import { useDialog } from "@/components/use-dialog";

// Panel mengambang (kaca menengah, turun dari Top bar) yang menutup saat klik di luar / Esc. Posisi diatur pemanggil
// lewat className. Elemen pemicu diberi atribut data-popover-anchor (satu wadah dengan panel) agar kliknya tidak langsung
// menutup panel; pemicu milik panel LAIN tetap menutup panel ini.
// Non-modal: tanpa kurungan fokus, tetapi ikut tumpukan overlay (Escape menutup yang teratas) & fokus kembali ke pemicu.
export function Popover({ open, onClose, children, className = "", label, style }: {
  open: boolean; onClose: () => void; children: React.ReactNode; className?: string; label: string; style?: React.CSSProperties;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useDialog(open, onClose, ref, { kind: "popover", layerRef: ref });
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const el = ref.current;
      if (!el || el.contains(e.target as Node)) return;
      const anchor = (e.target as HTMLElement).closest("[data-popover-anchor]");
      if (!anchor || !el.parentElement?.contains(anchor)) onClose();
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div ref={ref} role="dialog" aria-label={label} style={style} className={`glass drop-in absolute z-(--z-popover) rounded-[16px] ${className}`}>
      {children}
    </div>
  );
}
