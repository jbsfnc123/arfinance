// Tools Support › BOT (Fase 101/102): Rangkaian & Jadwal bot cloud. Fungsi murni — aturan sama dengan
// private.bot_schedule_tick() & private.bot_chain_jobs_ok() di database (migrasi 20261202100000 / 20261203100000) dan
// toSpecs runner cloud (periode relatif dihitung saat run).
import { botJob, type BotParams, type CloudJobId } from "@/lib/modules/m10/bot";
import { DEFAULT_ORG, normalizeOrgs, orgsLabel } from "@/lib/modules/aging/org";

/** Job yang boleh masuk rangkaian (Fase 102: + Inbox/Outbox (aksi tulis EDI) + Jaspersoft). */
export const CHAIN_JOBS: CloudJobId[] = [
  "edi.gr", "edi.kwitansi", "edi.invoice-inbox", "edi.outbox-invoice", "jasper.aging", "jasper.send-invoice", "jasper.sj-update",
];
export const CHAIN_GROUPS: { label: string; jobs: CloudJobId[] }[] = [
  { label: "EDI Mitra10", jobs: ["edi.gr", "edi.kwitansi", "edi.invoice-inbox", "edi.outbox-invoice"] },
  { label: "Jaspersoft", jobs: ["jasper.aging", "jasper.send-invoice", "jasper.sj-update"] },
];
export const MAX_CHAIN_JOBS = 8;
export const SJ_MAX_DAYS = 92; // sama dengan AR Bot (catalog SJ_MAX_DAYS)
export const isEdiJob = (id: CloudJobId) => id.startsWith("edi.");
/** Job beraksi tulis di EDI (Create Invoice / Accept PFI / Create Kuitansi) — dijalankan otomatis tanpa konfirmasi. */
export const isWriteJob = (id: CloudJobId) => id === "edi.invoice-inbox" || id === "edi.outbox-invoice";
/** ISO: 1 = Senin … 7 = Minggu. */
export const WEEKDAYS: { d: number; short: string }[] = [
  { d: 1, short: "Sen" }, { d: 2, short: "Sel" }, { d: 3, short: "Rab" }, { d: 4, short: "Kam" },
  { d: 5, short: "Jum" }, { d: 6, short: "Sab" }, { d: 7, short: "Min" },
];

export type ChainJob = { id: CloudJobId; params?: BotParams };
export type BotChain = {
  id: number; name: string; jobs: ChainJob[]; days: number[]; run_time: string;
  enabled: boolean; dry_run: boolean; last_fired_on: string | null; created_at?: string; updated_at?: string;
};
export type ChainDraft = Pick<BotChain, "name" | "jobs" | "days" | "run_time" | "enabled" | "dry_run">;

/** Opsi bawaan per job (sama dengan bawaan AR Bot / tombol BOT Mitra10). */
export function defaultJobParams(id: CloudJobId): BotParams {
  switch (id) {
    case "edi.gr": return { push: true, days: 30 };
    case "edi.kwitansi": return { push: true, month: "current" };
    case "edi.invoice-inbox": return { inboxMode: "completed", limit: 0 };
    case "edi.outbox-invoice": return {};
    case "jasper.aging": return { push: true, statement: "today", orgs: [DEFAULT_ORG] };
    case "jasper.send-invoice": return { push: true };
    case "jasper.sj-update": return { push: true, days: 60 };
    default: return {};
  }
}
export const newChainJob = (id: CloudJobId): ChainJob => ({ id, params: defaultJobParams(id) });
export const emptyChain = (): ChainDraft => ({ name: "", jobs: [newChainJob("edi.gr")], days: [1, 2, 3, 4, 5], run_time: "08:00", enabled: true, dry_run: false });

const int = (v: unknown, lo: number, hi: number, def: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.floor(n))) : def;
};
/** Opsi tersimpan: hanya kunci yang relevan untuk job itu, nilai dibatasi; akun kosong = semua akun aktif. */
export function normalizeParams(id: CloudJobId, p: BotParams = {}): BotParams {
  const d = defaultJobParams(id);
  const accounts = isEdiJob(id) ? [...new Set((p.accounts ?? []).map((a) => a.trim().toUpperCase()).filter(Boolean))] : [];
  const out: BotParams = {};
  if ("push" in d) out.push = typeof p.push === "boolean" ? p.push : d.push;
  if (accounts.length) out.accounts = accounts;
  switch (id) {
    case "edi.gr": out.days = int(p.days, 1, 90, 30); break;
    case "edi.kwitansi": out.month = p.month === "previous" ? "previous" : "current"; break;
    case "edi.invoice-inbox": out.inboxMode = p.inboxMode === "new" ? "new" : "completed"; out.limit = int(p.limit, 0, 200, 0); break;
    case "jasper.aging": out.statement = p.statement === "prev_month_end" ? "prev_month_end" : "today"; out.orgs = normalizeOrgs(p.orgs); break;
    case "jasper.sj-update": out.days = int(p.days, 1, SJ_MAX_DAYS, 60); break;
  }
  return out;
}

