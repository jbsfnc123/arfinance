// Fase 97–99: kirim Import to AR BOT ke AR Bot lokal — cari port, izin jaringan lokal browser, offline, galat 409.
import { afterEach, describe, expect, it, vi } from "vitest";
import { findArBot, linkPermission, localSendText, PROMPT_WAIT_MS, sendToLocalArBot, UNBLOCK_HELP } from "./arbot-local";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const mem = () => { let v: string | null = null; return { get: () => v, set: (x: string) => { v = x; } }; };
const perm = (state: string) => async () => ({ state });
const ROWS = [{ invoice: "INV-1", no_po: "PO1", no_sj: "SJ1", open_amt: 10 }];

/** AR Bot "hidup" di port tertentu; port lain menolak koneksi. */
const fake = (alive: number, po: () => Response = () => json(200, { rows: 1, matched: 0, fakturItems: 0, invoices: 1, at: "x" })) =>
  vi.fn(async (url: string | URL | Request) => {
    const u = new URL(String(url));
    if (Number(u.port) !== alive) throw new TypeError("Failed to fetch");
    return u.pathname === "/api/link/ping" ? json(200, { ok: true, app: "AR Bot", version: "1" }) : po();
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;

afterEach(() => { vi.useRealTimers(); });

describe("AR Bot lokal", () => {
  it("port utama dulu; mati → port lain dipakai & diingat", async () => {
    const f = fake(39272), store = mem();
    expect(await findArBot({ fetch: f, store })).toBe(39272);
    expect(String(f.mock.calls[0][0])).toContain(":39271/");
    expect(store.get()).toBe("39272");
    const r = await sendToLocalArBot(ROWS, { fetch: f, store, perm: perm("granted") });
    expect(r).toMatchObject({ status: "ok", port: 39272, result: { invoices: 1 } });
    expect(String(f.mock.calls.at(-2)![0])).toContain(":39272/api/link/ping"); // port terakhir dicoba pertama
    const post = f.mock.calls.find((c) => String(c[0]).endsWith("/api/link/po"))!;
    expect(JSON.parse(String((post[1] as RequestInit).body))).toEqual({ rows: ROWS });
    expect(localSendText(r)).toBe("1 invoice dikirim ke AR Bot lokal.");
  });
  it("ping pertama ditahan browser (pertanyaan izin) tidak dibatalkan sebelum user menjawab", async () => {
    vi.useFakeTimers();
    let release!: () => void;
    const f = vi.fn((url: string | URL | Request, init?: RequestInit) => new Promise<Response>((resolve, reject) => {
      if (!String(url).includes(":39271/")) { reject(new TypeError("Failed to fetch")); return; }
      init?.signal?.addEventListener("abort", () => reject(new DOMException("timeout", "TimeoutError")));
      release = () => resolve(json(200, { ok: true, app: "AR Bot" }));
    })) as unknown as typeof fetch;
    const p = findArBot({ fetch: f, store: mem() });
    await vi.advanceTimersByTimeAsync(20_000); // user masih membaca pertanyaan izin
    release();
    expect(await p).toBe(39271);
    expect(PROMPT_WAIT_MS).toBeGreaterThanOrEqual(60_000);
  });
  it("izin masih ditanyakan → onWaiting dipanggil (UI: pilih Izinkan)", async () => {
    const onWaiting = vi.fn();
    const r = await sendToLocalArBot(ROWS, { fetch: fake(39271), store: mem(), perm: perm("prompt"), onWaiting });
    expect(onWaiting).toHaveBeenCalledTimes(1);
    expect(r.status).toBe("ok");
  });
  it("izin ditolak → blocked tanpa mencoba koneksi, pesan berisi langkah membuka izin", async () => {
    const f = fake(39271);
    const r = await sendToLocalArBot(ROWS, { fetch: f, store: mem(), perm: perm("denied") });
    expect(r).toEqual({ status: "blocked" });
    expect(f).not.toHaveBeenCalled();
    expect(localSendText(r)).toBe(UNBLOCK_HELP);
    expect(UNBLOCK_HELP).toMatch(/Izinkan/);
  });
  it("tidak ada yang hidup → offline; ditolak saat ditanya → blocked", async () => {
    expect(await sendToLocalArBot(ROWS, { fetch: fake(1), store: mem(), perm: perm("granted") })).toEqual({ status: "offline" });
    let n = 0;
    const askedThenDenied = async () => ({ state: n++ === 0 ? "prompt" : "denied" });
    expect(await sendToLocalArBot(ROWS, { fetch: fake(1), store: mem(), perm: askedThenDenied })).toEqual({ status: "blocked" });
    expect(localSendText({ status: "offline" })).toMatch(/AR Bot tidak ditemukan/);
    // ditanya tapi tidak dijawab (izin tetap "prompt") → unanswered, bukan "tidak ditemukan"
    expect(await sendToLocalArBot(ROWS, { fetch: fake(1), store: mem(), perm: perm("prompt") })).toEqual({ status: "unanswered" });
    expect(localSendText({ status: "unanswered" })).toMatch(/pilih Izinkan/);
  });
  it("server lain di port itu (bukan AR Bot) → diabaikan", async () => {
    const f = vi.fn(async () => json(200, { ok: true, app: "Lain" })) as unknown as typeof fetch;
    expect(await findArBot({ fetch: f, store: mem() })).toBeNull();
  });
  it("409 bot sedang berjalan → pesan galat dari AR Bot", async () => {
    const r = await sendToLocalArBot(ROWS, { fetch: fake(39271, () => json(409, { error: "AR Bot sedang menjalankan bot" })), store: mem(), perm: perm("granted") });
    expect(r).toEqual({ status: "error", message: "AR Bot sedang menjalankan bot" });
    expect(localSendText(r)).toBe("Import to AR BOT gagal: AR Bot sedang menjalankan bot");
  });
  it("linkPermission: nama izin Chrome, cadangan, dan tidak dikenal", async () => {
    expect(await linkPermission(async (n) => { if (n !== "local-network-access") throw new TypeError("x"); return { state: "granted" }; })).toBe("granted");
    expect(await linkPermission(async () => { throw new TypeError("x"); })).toBe("unknown");
  });
});
