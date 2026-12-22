import type { Handler } from "../_lib/env";
import { json } from "../_lib/http";

// Cek hidup + koneksi D1 (tanpa login, tanpa data).
export const onRequestGet: Handler = async ({ env }) => {
  const r = await env.DB.prepare("select count(*) as n from sqlite_master where type = 'table'").first<{ n: number }>();
  return json({ ok: true, tables: r?.n ?? 0 });
};
