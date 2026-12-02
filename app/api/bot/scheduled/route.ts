// Fase 101: dipanggil pg_cron/pg_net (private.bot_schedule_tick) untuk run rangkaian terjadwal yang baru dibuat.
// Tanpa sesi pengguna (path publik di proxy). Header x-bot-cron diverifikasi DATABASE (bot_sched_claim → rahasia di Vault),
// jadi rahasianya tidak perlu disimpan di server ini. Lalu workflow GitHub dipicu seperti run manual (/api/bot/dispatch).
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { dispatchRun, ghConfig } from "@/lib/bot/github";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const secret = req.headers.get("x-bot-cron") ?? "";
  if (!/^[0-9a-f]{64}$/.test(secret)) return NextResponse.json({ error: "tidak diizinkan" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { id?: unknown } | null;
  const id = Number(body?.id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "id run tidak valid" }, { status: 400 });
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: ok, error } = await supabase.rpc("bot_sched_claim" as never, { p_id: id, p_secret: secret } as never);
  if (error) return NextResponse.json({ error: "tidak diizinkan" }, { status: 401 });
  if (!ok) return NextResponse.json({ error: "Run ini tidak bisa dipicu" }, { status: 409 });
  const fail = async (msg: string, status: number) => {
    await supabase.rpc("bot_sched_fail" as never, { p_id: id, p_secret: secret, p_error: msg } as never);
    return NextResponse.json({ error: msg }, { status });
  };
  const gh = ghConfig();
  if (!gh) return fail("Bot cloud belum dikonfigurasi (ARBOT_GH_TOKEN belum diisi di server).", 503);
  try {
    await dispatchRun(gh, id);
  } catch (e) {
    return fail((e as Error).message, 502);
  }
  return NextResponse.json({ ok: true });
}
