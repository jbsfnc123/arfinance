"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { btnGhost, btnPrimary, emptyTd, inputCls, segGroup, segItem, tableCls, td, th } from "@/components/ui";
import { useViewState } from "@/lib/ui/view-state";
import { MultiSelectFilter } from "@/components/multi-select-filter";
import { downloadXlsx } from "@/lib/xlsx-client";
import {
  BELUM_READY, confirmText, fakturQueue, fakturStatus, isActive, lastRunFor, mergeItemStatus, missingInfo, statusGroup, type BotParams, type BotRun,
} from "@/lib/modules/m10/bot";
import { isFilled, type FakturItem } from "@/lib/modules/m10/faktur";
import { LastRun } from "./bot-job-form";
import {
  clearSheet, EMPTY_SHEET, loadInvoices, loadPdf, loadPo, loadSheet, replaceSheet, saveInvoices, saveSheet,
  type FakturSheet, type InvoiceRow, type PoList,
} from "./faktur-local";
import type { Bot } from "./use-bot";
import type { FillQueueApi } from "./use-fill-queue";

type Mode = NonNullable<BotParams["mode"]>;
const MODES: [Mode, string][] = [["draft", "Upload FP"], ["not_found", "Isi No Invoice+Upload FP"], ["fill", "Isi No Invoice"]];
const rp = (n?: number) => (n === undefined || n === null ? "" : n.toLocaleString("id-ID", { maximumFractionDigits: 2 }));
const statusTone = (s: string) => (s.startsWith("Uploaded") || isFilled(s) ? "text-success" : s === "Ready" ? "text-fg-2" : s === BELUM_READY ? "text-warning" : /uji coba/i.test(s) ? "text-accent" : "text-danger");

