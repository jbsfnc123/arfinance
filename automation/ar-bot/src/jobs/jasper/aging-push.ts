// Fase 100 — Aging Detail mode "Akhir bulan" + Kirim ke AR Workspace: tiap file dikirim per tanggal cut off-nya
// (bulan Collection = bulan cut off). Fungsi murni: klasifikasi hasil kirim per bulan & teks ringkasan job.

export type MonthPush = { date: string; status: "sent" | "closed" | "failed" | "skipped"; message?: string };

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
/** "2026-11-30" → "Nov 2026". */
export const monthName = (iso: string) => `${BULAN[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

/** Galat dari aging_commit karena periode Collection bulan itu sudah Closed (data lama tidak berubah). */
export const isClosedPeriod = (msg: string) => /Periode Collection sudah Closed/i.test(msg);

/** Hasil kirim satu bulan dari galat (atau sukses bila tanpa galat). */
export function classifyPush(date: string, err?: unknown): MonthPush {
  if (err === undefined) return { date, status: "sent" };
  const message = (err instanceof Error ? err.message : String(err)).split("\n")[0];
  return isClosedPeriod(message) ? { date, status: "closed", message } : { date, status: "failed", message };
}

/** Ringkasan kirim: "terkirim 2 (Okt 2026, Nov 2026) · Closed (hanya diunduh): Sep 2026 · gagal kirim: …". */
export function pushSummary(results: MonthPush[]) {
  const by = (s: MonthPush["status"]) => results.filter((r) => r.status === s);
  const sent = by("sent"), closed = by("closed"), failed = by("failed");
  const parts: string[] = [];
  if (sent.length) parts.push(`terkirim ${sent.length} (${sent.map((r) => monthName(r.date)).join(", ")})`);
  if (closed.length) parts.push(`Closed (hanya diunduh): ${closed.map((r) => monthName(r.date)).join(", ")}`);
  if (failed.length) parts.push(`gagal kirim: ${failed.map((r) => `${monthName(r.date)} — ${r.message}`).join(" · ")}`);
  return { text: parts.join(" · "), pushed: sent.length > 0, failed: failed.length > 0 };
}
