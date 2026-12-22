// Otentikasi arsip.tangki.space: tidak ada login sendiri. Klien mengirim access token Supabase (sesi bersama
// *.tangki.space) di header Authorization. Token diverifikasi LOKAL dengan kunci publik ES256 dari JWKS Supabase
// (sama seperti getClaims di AR Workspace), lalu profil + role + menu akun dibaca dengan token itu (RLS Supabase).
import { canAccess, isDivision, MENU_REGISTRY, type Access, type MenuItem } from "../../../lib/menu";

export type ArsipMenu = "rek.mutasi" | "lap.presentasi" | "coll.payhist";
export const ARSIP_MENUS: ArsipMenu[] = ["rek.mutasi", "lap.presentasi", "coll.payhist"];

export class AuthError extends Error {
  constructor(public status: 401 | 403, message: string) { super(message); }
}

export type Claims = { sub: string; exp: number; iss?: string; aud?: string | string[]; role?: string; [k: string]: unknown };
type Jwk = JsonWebKey & { kid?: string; alg?: string };
type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

const JWKS_TTL_MS = 10 * 60 * 1000;
let jwks: { url: string; at: number; keys: Jwk[] } | null = null;
const keyCache = new Map<string, CryptoKey>();

const enc = new TextEncoder();
function b64urlBytes(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const b64urlJson = <T>(s: string): T => JSON.parse(new TextDecoder().decode(b64urlBytes(s))) as T;

async function loadJwks(url: string, fetcher: Fetcher, force: boolean): Promise<Jwk[]> {
  if (!force && jwks && jwks.url === url && Date.now() - jwks.at < JWKS_TTL_MS) return jwks.keys;
  const res = await fetcher(url);
  if (!res.ok) throw new Error(`JWKS gagal dimuat (${res.status})`);
  const body = (await res.json()) as { keys?: Jwk[] };
  jwks = { url, at: Date.now(), keys: body.keys ?? [] };
  return jwks.keys;
}

async function importKey(jwk: Jwk): Promise<CryptoKey> {
  const id = `${jwk.kid ?? ""}:${jwk.x ?? ""}`;
  let k = keyCache.get(id);
  if (!k) {
    k = await crypto.subtle.importKey("jwk", { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    keyCache.set(id, k);
  }
  return k;
}

/** Verifikasi JWT ES256 Supabase. Gagal → AuthError 401 dengan pesan yang aman ditampilkan. */
export async function verifyJwt(token: string, opts: { supabaseUrl: string; fetcher?: Fetcher; now?: number }): Promise<Claims> {
  const fetcher = opts.fetcher ?? fetch;
  const parts = token.split(".");
  if (parts.length !== 3) throw new AuthError(401, "Token tidak valid");
  let header: { alg?: string; kid?: string };
  let claims: Claims;
  try { header = b64urlJson(parts[0]); claims = b64urlJson(parts[1]); } catch { throw new AuthError(401, "Token tidak valid"); }
  if (header.alg !== "ES256") throw new AuthError(401, "Algoritma token tidak didukung");

  const url = `${opts.supabaseUrl}/auth/v1/.well-known/jwks.json`;
  const pick = (keys: Jwk[]) => keys.find((k) => k.kty === "EC" && (!header.kid || k.kid === header.kid));
  let jwk = pick(await loadJwks(url, fetcher, false));
  if (!jwk) jwk = pick(await loadJwks(url, fetcher, true)); // kunci baru (rotasi) → muat ulang sekali
  if (!jwk) throw new AuthError(401, "Kunci token tidak dikenal");

  const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, await importKey(jwk), b64urlBytes(parts[2]), enc.encode(`${parts[0]}.${parts[1]}`));
  if (!ok) throw new AuthError(401, "Tanda tangan token tidak valid");

  const now = Math.floor((opts.now ?? Date.now()) / 1000);
  if (typeof claims.exp !== "number" || claims.exp <= now) throw new AuthError(401, "Sesi kedaluwarsa, muat ulang halaman");
  if (claims.iss && claims.iss !== `${opts.supabaseUrl}/auth/v1`) throw new AuthError(401, "Penerbit token tidak dikenal");
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes("authenticated")) throw new AuthError(401, "Token bukan sesi pengguna");
  if (!claims.sub) throw new AuthError(401, "Token tanpa pengguna");
  return claims;
}

export type Viewer = { id: string; name: string; kind: string; access: Access; menus: ArsipMenu[] };

type ProfileRow = { active: boolean; display_name: string | null; division: string | null; role: { kind: string } | null; menus: { submenu_id: string }[] | null };

const ITEMS: Record<ArsipMenu, MenuItem> = Object.fromEntries(
  MENU_REGISTRY.flatMap((g) => g.children).filter((c) => (ARSIP_MENUS as string[]).includes(c.id)).map((c) => [c.id, c]),
) as Record<ArsipMenu, MenuItem>;

/** Menu arsip yang boleh dibuka akun ini (aturan sama dengan AR Workspace: canAccess di lib/menu.ts). */
export function arsipMenusFor(access: Access): ArsipMenu[] {
  return ARSIP_MENUS.filter((id) => ITEMS[id] && canAccess(ITEMS[id], access));
}

const VIEWER_TTL_MS = 60 * 1000;
const viewers = new Map<string, { at: number; v: Viewer }>();

/** Profil, role, dan menu akun dibaca dari Supabase memakai token pengguna (RLS). Disimpan 60 dtk per token. */
export async function loadViewer(token: string, claims: Claims, env: { SUPABASE_URL: string; SUPABASE_PUBLISHABLE_KEY: string }, fetcher: Fetcher = fetch): Promise<Viewer> {
  const hit = viewers.get(token);
  if (hit && Date.now() - hit.at < VIEWER_TTL_MS) return hit.v;
  const q = `select=active,display_name,division,role:roles(kind),menus:profile_menus(submenu_id)&id=eq.${encodeURIComponent(claims.sub)}`;
  const res = await fetcher(`${env.SUPABASE_URL}/rest/v1/profiles?${q}`, {
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}`, Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Profil gagal dibaca (${res.status})`);
  const rows = (await res.json()) as ProfileRow[];
  const p = rows[0];
  if (!p || !p.active || !p.role) throw new AuthError(403, "Akun tidak aktif");
  const access: Access = {
    kind: p.role.kind,
    allowed: new Set((p.menus ?? []).map((m) => m.submenu_id)),
    division: isDivision(p.division) ? p.division : "ar",
  };
  const v: Viewer = { id: claims.sub, name: p.display_name ?? "", kind: p.role.kind, access, menus: arsipMenusFor(access) };
  if (viewers.size > 500) viewers.clear();
  viewers.set(token, { at: Date.now(), v });
  return v;
}

/** Ambil token dari header "Authorization: Bearer …". */
export function bearer(req: Request): string | null {
  const h = req.headers.get("Authorization") ?? "";
  const m = /^Bearer\s+(.+)$/i.exec(h);
  return m ? m[1].trim() : null;
}

/** Tolak bila akun tidak punya menu ini. */
export function requireMenu(v: Viewer, menu: ArsipMenu) {
  if (!v.menus.includes(menu)) throw new AuthError(403, "Anda tidak memiliki akses ke menu ini");
}

/** Dipakai tes. */
export function resetAuthCaches() { jwks = null; keyCache.clear(); viewers.clear(); }
