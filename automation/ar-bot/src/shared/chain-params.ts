// Fase 103 — Rangkaian & Jadwal AR Bot: opsi per job (akun EDI, fitur, periode relatif, kirim) sama dengan
// Tools Support › BOT di AR Workspace. Periode relatif disimpan sebagai `days` / `month` / `statement` lalu dihitung saat
// job berjalan (resolveRelative) — jadwal harian selalu memakai tanggal hari itu.
import type { EdiAccount, JobId, JobParams } from "./types";
import { addDays, jobInfo, SJ_MAX_DAYS } from "./catalog";
import { DEFAULT_ORG, isDefaultOrg, normalizeOrgs, orgsLabel } from "@/lib/modules/aging/org";

/** Job yang boleh masuk rangkaian: semua kecuali Upload Faktur (butuh PDF). Inbox/Outbox = aksi tulis EDI otomatis. */
export const CHAIN_JOB_IDS: JobId[] = [
  "jasper.aging", "jasper.send-invoice", "jasper.sj", "jasper.sj-update", "jasper.invoice-by-date",
  "edi.gr", "edi.kwitansi", "edi.invoice-inbox", "edi.outbox-invoice",
];
export const isWriteJob = (id: JobId) => id === "edi.invoice-inbox" || id === "edi.outbox-invoice";
const isEdi = (id: JobId) => id.startsWith("edi.");

/** Opsi bawaan per job di rangkaian (akun [] = semua akun aktif). */
export function chainDefaults(id: JobId): JobParams {
  switch (id) {
    case "jasper.aging": return { push: true, statement: "today", orgs: [DEFAULT_ORG] };
    case "jasper.send-invoice": return { push: true };
    case "jasper.sj": return { days: 60 };
    case "jasper.sj-update": return { push: true, days: 60 };
    case "jasper.invoice-by-date": return { push: false, month: "current" };
    case "edi.gr": return { push: true, days: 30, accounts: [] };
    case "edi.kwitansi": return { push: true, month: "current", accounts: [] };
    case "edi.invoice-inbox": return { inboxMode: "completed", limit: 0, accounts: [] };
    case "edi.outbox-invoice": return { accounts: [] };
    default: return {};
  }
}

const int = (v: unknown, lo: number, hi: number, def: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.floor(n))) : def;
};

/** Opsi tersimpan: hanya kunci relevan, nilai dibatasi, akun hanya id yang dikenal (urut sesuai daftar akun). */
export function normalizeChainParams(id: JobId, p: JobParams = {}, accountIds: string[] = []): JobParams {
  const d = chainDefaults(id);
  const out: JobParams = {};
  if ("push" in d) out.push = typeof p.push === "boolean" ? p.push : d.push;
  if (isEdi(id)) out.accounts = accountIds.filter((a) => (p.accounts ?? []).includes(a));
  switch (id) {
    case "edi.gr": out.days = int(p.days, 1, 90, 30); break;
    case "edi.kwitansi": case "jasper.invoice-by-date": out.month = p.month === "previous" ? "previous" : "current"; break;
    case "edi.invoice-inbox": out.inboxMode = p.inboxMode === "new" ? "new" : "completed"; out.limit = int(p.limit, 0, 200, 0); break;
    case "jasper.aging": out.statement = p.statement === "prev_month_end" ? "prev_month_end" : "today"; out.orgs = normalizeOrgs(p.orgs); break;
    case "jasper.sj": case "jasper.sj-update": out.days = int(p.days, 1, SJ_MAX_DAYS, 60); break;
  }
  return out;
}

/**
 * Opsi awal editor untuk job rangkaian: rangkaian lama tanpa params memakai pengaturan job tersimpan (perilaku efektif
 * sebelumnya), lalu bawaan rangkaian. Tanggal mutlak (start/end/cutoffs) tidak dibawa ke rangkaian.
 */
export function initialChainParams(id: JobId, saved: JobParams | undefined, configJob: JobParams | undefined, accountIds: string[]): JobParams {
  const base = { ...chainDefaults(id), ...(saved ? {} : stripAbsolute(configJob ?? {})), ...(saved ?? {}) };
  return normalizeChainParams(id, base, accountIds);
}
const stripAbsolute = ({ start: _s, end: _e, cutoffs: _c, ...rest }: JobParams) => rest;

export const prevMonthEnd = (today: string) => addDays(`${today.slice(0, 7)}-01`, -1);

/** Periode relatif → param mutlak job (WIB `today`). Tidak menimpa tanggal mutlak yang sudah ada. */
export function resolveRelative(id: JobId, p: JobParams, today: string): JobParams {
  const out = { ...p };
  if (id === "edi.gr" && typeof p.days === "number" && !p.start) {
    out.start = addDays(today, -Math.min(90, Math.max(1, Math.floor(p.days)))); out.end = today;
  }
  if ((id === "edi.kwitansi" || id === "jasper.invoice-by-date") && p.month === "previous" && !p.start) {
    const end = prevMonthEnd(today);
    out.start = `${end.slice(0, 7)}-01`; out.end = end;
  }
  if (id === "jasper.aging" && p.statement === "prev_month_end" && !p.cutoffs?.length) out.cutoffs = [prevMonthEnd(today)];
  return out;
}

/** Ringkasan opsi: "GR Report (30 hari, 2 akun)", "Invoice Inbox (New, maks 5)", "Aging (akhir bulan lalu, tanpa kirim)". */
export function chainJobLabel(id: JobId, p: JobParams | undefined, accounts: EdiAccount[] = []): string {
  const name = jobInfo(id)?.short ?? id;
  if (!p) return name;
  const bits: string[] = [];
  switch (id) {
    case "edi.gr": case "jasper.sj": case "jasper.sj-update": if (p.days) bits.push(`${p.days} hari`); break;
    case "edi.kwitansi": case "jasper.invoice-by-date": if (p.month === "previous") bits.push("bulan lalu"); break;
    case "edi.invoice-inbox": bits.push(p.inboxMode === "new" ? "New" : "Completed"); if (p.limit) bits.push(`maks ${p.limit}`); break;
    case "jasper.aging": {
      bits.push(p.statement === "prev_month_end" ? "akhir bulan lalu" : "hari ini");
      const orgs = normalizeOrgs(p.orgs);
      if (orgs.length > 1 || !isDefaultOrg(orgs[0])) bits.push(orgsLabel(orgs));
      break;
    }
  }
  if (p.accounts?.length) {
    const names = p.accounts.map((a) => accounts.find((x) => x.id === a)?.label || accounts.find((x) => x.id === a)?.username || a);
    bits.push(names.length <= 2 ? names.join(", ") : `${names.length} akun`);
  }
  if (p.push === false && jobInfo(id)?.pushable) bits.push("tanpa kirim");
  return bits.length ? `${name} (${bits.join(", ")})` : name;
}
