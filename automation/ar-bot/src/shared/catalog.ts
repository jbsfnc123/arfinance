// Daftar job, nilai bawaan konfigurasi, dan utilitas jadwal (dipakai server, runner, dan UI).
import type { Chain, Config, JobId, JobParams, JobSpec, Weekday } from "./types";
import { DEFAULT_ORG } from "@/lib/modules/aging/org";

export type JobInfo = {
  id: JobId;
  group: "jasper" | "edi";
  label: string;
  short: string;
  icon: string;
  /** Bisa dikirim ke AR Workspace. */
  pushable: boolean;
  /** Format file hasil. */
  format: "Excel" | "CSV" | "PDF" | "-";
  /** Butuh konfirmasi sebelum dijalankan sungguhan (aksi tulis di situs luar). */
  confirm?: boolean;
  /** Label pendek untuk menu samping (bila label penuh terlalu panjang). */
  nav?: string;
};

/** Serah Terima SJ (laporan By Shipment Date, Fase 85): maksimal hari ke belakang per run. */
export const SJ_MAX_DAYS = 92;

export const JOBS: readonly JobInfo[] = [
  { id: "jasper.aging", group: "jasper", label: "Aging Detail", short: "Aging", icon: "receipt_long", pushable: true, format: "Excel" },
  { id: "jasper.send-invoice", group: "jasper", label: "Send Invoice To Customer", short: "Jadwal TF", icon: "local_shipping", pushable: true, format: "CSV" },
  // Fase 87: Serah Terima SJ = unduh saja; kirim ke AR Workspace (ganti total + Marketing Group) lewat Pengkinian Data Surat Jalan.
  { id: "jasper.sj", group: "jasper", label: "Serah Terima Surat Jalan", short: "Surat Jalan", icon: "task_alt", pushable: false, format: "CSV" },
  { id: "jasper.sj-update", group: "jasper", label: "Pengkinian Data Surat Jalan", short: "Pengkinian SJ", nav: "Pengkinian SJ", icon: "sync", pushable: true, format: "CSV" },
  { id: "jasper.invoice-by-date", group: "jasper", label: "Invoice & Payment Date Comparison", short: "Invoice by Date", nav: "Invoice by Date", icon: "payments", pushable: true, format: "Excel" },
  { id: "edi.gr", group: "edi", label: "GR Report Detail", short: "GR Report", icon: "download", pushable: true, format: "CSV" },
  { id: "edi.kwitansi", group: "edi", label: "Download Kwitansi", short: "Kwitansi", icon: "receipt_long", pushable: true, format: "CSV" },
  { id: "edi.upload-faktur", group: "edi", label: "Upload Faktur Pajak", short: "Upload Faktur", icon: "upload_file", pushable: false, format: "PDF", confirm: true },
  { id: "edi.invoice-inbox", group: "edi", label: "Invoice Inbox", short: "Invoice Inbox", icon: "inventory_2", pushable: false, format: "-", confirm: true },
  { id: "edi.outbox-invoice", group: "edi", label: "Outbox Invoice", short: "Outbox Invoice", icon: "receipt_long", pushable: false, format: "-", confirm: true },
];

export const jobInfo = (id: JobId) => JOBS.find((j) => j.id === id)!;

export const DEFAULT_PARAMS: Record<JobId, JobParams> = {
  "jasper.aging": { push: true },
  "jasper.send-invoice": { push: true },
  "jasper.sj": { push: false, days: 60 },
  "jasper.sj-update": { push: true, days: 60 },
  "jasper.invoice-by-date": { push: false },
  "edi.gr": { push: true },
  "edi.kwitansi": { push: true },
  "edi.upload-faktur": { mode: "draft" },
  "edi.invoice-inbox": { limit: 0, inboxMode: "completed" },
  "edi.outbox-invoice": {},
};

export const DEFAULT_CHAIN: Chain = {
  id: "harian-ar",
  name: "Harian AR",
  jobs: [{ id: "jasper.aging" }, { id: "jasper.send-invoice" }, { id: "jasper.sj-update" }],
  schedule: { enabled: false, days: [1, 2, 3, 4, 5], time: "10:00" },
};

/** Alamat login bawaan (bisa diganti di Pengaturan bila domain situs berubah). */
export const DEFAULT_URLS = {
  jasper: "https://report.tangki.id/jasperserver/login.html",
  edi: "https://edi.mitra10.com/site/login",
} as const;

