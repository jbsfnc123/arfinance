// Fase 97 — Import to BOT juga dikirim langsung ke AR Bot lokal di PC ini (http://127.0.0.1, port 39271–39275).
// AR Bot hanya menerima jalur /api/link/* dari Origin AR Workspace yang terdaftar. Chrome/Edge bisa meminta izin
// "akses perangkat di jaringan lokal" saat pertama kali — pilih Izinkan. Kegagalan di sini tidak menggagalkan Import to BOT.
import type { PoRow } from "@/lib/modules/m10/faktur";

export const ARBOT_PORTS = [39271, 39272, 39273, 39274, 39275];
const PORT_KEY = "arbot:local-port";

export type LocalLinkResult = { rows: number; matched: number; fakturItems: number; invoices: number; at: string };
export type LocalSend =
  | { status: "ok"; port: number; result: LocalLinkResult }
  | { status: "offline" }
  | { status: "error"; message: string };

type Fetch = typeof fetch;
type Store = { get(): string | null; set(v: string): void };
const sessionStore: Store = {
  get: () => { try { return sessionStorage.getItem(PORT_KEY); } catch { return null; } },
  set: (v) => { try { sessionStorage.setItem(PORT_KEY, v); } catch { /* diblokir */ } },
};

/** Cari port AR Bot yang hidup (port terakhir dicoba dulu, lalu semua port paralel). null = tidak terbuka. */
export async function findArBot(f: Fetch = fetch, store: Store = sessionStore, timeoutMs = 1500): Promise<number | null> {
  const ping = async (port: number) => {
    const r = await f(`http://127.0.0.1:${port}/api/link/ping`, { signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
    const j = r.ok ? await r.json() as { ok?: boolean; app?: string } : null;
    if (!j?.ok || j.app !== "AR Bot") throw new Error("bukan AR Bot");
    return port;
  };
  const last = Number(store.get());
  if (ARBOT_PORTS.includes(last)) { try { return await ping(last); } catch { /* lanjut cari */ } }
  try {
    const port = await Promise.any(ARBOT_PORTS.map(ping));
    store.set(String(port));
    return port;
  } catch { return null; }
}

/** Kirim data PO ke AR Bot lokal: diterapkan otomatis seperti Excel PO (daftar faktur + sheet Invoice). */
export async function sendToLocalArBot(rows: PoRow[], f: Fetch = fetch, store: Store = sessionStore): Promise<LocalSend> {
  const port = await findArBot(f, store);
  if (port === null) return { status: "offline" };
  try {
    const r = await f(`http://127.0.0.1:${port}/api/link/po`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rows }), signal: AbortSignal.timeout(15000),
    });
    const j = await r.json().catch(() => ({})) as LocalLinkResult & { error?: string };
    if (!r.ok) return { status: "error", message: j.error ?? `HTTP ${r.status}` };
    return { status: "ok", port, result: j };
  } catch (e) {
    return { status: "error", message: (e as Error).message };
  }
}

/** Teks toast tombol Import to AR BOT (Fase 98). */
export function localSendText(s: LocalSend) {
  if (s.status === "ok") {
    const r = s.result;
    return `${r.invoices.toLocaleString("id-ID")} invoice dikirim ke AR Bot lokal${r.fakturItems ? ` · ${r.matched} cocok dengan PDF faktur` : ""}.`;
  }
  if (s.status === "offline") return "AR Bot tidak ditemukan di PC ini — buka aplikasi AR Bot lalu coba lagi (Chrome/Edge: izinkan akses jaringan lokal bila diminta).";
  return `Import to AR BOT gagal: ${s.message}`;
}