/** Galat validasi (null = valid). */
export function validateChain(c: ChainDraft): string | null {
  if (!c.name.trim()) return "Isi nama rangkaian.";
  if (c.name.trim().length > 80) return "Nama maksimal 80 karakter.";
  if (!c.jobs.length) return "Tambahkan minimal satu job.";
  if (c.jobs.length > MAX_CHAIN_JOBS) return `Maksimal ${MAX_CHAIN_JOBS} job per rangkaian.`;
  if (c.jobs.some((j) => !CHAIN_JOBS.includes(j.id))) return "Job ini tidak bisa dijadwalkan.";
  if (!c.days.length || c.days.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) return "Pilih minimal satu hari.";
  if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(c.run_time)) return "Jam harus HH:MM (00:00–23:59).";
  return null;
}

/** Bentuk yang disimpan: nama dirapikan, hari unik terurut, opsi job dinormalkan. */
export function toRow(c: ChainDraft) {
  return {
    name: c.name.trim(), jobs: c.jobs.map((j) => ({ id: j.id, params: normalizeParams(j.id, j.params) })),
    days: [...new Set(c.days)].sort((a, b) => a - b), run_time: c.run_time, enabled: c.enabled, dry_run: c.dry_run,
  };
}

/** Ringkasan opsi satu job: "Receiving (30 hari)", "Inbox (New, maks 5, 2 akun)", "Aging (akhir bulan lalu, tanpa kirim)". */
export function jobLabel(j: ChainJob) {
  const p = normalizeParams(j.id, j.params);
  const bits: string[] = [];
  switch (j.id) {
    case "edi.gr": bits.push(`${p.days} hari`); break;
    case "edi.kwitansi": if (p.month === "previous") bits.push("bulan lalu"); break;
    case "edi.invoice-inbox": bits.push(p.inboxMode === "new" ? "New" : "Completed"); if (p.limit) bits.push(`maks ${p.limit}`); break;
    case "jasper.aging":
      bits.push(p.statement === "prev_month_end" ? "akhir bulan lalu" : "hari ini");
      if (p.orgs && (p.orgs.length > 1 || p.orgs[0] !== DEFAULT_ORG)) bits.push(orgsLabel(p.orgs));
      break;
    case "jasper.sj-update": bits.push(`${p.days} hari`); break;
  }
  if (p.accounts?.length) bits.push(`${p.accounts.length} akun`);
  if (p.push === false) bits.push("tanpa kirim");
  const name = botJob(j.id)?.short ?? j.id;
  return bits.length ? `${name} (${bits.join(", ")})` : name;
}

/** Waktu WIB sekarang sebagai komponen (tanpa bergantung zona waktu perangkat). */
export function wib(now: Date) {
  const t = new Date(now.getTime() + 7 * 3600_000);
  const date = t.toISOString().slice(0, 10);
  const isoDow = ((t.getUTCDay() + 6) % 7) + 1;
  return { date, isoDow, hm: t.toISOString().slice(11, 16) };
}

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * Jadwal berikutnya (WIB) — sama dengan tick: hari termasuk `days`, jam ≥ run_time, belum jalan hari itu.
 * Hari ini & jam sudah lewat tetapi belum jalan → "sekarang" (menunggu tick ≤ 5 menit / run lain selesai).
 */
export function nextRun(c: Pick<BotChain, "days" | "run_time" | "enabled" | "last_fired_on">, now = new Date()): { date: string; time: string; due: boolean } | null {
  if (!c.enabled || !c.days.length) return null;
  const n = wib(now);
  for (let i = 0; i < 8; i++) {
    const date = addDays(n.date, i);
    const dow = ((n.isoDow - 1 + i) % 7) + 1;
    if (!c.days.includes(dow)) continue;
    if (i === 0) {
      if (c.last_fired_on && c.last_fired_on >= date) continue;
      return { date, time: c.run_time, due: n.hm >= c.run_time };
    }
    return { date, time: c.run_time, due: false };
  }
  return null;
}

/** "Sen–Jum", "Setiap hari", "Sen, Rab, Jum". */
export function daysLabel(days: number[]) {
  const s = [...new Set(days)].sort((a, b) => a - b);
  if (s.length === 7) return "Setiap hari";
  const names = s.map((d) => WEEKDAYS[d - 1]?.short ?? "?");
  const consecutive = s.length >= 3 && s.every((d, i) => i === 0 || d === s[i - 1] + 1);
  return consecutive ? `${names[0]}–${names[names.length - 1]}` : names.join(", ");
}
export const scheduleLabel = (c: Pick<BotChain, "days" | "run_time">) => `${daysLabel(c.days)} ${c.run_time.replace(":", ".")} WIB`;
export const chainJobsLabel = (jobs: ChainJob[]) => jobs.map(jobLabel).join(" › ");
export const hasWriteJob = (jobs: ChainJob[]) => jobs.some((j) => isWriteJob(j.id));

/** "Hari ini 08.50", "Besok 08.50", "Sen 07-12 08.50". */
export function nextRunLabel(c: Pick<BotChain, "days" | "run_time" | "enabled" | "last_fired_on">, now = new Date()) {
  const r = nextRun(c, now);
  if (!r) return c.enabled ? "-" : "Nonaktif";
  const today = wib(now).date;
  const t = r.time.replace(":", ".");
  if (r.date === today) return r.due ? `Menunggu giliran (${t})` : `Hari ini ${t}`;
  if (r.date === addDays(today, 1)) return `Besok ${t}`;
  const dow = new Date(`${r.date}T00:00:00Z`).getUTCDay();
  return `${WEEKDAYS[(dow + 6) % 7].short} ${r.date.slice(8, 10)}-${r.date.slice(5, 7)} ${t}`;
}
