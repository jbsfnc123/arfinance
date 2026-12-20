import { describe, expect, it } from "vitest";
import { AGING_ORGS, DEFAULT_ORG, isDefaultOrg, normalizeOrgs, orgSearchText, orgShort, orgsFor, orgsLabel, toggleOrg } from "./org";

describe("Fase 112: Organization Aging", () => {
  it("normalisasi: hanya org dikenal, urutan baku, kosong → PT. Penguin Trading", () => {
    expect(normalizeOrgs(["PT. Penguin Yakin Terjamin", "x", DEFAULT_ORG, DEFAULT_ORG])).toEqual([DEFAULT_ORG, "PT. Penguin Yakin Terjamin"]);
    expect(normalizeOrgs([])).toEqual([DEFAULT_ORG]);
    expect(normalizeOrgs(undefined)).toEqual([DEFAULT_ORG]);
    expect(normalizeOrgs("PT. Penguin Trading")).toEqual([DEFAULT_ORG]);
  });

  it("teks cari Jaspersoft & label ringkas", () => {
    expect(AGING_ORGS.map(orgSearchText)).toEqual(["Penguin Trading", "Penguin Trans Nusantara", "Penguin Yakin Terjamin"]);
    expect(AGING_ORGS.map(orgShort)).toEqual(["Trading", "Trans Nusantara", "Yakin Terjamin"]);
    expect(orgsLabel(["PT. Penguin Trans Nusantara", DEFAULT_ORG])).toBe("Trading + Trans Nusantara");
  });

  it("centang/lepas org: minimal satu tetap terpilih", () => {
    expect(toggleOrg(undefined, "PT. Penguin Yakin Terjamin")).toEqual([DEFAULT_ORG, "PT. Penguin Yakin Terjamin"]);
    expect(toggleOrg([DEFAULT_ORG, "PT. Penguin Yakin Terjamin"], DEFAULT_ORG)).toEqual(["PT. Penguin Yakin Terjamin"]);
    expect(toggleOrg([DEFAULT_ORG], DEFAULT_ORG)).toEqual([DEFAULT_ORG]);
  });

  it("org utama", () => {
    expect(isDefaultOrg(DEFAULT_ORG)).toBe(true);
    expect(isDefaultOrg(undefined)).toBe(true);
    expect(isDefaultOrg("PT. Penguin Trans Nusantara")).toBe(false);
  });
});

describe("Fase 117: pilihan Organization mengikuti collection", () => {
  const TN = "PT. Penguin Trans Nusantara", YT = "PT. Penguin Yakin Terjamin";
  const by = { [DEFAULT_ORG]: new Set(["Letitia", "Yovita"]), [TN]: new Set(["Letitia", "Yovita"]), [YT]: new Set(["Yovita"]) };

  it("hanya org yang punya tagihan collection itu, urutan baku", () => {
    expect(orgsFor("Letitia", by, DEFAULT_ORG)).toEqual([DEFAULT_ORG, TN]);
    expect(orgsFor("Yovita", by, DEFAULT_ORG)).toEqual([DEFAULT_ORG, TN, YT]);
  });
  it("belum memilih collection: org yang punya data", () => {
    expect(orgsFor("", by, DEFAULT_ORG)).toEqual([DEFAULT_ORG, TN, YT]);
    expect(orgsFor("", { ...by, [YT]: new Set<string>() }, DEFAULT_ORG)).toEqual([DEFAULT_ORG, TN]);
  });
  it("data org lain belum/gagal termuat: PT. Penguin Trading + org yang sedang dibuka", () => {
    expect(orgsFor("Letitia", {}, DEFAULT_ORG)).toEqual([DEFAULT_ORG]);
    expect(orgsFor("Letitia", {}, YT)).toEqual([DEFAULT_ORG, YT]);
  });
});
