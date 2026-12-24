// @vitest-environment happy-dom
// Fase 128: tab shell Dashboard Collection harus menerima scope yang sama dengan page.tsx (dulu tanpa scope → semua data).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

const h = vi.hoisted(() => ({ props: [] as Record<string, unknown>[] }));
vi.mock("next/dynamic", () => ({ default: () => (p: Record<string, unknown>) => { h.props.push(p); return null; } }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));

import { TabView, type TabCtx } from "./tab-views";
import { navMenu } from "@/lib/menu";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;
beforeEach(() => { h.props = []; host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const ctx = (menus: string[], kind = "coll"): TabCtx => ({
  menu: navMenu({ kind, allowed: new Set(menus), division: "ar" }), roleKind: kind, userName: "Ulfa", collection: null,
  dashScope: { kind: "names", names: ["Yovita Ulfa"] },
});

describe("TabView Dashboard Collection", () => {
  it("meneruskan scope akun ke DashboardView (role Collection dengan menu dicentang)", async () => {
    await act(async () => { root.render(<TabView path="/dashboard/collection" ctx={ctx(["dash.coll"])} />); });
    expect(h.props.at(-1)).toEqual({ scope: { kind: "names", names: ["Yovita Ulfa"] } });
  });

  it("tanpa menu Dashboard Collection → tidak ada akses", async () => {
    await act(async () => { root.render(<TabView path="/dashboard/collection" ctx={ctx([])} />); });
    expect(h.props).toEqual([]);
    expect(host.textContent).toMatch(/akses/i);
  });
});
