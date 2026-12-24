// Fase 126: akses Dashboard Collection per collection. Fungsi murni.
// profiles.dash_collections: {'*'} = semua collection; daftar nama = hanya collection itu; null / kosong = tidak tampil data.
// Super Admin selalu semua. Perhitungan Dashboard berpusat pada target (closing-v1/summary.ts), jadi cukup target yang
// disaring; Aging, pembayaran, catatan & Jadwal Bayar tetap utuh (pencarian sisa/revisi harus melihat seluruh aging).
import type { ClosingSource } from "./closing";

export const ALL_COLLECTIONS = "*";
export type DashScope = { kind: "all" } | { kind: "none" } | { kind: "names"; names: string[] };

const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

export function dashScope(roleKind: string, dashCollections: readonly string[] | null | undefined): DashScope {
  if (roleKind === "sa") return { kind: "all" };
  const list = (dashCollections ?? []).map((s) => s.trim()).filter(Boolean);
  if (list.includes(ALL_COLLECTIONS)) return { kind: "all" };
  if (!list.length) return { kind: "none" };
  return { kind: "names", names: [...new Set(list)] };
}

/** Sumber periode yang hanya memuat target collection terpilih (scope "all" → sumber apa adanya). */
export function scopeSource(source: ClosingSource, scope: DashScope): ClosingSource {
  if (scope.kind === "all") return source;
  if (scope.kind === "none") return { ...source, targets: [] };
  const ok = new Set(scope.names.map(norm));
  return { ...source, targets: source.targets.filter((t) => ok.has(norm(t.collection_name))) };
}

/** Label chip header: "Collection: Yovita Ulfa" / "3 collection" (null bila semua). */
export function scopeLabel(scope: DashScope): string | null {
  if (scope.kind !== "names") return null;
  return scope.names.length === 1 ? `Collection: ${scope.names[0]}` : `${scope.names.length} collection`;
}

/** Nilai kolom yang disimpan dari form Akun & PIN: Semua → {'*'}; kosong → null. */
export function dashCollectionsValue(all: boolean, names: readonly string[]): string[] | null {
  if (all) return [ALL_COLLECTIONS];
  const list = [...new Set(names.map((s) => s.trim()).filter(Boolean))];
  return list.length ? list : null;
}

/** Ringkasan di baris akun: "Dashboard: semua collection" / "Dashboard: Yovita Ulfa, Letitia" / null bila belum diatur. */
export function dashCollectionsSummary(v: readonly string[] | null | undefined): string | null {
  const list = (v ?? []).filter(Boolean);
  if (!list.length) return null;
  return list.includes(ALL_COLLECTIONS) ? "Dashboard: semua collection" : `Dashboard: ${list.join(", ")}`;
}
