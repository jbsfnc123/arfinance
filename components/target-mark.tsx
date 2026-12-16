import { Icon } from "@/components/icons";

/** Fase 111: ikon target kecil di sebelah kotak centang = invoice termasuk target bulan berjalan (relasi Target ↔ Aging). */
export function TargetMark({ label }: { label?: string }) {
  const text = `Termasuk ${label ?? "Target"}`;
  return (
    <span className="ml-1.5 inline-flex align-middle text-accent" title={text} aria-label={text} role="img" data-target-mark>
      <Icon name="target" size={13} strokeWidth={2.25} />
    </span>
  );
}
