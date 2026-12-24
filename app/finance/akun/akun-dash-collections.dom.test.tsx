// @vitest-environment happy-dom
// Fase 126: Akun & PIN › Akses menu — pilihan collection Dashboard Collection muncul saat menu itu dicentang.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

vi.mock("./actions", () => ({
  createAccount: vi.fn(async () => null), resetPin: vi.fn(async () => null),
  saveAccountMenus: vi.fn(async () => null), updateAccount: vi.fn(async () => null),
}));

import { AccountsView } from "./accounts-view";
import { aclGroups } from "@/lib/menu";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const roles = [{ id: "r-ctrl", name: "Controller", kind: "ctrl" }, { id: "r-coll", name: "Collection", kind: "coll" }];
const account = (menus: string[], dash: string[] | null, role = "r-ctrl") => ({
  accounts: [{ id: "u1", display_name: "Ulfa", collection_name: null, active: true, role_id: role, division: "ar", has_pin: true,
    pin_optional: false, chatbot_enabled: false, system_account: false, dash_collections: dash }],
  accountMenus: { u1: menus },
});
let host: HTMLDivElement, root: Root;
beforeEach(() => { host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const open = async (menus: string[], dash: string[] | null, role?: string) => {
  const a = account(menus, dash, role);
  await act(async () => {
    root.render(<AccountsView me="sa" roles={roles} accounts={a.accounts} groups={aclGroups()} accountMenus={a.accountMenus}
      roleMenus={{ "r-ctrl": [], "r-coll": [] }} collectionNames={["Letitia", "Yovita Ulfa"]} />);
  });
  await act(async () => { [...host.querySelectorAll("button")].find((b) => b.textContent === "Akses menu")!.click(); });
};
const form = () => host.querySelector<HTMLFormElement>("li form")!;
const box = (name: string, value?: string) =>
  form().querySelector<HTMLInputElement>(`input[name="${name}"]${value ? `[value="${value}"]` : ""}`);
const toggle = (el: HTMLInputElement) => act(async () => { el.click(); });

describe("Akun & PIN › collection Dashboard Collection", () => {
  it("muncul saat Dashboard Collection dicentang; nama terpilih ikut terkirim", async () => {
    await open([], null);
    expect(box("dash_all")).toBeNull();
    await toggle(box("menu", "dash.coll")!);
    expect(form().textContent).toContain("Collection di Dashboard Collection");
    await toggle(box("dash_coll", "Yovita Ulfa")!);
    const fd = new FormData(form());
    expect(fd.getAll("menu")).toContain("dash.coll");
    expect(fd.getAll("dash_coll")).toEqual(["Yovita Ulfa"]);
    expect(fd.get("dash_all")).toBeNull();
    await toggle(box("menu", "dash.coll")!);
    expect(box("dash_all")).toBeNull(); // centang dilepas → pilihan hilang lagi
  });

  it("Semua collection mematikan pilihan per nama; nama tersimpan di luar data tetap tampil", async () => {
    await open(["dash.coll"], ["Yovita Ulfa", "Ulfa Lama"]);
    expect(host.textContent).toContain("Dashboard: Yovita Ulfa, Ulfa Lama");
    expect(box("dash_coll", "Yovita Ulfa")!.checked).toBe(true);
    expect(box("dash_coll", "Ulfa Lama")!.checked).toBe(true);
    expect(form().textContent).toContain("(tidak ada di data)");
    await toggle(box("dash_all")!);
    const fd = new FormData(form());
    expect(fd.get("dash_all")).toBe("on");
    expect(fd.getAll("dash_coll")).toEqual([]);
  });

  it("ringkasan di baris akun: semua / belum dipilih", async () => {
    await open(["dash.coll"], ["*"]);
    expect(host.textContent).toContain("Dashboard: semua collection");
    expect(box("dash_all")!.checked).toBe(true);
    await act(async () => root.unmount());
    root = createRoot(host);
    await open(["dash.coll"], null);
    expect(host.textContent).toContain("Dashboard: belum pilih collection");
  });

  it("Fase 128: role Collection juga bisa diberi Dashboard Collection + pilihan collection", async () => {
    await open([], null, "r-coll");
    const dash = box("menu", "dash.coll")!;
    expect(dash.disabled).toBe(false);
    await toggle(dash);
    await toggle(box("dash_coll", "Yovita Ulfa")!);
    expect(new FormData(form()).getAll("dash_coll")).toEqual(["Yovita Ulfa"]);
  });
});
