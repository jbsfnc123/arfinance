import { describe, expect, it } from "vitest";
import { ACL_MENU_IDS, DASHBOARD_MENU_IDS, HOME_ITEM, aclGroups, canEnterWorkspace, canOpenDashboard, homeWorkspace, MENU_REGISTRY, canAccess, findMenuById, findMenuByHref, firstAllowedHref, menusDiffer, navMenu, visibleMenu } from "./menu";

const item = (id: string) => MENU_REGISTRY.flatMap((g) => g.children).find((c) => c.id === id)!;

describe("ACL menu", () => {
  it("Super Admin melihat semua menu", () => {
    const total = MENU_REGISTRY.reduce((n, g) => n + g.children.length, 0);
    const seen = visibleMenu({ kind: "sa", allowed: new Set() }).reduce((n, g) => n + g.children.length, 0);
    expect(seen).toBe(total);
  });

  it("deny-by-default: user tanpa ACL tidak melihat apa pun", () => {
    expect(visibleMenu({ kind: "ctrl", allowed: new Set() })).toEqual([]);
  });

  it("menu 'sa' tetap tersembunyi walau ada di ACL controller", () => {
    expect(canAccess(item("set.update"), { kind: "coll", allowed: new Set(["set.update"]) })).toBe(false);
  });

  it("menu 'ctrl' tersembunyi untuk collection walau ada di ACL", () => {
    expect(canAccess(item("coll.case"), { kind: "coll", allowed: new Set(["coll.case"]) })).toBe(false);
    expect(canAccess(item("coll.case"), { kind: "ctrl", allowed: new Set(["coll.case"]) })).toBe(true);
  });

  it("Fase 128: Dashboard › Collection boleh untuk role Collection bila menunya dicentang", () => {
    expect(canAccess(item("dash.coll"), { kind: "coll", allowed: new Set(["dash.coll"]) })).toBe(true);
    expect(canAccess(item("dash.coll"), { kind: "coll", allowed: new Set() })).toBe(false);
  });

  it("ID submenu unik dan href internal unik", () => {
    const all = MENU_REGISTRY.flatMap((g) => g.children);
    expect(new Set(all.map((c) => c.id)).size).toBe(all.length);
    const internal = all.filter((c) => !c.external).map((c) => c.href);
    expect(new Set(internal).size).toBe(internal.length);
  });

  it("findMenuByHref menemukan route internal", () => {
    expect(findMenuByHref("/coretax")?.item.id).toBe("rek.coretax");
    expect(findMenuByHref("/tidak-ada")).toBeNull();
  });
});

describe("Beranda", () => {
  it("diatur lewat centang ACL, Super Admin selalu bisa", () => {
    expect(findMenuById("home")?.item).toBe(HOME_ITEM);
    expect(canAccess(HOME_ITEM, { kind: "sa", allowed: new Set() })).toBe(true);
    expect(canAccess(HOME_ITEM, { kind: "kurir", allowed: new Set(["home"]) })).toBe(true);
    expect(canAccess(HOME_ITEM, { kind: "ctrl", allowed: new Set(["dash.coll"]) })).toBe(false);
  });

  it("tanpa Beranda diarahkan ke menu internal pertama yang diizinkan", () => {
    expect(firstAllowedHref({ kind: "coll", allowed: new Set(["bill.detail", "coll.tagihan"]) })).toBe("/collection");
    expect(firstAllowedHref({ kind: "coll", allowed: new Set(["bill.detail"]) })).toBeNull();
    expect(firstAllowedHref({ kind: "coll", allowed: new Set() })).toBeNull();
  });
});

describe("akses workspace (divisi akun)", () => {
  const acc = (kind: string, division?: "ar" | "ap" | "both") => ({ kind, allowed: new Set<string>(), division });
  it("Super Admin semua; AR + AP boleh portal; divisi tunggal hanya workspace-nya", () => {
    for (const ws of ["finance", "ar", "ap"] as const) expect(canEnterWorkspace(ws, acc("sa", "ar"))).toBe(true);
    expect(canEnterWorkspace("finance", acc("ctrl", "both"))).toBe(true);
    expect(canEnterWorkspace("ap", acc("ctrl", "both"))).toBe(true);
    expect(canEnterWorkspace("finance", acc("coll", "ar"))).toBe(false);
    expect(canEnterWorkspace("ap", acc("coll", "ar"))).toBe(false);
    expect(canEnterWorkspace("ap", acc("ctrl", "ap"))).toBe(true);
    expect(canEnterWorkspace("ar", acc("ctrl", "ap"))).toBe(false);
    expect(canEnterWorkspace("ar", acc("kurir"))).toBe(true); // default divisi AR
  });
  it("tautan Dashboard AR: Super Admin atau pemegang menu Mutasi Bank / History Pembayaran", () => {
    expect(canOpenDashboard(acc("sa", "ar"))).toBe(true);
    expect(canOpenDashboard(acc("ctrl", "both"))).toBe(false);
    expect(canOpenDashboard({ kind: "ctrl", allowed: new Set(["rek.mutasi"]), division: "both" })).toBe(true);
    expect(canOpenDashboard({ kind: "coll", allowed: new Set(["coll.payhist"]) })).toBe(true);
    expect(canOpenDashboard({ kind: "coll", allowed: new Set(["coll.tagihan"]) })).toBe(false);
  });
  it("tujuan setelah login", () => {
    expect(homeWorkspace(acc("sa", "ap"))).toBe("finance");
    expect(homeWorkspace(acc("ctrl", "both"))).toBe("finance");
    expect(homeWorkspace(acc("coll", "ar"))).toBe("ar");
    expect(homeWorkspace(acc("ctrl", "ap"))).toBe("ap");
  });
  it("menu admin pusat tidak lagi di AR", () => {
    const ids = MENU_REGISTRY.flatMap((g) => g.children.map((c) => c.id));
    expect(ids).not.toContain("set.akun");
    expect(ids).not.toContain("set.acl");
    expect(ids).not.toContain("set.database");
  });
});