/** Rapikan URL dari Pengaturan: kosong = bawaan; wajib http(s) dengan host. Galat bila tidak valid. */
export function cleanUrl(v: string | undefined, fallback: string, label = "URL"): string {
  const s = (v ?? "").trim();
  if (!s) return fallback;
  let u: URL;
  try { u = new URL(s); } catch { throw new Error(`${label} tidak valid — tulis lengkap, mis. ${fallback}`); }
  if (!/^https?:$/.test(u.protocol) || !u.hostname) throw new Error(`${label} harus diawali http:// atau https://`);
  return u.toString();
}

/** Origin situs dari URL login, mis. https://edi.mitra10.com (untuk jalur menu lain). */
export const siteBase = (loginUrl: string) => new URL(loginUrl).origin;

export function defaultConfig(): Config {
  return {
    browser: { channel: "auto", headless: true },
    retentionDays: 30,
    downloadDir: "",
    jasper: { username: "", organization: "Penguin Trading", loginUrl: DEFAULT_URLS.jasper },
    arw: { supabaseUrl: "", anonKey: "", botEmail: "" },
    edi: { accounts: [], amountTolerance: 100, loginUrl: DEFAULT_URLS.edi },
    jobs: {},
    chains: [DEFAULT_CHAIN],
    theme: "system",
    multi: { jobs: ["edi.gr", "edi.kwitansi"], parallel: true, order: JOBS.map((j) => j.id) },
  };
}

/** Gabungkan konfigurasi tersimpan dengan bawaan (kunci baru di versi baru tetap terisi). */
// Fase 87: rangkaian lama yang memakai Serah Terima SJ (dulu mengirim) dipindah ke Pengkinian Data Surat Jalan.
// Fase 113: Aging di rangkaian lama (params tanpa orgs) = PT. Penguin Trading; tidak ikut centang Organization halaman job.
function upgradeChainJob(j: JobSpec): JobSpec {
  if (j.id === "jasper.sj") return { ...j, id: "jasper.sj-update" };
  if (j.id === "jasper.aging" && j.params && !j.params.orgs) return { ...j, params: { ...j.params, orgs: [DEFAULT_ORG] } };
  return j;
}

export function mergeConfig(saved: Partial<Config> | null | undefined): Config {
  const d = defaultConfig();
  if (!saved) return d;
  return {
    ...d, ...saved,
    browser: { ...d.browser, ...saved.browser },
    jasper: { ...d.jasper, ...saved.jasper, loginUrl: saved.jasper?.loginUrl?.trim() || DEFAULT_URLS.jasper },
    arw: { ...d.arw, ...saved.arw },
    edi: {
      accounts: saved.edi?.accounts ?? [], amountTolerance: typeof saved.edi?.amountTolerance === "number" ? saved.edi.amountTolerance : 100,
      loginUrl: saved.edi?.loginUrl?.trim() || DEFAULT_URLS.edi,
    },
    downloadDir: typeof saved.downloadDir === "string" ? saved.downloadDir.trim() : "",
    jobs: { ...saved.jobs },
    chains: saved.chains?.length ? saved.chains.map((c) => ({ ...c, jobs: c.jobs.map(upgradeChainJob) })) : d.chains,
    multi: { ...d.multi, ...saved.multi, order: multiOrder(saved.multi?.order) },
  };
}

export const paramsFor = (cfg: Config, id: JobId, override?: JobParams): JobParams => ({ ...DEFAULT_PARAMS[id], ...cfg.jobs[id], ...override });

export const WEEKDAYS: { d: Weekday; short: string; ps: string }[] = [
  { d: 1, short: "Sen", ps: "Monday" }, { d: 2, short: "Sel", ps: "Tuesday" }, { d: 3, short: "Rab", ps: "Wednesday" },
  { d: 4, short: "Kam", ps: "Thursday" }, { d: 5, short: "Jum", ps: "Friday" }, { d: 6, short: "Sab", ps: "Saturday" }, { d: 7, short: "Min", ps: "Sunday" },
];

export const validTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

/**
 * Waktu jalan berikutnya (waktu lokal PC) setelah `from`, atau null bila jadwal mati / tanpa hari.
 * Task Scheduler Windows memakai jam lokal PC, jadi perhitungan ini juga lokal.
 */
