// Fase 112: Aging per Organization (Jaspersoft "Aging Detail" › Organization).
// PT. Penguin Trading = Aging utama (tabel ar_aging_*; dipakai semua menu). Organization lain disimpan
// terpisah (ar_aging_org_*) dan hanya tampil di Collection › Daftar Tagihan (hanya lihat).

export const DEFAULT_ORG = "PT. Penguin Trading";
export const AGING_ORGS = [DEFAULT_ORG, "PT. Penguin Trans Nusantara", "PT. Penguin Yakin Terjamin"] as const;
export type AgingOrg = (typeof AGING_ORGS)[number];

export const isAgingOrg = (v: unknown): v is AgingOrg => typeof v === "string" && (AGING_ORGS as readonly string[]).includes(v);
/** Organization utama (atau kosong = utama). */
export const isDefaultOrg = (org: string | null | undefined) => !org || org === DEFAULT_ORG;

/** Nama pendek tanpa "PT. " — teks yang diketik di dropdown Organization Jaspersoft & label ringkas. */
export const orgShort = (org: string) => org.replace(/^PT\.?\s*/i, "").replace(/^Penguin\s+/i, "");
export const orgSearchText = (org: string) => org.replace(/^PT\.?\s*/i, "");

/** Daftar Organization valid, urutan baku, tanpa duplikat; kosong → [PT. Penguin Trading]. */
export function normalizeOrgs(list: unknown): AgingOrg[] {
  const set = new Set(Array.isArray(list) ? list.filter(isAgingOrg) : []);
  const out = AGING_ORGS.filter((o) => set.has(o));
  return out.length ? out : [DEFAULT_ORG];
}

/** Centang/lepas satu org (minimal satu tetap terpilih). */
export function toggleOrg(list: unknown, org: AgingOrg): AgingOrg[] {
  const cur = normalizeOrgs(list);
  if (!cur.includes(org)) return normalizeOrgs([...cur, org]);
  const next = cur.filter((o) => o !== org);
  return next.length ? next : cur;
}

/** Label ringkas daftar org, mis. "Trading + Trans Nusantara". */
export const orgsLabel = (orgs: readonly string[]) => normalizeOrgs(orgs).map(orgShort).join(" + ");

/** Collection yang punya tagihan per Organization; org yang datanya belum/tidak termuat = tidak ada di peta. */
export type OrgCollections = Partial<Record<AgingOrg, ReadonlySet<string>>>;

/**
 * Fase 117: pilihan Organization untuk satu collection = hanya org yang punya tagihan collection itu (collection kosong
 * = org yang punya data apa pun). Org yang sedang dibuka selalu ikut; PT. Penguin Trading ikut selama datanya belum termuat.
 */
export function orgsFor(coll: string, by: OrgCollections, active: AgingOrg): AgingOrg[] {
  return AGING_ORGS.filter((o) => {
    if (o === active) return true;
    const names = by[o];
    if (!names) return o === DEFAULT_ORG;
    return coll ? names.has(coll) : names.size > 0;
  });
}