describe("akses Aplikasi Kolektor", () => {
  const acc = (kind: string, menus: string[], division: "ar" | "ap" | "both" = "ar") => ({ kind, allowed: new Set(menus), division });
  it("butuh menu Aplikasi Kolektor (apa pun divisinya); Kurir diarahkan ke kolektor", () => {
    expect(canEnterWorkspace("kolektor", acc("kurir", ["tukar.detail"]))).toBe(true);
    expect(canEnterWorkspace("kolektor", acc("ctrl", ["tukar.detail"], "ap"))).toBe(true);
    expect(canEnterWorkspace("kolektor", acc("coll", ["coll.tagihan"]))).toBe(false);
    expect(canEnterWorkspace("kolektor", acc("sa", []))).toBe(true);
    expect(homeWorkspace(acc("kurir", ["tukar.detail"]))).toBe("kolektor");
    expect(homeWorkspace(acc("kurir", []))).toBe("ar"); // tanpa menu kolektor tetap ke divisinya
    expect(homeWorkspace(acc("ctrl", ["tukar.detail"], "both"))).toBe("finance");
  });
});

describe("akses menu per akun", () => {
  it("checklist memuat Beranda & semua submenu tanpa duplikat", () => {
    const ids = aclGroups().flatMap((g) => g.items.map((i) => i.id));
    expect(ids).toContain("home");
    expect(ids).toContain("tukar.ekspedisi");
    expect(new Set(ids).size).toBe(ids.length);
    expect(ACL_MENU_IDS.has("home")).toBe(true);
  });
  it("menu Dashboard AR: bisa dicentang di Akun & PIN tetapi tidak di navigasi AR; Presentasi dihapus", () => {
    expect(DASHBOARD_MENU_IDS).toEqual(["rek.mutasi", "coll.payhist"]);
    for (const id of DASHBOARD_MENU_IDS) {
      expect(ACL_MENU_IDS.has(id)).toBe(true);
      expect(findMenuById(id)).toBeNull();
      expect(MENU_REGISTRY.flatMap((g) => g.children).some((c) => c.id === id)).toBe(false);
    }
    expect(ACL_MENU_IDS.has("lap.presentasi")).toBe(false);
    expect(findMenuByHref("/mutasi-bank")).toBeNull();
    expect(findMenuByHref("/presentasi")).toBeNull();
    expect(findMenuByHref("/collection/history-pembayaran")).toBeNull();
  });
  it("menusDiffer: urutan diabaikan, id tak dikenal diabaikan", () => {
    expect(menusDiffer(["home", "coll.tagihan"], ["coll.tagihan", "home"])).toBe(false);
    expect(menusDiffer(["home", "menu.lama"], ["home"])).toBe(false);
    expect(menusDiffer(["home"], ["home", "coll.tagihan"])).toBe(true);
    expect(menusDiffer(["home", "coll.case"], ["home", "coll.tagihan"])).toBe(true);
  });
});

describe("navMenu: semua menu tampil, yang tanpa akses ditandai locked", () => {
  const total = MENU_REGISTRY.reduce((n, g) => n + g.children.length, 0);
  const count = (gs: ReturnType<typeof navMenu>, locked: boolean) => gs.flatMap((g) => g.children).filter((c) => c.locked === locked).length;
  it("Super Admin: semua tampil, tidak ada yang terkunci", () => {
    const n = navMenu({ kind: "sa", allowed: new Set() });
    expect(n.map((g) => g.id)).toEqual(MENU_REGISTRY.map((g) => g.id));
    expect(count(n, false)).toBe(total);
    expect(n.some((g) => g.locked)).toBe(false);
  });
  it("akun biasa: urutan & jumlah sama dengan registry, terkunci sesuai canAccess (termasuk needs)", () => {
    const access = { kind: "coll", allowed: new Set(["coll.tagihan", "coll.case", "dash.coll", "tool.pdf"]) };
    const n = navMenu(access);
    expect(n.flatMap((g) => g.children).map((c) => c.id)).toEqual(MENU_REGISTRY.flatMap((g) => g.children).map((c) => c.id));
    for (const g of n) for (const c of g.children) expect(c.locked).toBe(!canAccess(c, access));
    expect(n.flatMap((g) => g.children).find((c) => c.id === "coll.case")!.locked).toBe(true); // butuh ctrl
    expect(n.flatMap((g) => g.children).find((c) => c.id === "dash.coll")!.locked).toBe(false);
    expect(count(n, false)).toBe(visibleMenu(access).reduce((k, g) => k + g.children.length, 0));
  });
  it("grup terkunci hanya bila semua submenunya terkunci", () => {
    const n = navMenu({ kind: "coll", allowed: new Set(["coll.tagihan"]) });
    expect(n.find((g) => g.id === "collection")!.locked).toBe(false);
    expect(n.find((g) => g.id === "tools")!.locked).toBe(true);
  });
});