export function nextRun(s: Chain["schedule"], from: Date = new Date()): Date | null {
  if (!s.enabled || !s.days.length || !validTime(s.time)) return null;
  const [h, m] = s.time.split(":").map(Number);
  for (let i = 0; i < 8; i++) {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i, h, m, 0, 0);
    const iso = (((d.getDay() + 6) % 7) + 1) as Weekday;
    if (s.days.includes(iso) && d > from) return d;
  }
  return null;
}

/** Ganti setiap kemunculan nilai rahasia (≥ 4 karakter) dengan ●●●. */
export function redact(text: string, secrets: (string | undefined)[]) {
  let out = text;
  for (const s of secrets) if (s && s.length >= 4) out = out.split(s).join("●●●");
  return out;
}

/**
 * Rentang bawaan Send Invoice: Senin minggu berjalan s/d hari ini (Senin = Senin–Senin, Rabu = Senin–Rabu).
 * Sabtu/Minggu: Senin–Jumat minggu itu. `today` = YYYY-MM-DD (WIB).
 */
export function weekToDate(today: string): { start: string; end: string } {
  const d = new Date(`${today}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // 0 = Senin … 6 = Minggu
  const shift = (n: number) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  return { start: shift(-dow), end: dow > 4 ? shift(4 - dow) : today };
}

/** Tanggal `iso` digeser `days` hari (kalender). */
export function addDays(iso: string, days: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Tanggal bawaan per job (satu sumber untuk runner & tampilan). `today` = YYYY-MM-DD (WIB).
 * Kwitansi memakai bulan: `start` = tanggal 1 bulan ini.
 */
export function defaultDates(id: JobId, today: string, days = 7): { start: string; end: string } | null {
  switch (id) {
    case "jasper.send-invoice": return weekToDate(today);
    case "jasper.invoice-by-date": return { start: `${today.slice(0, 7)}-01`, end: today };
    case "jasper.sj": case "jasper.sj-update": return { start: addDays(today, -(Math.min(SJ_MAX_DAYS, Math.max(1, days)) - 1)), end: today };
    case "edi.gr": return { start: addDays(today, -30), end: today };
    case "edi.kwitansi": return { start: `${today.slice(0, 7)}-01`, end: today };
    default: return null;
  }
}

/** Urutan task kartu "Jalankan beberapa task": urutan tersimpan (id dikenal, tanpa ganda) + task baru di akhir. */
export function multiOrder(saved: readonly string[] | undefined): JobId[] {
  const known = new Set<string>(JOBS.map((j) => j.id));
  const out: JobId[] = [];
  for (const id of saved ?? []) if (known.has(id) && !out.includes(id as JobId)) out.push(id as JobId);
  for (const j of JOBS) if (!out.includes(j.id)) out.push(j.id);
  return out;
}

/** Pindahkan `id` ke posisi `to` (indeks sesudah dihapus dari posisi lama). */
export function moveInOrder<T>(order: readonly T[], id: T, to: number): T[] {
  const rest = order.filter((x) => x !== id);
  if (rest.length === order.length) return [...order];
  const at = Math.max(0, Math.min(rest.length, to));
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

/** Task tercentang sesuai urutan kartu = urutan jalan. */
export const orderedSelection = (order: readonly JobId[], selected: readonly JobId[]) => order.filter((id) => selected.includes(id));

/** Tanggal terakhir bulan `month` (1–12) tahun `year` (YYYY-MM-DD). */
export const monthEnd = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);

/**
 * Aging banyak bulan: Statement Date cut off akhir tiap bulan terpilih. Bulan berjalan = hari ini (akhir bulan belum
 * tiba), bulan yang akan datang dibuang. `today` = YYYY-MM-DD (WIB). Hasil terurut naik tanpa ganda.
 */
export function monthEndCutoffs(year: number, months: readonly number[], today: string): string[] {
  const out = new Set<string>();
  for (const m of months) {
    if (!Number.isInteger(m) || m < 1 || m > 12) continue;
    const ym = `${year}-${String(m).padStart(2, "0")}`;
    if (ym > today.slice(0, 7)) continue;
    out.add(ym === today.slice(0, 7) ? today : monthEnd(year, m));
  }
  return [...out].sort();
}
