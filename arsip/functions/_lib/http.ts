// Respons JSON + CORS untuk origin yang diizinkan (AR Workspace memanggil /api/history dari tangki.space).
export function json(body: unknown, status = 200, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}

export function allowedOrigin(req: Request, allowList: string): string | null {
  const origin = req.headers.get("Origin");
  if (!origin) return null;
  const list = allowList.split(",").map((s) => s.trim()).filter(Boolean);
  return list.includes(origin) ? origin : null;
}

export function corsHeaders(origin: string | null): Record<string, string> {
  if (!origin) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

export function withHeaders(res: Response, headers: Record<string, string>) {
  if (!Object.keys(headers).length) return res;
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(headers)) out.headers.set(k, v);
  return out;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Baca body JSON dengan batas ukuran; galat → HttpError 400/413. */
export async function readJson<T>(req: Request, maxBytes = 6_000_000): Promise<T> {
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, "Data terlalu besar");
  try { return JSON.parse(text) as T; } catch { throw new HttpError(400, "Format data tidak valid"); }
}
