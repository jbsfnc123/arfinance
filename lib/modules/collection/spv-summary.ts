// Bentuk hasil RPC get_spv_summary (port getSpvSummary di Code.gs).

export type GroupRow = {
  nama: string;
  target: number;
  sisa: number;
  terkumpul: number;
  pencapaian: number;
  invTotal: number;
  invLunas: number;
  invBelum: number;
  janjiNom: number;
  janjiCount: number;
};

export type OverdueRow = { bp: string; count: number; maxDays: number | null; total: number; marketing: string };

export type ForecastRow = {
  date: string;
  market: string;
  nom: number;
  count: number;
  bps: { bp: string; nom: number; count: number }[];
};

export type SpvSummary = {
  month: string;
  target: number;
  sisa: number;
  terkumpul: number;
  pencapaian: number;
  forecast: number;
  forecastCount: number;
  invTotal: number;
  invLunas: number;
  invBelum: number;
  totalNominal: number;
  totalInv: number;
  agData: Record<string, { count: number; nominal: number }>;
  caseData: { count: number; nom: number };
  byMarket: GroupRow[];
  byBranch: GroupRow[];
  byColl: GroupRow[];
  topOverdue: OverdueRow[];
  topOverdueByMarket: Record<string, OverdueRow[]>;
  forecastByDate: ForecastRow[];
  marketingList: string[];
  lastTagihanUpdate: string | null;
  /** Fase 89: invoice target yang belum lunas (dasar kartu Business Partner Outstanding). Opsional: tambahan, bukan aritmetika lama. */
  openInvoices?: OpenInvoice[];
  /** Fase 108: SEMUA invoice target bulan itu (termasuk lunas) untuk tab Detail Business Partner Outstanding. Tambahan. */
  targetInvoices?: TargetInvoice[];
};

/** Invoice target belum lunas: days = hari lewat jatuh tempo per cut off (> 0 = overdue; null = tanpa jatuh tempo). */
export type OpenInvoice = { bp: string; mkt: string; coll: string; sisa: number; days: number | null; /** Fase 109: Payment Group (filter Group). */ group?: string };
export type BpOutMode = "all" | "overdue" | "not";
/** Status invoice target per cut off: Lunas (sisa ≤ 1000, aturan lama), Overdue (lewat jatuh tempo), selain itu Not Overdue. */
export type TargetStatus = "Overdue" | "Not Overdue" | "Lunas";
/** Satu invoice target (tab Detail). sisa = Amnt (outstanding per cut off); group = Payment Group file target → aging. */
export type TargetInvoice = {
  invoice_no: string; group: string; bp: string; mkt: string; coll: string; branch: string; no_sj: string;
  due: string | null; days: number | null; aging: string; target: number; sisa: number; terkumpul: number;
  promise: string | null; status: TargetStatus;
  /** Fase 119: punya catatan berkategori Case. */ isCase?: boolean;
};
export type BpOutRow = { bp: string; marketing: string; collection: string; count: number; outstanding: number; overdue: number; notOverdue: number };

/**
 * Fase 89 — Business Partner yang masih outstanding (invoice target bulan terpilih). Filter Marketing / Collection di tingkat
 * invoice. Mode: all = semua BP outstanding (urut outstanding); overdue = BP dengan overdue > 0 (urut overdue);
 * not = BP dengan nilai belum jatuh tempo > 0 (urut nilai itu). Tanpa jatuh tempo dihitung belum jatuh tempo.
 */
export function bpOutstanding(list: readonly OpenInvoice[], f: { mode: BpOutMode; mkt?: string; coll?: string; bp?: string; group?: string }) {
  const scoped = list.filter((r) => r.sisa > 0 && (!f.mkt || r.mkt === f.mkt) && (!f.coll || r.coll === f.coll)
    && (!f.bp || r.bp === f.bp) && (!f.group || (r.group ?? "") === f.group));
  const by = new Map<string, { row: BpOutRow; mkts: Set<string>; colls: Set<string> }>();
  for (const r of scoped) {
    const g = by.get(r.bp) ?? { row: { bp: r.bp, marketing: "", collection: "", count: 0, outstanding: 0, overdue: 0, notOverdue: 0 }, mkts: new Set<string>(), colls: new Set<string>() };
    g.row.count++; g.row.outstanding += r.sisa;
    if (r.days !== null && r.days > 0) g.row.overdue += r.sisa; else g.row.notOverdue += r.sisa;
    g.mkts.add(r.mkt); g.colls.add(r.coll);
    by.set(r.bp, g);
  }
  const key = (r: BpOutRow) => (f.mode === "overdue" ? r.overdue : f.mode === "not" ? r.notOverdue : r.outstanding);
  const rows = [...by.values()].map((g) => ({ ...g.row, marketing: [...g.mkts].sort().join(", "), collection: [...g.colls].sort().join(", ") }))
    .filter((r) => key(r) > 0)
    .sort((a, b) => key(b) - key(a) || a.bp.localeCompare(b.bp, "id"));
  return {
    rows,
    marketingList: [...new Set(list.map((r) => r.mkt))].sort((a, b) => a.localeCompare(b, "id")),
    collectionList: [...new Set(list.map((r) => r.coll))].sort((a, b) => a.localeCompare(b, "id")),
  };
}

