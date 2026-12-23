// Satu project Vercel melayani beberapa workspace; workspace ditentukan oleh host:
//   tangki.space / www.  → Finance Workspace (khusus Super Admin, route app/finance)
//   ar.tangki.space      → AR Workspace (route app/(shell), path apa adanya)
//   ap.tangki.space      → AP Workspace (route app/ap)
//   kolektor.tangki.space → Aplikasi Kolektor tanpa sidebar (route app/kolektor, login sendiri)
// Dev: finance.localhost:3000 / ap.localhost:3000 / kolektor.localhost:3000 / localhost:3000. Preview *.vercel.app = AR.

export type Workspace = "finance" | "ar" | "ap" | "kolektor";

export const ROOT_DOMAIN = "tangki.space";
export const WORKSPACE_HEADER = "x-workspace";

export const WORKSPACES: Record<Workspace, { label: string; icon: string; sub: string; desc: string }> = {
  finance: { label: "Finance Workspace", icon: "account_balance", sub: "", desc: "Portal & pengaturan pusat (Super Admin)" },
  ar: { label: "AR Workspace", icon: "request_quote", sub: "ar.", desc: "Piutang: collection, tukar faktur, faktur pajak, rekonsiliasi" },
  ap: { label: "AP Workspace", icon: "payments", sub: "ap.", desc: "Hutang usaha — modul menyusul" },
  kolektor: { label: "Aplikasi Kolektor", icon: "local_shipping", sub: "kolektor.", desc: "Tukar faktur kolektor di HP (tanpa menu)" },
};

const hostname = (host: string) => host.toLowerCase().split(":")[0];

export function workspaceFromHost(host: string | null | undefined): Workspace {
  const h = hostname(host ?? "");
  if (h === ROOT_DOMAIN || h === `www.${ROOT_DOMAIN}` || h === "finance.localhost") return "finance";
  if (h === `ap.${ROOT_DOMAIN}` || h === "ap.localhost") return "ap";
  if (h === `kolektor.${ROOT_DOMAIN}` || h === "kolektor.localhost") return "kolektor";
  return "ar";
}

export const isWorkspace = (v: unknown): v is Workspace => v === "finance" || v === "ar" || v === "ap" || v === "kolektor";

// Alamat workspace lain dari host yang sedang dipakai (produksi → https://…tangki.space, dev → *.localhost).
export function workspaceUrl(ws: Workspace, currentHost: string | null | undefined, path = "/") {
  const host = (currentHost ?? "").toLowerCase();
  const h = hostname(host);
  if (h === "localhost" || h.endsWith(".localhost")) {
    const port = host.includes(":") ? `:${host.split(":")[1]}` : "";
    const sub = { finance: "finance.", ar: "", ap: "ap.", kolektor: "kolektor." }[ws];
    return `http://${sub}localhost${port}${path}`;
  }
  return `https://${WORKSPACES[ws].sub}${ROOT_DOMAIN}${path}`;
}

// Path publik/statis tidak di-rewrite (login & auth dipakai bersama semua workspace).
// api: route handler (arsip Google Drive, cadangan) dipakai dari workspace mana pun — tidak di-rewrite per workspace.
const SHARED = /^\/(login|auth|api|_next)(\/|$)/;
const hasExtension = (p: string) => /\.[a-z0-9]+$/i.test(p.split("/").pop() ?? "");

export type Route = { kind: "next" } | { kind: "rewrite"; path: string } | { kind: "notfound" } | { kind: "moved"; ws: Workspace; path: string };

// Halaman admin pusat yang pindah dari AR ke Finance Workspace (fase 16).
const MOVED_TO_FINANCE: Record<string, string> = { "/pengaturan/akun": "/akun", "/pengaturan/acl": "/acl", "/pengaturan/database": "/database" };

// Host produksi *.tangki.space: cookie sesi dibagi, jadi login hanya lewat satu pintu (tangki.space).
export function isSharedHost(host: string | null | undefined) {
  const h = hostname(host ?? "");
  return h === ROOT_DOMAIN || h.endsWith(`.${ROOT_DOMAIN}`);
}

