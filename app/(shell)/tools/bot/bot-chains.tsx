"use client";

// Tools Support › BOT (Fase 101, khusus Super Admin): Rangkaian & Jadwal bot cloud. Rangkaian = urutan job (tahap awal
// Update Receiving & Update Kwitansi) + hari & jam WIB. Penjadwal di database (pg_cron tiap 5 menit) memicu bot cloud
// (GitHub Actions) — PC tidak perlu menyala. Jalankan sekarang memakai antrean & pemicu yang sama dengan tab BOT Mitra10.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { btnGhost, btnPrimary, card, cardTitle, emptyTd, inputCls, tableCls, td, th, toggleChip } from "@/components/ui";
import { createClient } from "@/lib/supabase/client";
import { botJob, isActive, STATUS_LABEL, type BotRun } from "@/lib/modules/m10/bot";
import {
  CHAIN_GROUPS, chainJobsLabel, emptyChain, hasWriteJob, isEdiJob, isWriteJob, jobLabel, MAX_CHAIN_JOBS, newChainJob, nextRunLabel,
  normalizeParams, scheduleLabel, SJ_MAX_DAYS, toRow, validateChain, WEEKDAYS, type BotChain, type ChainDraft, type ChainJob,
} from "@/lib/modules/bot/chains";
import { useBot } from "../../mitra10/use-bot";
import { BotProgress } from "../../mitra10/bot-progress";
import { RunHistory } from "../../mitra10/m10-bot";
import { statusDot } from "../../mitra10/bot-job-form";

type Ask = { kind: "run" | "delete"; chain: BotChain } | null;

