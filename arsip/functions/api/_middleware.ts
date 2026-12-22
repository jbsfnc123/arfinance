// Penjaga semua /api/*: CORS untuk origin yang diizinkan, lalu verifikasi sesi Supabase (kecuali rute publik).
import { AuthError, bearer, loadViewer, verifyJwt } from "../_lib/auth";
import type { Handler } from "../_lib/env";
import { allowedOrigin, corsHeaders, HttpError, json, withHeaders } from "../_lib/http";

const PUBLIC = new Set(["/api/health"]);

export const onRequest: Handler = async (ctx) => {
  const { request: req, env } = ctx;
  const cors = corsHeaders(allowedOrigin(req, env.ALLOWED_ORIGINS ?? ""));
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

  try {
    const path = new URL(req.url).pathname;
    if (!PUBLIC.has(path)) {
      const token = bearer(req);
      if (!token) throw new AuthError(401, "Belum masuk");
      const claims = await verifyJwt(token, { supabaseUrl: env.SUPABASE_URL });
      ctx.data.viewer = await loadViewer(token, claims, env);
      ctx.data.token = token;
    }
    return withHeaders(await ctx.next(), cors);
  } catch (e) {
    if (e instanceof AuthError || e instanceof HttpError) return json({ error: e.message }, e.status, cors);
    console.error("api error", e);
    return json({ error: "Terjadi galat di server arsip" }, 500, cors);
  }
};
