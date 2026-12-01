// Fase 97–99 — Import to AR BOT: kirim langsung ke AR Bot lokal di PC ini (http://127.0.0.1, port 39271–39275).
// AR Bot hanya menerima jalur /api/link/* dari Origin AR Workspace yang terdaftar.
// Fase 99: Chrome/Edge (Local Network Access) MENAHAN permintaan situs publik ke 127.0.0.1 sampai user menjawab pertanyaan
// izin "akses aplikasi di perangkat ini". Ping pertama karena itu diberi batas waktu panjang (jangan dibatalkan sebelum user
// sempat klik Izinkan); izin yang ditolak dikenali lewat navigator.permissions → status "blocked" + langkah membukanya.
import type { PoRow } from "@/lib/modules/m10/faktur";

export const ARBOT_PORTS = [39271, 39272, 39273, 39274, 39275];
const PORT_KEY = "arbot:local-port";
/** Batas tunggu ping pertama — cukup lama untuk menjawab pertanyaan izin browser. */
export const PROMPT_WAIT_MS = 60_000;

export type LocalLinkResult = { rows: number; matched: number; fakturItems: number; invoices: number; at: string };
export type LocalSend =
  | { status: "ok"; port: number; result: LocalLinkResult }
  | { status: "offline" }
  | { status: "blocked" }
  | { status: "unanswered" }
  | { status: "error"; message: string };
export type LinkPermission = "granted" | "prompt" | "denied" | "unknown";

type Fetch = typeof fetch;
type Store = { get(): string | null; set(v: string): void };
const sessionStore: Store = {
  get: () => { try { return sessionStorage.getItem(PORT_KEY); } catch { return null; } },
  set: (v) => { try { sessionStorage.setItem(PORT_KEY, v); } catch { /* diblokir */ } },
};
type PermQuery = (name: string) => Promise<{ state: string }>;
const browserPerm: PermQuery = (name) => navigator.permissions.query({ name } as unknown as PermissionDescriptor);

/** Status izin akses 127.0.0.1 dari halaman ini (Chrome: "loopback-network"; versi lain: "local-network-access"). */
export async function linkPermission(q: PermQuery = browserPerm): Promise<LinkPermission> {
  for (const name of ["loopback-network", "local-network-access"]) {
    try {
      const s = (await q(name)).state;
      if (s === "granted" || s === "prompt" || s === "denied") return s;
    } catch { /* nama izin tidak dikenal browser ini */ }
  }
  return "unknown";
}

export type FindOpts = { fetch?: Fetch; store?: Store; firstTimeoutMs?: number; timeoutMs?: number };

/**
 * Cari port AR Bot. Port utama (terakhir dipakai, atau 39271) dulu dengan batas waktu panjang — permintaan bisa ditahan
 * browser selama pertanyaan izin tampil. Bila gagal (setelah izin ada, port tertutup gagal seketika) baru port lain paralel.
 */
export async function findArBot(o: FindOpts = {}): Promise<number | null> {
  const f = o.fetch ?? fetch, store = o.store ?? sessionStore;
  const ping = async (port: number, ms: number) => {
    const r = await f(`http://127.0.0.1:${port}/api/link/ping`, { signal: AbortSignal.timeout(ms), cache: "no-store" });
    const j = r.ok ? await r.json() as { ok?: boolean; app?: string } : null;
    if (!j?.ok || j.app !== "AR Bot") throw new Error("bukan AR Bot");
    return port;
  };
  const last = Number(store.get());
  const first = ARBOT_PORTS.includes(last) ? last : ARBOT_PORTS[0];
  try { return await ping(first, o.firstTimeoutMs ?? PROMPT_WAIT_MS); } catch { /* lanjut cari port lain */ }
  try {
    const port = await Promise.any(ARBOT_PORTS.filter((p) => p !== first).map((p) => ping(p, o.timeoutMs ?? 3000)));
    store.set(String(port));
    return port;
  } catch { return null; }
}

export type SendOpts = FindOpts & { perm?: PermQuery; onWaiting?: () => void };

/** Kirim data PO ke AR Bot lokal: diterapkan otomatis seperti Excel PO (daftar faktur + sheet Invoice). */
export async function sendToLocalArBot(rows: PoRow[], o: SendOpts = {}): Promise<LocalSend> {
  const f = o.fetch ?? fetch;
  const before = await linkPermission(o.perm);
  if (before === "denied") return { status: "blocked" };
  if (before === "prompt") o.onWaiting?.();
  const port = await findArBot(o);
  if (port === null) {
    const after = await linkPermission(o.perm);
    if (after === "denied") return { status: "blocked" };
    // Pertanyaan izin tidak dijawab (atau ditutup) — bukan berarti AR Bot tertutup.
    if (before === "prompt" && after === "prompt") return { status: "unanswered" };
    return { status: "offline" };
  }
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

/** Langkah membuka izin yang pernah ditolak (PWA & tab browser). */
export const UNBLOCK_HELP = "Browser memblokir akses AR Workspace ke aplikasi di PC ini. Buka izinnya: di PWA klik menu ⋮ di bilah judul › Info aplikasi / Setelan situs; di tab browser klik ikon di kiri bilah alamat › Setelan situs — lalu ubah \"Aplikasi di perangkat ini\" / \"Jaringan lokal\" menjadi Izinkan, muat ulang halaman, dan coba lagi.";

/** Teks toast tombol Import to AR BOT (Fase 98). */
export function localSendText(s: LocalSend) {
  if (s.status === "ok") {
    const r = s.result;
    return `${r.invoices.toLocaleString("id-ID")} invoice dikirim ke AR Bot lokal${r.fakturItems ? ` · ${r.matched} cocok dengan PDF faktur` : ""}.`;
  }
  if (s.status === "blocked") return UNBLOCK_HELP;
  if (s.status === "unanswered") return "Izin belum diberikan — saat browser menanyakan akses ke aplikasi di perangkat ini, pilih Izinkan, lalu tekan Import to AR BOT lagi.";
  if (s.status === "offline") return "AR Bot tidak ditemukan di PC ini — buka aplikasi AR Bot lalu coba lagi (Chrome/Edge: izinkan akses jaringan lokal bila diminta).";
  return `Import to AR BOT gagal: ${s.message}`;
}
