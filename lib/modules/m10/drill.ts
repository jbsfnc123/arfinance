// Mitra10 › Dashboard bisa diklik (Fase 124): angka di Dashboard → tab Kertas Kerja (atau Receiving) yang sudah tersaring.
// Fungsi murni: menghasilkan daftar kunci view-state yang ditulis (lib/ui/view-state.ts). Aturan saring sama dengan
// hitungan m10Dashboard (lib/modules/m10/compute.ts), jadi jumlah invoice tampil = angka yang diklik.

/** Ke Kertas Kerja: rentang Invoice Date, Username, Jadwal Bayar & filter kolom (gr / tukar_faktur / tanda / selisih_ada). */
export type KkDrill = { tab: "kk"; user?: string; from?: string; to?: string; f?: Record<string, string>; jb?: string[] | null };
/** Ke Receiving: filter kolom (mis. Check = Check), rentang GR Date dikosongkan. */
export type GrDrill = { tab: "gr"; f: Record<string, string> };
export type M10Drill = KkDrill | GrDrill;

/** Kolom angka di Detail harian / Rekap bulanan. */
export type DrillKind = "invoice" | "done" | "pending" | "siap";

export const KK_STATE = "m10-kk";
export const GR_STATE = "m10-gr";
export const SELISIH_ADA = "Ada selisih";
export const SELISIH_NOL = "Tanpa selisih";

export const kindFilter = (k: DrillKind): Record<string, string> =>
  k === "done" ? { tukar_faktur: "Done" } : k === "pending" ? { tukar_faktur: "Pending" } : k === "siap" ? { gr: "Done", tukar_faktur: "Pending" } : {};

/** "2026-02" → ["2026-02-01", "2026-02-28"]. */
export function monthRange(month: string): [string, string] {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [`${month}-01`, `${month}-${String(last).padStart(2, "0")}`];
}

export const drillDay = (date: string, kind: DrillKind, user = ""): KkDrill => ({ tab: "kk", user, from: date, to: date, f: kindFilter(kind) });
export const drillMonth = (month: string, kind: DrillKind, user = ""): KkDrill => {
  const [from, to] = monthRange(month);
  return { tab: "kk", user, from, to, f: kindFilter(kind) };
};
export const drillJadwal = (date: string, user = ""): KkDrill => ({ tab: "kk", user, jb: [date] });

export type ViewWrite = { key: string; value: unknown; set?: boolean };

/**
 * Kunci view-state yang ditulis untuk satu klik. Semua saringan lain di tabel tujuan dikosongkan (kata cari, centang,
 * filter kolom yang tidak disebut) supaya hasilnya persis angka yang diklik. Tab ditulis paling akhir.
 */
export function drillWrites(d: M10Drill): ViewWrite[] {
  if (d.tab === "gr") {
    return [
      { key: "mitra10:gr:from", value: "" }, { key: "mitra10:gr:to", value: "" },
      { key: `table:${GR_STATE}:f`, value: d.f }, { key: `table:${GR_STATE}:q`, value: "" },
      { key: `table:${GR_STATE}:sel`, value: new Set(), set: true },
      { key: "mitra10:tab", value: "gr" },
    ];
  }
  return [
    { key: "mitra10:kk:from", value: d.from ?? "" }, { key: "mitra10:kk:to", value: d.to ?? "" },
    { key: "mitra10:kk:user", value: d.user ?? "" }, { key: "mitra10:kk:jb", value: d.jb ?? null },
    { key: `table:${KK_STATE}:f`, value: d.f ?? {} }, { key: `table:${KK_STATE}:q`, value: "" },
    { key: `table:${KK_STATE}:sel`, value: new Set(), set: true },
    { key: "mitra10:tab", value: "kk" },
  ];
}
