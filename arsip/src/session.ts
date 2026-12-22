// Sesi arsip = sesi Supabase bersama *.tangki.space (cookie sb-tangki-auth). Belum masuk → login satu pintu di
// tangki.space lalu kembali ke halaman ini. Panggilan /api/* membawa access token di header Authorization.
import { createClient } from "@/lib/supabase/client";
import { isSharedHost, loginUrl } from "@/lib/workspace";

export const supabase = createClient();

export type Me = { id: string; name: string; kind: string; menus: string[] };

export function goLogin(): never {
  // Produksi: login satu pintu di tangki.space lalu kembali ke sini. Lokal: SPA tidak punya halaman /login —
  // masuk dulu di AR Workspace lokal (http://localhost:3000); cookie localhost dipakai bersama antar port.
  if (!isSharedHost(window.location.host)) throw new Error("Belum masuk. Mode lokal: masuk dulu di AR Workspace (http://localhost:3000), lalu buka arsip lewat http://localhost.");
  window.location.replace(loginUrl(window.location.host, window.location.href));
  throw new Error("Mengalihkan ke halaman masuk…");
}

async function token(refresh = false): Promise<string | null> {
  if (refresh) {
    const { data } = await supabase.auth.refreshSession();
    return data.session?.access_token ?? null;
  }
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** fetch ke API arsip dengan token sesi; 401 → perbarui token sekali, masih gagal → ke halaman masuk. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  for (const refresh of [false, true]) {
    const t = await token(refresh);
    if (!t) goLogin();
    const res = await fetch(path, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${t}`, ...(init.body ? { "Content-Type": "application/json" } : {}) } });
    if (res.status === 401 && !refresh) continue;
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    if (res.status === 401) goLogin();
    if (!res.ok) throw new ApiError(res.status, body.error ?? `Galat ${res.status}`);
    return body as T;
  }
  throw new ApiError(401, "Sesi tidak valid");
}

export const loadMe = () => api<Me>("/api/me");
