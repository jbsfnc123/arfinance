"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";

/**
 * Laporkan tinggi elemen (mis. bilah pilihan melayang) setiap kali berubah, supaya tabel di atasnya bisa dipendekkan.
 * `active` = elemen sedang tampil; dilaporkan 0 saat hilang.
 */
export function useReportHeight(ref: RefObject<HTMLElement | null>, onHeight: ((h: number) => void) | undefined, active = true) {
  const report = useRef(onHeight);
  useLayoutEffect(() => { report.current = onHeight; });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !active) return;
    const apply = () => report.current?.(el.offsetHeight);
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => { ro.disconnect(); report.current?.(0); };
  }, [ref, active]);
}
