"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "@/components/toast";
import { kvGet, kvSet } from "@/lib/local/kv";
import { writeViewState } from "@/lib/ui/view-state";
import { isActive, mergeItemStatus } from "@/lib/modules/m10/bot";
import {
  accountBreakdown, applyRunResult, buildFillQueue, failedRows, failStep, fillSummary, findStepRun, isBusyError, isDone, isRunning, stopQueue,
  type FillQueue, type FillSource,
} from "@/lib/modules/m10/fill-queue";
import { loadInvoices, saveInvoices } from "./faktur-local";
import type { Bot } from "./use-bot";

const KEY = "m10bot:fill-queue";
const LOCK = "m10-fill-queue";
export type FillQueueApi = ReturnType<typeof useFillQueue>;

/** Satu tab browser saja yang memajukan antrean pada satu waktu (Web Locks); tanpa Web Locks langsung jalan. */
async function withLock(fn: () => Promise<void>) {
  const locks = typeof navigator !== "undefined" ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
  if (!locks?.request) return fn();
  await locks.request(LOCK, { ifAvailable: true }, async (lock) => { if (lock) await fn(); });
}

// Fase 124: antrean Isi No Invoice per akun (Kertas Kerja › BOT › Isi No Invoice, dan tab BOT bila baris punya Username).
// Dijalankan browser: satu run bot cloud per akun/potongan, berurutan. Status antrean di IndexedDB (m10bot:fill-queue), jadi
// halaman ditutup → antrean lanjut saat Mitra10 dibuka lagi. Setiap langkah dibaca ulang dari IndexedDB di dalam kunci, sehingga
// dua tab Mitra10 tidak meminta run yang sama dua kali.
export function useFillQueue(bot: Bot) {
  const toast = useToast();
  const [queue, setQueue] = useState<FillQueue | null>(null);
  /** Naik setiap daftar Isi No Invoice (tab BOT) diubah antrean → FakturPanel memuat ulang. */
  const [version, setVersion] = useState(0);
  const [nonce, setNonce] = useState(0);
  const runsRef = useRef(bot.runs);
  const requestRef = useRef(bot.request);
  const toastRef = useRef(toast);
  // Diperbarui sebelum efek penggerak di bawah (urutan efek = urutan deklarasi).
  useEffect(() => { runsRef.current = bot.runs; requestRef.current = bot.request; toastRef.current = toast; });
  const busy = useRef(false);
  const again = useRef(false);

  const save = useCallback(async (q: FillQueue) => { await kvSet(KEY, q); setQueue(q); }, []);

  // Hasil akhir (sekali): Kertas Kerja → yang gagal mengganti daftar tab BOT; tab BOT → status digabung ke daftarnya.
  const finish = useCallback(async (q: FillQueue) => {
    const s = fillSummary(q);
    const t = toastRef.current;
    if (q.dryRun) {
      t(`Uji coba Isi No Invoice selesai: ${s.ok.toLocaleString("id-ID")} ditemukan, ${s.failed.toLocaleString("id-ID")} tidak.`, s.failed ? "warning" : "success", 8000);
    } else if (q.source === "kk") {
      if (s.failed) {
        await saveInvoices(failedRows(q));
        writeViewState("mitra10:bot:faktur-mode", "fill");
        setVersion((v) => v + 1);
        t(`Isi No Invoice selesai: ${s.ok.toLocaleString("id-ID")} terisi, ${s.failed.toLocaleString("id-ID")} gagal → daftar yang gagal ada di tab BOT › Isi No Invoice.`, "warning", 12000);
      } else {
        t(`Isi No Invoice selesai: ${s.ok.toLocaleString("id-ID")} invoice terisi.`, "success", 8000);
      }
    } else {
      const inv = await loadInvoices();
      await saveInvoices(mergeItemStatus(inv, q.results));
      setVersion((v) => v + 1);
      t(`Isi No Invoice selesai: ${s.ok.toLocaleString("id-ID")} terisi, ${s.failed.toLocaleString("id-ID")} gagal.`, s.failed ? "warning" : "success", 8000);
    }
    await save({ ...q, finished: true });
  }, [save]);

  /** Satu langkah: baca antrean dari IndexedDB → catat run selesai / minta run berikutnya / selesaikan. */
  const tick = useCallback(async () => {
    await withLock(async () => {
      let q = await kvGet<FillQueue>(KEY);
      setQueue(q);
      if (!q || q.finished) return;
      const runs = runsRef.current;
      if (q.runId === null) {
        const found = findStepRun(q, runs);
        if (found) { q = { ...q, runId: found.id }; await save(q); }
      }
      if (q.runId !== null) {
        const runId = q.runId;
        const r = runs.find((x) => x.id === runId);
        if (!r) {
          // Run sudah keluar dari 20 riwayat terbaru → hasilnya tidak bisa dibaca lagi.
          if (runs.length >= 20 && runs.every((x) => x.id > runId)) { q = failStep(q, `hasil run #${runId} tidak ditemukan`); await save(q); }
          else return;
        } else if (isActive(r.status)) {
          return;
        } else {
          q = applyRunResult(q, r);
          await save(q);
        }
      }
      if (isDone(q)) { await finish(q); return; }
      if (runs.some((x) => isActive(x.status))) return; // run lain (mis. Receiving) masih berjalan → tunggu
      const step = q.steps[q.idx];
      q = { ...q, reqAt: new Date().toISOString() };
      await save(q);
      try {
        const id = await requestRef.current({ jobs: [{ id: "edi.upload-faktur", params: { mode: "fill", accounts: [step.account], items: step.items } }], dryRun: q.dryRun });
        await save({ ...q, runId: id });
      } catch (e) {
        const msg = (e as Error).message;
        await save(isBusyError(msg) ? { ...q, reqAt: null } : failStep(q, msg));
        if (!isBusyError(msg)) again.current = true;
      }
    });
  }, [save, finish]);

  // Antrean berjalan ulang setiap riwayat run berubah (poll 3 dtk saat ada run aktif) dan saat dimulai.
  useEffect(() => {
    if (!bot.loaded) return;
    if (busy.current) { again.current = true; return; }
    busy.current = true;
    void (async () => {
      try {
        do { again.current = false; await tick(); } while (again.current);
      } catch (e) {
        toastRef.current(`Antrean Isi No Invoice: ${(e as Error).message}`, "danger", 7000);
      } finally {
        busy.current = false;
      }
    })();
  }, [bot.loaded, bot.runs, nonce, tick]);

  /** Mulai antrean baru (ditolak bila antrean lain belum selesai). */
  const start = useCallback(async (rows: FillSource[], opt: { source: FillQueue["source"]; dryRun?: boolean }) => {
    const cur = await kvGet<FillQueue>(KEY);
    if (isRunning(cur)) throw new Error("Antrean Isi No Invoice sebelumnya masih berjalan — tunggu sampai selesai atau hentikan dulu.");
    const q = buildFillQueue(rows, { source: opt.source, dryRun: !!opt.dryRun, now: new Date().toISOString() });
    if (!q.steps.length && !q.results.length) throw new Error("Tidak ada invoice untuk diisi.");
    await save(q);
    setNonce((n) => n + 1);
    return { queue: q, breakdown: accountBreakdown(q) };
  }, [save]);

  /** Hentikan antrean: run aktif antrean dibatalkan (antrean ikut berhenti), atau sisa langkah ditandai gagal. */
  const stop = useCallback(async () => {
    const q = await kvGet<FillQueue>(KEY);
    if (!q || q.finished) return;
    const active = q.runId !== null ? runsRef.current.find((r) => r.id === q.runId && isActive(r.status)) : null;
    if (active) { await bot.cancel(active.id); return; }
    const next = stopQueue(q);
    await save(next);
    await finish(next);
  }, [bot, save, finish]);

  return { queue, running: isRunning(queue), version, start, stop };
}
