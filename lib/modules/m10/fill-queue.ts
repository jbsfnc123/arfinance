// Mitra10 › Isi No Invoice berantrean (Fase 124). Fungsi murni. Bot cloud mengisi No Invoice untuk SATU akun EDI per run
// (edi.upload-faktur mode fill memakai accounts[0]), jadi invoice dikelompokkan per Username lalu dijalankan berurutan:
// satu run per kelompok, dipotong per FILL_CHUNK invoice agar satu run tidak melewati batas waktu workflow (40 mnt,
// ±9,5 dtk per invoice). Browser yang menjalankan antrean (use-fill-queue.ts); status disimpan di IndexedDB lokal.
import { isActive, STATUS_LABEL, type BotRun } from "./bot";

export const FILL_CHUNK = 150;
export const NO_USER = "Username kosong";
export const NO_PO = "No PO Belum Diisi";

export type FillItem = { invoice: string; no_po: string; no_sj: string; open_amt: number };
export type FillSource = FillItem & { username: string };
export type FillStep = { account: string; items: FillItem[] };
export type FillOutcome = FillItem & { account: string; status: string; ok: boolean };
export type FillQueue = {
  /** kk = tombol Isi No Invoice di Kertas Kerja (gagal → ganti daftar tab BOT); bot = tab BOT › Isi No Invoice (gabung status). */
  source: "kk" | "bot";
  dryRun: boolean;
  startedAt: string;
  steps: FillStep[];
  /** Langkah yang sedang/akan dijalankan; = steps.length bila selesai. */
  idx: number;
  /** Run bot untuk langkah idx (null = belum diminta). */
  runId: number | null;
  /** Waktu permintaan run langkah idx dikirim (untuk mengenali run bila tab ditutup sebelum id tersimpan). */
  reqAt: string | null;
  results: FillOutcome[];
  stopped: boolean;
  /** Hasil akhir sudah diterapkan (daftar tab BOT / toast) — hanya sekali. */
  finished: boolean;
};

const up = (s: string) => s.trim().toUpperCase();

/** Baris Kertas Kerja → sumber antrean. */
export const fromWorksheet = (rows: { username: string | null; invoice_no: string | null; no_po: string | null; no_sj: string | null; open_amt: number | null }[]): FillSource[] =>
  rows.map((r) => ({ username: (r.username ?? "").trim(), invoice: (r.invoice_no ?? "").trim(), no_po: (r.no_po ?? "").trim(), no_sj: (r.no_sj ?? "").trim(), open_amt: Number(r.open_amt ?? 0) || 0 }));

/**
 * Susun antrean: invoice unik (yang pertama dipakai), dikelompokkan per Username (urut abjad), dipotong per `chunk`.
 * Tanpa Username / tanpa No PO langsung dicatat gagal tanpa memanggil bot.
 */
export function buildFillQueue(rows: FillSource[], opt: { source: FillQueue["source"]; dryRun: boolean; now: string; chunk?: number }): FillQueue {
  const chunk = Math.max(1, opt.chunk ?? FILL_CHUNK);
  const seen = new Set<string>();
  const groups = new Map<string, FillItem[]>();
  const results: FillOutcome[] = [];
  for (const r of rows) {
    const inv = r.invoice.trim();
    if (!inv || seen.has(up(inv))) continue;
    seen.add(up(inv));
    const item: FillItem = { invoice: inv, no_po: r.no_po.trim(), no_sj: r.no_sj.trim(), open_amt: r.open_amt };
    const account = r.username.trim();
    if (!account) { results.push({ ...item, account: "", status: NO_USER, ok: false }); continue; }
    if (!item.no_po) { results.push({ ...item, account, status: NO_PO, ok: false }); continue; }
    (groups.get(account) ?? groups.set(account, []).get(account)!).push(item);
  }
  const steps: FillStep[] = [];
  for (const account of [...groups.keys()].sort((a, b) => a.localeCompare(b, "id"))) {
    const items = groups.get(account)!;
    for (let i = 0; i < items.length; i += chunk) steps.push({ account, items: items.slice(i, i + chunk) });
  }
  return { source: opt.source, dryRun: opt.dryRun, startedAt: opt.now, steps, idx: 0, runId: null, reqAt: null, results, stopped: false, finished: false };
}

export const isDone = (q: FillQueue) => q.idx >= q.steps.length;
export const isRunning = (q: FillQueue | null) => !!q && !q.finished;

/** Tandai sisa langkah (mulai `from`) gagal dengan `status`. */
function failFrom(q: FillQueue, from: number, status: string): FillOutcome[] {
  return q.steps.slice(from).flatMap((s) => s.items.map((i) => ({ ...i, account: s.account, status, ok: false })));
}