/**
 * Fase 108 — tab Detail: invoice target dengan filter yang sama dengan Summary. Mode all = semua (termasuk Lunas);
 * overdue / not = status itu saja. Marketing / Collection / BP (klik di Summary) opsional. Urut Amnt terbesar.
 */
export type BpFilter = { mode: BpOutMode; mkt?: string; coll?: string; bp?: string; group?: string; focus?: BpFocus | null; cutoff?: string };

/**
 * Fase 119 — saringan dari klik KPI / kartu lain (selalu invoice target yang belum lunas, sama dengan angka yang diklik):
 * case = bercatatan Case; jadwal = punya Jadwal Bayar (v: next = belum lewat cut off, late = sudah lewat); aging = kelompok
 * umur `v`; open = belum lunas saja (kartu 10 BP, dipasangkan dengan filter Business Partner).
 */
export type BpFocus = { k: "case" | "open"; v?: undefined } | { k: "jadwal"; v: "" | "next" | "late" } | { k: "aging"; v: string };
export function focusOk(r: TargetInvoice, focus: BpFocus | null | undefined, cutoff = "") {
  if (!focus) return true;
  if (r.status === "Lunas") return false;
  if (focus.k === "case") return !!r.isCase;
  if (focus.k === "aging") return r.aging === focus.v;
  if (focus.k === "jadwal") return !!r.promise && (!focus.v || (focus.v === "late") === (r.promise < cutoff));
  return true;
}
export const focusLabel = (f: BpFocus) =>
  f.k === "case" ? "Case" : f.k === "jadwal" ? "Jadwal Bayar" : f.k === "aging" ? `Aging: ${f.v}` : "Belum lunas";

const statusOk = (r: TargetInvoice, mode: BpOutMode) =>
  mode === "overdue" ? r.status === "Overdue" : mode === "not" ? r.status === "Not Overdue" : true;
const passBp = (r: TargetInvoice, f: BpFilter, skip?: "bp" | "group") => focusOk(r, f.focus, f.cutoff) && statusOk(r, f.mode) && (!f.mkt || r.mkt === f.mkt) && (!f.coll || r.coll === f.coll)
  && (skip === "bp" || !f.bp || r.bp === f.bp) && (skip === "group" || !f.group || r.group === f.group);

export function bpDetail(list: readonly TargetInvoice[], f: BpFilter) {
  return list.filter((r) => passBp(r, f))
    .sort((a, b) => b.sisa - a.sisa || a.bp.localeCompare(b.bp, "id") || a.invoice_no.localeCompare(b.invoice_no));
}

/**
 * Fase 109 — opsi dropdown dinamis Business Partner / Group: nilai unik (abjad) dari invoice yang lolos semua filter lain
 * (mode, Marketing, Collection, dan filter field satunya). openOnly = dasar Summary (tanpa Lunas). Group kosong dilewati.
 */
export function bpFilterOptions(list: readonly TargetInvoice[], f: BpFilter, field: "bp" | "group", openOnly: boolean) {
  const out = new Set<string>();
  for (const r of list) {
    if (openOnly && r.status === "Lunas") continue;
    if (!passBp(r, f, field)) continue;
    const v = field === "bp" ? r.bp : r.group;
    if (v) out.add(v);
  }
  return [...out].sort((a, b) => a.localeCompare(b, "id"));
}

// Warna pencapaian lama: >= 80 hijau, >= 50 kuning, sisanya merah.
export { pctColor } from "@/lib/ui/palette";

export const round1 = (x: number) => Math.round(x * 10) / 10;

// Kelompokkan janji bayar per tanggal (baris tanggal → marketing → BP).
export function forecastByDay(rows: ForecastRow[]) {
  const map = new Map<string, { date: string; nom: number; count: number; markets: ForecastRow[] }>();
  for (const r of rows) {
    const d = map.get(r.date) ?? { date: r.date, nom: 0, count: 0, markets: [] };
    d.nom += Number(r.nom);
    d.count += r.count;
    d.markets.push(r);
    map.set(r.date, d);
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}
