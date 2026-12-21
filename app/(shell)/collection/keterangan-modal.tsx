"use client";

import { useState } from "react";
import { setRemarks } from "@/lib/modules/remarks";
import { withSearch, type CollectionRow } from "@/lib/modules/collection/view-model";
import { Modal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { btnGhost, btnPrimary, inputCls } from "@/components/ui";
import type { Patch } from "./collection-view";

// Fase 118: jendela Keterangan Daftar Tagihan (menggantikan window.prompt) — dipakai klik ganda sel & tombol di bilah pilihan.
// Gagal simpan → jendela tetap terbuka, tulisan tidak hilang, pesan galat tampil di dalamnya.

/** Keterangan satu baris di semua menu (sel tabel & isian Mitra10) → baris baru (Enter/tempel) jadi spasi. */
const oneLine = (s: string) => s.replace(/\s*[\r\n]+\s*/g, " ").trim();

type Props = { rows: CollectionRow[]; patch: Patch; onClose: () => void; onSaved?: () => void };

/** `rows` null = tertutup. Isi jendela dibuat baru setiap kali dibuka. */
export function KeteranganModal({ rows, ...rest }: Omit<Props, "rows"> & { rows: CollectionRow[] | null }) {
  return rows?.length ? <Editor rows={rows} {...rest} /> : null;
}

function Editor({ rows, patch, onClose, onSaved }: Props) {
  const toast = useToast();
  const one = rows.length === 1 ? rows[0] : null;
  const initial = one?.keterangan ?? "";
  const filled = rows.filter((r) => r.keterangan).length;
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  const value = oneLine(text);
  const dirty = value !== oneLine(initial);
  const canSave = !busy && (value ? dirty : filled > 0);

  // Klik di luar / Esc / × saat ada tulisan baru → tanya dulu supaya teks panjang tidak hilang.
  function close() {
    if (busy) return;
    if (dirty) setLeaving(true); else onClose();
  }

  async function save() {
    if (!canSave) return;
    const before = new Map(rows.map((r) => [r.invoice_no, r.keterangan]));
    const invoices = rows.map((r) => r.invoice_no);
    setBusy(true);
    setError(null);
    setLeaving(false);
    patch(invoices, (r) => withSearch({ ...r, keterangan: value }));
    try {
      await setRemarks(rows.map((r) => ({ no_sj: r.no_sj, invoice_no: r.invoice_no })), value, "collection");
    } catch (e) {
      patch(invoices, (r) => withSearch({ ...r, keterangan: before.get(r.invoice_no) ?? r.keterangan }));
      setError((e as Error).message || "server tidak merespons");
      setBusy(false);
      return;
    }
    toast(`Keterangan ${value ? "disimpan" : "dihapus"} untuk ${one ? one.no_sj || one.invoice_no : `${rows.length} invoice`}.`, "success");
    onSaved?.();
    onClose();
  }

  return (
    <Modal
      open
      onClose={close}
      title={one ? "Keterangan" : `Keterangan · ${rows.length} invoice`}
      footer={leaving ? (
        <>
          <span className="mr-auto self-center text-sm text-warning">Tulisan belum disimpan.</span>
          <button type="button" className={btnGhost} onClick={onClose}>Buang</button>
          <button type="button" className={btnPrimary} onClick={() => setLeaving(false)}>Lanjut menulis</button>
        </>
      ) : (
        <>
          <button type="button" className={btnGhost} disabled={busy} onClick={onClose}>Batal</button>
          <button type="button" className={btnPrimary} disabled={!canSave} onClick={save}>
            {busy ? "Menyimpan…" : !value && filled ? "Hapus keterangan" : "Simpan"}
          </button>
        </>
      )}
    >
      {one && (
        <p className="mb-2 text-sm text-fg-2">
          <b className="font-medium text-fg">{one.business_partner}</b><br />
          {[one.invoice_no, one.no_sj].filter(Boolean).join(" · ")}
        </p>
      )}
      {!one && filled > 0 && (
        <p className="mb-2 text-sm text-warning">{filled} invoice sudah punya keterangan dan akan diganti.</p>
      )}
      <textarea
        data-autofocus
        value={text}
        rows={7}
        disabled={busy}
        aria-label="Keterangan"
        placeholder="Tulis keterangan… (kosongkan untuk menghapus)"
        onChange={(e) => { setText(e.target.value); setLeaving(false); }}
        onFocus={(e) => e.target.setSelectionRange(e.target.value.length, e.target.value.length)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); if (value || dirty) void save(); } }}
        className={`${inputCls} resize-y leading-relaxed`}
      />
      <p className="mt-1.5 text-xs text-fg-2">Tekan Enter untuk menyimpan. Sama dengan Keterangan di Mitra10 & Hold Faktur Pajak.</p>
      {error && <p role="alert" className="mt-2 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">Gagal menyimpan: {error}. Tulisan Anda masih ada, coba simpan lagi.</p>}
    </Modal>
  );
}
