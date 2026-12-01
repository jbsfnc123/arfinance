// Fase 97: kirim Import to BOT ke AR Bot lokal — cari port, offline, galat 409, port diingat.
import { describe, expect, it, vi } from "vitest";
import { findArBot, localSendText, sendToLocalArBot } from "./arbot-local";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const mem = () => { let v: string | null = null; return { get: () => v, set: (x: string) => { v = x; } }; };
const ROWS = [{ invoice: "INV-1", no_po: "PO1", no_sj: "SJ1", open_amt: 10 }];

/** AR Bot "hidup" di port tertentu; port lain menolak koneksi. */
const fake = (alive: number, po: () => Response = () => json(200, { rows: 1, matched: 0, fakturItems: 0, invoices: 1, at: "x" })) =>
  vi.fn(async (url: string | URL | Request) => {
    const u = new URL(String(url));
    if (Number(u.port) !== alive) throw new TypeError("Failed to fetch");
    return u.pathname === "/api/link/ping" ? json(200, { ok: true, app: "AR Bot", version: "1" }) : po();
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;

describe("AR Bot lokal", () => {
  it("port pertama mati → port kedua dipakai & diingat", async () => {
    const f = fake(39272), store = mem();
    expect(await findArBot(f, store)).toBe(39272);
    expect(store.get()).toBe("39272");
    const r = await sendToLocalArBot(ROWS, f, store);
    expect(r).toMatchObject({ status: "ok", port: 39272, result: { invoices: 1 } });
    const post = f.mock.calls.find((c) => String(c[0]).endsWith("/api/link/po"))!;
    expect(JSON.parse(String((post[1] as RequestInit).body))).toEqual({ rows: ROWS });
    expect(localSendText(r)).toBe("1 invoice dikirim ke AR Bot lokal.");
  });
  it("tidak ada yang hidup → offline", async () => {
    const r = await sendToLocalArBot(ROWS, fake(1), mem());
    expect(r).toEqual({ status: "offline" });
    expect(localSendText(r)).toMatch(/AR Bot tidak ditemukan/);
  });
  it("server lain di port itu (bukan AR Bot) → diabaikan", async () => {
    const f = vi.fn(async () => json(200, { ok: true, app: "Lain" })) as unknown as typeof fetch;
    expect(await findArBot(f, mem())).toBeNull();
  });
  it("409 bot sedang berjalan → pesan galat dari AR Bot", async () => {
    const r = await sendToLocalArBot(ROWS, fake(39271, () => json(409, { error: "AR Bot sedang menjalankan bot" })), mem());
    expect(r).toEqual({ status: "error", message: "AR Bot sedang menjalankan bot" });
    expect(localSendText(r)).toBe("Import to AR BOT gagal: AR Bot sedang menjalankan bot");
  });
});
