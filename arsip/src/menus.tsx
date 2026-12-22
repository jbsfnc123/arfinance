// Menu yang dilayani arsip.tangki.space — path sama dengan di AR Workspace agar tautan lama cukup diganti host-nya.
import { lazy } from "react";
import { MENU_REGISTRY } from "@/lib/menu";
import { itemIcon, type AppIconSpec } from "@/lib/ui/app-icons";
import type { Me } from "./session";

export type ArsipRoute = { id: string; href: string; label: string; group: string; icon: AppIconSpec; View: React.ComponentType<{ me: Me }> };

const VIEWS: Record<string, React.ComponentType<{ me: Me }>> = {
  "rek.mutasi": lazy(() => import("@/app/(shell)/mutasi-bank/mutasi-view").then((m) => ({ default: () => <m.MutasiView /> }))),
  "lap.presentasi": lazy(() => import("@/app/(shell)/presentasi/deck-frame").then((m) => ({ default: ({ me }: { me: Me }) => <m.DeckFrame kind={me.kind} /> }))),
  "coll.payhist": lazy(() => import("@/app/(shell)/collection/history-pembayaran/history-view").then((m) => ({ default: () => <m.HistoryView /> }))),
};

export const ROUTES: ArsipRoute[] = MENU_REGISTRY.flatMap((g) =>
  g.children.filter((c) => VIEWS[c.id]).map((c) => ({ id: c.id, href: c.href, label: c.label, group: g.label, icon: itemIcon(g.id, c.id), View: VIEWS[c.id] })),
);

export const routeOf = (pathname: string) => ROUTES.find((r) => r.href === pathname.replace(/\/+$/, "") || pathname.startsWith(`${r.href}/`));
