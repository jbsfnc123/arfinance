// Kerangka arsip.tangki.space: Top bar kaca (gaya AR Workspace) + tab menu arsip yang boleh dibuka akun ini.
import { Suspense, useCallback, useEffect, useState, type MouseEvent } from "react";
import { AppIcon, Icon } from "@/components/icons";
import { ToastProvider } from "@/components/toast";
import { ThemeToggle } from "@/components/theme-toggle";
import { PrefsSync } from "@/components/prefs-sync";
import { btnGhost, btnPrimary, card } from "@/components/ui";
import { workspaceIcon } from "@/lib/ui/app-icons";
import { workspaceUrl } from "@/lib/workspace";
import { ROUTES, routeOf, type ArsipRoute } from "./menus";
import { loadMe, type Me } from "./session";

const AR_HOME = () => workspaceUrl("ar", window.location.host);

function navigate(href: string, replace = false) {
  if (window.location.pathname === href) return;
  window.history[replace ? "replaceState" : "pushState"](null, "", href);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function usePath() {
  const [path, setPath] = useState(() => window.location.pathname);
  useEffect(() => {
    const on = () => setPath(window.location.pathname);
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);
  return path;
}

export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const path = usePath();

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    loadMe().then((m) => { if (live) { setMe(m); setError(null); } }).catch((e: Error) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [attempt]);
  const load = useCallback(() => { setError(null); setAttempt((n) => n + 1); }, []);

  const allowed = ROUTES.filter((r) => me?.menus.includes(r.id));
  const route = routeOf(path);
  const firstHref = allowed[0]?.href;

  // "/" atau alamat tak dikenal → menu pertama yang boleh dibuka.
  useEffect(() => {
    if (me && !route && firstHref) navigate(firstHref, true);
  }, [me, route, firstHref]);

  useEffect(() => {
    document.title = route ? `${route.label} — Arsip AR Workspace` : "Arsip — AR Workspace";
  }, [route]);

  return (
    <ToastProvider>
      <PrefsSync />
      <div className="flex h-dvh flex-col">
        <TopBar me={me} routes={allowed} current={route} />
        <main className="min-w-0 flex-1 overflow-auto px-4 pt-4 md:px-6 md:pt-5" style={{ paddingBottom: 24 }}>
          {error ? <Notice icon="error" title="Arsip gagal dimuat" text={error} action={<button type="button" className={btnPrimary} onClick={load}>Coba lagi</button>} />
            : !me ? <Loading />
            : !allowed.length ? <Notice icon="lock" title="Belum ada akses" text="Akun Anda tidak memiliki akses ke menu arsip (Mutasi Bank, Presentasi AR, History Pembayaran BP). Minta Super Admin mencentang menu tersebut di Akun & PIN." action={<a className={btnGhost} href={AR_HOME()}>Kembali ke AR Workspace</a>} />
            : route && !allowed.includes(route) ? <Notice icon="lock" title="Tidak memiliki akses" text={`Akun Anda tidak memiliki akses ke ${route.label}.`} action={<button type="button" className={btnGhost} onClick={() => navigate(firstHref!)}>Buka menu lain</button>} />
            : route ? <Suspense fallback={<Loading />}><route.View key={route.id} me={me} /></Suspense>
            : <Loading />}
        </main>
      </div>
    </ToastProvider>
  );
}

function TopBar({ me, routes, current }: { me: Me | null; routes: ArsipRoute[]; current: ArsipRoute | undefined }) {
  const go = (e: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    navigate(href);
  };
  return (
    <header className="glass-soft sticky top-0 z-(--z-topbar) flex h-[var(--topbar-h)] shrink-0 items-center gap-2 border-x-0 border-t-0 px-3 text-[13px]">
      <a href={AR_HOME()} title="Kembali ke AR Workspace" className="flex shrink-0 items-center gap-2">
        <AppIcon spec={{ ...workspaceIcon("ar"), glyph: "inventory" }} size={22} />
        <span className="hidden font-semibold tracking-tight sm:inline">Arsip</span>
      </a>
      <nav aria-label="Menu arsip" className="ml-1 flex min-w-0 items-center gap-0.5 overflow-x-auto">
        {routes.map((r) => {
          const on = r === current;
          return (
            <a key={r.id} href={r.href} onClick={(e) => go(e, r.href)} aria-current={on ? "page" : undefined} title={`${r.group} › ${r.label}`}
              className={`flex h-7 shrink-0 items-center gap-1.5 rounded-[8px] px-2 transition-colors ${on ? "bg-fg/12 font-medium text-fg" : "text-fg-2 hover:bg-fg/8 hover:text-fg"}`}>
              <AppIcon spec={r.icon} size={18} />
              <span className={`whitespace-nowrap ${on ? "" : "sr-only sm:not-sr-only"}`}>{r.label}</span>
            </a>
          );
        })}
      </nav>
      <div className="ml-auto flex shrink-0 items-center gap-1">
        {me && <span className="hidden max-w-40 truncate text-fg-2 md:inline" title={me.name}>{me.name}</span>}
        <ThemeToggle className="!h-8 !w-8" />
        <a href={AR_HOME()} className="flex h-8 items-center gap-1 rounded-[8px] px-2 text-fg-2 hover:bg-fg/8 hover:text-fg" title="Kembali ke AR Workspace">
          <Icon name="apps" size={18} /><span className="hidden lg:inline">AR Workspace</span>
        </a>
      </div>
    </header>
  );
}

function Loading() {
  return (
    <div className="flex h-60 items-center justify-center gap-2 text-[13px] text-fg-2" role="status">
      <Icon name="refresh" size={18} className="animate-spin" /> Memuat…
    </div>
  );
}

function Notice({ icon, title, text, action }: { icon: string; title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className={`${card} mx-auto mt-10 max-w-lg p-6 text-center`}>
      <Icon name={icon} size={28} className="mx-auto text-fg-2" />
      <h1 className="mt-3 text-[15px] font-semibold">{title}</h1>
      <p className="mt-1 text-[13px] text-fg-2">{text}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}
