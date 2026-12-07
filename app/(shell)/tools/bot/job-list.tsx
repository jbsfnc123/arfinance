"use client";

// Tools Support › BOT › Daftar Job (Fase 107, khusus Super Admin): jalankan satu job bot cloud secara manual dengan opsinya
// (akun, fitur, periode, kirim). Opsi diingat per tab browser. Uji Coba langsung; Jalankan minta konfirmasi (Inbox/Outbox =
// aksi tulis EDI). Antrean & pemicu sama dengan rangkaian (bot_job_run_now → /api/bot/dispatch).
import { useState } from "react";
import { Icon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { btnGhost, btnPrimary, card, cardTitle } from "@/components/ui";
import { useViewState } from "@/lib/ui/view-state";
import { botJob, STATUS_LABEL, type BotParams, type CloudJobId } from "@/lib/modules/m10/bot";
import { CHAIN_GROUPS, defaultJobParams, isWriteJob, jobLabel, normalizeParams } from "@/lib/modules/bot/chains";
import { statusDot } from "../../mitra10/bot-job-form";
import type { Bot } from "../../mitra10/use-bot";
import { JobOptions } from "./job-options";

export function JobList({ bot, accounts }: { bot: Bot; accounts: string[] }) {
  const toast = useToast();
  const [ask, setAsk] = useState<{ id: CloudJobId; params: BotParams } | null>(null);
  const blocked = !!bot.active || bot.busy;

  async function run(id: CloudJobId, params: BotParams, dryRun: boolean) {
    setAsk(null);
    try {
      const runId = await bot.runJobs([{ id, params: normalizeParams(id, params) }], dryRun);
      toast(`${botJob(id).label}${dryRun ? " (uji coba)" : ""} dikirim ke bot cloud · run #${runId}.`, "success", 5000);
    } catch (e) {
      toast(`Gagal menjalankan: ${(e as Error).message}`, "danger", 7000);
    }
  }

  return (
    <section className={`${card} p-4`} aria-label="Daftar Job">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className={cardTitle}>Daftar Job</h2>
        <span className="text-xs text-fg-2">Jalankan satu job sekarang (manual) dengan opsinya. Uji Coba = hanya membaca, tanpa mengirim data / aksi tulis.</span>
      </div>
      <div className="grid gap-3">
        {CHAIN_GROUPS.map((g) => (
          <div key={g.label} className="grid gap-1.5">
            <span className="text-xs font-medium text-fg-2">{g.label}</span>
            <ul className="grid gap-1.5">
              {g.jobs.map((id) => (
                <JobRow key={id} id={id} bot={bot} accounts={accounts} blocked={blocked}
                  onTest={(p) => void run(id, p, true)} onRun={(p) => setAsk({ id, params: p })} />
              ))}
            </ul>
          </div>
        ))}
      </div>
      {bot.active && <p className="mt-2 text-xs text-warning">Run #{bot.active.id} sedang berjalan — job lain bisa dijalankan setelah selesai.</p>}

      <Modal open={!!ask} title={ask ? `Jalankan ${botJob(ask.id).label}` : ""} onClose={() => setAsk(null)}
        footer={<>
          <button type="button" className={btnGhost} onClick={() => setAsk(null)}>Batal</button>
          <button type="button" className={btnPrimary} onClick={() => ask && void run(ask.id, ask.params, false)}>Jalankan</button>
        </>}>
        {ask && (
          <div className="grid gap-2 text-[13px] leading-relaxed">
            <p>Bot cloud akan menjalankan <b>{jobLabel({ id: ask.id, params: ask.params })}</b> sekarang{normalizeParams(ask.id, ask.params).push !== false && !isWriteJob(ask.id) ? " lalu mengirim hasilnya ke AR Workspace" : ""}.</p>
            {isWriteJob(ask.id) && (
              <p className="text-warning">Job ini melakukan <b>aksi tulis di EDI</b> ({ask.id === "edi.outbox-invoice" ? "Create Kuitansi" : ask.params.inboxMode === "new" ? "Accept PFI" : "Create Invoice"}) dan tidak bisa dibatalkan. Jalankan Uji Coba dulu bila ragu.</p>
            )}
          </div>
        )}
      </Modal>
    </section>
  );
}

function JobRow({ id, bot, accounts, blocked, onTest, onRun }: {
  id: CloudJobId; bot: Bot; accounts: string[]; blocked: boolean; onTest: (p: BotParams) => void; onRun: (p: BotParams) => void;
}) {
  const def = botJob(id);
  const [params, setParams] = useViewState<BotParams>(`tools:bot:job:${id}`, defaultJobParams(id));
  const [open, setOpen] = useState(false);
  const job = { id, params: normalizeParams(id, params) };
  const last = bot.runs.find((r) => r.jobs.some((j) => j.id === id)) ?? null;
  return (
    <li className="rounded-lg border border-hairline" aria-label={`Job ${def.label}`}>
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 text-[13px]">
        <Icon name={def.icon} size={16} className="text-fg-2" />
        <span className="min-w-[14rem] flex-1">
          <span className="font-medium">{def.label}</span>
          {isWriteJob(id) && <span className="ml-1.5 rounded-full bg-warning/20 px-1.5 py-0.5 text-[10px] text-warning">aksi tulis</span>}
          <span className="block text-xs text-fg-2">{def.desc}</span>
          <span className="block text-xs text-fg-2">Opsi: {jobLabel(job)}</span>
        </span>
        <span className="min-w-[9rem] text-xs">
          {last ? (
            <span className="grid">
              <span className="inline-flex items-center gap-1.5"><span aria-hidden className={`size-2 rounded-full ${statusDot(last)}`} />{STATUS_LABEL[last.status]}{last.dry_run ? " · uji coba" : ""}</span>
              <span className="text-fg-2">{new Date(last.requested_at).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" })}</span>
            </span>
          ) : <span className="text-fg-2">Belum pernah</span>}
        </span>
        <span className="inline-flex gap-1.5">
          <button type="button" className={btnGhost} aria-expanded={open} onClick={() => setOpen(!open)}>
            <Icon name={open ? "expand_less" : "expand_more"} />Opsi
          </button>
          <button type="button" className={btnGhost} disabled={blocked} onClick={() => onTest(job.params)} title="Jalankan sekarang tanpa mengirim data / aksi tulis"><Icon name="fact_check" />Uji Coba</button>
          <button type="button" className={btnPrimary} disabled={blocked} onClick={() => onRun(job.params)}><Icon name="play_arrow" />Jalankan</button>
        </span>
      </div>
      {open && <JobOptions job={job} accounts={accounts} onChange={(j) => setParams(normalizeParams(id, j.params))} />}
    </li>
  );
}