// Kartu Upload Faktur Pajak di tab BOT (Fase 93). PDF Coretax dipecah & disimpan di browser; data PO dari Import to BOT
// (Kertas Kerja). Run: PDF faktur dalam antrean diunggah sementara ke bucket transit → bot cloud → dihapus setelah selesai.
// Fase 124: mode Isi No Invoice dengan kolom Akun (daftar gagal dari Kertas Kerja) → dijalankan lewat antrean per akun (`fill`).
export function FakturPanel({ bot, users, fill: fq }: { bot: Bot; users: string[]; fill?: FillQueueApi }) {
  const toast = useToast();
  const [mode, setMode] = useViewState<Mode>("mitra10:bot:faktur-mode", "draft");
  const [account, setAccount] = useViewState("mitra10:bot:faktur-acc", "");
  const [pending, setPending] = useViewState<number | null>("mitra10:bot:faktur-run", null);
  const [sheet, setSheet] = useState<FakturSheet>(EMPTY_SHEET);
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [po, setPo] = useState<PoList | null>(null);
  const [splitting, setSplitting] = useState(false);
  const [ask, setAsk] = useState<null | "run" | "clear">(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const fill = mode === "fill";
  // Filter Status (Fase 96) per mode, gaya AutoFilter Excel: null = semua.
  const [statusSel, setStatusSel] = useViewState<string[] | null>(`mitra10:bot:faktur-status:${mode}`, null);
  const acc = account && users.includes(account) ? account : users[0] ?? "";

  const reload = useCallback(async () => {
    const [s, i, p] = await Promise.all([loadSheet(), loadInvoices(), loadPo()]);
    setSheet(s); setInvoices(i); setPo(p);
  }, []);
  const fqVersion = fq?.version ?? 0;
  useEffect(() => { void reload(); }, [reload, fqVersion]); // eslint-disable-line react-hooks/set-state-in-effect -- muat data kerja faktur dari IndexedDB saat dibuka / setelah antrean Isi No Invoice selesai

  // Run sungguhan selesai → status per invoice disimpan ke daftar lokal (uji coba tidak mengubah status, seperti AR Bot).
  const last = lastRunFor(bot.runs, "edi.upload-faktur");
  useEffect(() => {
    const r = pending ? bot.runs.find((x) => x.id === pending) : null;
    if (!r || isActive(r.status)) return;
    setPending(null);
    const items = r.result?.items ?? [];
    if (r.dry_run || !items.length) return;
    void (async () => {
      const s = await loadSheet(), inv = await loadInvoices();
      const ns = { ...s, items: mergeItemStatus(s.items, items) }, ni = mergeItemStatus(inv, items);
      await saveSheet(ns); await saveInvoices(ni);
      setSheet(ns); setInvoices(ni);
    })();
  }, [bot.runs, pending, setPending]);

  async function onPdf(f: File | undefined) {
    if (!f) return;
    setSplitting(true);
    try {
      const { splitFakturBrowser } = await import("@/lib/modules/m10/faktur-browser");
      const r = await splitFakturBrowser(f);
      const next = await replaceSheet({ source: f.name, createdAt: new Date().toISOString(), totalPages: r.totalPages, items: r.items }, r.files);
      setSheet(next);
      toast(`${r.items.length} faktur dari ${r.totalPages} halaman (disimpan di browser ini).`, "success");
    } catch (e) {
      toast(`PDF gagal diproses: ${(e as Error).message}`, "danger", 7000);
    } finally {
      setSplitting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const patchItem = (inv: string, patch: Partial<FakturItem>) => {
    const ns = { ...sheet, items: sheet.items.map((i) => (i.invoice === inv ? { ...i, ...patch } : i)) };
    setSheet(ns); void saveSheet(ns);
  };
  const patchInv = (inv: string, patch: Partial<InvoiceRow>) => {
    const ni = invoices.map((i) => (i.invoice === inv ? { ...i, ...patch } : i));
    setInvoices(ni); void saveInvoices(ni);
  };
  // Centang semua = hanya baris yang tampil (mengikuti filter Status).
  const setAll = (on: boolean) => {
    const vis = new Set(shown.map((r) => r.invoice));
    const upd = <T extends { invoice: string; checked: boolean }>(r: T) => (vis.has(r.invoice) ? { ...r, checked: on } : r);
    if (fill) { const ni = invoices.map(upd); setInvoices(ni); void saveInvoices(ni); }
    else { const ns = { ...sheet, items: sheet.items.map(upd) }; setSheet(ns); void saveSheet(ns); }
  };

  const queue = useMemo(() => (fill ? invoices.filter((i) => i.checked && !isFilled(i.status)) : fakturQueue(sheet.items, mode)), [fill, invoices, sheet.items, mode]);
  const rows: (FakturItem | InvoiceRow)[] = fill ? invoices : sheet.items;
  // Status tampil (mode not_found: Ready / Belum Ready) & filter Status — dihitung ulang per render (React Compiler memoize).
  const statusOf = (r: FakturItem | InvoiceRow) => (fill ? r.status : fakturStatus(r as FakturItem, mode));
  const counts = new Map<string, number>();
  for (const r of rows) { const g = statusGroup(statusOf(r)); counts.set(g, (counts.get(g) ?? 0) + 1); }
  const statusOpts = [...counts].sort((a, b) => a[0].localeCompare(b[0])).map(([value, count]) => ({ value, label: value, count }));
  const selSet = statusSel ? new Set(statusSel) : null;
  const shown = selSet ? rows.filter((r) => selSet.has(statusGroup(statusOf(r)))) : rows;
  const belum = mode === "not_found" ? sheet.items.filter((i) => fakturStatus(i, mode) === BELUM_READY).length : 0;
  // Baris ber-Akun (Fase 124) → antrean per akun; baris tanpa Akun ikut akun terpilih.
  const perAccount = fill && !!fq && queue.some((r) => !!(r as InvoiceRow).username);
  const hasAkun = fill && invoices.some((i) => !!i.username);
  const accOf = (r: InvoiceRow) => r.username || acc;
  const accText = perAccount ? [...new Set((queue as InvoiceRow[]).map(accOf))].map((a) => `${a}: ${(queue as InvoiceRow[]).filter((r) => accOf(r) === a).length}`).join(" · ") : acc;
  const blocked = !!bot.active || bot.busy || !queue.length || (!acc && !perAccount) || !!fq?.running;

  async function run(dryRun: boolean) {
    setAsk(null);
    if (perAccount && fq) {
      try {
        const rows = (queue as InvoiceRow[]).map((r) => ({ username: accOf(r), invoice: r.invoice, no_po: r.no_po ?? "", no_sj: r.no_sj ?? "", open_amt: Number(r.open_amt ?? 0) || 0 }));
        const { queue: q, breakdown } = await fq.start(rows, { source: "bot", dryRun });
        toast(`Isi No Invoice${dryRun ? " (uji coba)" : ""} dimulai: ${breakdown || "tidak ada invoice yang bisa diisi"}${q.steps.length > 1 ? " — berurutan per akun" : ""}.`, "success", 7000);
      } catch (e) {
        toast(`Isi No Invoice: ${(e as Error).message}`, "danger", 7000);
      }
      return;
    }
    try {
      const items = fill ? queue : queue.map((i) => ({ ...i }));
      let files: { name: string; blob: Blob }[] | undefined;
      if (!fill) {
        files = [];
        for (const it of queue as FakturItem[]) {
          const blob = await loadPdf(it.filename);
          if (!blob) throw new Error(`PDF ${it.filename} tidak ada di browser ini — unggah ulang PDF Faktur.`);
          files.push({ name: it.filename, blob });
        }
      }
      const id = await bot.request({ jobs: [{ id: "edi.upload-faktur", params: { mode, accounts: [acc], items } }], dryRun, files });
      setPending(id);
      toast(`Upload Faktur${dryRun ? " (uji coba)" : ""} dikirim ke bot cloud · run #${id}.`, "success", 5000);
    } catch (e) {
      toast(`Upload Faktur: ${(e as Error).message}`, "danger", 7000);
    }
  }

  // Uji coba antrean per akun (tab BOT) lebih baru dari run terakhir → hasil seluruh akun; selain itu hasil uji coba run terakhir.
  const fqDone = fq?.queue && fq.queue.finished && fq.queue.dryRun && fq.queue.source === "bot" ? fq.queue : null;
  const dryItems = fill && fqDone && (!last || Date.parse(fqDone.startedAt) >= Date.parse(last.requested_at) - 60_000) ? fqDone.results
    : last?.dry_run && !isActive(last.status) ? last.result?.items ?? [] : [];
  const allOn = shown.length > 0 && shown.every((r) => r.checked);
  const modeLabel = MODES.find(([m]) => m === mode)?.[1] ?? mode;

  // Excel (Fase 96): baris yang tampil pada mode aktif, seperti tombol Excel Kertas Kerja.
  async function exportXlsx() {
    try {
      const head = [...(hasAkun ? ["Akun"] : []), "Invoice", ...(fill ? [] : ["Faktur", "Hal"]), "No PO", "No SJ", "Open Amt", ...(fill ? [] : ["Cocok PO"]), "Status", ...(fill ? [] : ["Status Tersimpan"]), "Uji Coba"];
      const body = shown.map((r) => {
        const it = r as FakturItem;
        const dry = dryItems.find((d) => d.invoice.toUpperCase() === r.invoice.toUpperCase());
        return [...(hasAkun ? [(r as InvoiceRow).username ?? ""] : []), r.invoice, ...(fill ? [] : [it.faktur, it.pages]), r.no_po ?? "", r.no_sj ?? "", r.open_amt ?? "",
          ...(fill ? [] : [it.in_po ? "Ya" : "Tidak"]), statusOf(r), ...(fill ? [] : [r.status]), dry?.status ?? ""];
      });
      await downloadXlsx(`BOT Upload Faktur - ${modeLabel}.xlsx`, modeLabel, [head, ...body]);
    } catch (e) {
      toast(`Gagal mengunduh Excel: ${(e as Error).message}`, "danger");
    }
  }

  return (
    <div className="grid gap-3">
      <p className="text-xs text-fg-2">
        PDF Coretax dipecah per faktur <b>di browser ini</b> dan disimpan lokal. Saat dijalankan, PDF dalam antrean hanya transit sementara
        ke bot cloud dan dihapus setelah run selesai. Data PO berasal dari <b>Kertas Kerja › Import to BOT</b>; invoice yang gagal dari
        tombol <b>Kertas Kerja › BOT › Isi No Invoice</b> juga masuk ke sini (kolom Akun, dijalankan per akun).
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <div className={segGroup} role="group" aria-label="Mode Upload Faktur">
          {MODES.map(([m, l]) => <button key={m} type="button" aria-pressed={mode === m} className={segItem(mode === m)} onClick={() => setMode(m)}>{l}</button>)}
        </div>
        {users.length > 0 && (
          <select className={`${inputCls} !w-auto`} value={acc} onChange={(e) => setAccount(e.target.value)} aria-label="Akun EDI Upload Faktur">
            {users.map((u) => <option key={u} value={u}>Akun: {u}</option>)}
          </select>
        )}
        {!fill && (
          <>
            <input ref={fileRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => void onPdf(e.target.files?.[0])} aria-label="Pilih PDF Faktur" />
            <button type="button" className={btnGhost} disabled={splitting} onClick={() => fileRef.current?.click()}>
              <Icon name={splitting ? "progress_activity" : "picture_as_pdf"} className={splitting ? "animate-spin" : ""} />{splitting ? "Memecah PDF…" : "PDF Faktur"}
            </button>
          </>
        )}
        {(fill ? invoices.length : sheet.items.length) > 0 && (
          <button type="button" className={btnGhost} onClick={() => setAsk("clear")}><Icon name="delete_sweep" />Kosongkan</button>
        )}
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <MultiSelectFilter label="Status" unit="status" options={statusOpts} selected={statusSel} onChange={setStatusSel} />
          <button type="button" className={btnGhost} disabled={!shown.length} onClick={() => void exportXlsx()}
            title="Unduh baris yang tampil (mengikuti filter Status) ke Excel"><Icon name="download" size={16} />Excel</button>
        </span>
      </div>
      <p className="text-xs text-fg-2">
        {po ? <>Data PO: <b className="text-fg">{po.rows.length.toLocaleString("id-ID")}</b> invoice dari Import to BOT ({new Date(po.at).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" })}).</>
          : <>Belum ada data PO — centang invoice di Kertas Kerja lalu tekan <b>Import to BOT</b>.</>}
        {!fill && sheet.source && <> · PDF: {sheet.source} · {sheet.items.length} faktur · {sheet.items.filter((i) => i.in_po).length} cocok dengan data PO</>}
      </p>

      <div className="max-h-[420px] overflow-auto rounded-xl border border-hairline">
        <table className={tableCls}>
          <thead><tr>
            <th className={`${th} w-8`}><input type="checkbox" checked={allOn} onChange={(e) => setAll(e.target.checked)} aria-label="Centang semua" /></th>
            {hasAkun && <th className={th}>Akun</th>}<th className={th}>Invoice</th>{!fill && <th className={th}>Faktur</th>}{!fill && <th className={th}>Hal</th>}
            <th className={th}>No PO</th><th className={th}>No SJ</th><th className={`${th} text-right`}>Open Amt</th><th className={th}>Status</th>{!fill && <th className={th}>PDF</th>}
          </tr></thead>
          <tbody>
            {!rows.length && <tr><td colSpan={9} className={emptyTd}>{fill ? "Belum ada invoice — gunakan Import to BOT atau Isi No Invoice di Kertas Kerja." : "Belum ada PDF faktur."}</td></tr>}
            {rows.length > 0 && !shown.length && <tr><td colSpan={9} className={emptyTd}>Tidak ada baris dengan status terpilih.</td></tr>}
            {shown.map((r) => {
              const it = r as FakturItem;
              const patch = (p: Partial<FakturItem & InvoiceRow>) => (fill ? patchInv(r.invoice, p) : patchItem(r.invoice, p));
              const dry = dryItems.find((d) => d.invoice.toUpperCase() === r.invoice.toUpperCase());
              const st = statusOf(r);
              return (
                <tr key={r.invoice}>
                  <td className={td}><input type="checkbox" checked={r.checked} onChange={(e) => patch({ checked: e.target.checked })} aria-label={`Centang ${r.invoice}`} /></td>
                  {hasAkun && <td className={`${td} text-xs text-fg-2`}>{(r as InvoiceRow).username || <span title="Memakai akun terpilih">{acc}</span>}</td>}
                  <td className={`${td} font-medium`}>{r.invoice}{!fill && it.in_po && <span className="ml-1 text-[10px] text-accent">PO</span>}</td>
                  {!fill && <td className={td}>{it.faktur}</td>}
                  {!fill && <td className={td}>{it.pages}</td>}
                  <td className={td}><input className={`${inputCls} !w-32`} value={r.no_po ?? ""} onChange={(e) => patch({ no_po: e.target.value })} aria-label={`No PO ${r.invoice}`} /></td>
                  <td className={td}><input className={`${inputCls} !w-32`} value={r.no_sj ?? ""} onChange={(e) => patch({ no_sj: e.target.value })} aria-label={`No SJ ${r.invoice}`} /></td>
                  <td className={`${td} text-right`}>{rp(r.open_amt)}</td>
                  <td className={`${td} max-w-72 whitespace-normal text-xs ${statusTone(st)}`}>
                    {st}
                    {st === BELUM_READY && <span className="block text-fg-2">{missingInfo(it)}</span>}
                    {st !== r.status && r.status !== "Ready" && <span className="block text-fg-2">Terakhir: {r.status}</span>}
                    {dry && <span className="block text-accent">Uji coba: {dry.status}</span>}
                  </td>
                  {!fill && <td className={td}><button type="button" className="text-xs text-accent hover:underline" onClick={() => void openPdf(it.filename)}>Lihat</button></td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-fg-2">Antrean: <b className="text-fg">{queue.length}</b> {fill ? "invoice" : "faktur"} (tercentang & belum {fill ? "terisi" : "terunggah"}{mode === "not_found" ? ", data lengkap" : ""})
          {belum > 0 && <> · <b className="text-warning">{belum}</b> Belum Ready (tidak ikut antrean)</>}</span>
        <span className="ml-auto" />
        <button type="button" className={btnGhost} disabled={blocked} onClick={() => void run(true)}><Icon name="visibility" />Uji Coba</button>
        <button type="button" className={btnPrimary} disabled={blocked} onClick={() => setAsk("run")}>
          <Icon name="cloud_upload" />{fill ? `Isi ${queue.length} invoice` : `Unggah ${queue.length} faktur`}
        </button>
      </div>
      {bot.active && <p className="text-xs text-warning">Run #{bot.active.id} sedang berjalan — tunggu sampai selesai.</p>}
      {!bot.active && fq?.running && <p className="text-xs text-warning">Antrean Isi No Invoice sedang berjalan — tunggu sampai selesai.</p>}
      <LastRun run={last as BotRun | null} summary={last?.result?.jobs?.[0]?.error ?? last?.result?.jobs?.[0]?.summary} />

      <Modal open={ask === "run"} title={fill ? "Isi No Invoice di EDI Mitra 10" : "Unggah ke EDI Mitra 10"} onClose={() => setAsk(null)}
        footer={<>
          <button type="button" className={btnGhost} onClick={() => setAsk(null)}>Batal</button>
          <button type="button" className={btnPrimary} onClick={() => void run(false)}>{fill ? `Isi ${queue.length} invoice` : `Unggah ${queue.length} faktur`}</button>
        </>}>
        <p className="text-[13px] leading-relaxed">{confirmText("edi.upload-faktur", { mode }, queue.length)} Akun: <b>{accText}</b>{perAccount ? " — satu run per akun, berurutan" : ""}.</p>
      </Modal>
      <Modal open={ask === "clear"} title={fill ? "Kosongkan sheet Invoice" : "Kosongkan daftar faktur"} onClose={() => setAsk(null)}
        footer={<>
          <button type="button" className={btnGhost} onClick={() => setAsk(null)}>Batal</button>
          <button type="button" className={`${btnPrimary} !bg-danger`} onClick={() => void (async () => {
            setAsk(null);
            if (fill) { await saveInvoices([]); setInvoices([]); } else { await clearSheet(); setSheet(EMPTY_SHEET); }
          })()}>Kosongkan</button>
        </>}>
        <p className="text-[13px]">{fill ? "Semua baris sheet Invoice" : "Daftar faktur & PDF hasil pecah"} di browser ini akan dihapus.</p>
      </Modal>
    </div>
  );
}

async function openPdf(name: string) {
  const blob = await loadPdf(name);
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