export function BotChains() {
  const supabase = useMemo(() => createClient(), []);
  const toast = useToast();
  const bot = useBot();
  const [chains, setChains] = useState<BotChain[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [edit, setEdit] = useState<{ id: number | null; draft: ChainDraft } | null>(null);
  const [ask, setAsk] = useState<Ask>(null);
  const [saving, setSaving] = useState(false);
  // Akun EDI yang dikenal (data Kwitansi) — pilihan akun opsi job EDI.
  const [accounts, setAccounts] = useState<string[]>([]);
  useEffect(() => {
    void supabase.rpc("bot_edi_usernames" as never).then(({ data }) => setAccounts((data ?? []) as unknown as string[]));
  }, [supabase]);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("bot_chains" as never).select("*").order("run_time").order("id");
    if (error) { toast(`Gagal memuat rangkaian: ${error.message}`, "danger", 6000); return; }
    setChains((data ?? []) as unknown as BotChain[]);
    setLoaded(true);
  }, [supabase, toast]);
  useEffect(() => { void load(); }, [load]); // eslint-disable-line react-hooks/set-state-in-effect -- muat rangkaian saat dibuka
  // Rangkaian terjadwal baru jalan → last_fired_on berubah; muat ulang saat ada run rangkaian baru.
  const lastChainRun = bot.runs.find((r) => r.chain_id)?.id;
  useEffect(() => { if (lastChainRun) void load(); }, [lastChainRun, load]); // eslint-disable-line react-hooks/set-state-in-effect -- sinkron last_fired_on

  const lastRunOf = (id: number) => bot.runs.find((r) => r.chain_id === id) ?? null;
  const chainRun = bot.active?.chain_id ? bot.active : null;

  async function save() {
    if (!edit) return;
    const err = validateChain(edit.draft);
    if (err) { toast(err, "danger"); return; }
    setSaving(true);
    const row = toRow(edit.draft);
    const q = edit.id
      ? supabase.from("bot_chains" as never).update(row as never).eq("id", edit.id)
      : supabase.from("bot_chains" as never).insert(row as never);
    const { error } = await q;
    setSaving(false);
    if (error) { toast(`Gagal menyimpan: ${error.message}`, "danger", 7000); return; }
    toast(edit.id ? "Rangkaian diperbarui." : "Rangkaian ditambahkan.", "success");
    setEdit(null);
    void load();
  }
  async function toggle(c: BotChain, enabled: boolean) {
    const { error } = await supabase.from("bot_chains" as never).update({ enabled } as never).eq("id", c.id);
    if (error) toast(`Gagal mengubah: ${error.message}`, "danger", 6000);
    void load();
  }
  async function remove(c: BotChain) {
    setAsk(null);
    const { error } = await supabase.from("bot_chains" as never).delete().eq("id", c.id);
    if (error) { toast(`Gagal menghapus: ${error.message}`, "danger", 6000); return; }
    toast(`Rangkaian "${c.name}" dihapus.`, "success");
    void load();
  }
  async function runNow(c: BotChain, dryRun: boolean) {
    setAsk(null);
    try {
      const id = await bot.runChain(c.id, dryRun);
      toast(`${c.name}${dryRun ? " (uji coba)" : ""} dikirim ke bot cloud · run #${id}.`, "success", 5000);
    } catch (e) {
      toast(`Gagal menjalankan: ${(e as Error).message}`, "danger", 7000);
    }
  }

  const blocked = !!bot.active || bot.busy;
  return (
    <div className="mx-auto grid max-w-6xl gap-4 p-4 sm:p-6 [&>*]:min-w-0">
      <header className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">BOT</h1>
          <p className="text-[13px] text-fg-2">Rangkaian &amp; Jadwal bot cloud — berjalan tanpa PC. Khusus Super Admin.</p>
        </div>
        <span className="sm:ml-auto" />
        <BotProgress run={chainRun} bot={bot} />
        <button type="button" className={btnPrimary} onClick={() => setEdit({ id: null, draft: emptyChain() })}><Icon name="add" />Rangkaian baru</button>
      </header>

      <section className={`${card} p-4`} aria-label="Rangkaian & Jadwal">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h2 className={cardTitle}>Rangkaian &amp; Jadwal</h2>
          <span className="text-xs text-fg-2">Jadwal dicek tiap 5 menit (WIB). Bila ada run lain berjalan, rangkaian menunggu giliran. Job: EDI Mitra10 (Receiving, Kwitansi, Inbox, Outbox) &amp; Jaspersoft (Aging, Send Invoice, Pengkinian SJ) — opsi per job diatur di Ubah.</span>
        </div>
        <div className="overflow-x-auto">
          <table className={tableCls}>
            <thead><tr>
              <th className={th}>Rangkaian</th><th className={th}>Job</th><th className={th}>Jadwal · berikutnya</th><th className={th}>Aktif</th>
              <th className={th}>Run terakhir</th><th className={th} />
            </tr></thead>
            <tbody>
              {!chains.length && <tr><td colSpan={6} className={emptyTd}>{loaded ? "Belum ada rangkaian — tekan Rangkaian baru." : "Memuat…"}</td></tr>}
              {chains.map((c) => {
                const last = lastRunOf(c.id);
                return (
                  <tr key={c.id}>
                    <td className={`${td} min-w-[9rem] whitespace-normal font-medium`}>{c.name}{c.dry_run && <span className="ml-1.5 rounded-full bg-accent/15 px-1.5 py-0.5 text-[10px] text-accent">uji coba</span>}
                      {hasWriteJob(c.jobs) && !c.dry_run && <span className="ml-1.5 rounded-full bg-warning/20 px-1.5 py-0.5 text-[10px] text-warning" title="Memuat Inbox/Outbox: aksi tulis di EDI berjalan otomatis">aksi tulis</span>}</td>
                    <td className={`${td} min-w-[12rem] max-w-[20rem] whitespace-normal`}>{chainJobsLabel(c.jobs)}</td>
                    <td className={td}>{scheduleLabel(c)}<span className="block text-xs text-fg-2">{nextRunLabel(c)}</span></td>
                    <td className={td}>
                      <input type="checkbox" checked={c.enabled} onChange={(e) => void toggle(c, e.target.checked)} aria-label={`Aktifkan ${c.name}`} />
                    </td>
                    <td className={td}>
                      {last ? (
                        <span className="grid text-xs">
                          <span className="inline-flex items-center gap-1.5"><span aria-hidden className={`size-2 rounded-full ${statusDot(last)}`} />{STATUS_LABEL[last.status]}</span>
                          <span className="text-fg-2">{new Date(last.requested_at).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" })} · {last.trigger === "schedule" ? "Jadwal" : "Manual"}</span>
                        </span>
                      ) : <span className="text-xs text-fg-2">-</span>}
                    </td>
                    <td className={`${td} text-right`}>
                      <span className="inline-flex justify-end gap-1.5">
                        <button type="button" className={btnGhost} disabled={blocked} onClick={() => void runNow(c, true)} title="Jalankan sekarang tanpa mengirim data"><Icon name="fact_check" />Uji Coba</button>
                        <button type="button" className={btnGhost} disabled={blocked} onClick={() => setAsk({ kind: "run", chain: c })}><Icon name="play_arrow" />Jalankan</button>
                        <button type="button" className={btnGhost} onClick={() => setEdit({ id: c.id, draft: { name: c.name, jobs: c.jobs, days: c.days, run_time: c.run_time, enabled: c.enabled, dry_run: c.dry_run } })} aria-label={`Ubah ${c.name}`} title="Ubah"><Icon name="edit" /></button>
                        <button type="button" className={btnGhost} onClick={() => setAsk({ kind: "delete", chain: c })} aria-label={`Hapus ${c.name}`} title="Hapus"><Icon name="delete" /></button>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {bot.active && !chainRun && isActive(bot.active.status) && (
          <p className="mt-2 text-xs text-warning">Run #{bot.active.id} (bukan rangkaian) sedang berjalan — rangkaian menunggu sampai selesai.</p>
        )}
      </section>

      <RunHistory bot={bot} filter={(r: BotRun) => !!r.chain_id} title="Riwayat Run Rangkaian" empty="Belum ada run rangkaian." />

      {edit && <ChainEditor value={edit.draft} accounts={accounts} isNew={!edit.id} saving={saving} onChange={(draft) => setEdit({ ...edit, draft })} onSave={() => void save()} onClose={() => setEdit(null)} />}

      <Modal open={ask?.kind === "run"} title={`Jalankan ${ask?.chain.name ?? ""}`} onClose={() => setAsk(null)}
        footer={<>
          <button type="button" className={btnGhost} onClick={() => setAsk(null)}>Batal</button>
          <button type="button" className={btnPrimary} onClick={() => ask && void runNow(ask.chain, false)}>Jalankan</button>
        </>}>
        <p className="text-[13px] leading-relaxed">
          Bot cloud akan menjalankan <b>{ask ? chainJobsLabel(ask.chain.jobs) : ""}</b> sekarang sesuai opsi tiap job (akun EDI kosong = semua
          akun aktif), lalu mengirim data ke AR Workspace. Jadwal rutin tidak berubah.
        </p>
        {ask && hasWriteJob(ask.chain.jobs) && (
          <p className="mt-2 text-[13px] text-warning">Rangkaian ini memuat <b>Inbox/Outbox</b>: Create Invoice / Accept PFI / Create Kuitansi dijalankan di EDI dan tidak bisa dibatalkan.</p>
        )}
      </Modal>
      <Modal open={ask?.kind === "delete"} title="Hapus rangkaian" onClose={() => setAsk(null)}
        footer={<>
          <button type="button" className={btnGhost} onClick={() => setAsk(null)}>Batal</button>
          <button type="button" className={`${btnPrimary} !bg-danger`} onClick={() => ask && void remove(ask.chain)}>Hapus</button>
        </>}>
        <p className="text-[13px]">Rangkaian <b>{ask?.chain.name}</b> dan jadwalnya akan dihapus. Riwayat run tetap tersimpan.</p>
      </Modal>
    </div>
  );
}

function ChainEditor({ value: v, accounts, isNew, saving, onChange, onSave, onClose }: {
  value: ChainDraft; accounts: string[]; isNew: boolean; saving: boolean; onChange: (v: ChainDraft) => void; onSave: () => void; onClose: () => void;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const set = (p: Partial<ChainDraft>) => onChange({ ...v, ...p });
  const move = (i: number, d: -1 | 1) => {
    const jobs = [...v.jobs];
    [jobs[i], jobs[i + d]] = [jobs[i + d], jobs[i]];
    set({ jobs });
    setOpen(null);
  };
  const setJob = (i: number, j: ChainJob) => set({ jobs: v.jobs.map((x, k) => (k === i ? j : x)) });
  const err = validateChain(v);
  return (
    <Modal open title={isNew ? "Rangkaian baru" : "Ubah rangkaian"} onClose={onClose} wide
      footer={<>
        <button type="button" className={btnGhost} onClick={onClose}>Batal</button>
        <button type="button" className={btnPrimary} disabled={saving || !!err} onClick={onSave} title={err ?? undefined}><Icon name="save" />{saving ? "Menyimpan…" : "Simpan"}</button>
      </>}>
      <div className="grid gap-4 text-[13px]">
        <label className="grid gap-1">
          <span className="text-xs text-fg-2">Nama</span>
          <input className={inputCls} value={v.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} placeholder="mis. Harian EDI" aria-label="Nama rangkaian" />
        </label>
        <div className="grid gap-1.5">
          <span className="text-xs text-fg-2">Urutan job (dijalankan berurutan) — tekan Opsi untuk akun, fitur &amp; periode</span>
          <ol className="grid gap-1.5">
            {v.jobs.map((j, i) => {
              const name = botJob(j.id)?.label ?? j.id;
              return (
                <li key={`${j.id}-${i}`} className="rounded-lg border border-hairline">
                  <div className="flex items-center gap-2 px-2.5 py-1.5">
                    <span className="w-5 text-fg-2">{i + 1}.</span>
                    <span className="flex-1">
                      {name}
                      <span className="block text-xs text-fg-2">{jobLabel(j)}{isWriteJob(j.id) && <span className="ml-1 text-warning">· aksi tulis EDI</span>}</span>
                    </span>
                    {j.id !== "jasper.send-invoice" && (
                      <button type="button" className={btnGhost} aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                        <Icon name={open === i ? "expand_less" : "expand_more"} />Opsi
                      </button>
                    )}
                    <button type="button" className={btnGhost} disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Naikkan ${name}`}><Icon name="arrow_upward" /></button>
                    <button type="button" className={btnGhost} disabled={i === v.jobs.length - 1} onClick={() => move(i, 1)} aria-label={`Turunkan ${name}`}><Icon name="arrow_downward" /></button>
                    <button type="button" className={btnGhost} onClick={() => { set({ jobs: v.jobs.filter((_, k) => k !== i) }); setOpen(null); }} aria-label={`Hapus ${name}`}><Icon name="close" /></button>
                  </div>
                  {(open === i || j.id === "jasper.send-invoice") && <JobOptions job={j} accounts={accounts} onChange={(x) => setJob(i, x)} compact={j.id === "jasper.send-invoice"} />}
                </li>
              );
            })}
          </ol>
          {CHAIN_GROUPS.map((g) => (
            <div key={g.label} className="flex flex-wrap items-center gap-1.5">
              <span className="w-24 text-xs text-fg-2">{g.label}</span>
              {g.jobs.map((id) => (
                <button key={id} type="button" className={btnGhost} disabled={v.jobs.length >= MAX_CHAIN_JOBS}
                  onClick={() => { set({ jobs: [...v.jobs, newChainJob(id)] }); setOpen(v.jobs.length); }}><Icon name="add" />{botJob(id).short}</button>
              ))}
            </div>
          ))}
          {hasWriteJob(v.jobs) && (
            <p className="rounded-lg bg-warning/10 px-2.5 py-1.5 text-xs text-warning">
              Inbox / Outbox melakukan <b>aksi tulis di EDI</b> (Create Invoice / Accept PFI / Create Kuitansi) secara otomatis sesuai jadwal, tanpa konfirmasi
              dan tidak bisa dibatalkan. Coba dulu dengan Mode uji coba.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <div className="grid gap-1">
            <span className="text-xs text-fg-2">Hari</span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Hari">
              {WEEKDAYS.map(({ d, short }) => {
                const on = v.days.includes(d);
                return <button key={d} type="button" aria-pressed={on} className={toggleChip(on)} onClick={() => set({ days: on ? v.days.filter((x) => x !== d) : [...v.days, d] })}>{short}</button>;
              })}
            </div>
          </div>
          <label className="grid gap-1">
            <span className="text-xs text-fg-2">Jam (WIB)</span>
            <input type="time" className={`${inputCls} !w-auto`} value={v.run_time} onChange={(e) => set({ run_time: e.target.value.slice(0, 5) })} aria-label="Jam" />
          </label>
        </div>
        <div className="flex flex-wrap gap-5">
          <label className="inline-flex items-center gap-2"><input type="checkbox" checked={v.enabled} onChange={(e) => set({ enabled: e.target.checked })} />Aktif (jalan sesuai jadwal)</label>
          <label className="inline-flex items-center gap-2"><input type="checkbox" checked={v.dry_run} onChange={(e) => set({ dry_run: e.target.checked })} />Mode uji coba (hanya membaca, tidak mengirim data / aksi tulis)</label>
        </div>
        {err && <p className="text-xs text-warning">{err}</p>}
      </div>
    </Modal>
  );
}

/** Opsi satu job rangkaian (Fase 102): akun EDI, fitur, periode relatif, kirim ke AR Workspace. */
function JobOptions({ job, accounts, onChange, compact }: { job: ChainJob; accounts: string[]; onChange: (j: ChainJob) => void; compact?: boolean }) {
  const p = normalizeParams(job.id, job.params);
  const set = (x: Partial<typeof p>) => onChange({ ...job, params: normalizeParams(job.id, { ...p, ...x }) });
  const name = botJob(job.id)?.short ?? job.id;
  const chosen = p.accounts ?? [];
  const seg = (on: boolean) => toggleChip(on);
  return (
    <div className={`grid gap-3 border-t border-hairline px-3 py-2.5 ${compact ? "!py-2" : ""}`} role="group" aria-label={`Opsi ${name}`}>
      {isEdiJob(job.id) && (
        <div className="grid gap-1">
          <span className="text-xs text-fg-2">Akun EDI</span>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" aria-pressed={!chosen.length} className={seg(!chosen.length)} onClick={() => set({ accounts: [] })}>Semua akun aktif</button>
            {accounts.map((a) => {
              const on = chosen.includes(a);
              return <button key={a} type="button" aria-pressed={on} className={seg(on)}
                onClick={() => set({ accounts: on ? chosen.filter((x) => x !== a) : [...chosen, a] })}>{a}</button>;
            })}
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-4">
        {job.id === "edi.invoice-inbox" && (
          <>
            <div className="grid gap-1">
              <span className="text-xs text-fg-2">Fitur</span>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" aria-pressed={p.inboxMode !== "new"} className={seg(p.inboxMode !== "new")} onClick={() => set({ inboxMode: "completed" })}>Completed · Create Invoice</button>
                <button type="button" aria-pressed={p.inboxMode === "new"} className={seg(p.inboxMode === "new")} onClick={() => set({ inboxMode: "new" })}>New · Accept PFI</button>
              </div>
            </div>
            <label className="grid gap-1">
              <span className="text-xs text-fg-2">Maks. dokumen per akun (0 = semua)</span>
              <input type="number" min={0} max={200} className={`${inputCls} !w-28`} value={p.limit ?? 0} onChange={(e) => set({ limit: Number(e.target.value) })} aria-label={`Maks dokumen ${name}`} />
            </label>
          </>
        )}
        {job.id === "edi.gr" && (
          <label className="grid gap-1">
            <span className="text-xs text-fg-2">Periode (hari terakhir, 1–90)</span>
            <input type="number" min={1} max={90} className={`${inputCls} !w-28`} value={p.days ?? 30} onChange={(e) => set({ days: Number(e.target.value) })} aria-label={`Periode hari ${name}`} />
          </label>
        )}
        {job.id === "edi.kwitansi" && (
          <div className="grid gap-1">
            <span className="text-xs text-fg-2">Bulan</span>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" aria-pressed={p.month !== "previous"} className={seg(p.month !== "previous")} onClick={() => set({ month: "current" })}>Bulan berjalan</button>
              <button type="button" aria-pressed={p.month === "previous"} className={seg(p.month === "previous")} onClick={() => set({ month: "previous" })}>Bulan lalu</button>
            </div>
          </div>
        )}
        {job.id === "jasper.aging" && (
          <div className="grid gap-1">
            <span className="text-xs text-fg-2">Statement Date</span>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" aria-pressed={p.statement !== "prev_month_end"} className={seg(p.statement !== "prev_month_end")} onClick={() => set({ statement: "today" })}>Hari ini</button>
              <button type="button" aria-pressed={p.statement === "prev_month_end"} className={seg(p.statement === "prev_month_end")} onClick={() => set({ statement: "prev_month_end" })}>Akhir bulan lalu</button>
            </div>
          </div>
        )}
        {job.id === "jasper.sj-update" && (
          <label className="grid gap-1">
            <span className="text-xs text-fg-2">Rentang hari (termasuk hari ini, 1–{SJ_MAX_DAYS})</span>
            <input type="number" min={1} max={SJ_MAX_DAYS} className={`${inputCls} !w-28`} value={p.days ?? 60} onChange={(e) => set({ days: Number(e.target.value) })} aria-label={`Rentang hari ${name}`} />
          </label>
        )}
        {job.id === "jasper.send-invoice" && <span className="text-xs text-fg-2">Periode: minggu berjalan (Senin s/d hari ini).</span>}
        {"push" in p && (
          <label className="inline-flex items-center gap-2 pb-1.5"><input type="checkbox" checked={p.push !== false} onChange={(e) => set({ push: e.target.checked })} />Kirim ke AR Workspace</label>
        )}
      </div>
    </div>
  );
}
