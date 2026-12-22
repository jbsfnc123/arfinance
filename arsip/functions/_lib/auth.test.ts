import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { arsipMenusFor, AuthError, bearer, loadViewer, requireMenu, resetAuthCaches, verifyJwt, type Claims } from "./auth";

const URL_ = "https://proj.supabase.co";
let priv: CryptoKey, pubJwk: JsonWebKey, otherPriv: CryptoKey;

const b64url = (b: Uint8Array | string) => {
  const bytes = typeof b === "string" ? new TextEncoder().encode(b) : b;
  let s = "";
  for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

async function sign(claims: Partial<Claims>, opts: { key?: CryptoKey; alg?: string; kid?: string } = {}) {
  const head = b64url(JSON.stringify({ alg: opts.alg ?? "ES256", kid: opts.kid ?? "k1", typ: "JWT" }));
  const body = b64url(JSON.stringify(claims));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, opts.key ?? priv, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(new Uint8Array(sig))}`;
}

const now = 1_800_000_000_000;
const good = (over: Partial<Claims> = {}): Partial<Claims> => ({ sub: "u1", exp: now / 1000 + 600, iss: `${URL_}/auth/v1`, aud: "authenticated", ...over });
const jwksFetch = () => vi.fn(async () => new Response(JSON.stringify({ keys: [{ ...pubJwk, kid: "k1", alg: "ES256" }] })));

beforeAll(async () => {
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  priv = kp.privateKey;
  pubJwk = await crypto.subtle.exportKey("jwk", kp.publicKey);
  otherPriv = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])).privateKey;
});
beforeEach(() => resetAuthCaches());

describe("verifyJwt", () => {
  it("menerima token ES256 yang sah", async () => {
    const c = await verifyJwt(await sign(good()), { supabaseUrl: URL_, fetcher: jwksFetch(), now });
    expect(c.sub).toBe("u1");
  });

  it("menyimpan JWKS sementara (tidak diunduh ulang tiap permintaan)", async () => {
    const f = jwksFetch();
    await verifyJwt(await sign(good()), { supabaseUrl: URL_, fetcher: f, now });
    await verifyJwt(await sign(good()), { supabaseUrl: URL_, fetcher: f, now });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["kedaluwarsa", good({ exp: now / 1000 - 1 }), /kedaluwarsa/],
    ["penerbit lain", good({ iss: "https://evil.example/auth/v1" }), /Penerbit/],
    ["bukan sesi pengguna (anon)", good({ aud: "anon" }), /bukan sesi/],
  ])("menolak token %s", async (_n, claims, msg) => {
    await expect(verifyJwt(await sign(claims), { supabaseUrl: URL_, fetcher: jwksFetch(), now })).rejects.toThrow(msg);
  });

  it("menolak tanda tangan dari kunci lain", async () => {
    await expect(verifyJwt(await sign(good(), { key: otherPriv }), { supabaseUrl: URL_, fetcher: jwksFetch(), now })).rejects.toThrow(/Tanda tangan/);
  });

  it("menolak isi token yang diubah", async () => {
    const t = await sign(good());
    const [h, , s] = t.split(".");
    const forged = `${h}.${b64url(JSON.stringify(good({ sub: "admin" })))}.${s}`;
    await expect(verifyJwt(forged, { supabaseUrl: URL_, fetcher: jwksFetch(), now })).rejects.toThrow(/Tanda tangan/);
  });

  it("menolak alg selain ES256 dan token rusak", async () => {
    await expect(verifyJwt(await sign(good(), { alg: "HS256" }), { supabaseUrl: URL_, fetcher: jwksFetch(), now })).rejects.toThrow(/Algoritma/);
    await expect(verifyJwt("abc.def", { supabaseUrl: URL_, fetcher: jwksFetch(), now })).rejects.toBeInstanceOf(AuthError);
  });

  it("memuat ulang JWKS sekali bila kid belum dikenal (rotasi kunci)", async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ keys: [{ ...pubJwk, kid: "lama" }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ keys: [{ ...pubJwk, kid: "k1" }] })));
    await expect(verifyJwt(await sign(good()), { supabaseUrl: URL_, fetcher: f, now })).resolves.toMatchObject({ sub: "u1" });
    expect(f).toHaveBeenCalledTimes(2);
  });
});

describe("hak menu", () => {
  const acc = (kind: string, menus: string[]) => ({ kind, allowed: new Set(menus), division: "ar" as const });

  it("Super Admin melihat semua menu arsip", () => {
    expect(arsipMenusFor(acc("sa", []))).toEqual(["rek.mutasi", "lap.presentasi", "coll.payhist"]);
  });

  it("akun lain hanya menu yang dicentang", () => {
    expect(arsipMenusFor(acc("coll", ["coll.payhist", "coll.tagihan"]))).toEqual(["coll.payhist"]);
    expect(arsipMenusFor(acc("coll", []))).toEqual([]);
  });

  it("requireMenu menolak dengan 403", () => {
    const v = { id: "u", name: "", kind: "coll", access: acc("coll", []), menus: [] };
    expect(() => requireMenu(v, "rek.mutasi")).toThrow(AuthError);
  });

  it("loadViewer membaca profil dengan token pengguna dan menolak akun nonaktif", async () => {
    const env = { SUPABASE_URL: URL_, SUPABASE_PUBLISHABLE_KEY: "pk" };
    const f = vi.fn(async (_u: string, init?: RequestInit) => {
      expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer tok");
      return new Response(JSON.stringify([{ active: true, display_name: "Ani", division: "ar", role: { kind: "coll" }, menus: [{ submenu_id: "rek.mutasi" }] }]));
    });
    const v = await loadViewer("tok", { sub: "u1", exp: 0 }, env, f);
    expect(v).toMatchObject({ id: "u1", name: "Ani", kind: "coll", menus: ["rek.mutasi"] });

    const off = vi.fn(async () => new Response(JSON.stringify([{ active: false, display_name: "B", division: "ar", role: { kind: "coll" }, menus: [] }])));
    await expect(loadViewer("tok2", { sub: "u2", exp: 0 }, env, off)).rejects.toThrow(/tidak aktif/);
  });

  it("bearer membaca header Authorization", () => {
    expect(bearer(new Request("https://x", { headers: { Authorization: "Bearer abc" } }))).toBe("abc");
    expect(bearer(new Request("https://x"))).toBeNull();
  });
});