export function routeFor(ws: Workspace, pathname: string, shared = false): Route {
  // Login satu pintu di tangki.space — kecuali Aplikasi Kolektor yang punya halaman login sendiri (HP).
  if (shared && ws !== "finance" && ws !== "kolektor" && /^\/login(\/|$)/.test(pathname)) return { kind: "moved", ws: "finance", path: "/login" };
  if (SHARED.test(pathname) || hasExtension(pathname)) return { kind: "next" };
  if (ws === "ar") {
    if (MOVED_TO_FINANCE[pathname]) return { kind: "moved", ws: "finance", path: MOVED_TO_FINANCE[pathname] };
    return /^\/(finance|ap|kolektor)(\/|$)/.test(pathname) ? { kind: "notfound" } : { kind: "next" };
  }
  return { kind: "rewrite", path: `/${ws}${pathname === "/" ? "" : pathname}` };
}

// Cookie sesi bersama untuk semua *.tangki.space (login sekali). Nama baru sengaja dipakai agar
// cookie lama ar.tangki.space (host-only) diabaikan dan tidak ada dua sesi yang bentrok.
export const AUTH_COOKIE = "sb-tangki-auth";
// Sesi diingat browser 400 hari (batas maksimum browser) — tidak hilang saat browser/HP ditutup; token diperbarui
// otomatis oleh proxy, jadi pengguna tetap masuk sampai menekan Keluar.
export const AUTH_COOKIE_MAX_AGE = 400 * 24 * 60 * 60;
export function authCookieOptions(host: string | null | undefined) {
  const base = { name: AUTH_COOKIE, maxAge: AUTH_COOKIE_MAX_AGE, sameSite: "lax" as const, path: "/" };
  return isSharedHost(host) ? { ...base, domain: `.${ROOT_DOMAIN}`, secure: true } : base;
}

// Alamat login untuk request yang belum login: produksi → tangki.space/login?next=<asal>, dev → host sendiri.
export function loginUrl(host: string | null | undefined, from: string) {
  const base = isSharedHost(host) && workspaceFromHost(host) !== "kolektor" ? workspaceUrl("finance", host, "/login") : "/login";
  return `${base}?next=${encodeURIComponent(from)}`;
}

// `next` hanya diterima bila mengarah ke keluarga host yang sama (tangki.space / *.localhost) —
// mencegah open redirect. Mengembalikan workspace tujuan + URL, atau null.
// Tujuan akhir login: Aplikasi Kolektor tidak pernah diarahkan ke host lain (termasuk tangki.space).
export function staysOnKolektor(host: string | null | undefined, target: string) {
  if (workspaceFromHost(host) !== "kolektor") return target;
  try { return new URL(target).host === (host ?? "").toLowerCase() ? target : workspaceUrl("kolektor", host); } catch { return workspaceUrl("kolektor", host); }
}

// Dashboard AR (dashboard.tangki.space) — website terpisah; hak bukanya mengikuti menu, bukan divisi.
export const isDashboardUrl = (url: string) => {
  try { return new URL(url).hostname.toLowerCase() === `dashboard.${ROOT_DOMAIN}`; } catch { return false; }
};

export function parseNext(next: string | null | undefined, currentHost: string | null | undefined): { ws: Workspace; url: string } | null {
  if (!next) return null;
  let u: URL;
  try { u = new URL(next); } catch { return null; }
  const h = u.hostname.toLowerCase();
  const cur = hostname(currentHost ?? "");
  const prod = (h === ROOT_DOMAIN || h.endsWith(`.${ROOT_DOMAIN}`)) && u.protocol === "https:" && isSharedHost(cur);
  const dev = (h === "localhost" || h.endsWith(".localhost")) && (cur === "localhost" || cur.endsWith(".localhost"));
  if (!prod && !dev) return null;
  if (/\/login(\/|$)/.test(u.pathname)) return null;
  return { ws: workspaceFromHost(u.host), url: u.toString() };
}