/** Run langkah aktif selesai → catat hasil per invoice, lanjut ke langkah berikutnya (dibatalkan → antrean berhenti). */
export function applyRunResult(q: FillQueue, run: Pick<BotRun, "id" | "status" | "error" | "result">): FillQueue {
  if (isDone(q) || isActive(run.status)) return q;
  const step = q.steps[q.idx];
  const by = new Map((run.result?.items ?? []).map((r) => [up(r.invoice), r]));
  const why = run.status === "cancelled" ? "run dibatalkan" : run.error?.trim() || STATUS_LABEL[run.status];
  const got = step.items.map((i): FillOutcome => {
    const r = by.get(up(i.invoice));
    return r ? { ...i, account: step.account, status: r.status, ok: !!r.ok } : { ...i, account: step.account, status: `Tidak diproses (${why})`, ok: false };
  });
  if (run.status === "cancelled") {
    return { ...q, idx: q.steps.length, runId: null, reqAt: null, stopped: true,
      results: [...q.results, ...got, ...failFrom(q, q.idx + 1, "Tidak diproses (antrean dihentikan)")] };
  }
  return { ...q, idx: q.idx + 1, runId: null, reqAt: null, results: [...q.results, ...got] };
}

/** Permintaan run langkah aktif ditolak (bukan karena run lain berjalan) → langkah itu gagal, antrean lanjut. */
export function failStep(q: FillQueue, message: string): FillQueue {
  if (isDone(q)) return q;
  const step = q.steps[q.idx];
  return { ...q, idx: q.idx + 1, runId: null, reqAt: null,
    results: [...q.results, ...step.items.map((i) => ({ ...i, account: step.account, status: `Gagal: ${message}`, ok: false }))] };
}

/** Hentikan antrean (tanpa run aktif): sisa langkah gagal. */
export function stopQueue(q: FillQueue): FillQueue {
  if (isDone(q)) return q;
  return { ...q, idx: q.steps.length, runId: null, reqAt: null, stopped: true, results: [...q.results, ...failFrom(q, q.idx, "Tidak diproses (antrean dihentikan)")] };
}

/** Pesan rpc bot_run_request saat masih ada run lain → tunggu, coba lagi nanti. */
export const isBusyError = (message: string) => /masih ada run/i.test(message);

/**
 * Run riwayat yang dikirim untuk langkah aktif tetapi id-nya belum tersimpan (tab ditutup di tengah permintaan):
 * run Isi No Invoice milik user ini, akun sama, diminta sejak reqAt (toleransi jam 60 dtk).
 */
export function findStepRun(q: FillQueue, runs: BotRun[]): BotRun | null {
  if (isDone(q) || q.runId !== null || !q.reqAt) return null;
  const step = q.steps[q.idx];
  const since = Date.parse(q.reqAt) - 60_000;
  return runs.find((r) => r.mine && r.dry_run === q.dryRun && Date.parse(r.requested_at) >= since &&
    r.jobs.some((j) => j.id === "edi.upload-faktur" && j.params?.mode === "fill" && j.params.accounts?.[0] === step.account)) ?? null;
}

export function fillSummary(q: FillQueue) {
  const ok = q.results.filter((r) => r.ok).length;
  return { ok, failed: q.results.length - ok, total: q.results.length + q.steps.slice(q.idx).reduce((n, s) => n + s.items.length, 0) };
}

/** Rincian per akun untuk toast: "Pengu338: 10 · Pengu683: 5". */
export function accountBreakdown(q: FillQueue) {
  const per = new Map<string, number>();
  for (const s of q.steps) per.set(s.account, (per.get(s.account) ?? 0) + s.items.length);
  return [...per].map(([a, n]) => `${a}: ${n.toLocaleString("id-ID")}`).join(" · ");
}

/** Label KPI antrean: "Run 1/2 · Pengu338 · 10 invoice". */
export function queueLabel(q: FillQueue | null): string | null {
  if (!q || q.finished || isDone(q)) return null;
  const s = q.steps[q.idx];
  return `Run ${q.idx + 1}/${q.steps.length} · ${s.account} · ${s.items.length.toLocaleString("id-ID")} invoice`;
}

/** Invoice gagal → baris sheet Invoice tab BOT (tercentang, siap diulang). */
export const failedRows = (q: FillQueue) => q.results.filter((r) => !r.ok)
  .map((r) => ({ invoice: r.invoice, no_po: r.no_po, no_sj: r.no_sj, open_amt: r.open_amt, checked: true, status: r.status, username: r.account }));
