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
  CHAIN_JOBS, chainJobsLabel, emptyChain, MAX_CHAIN_JOBS, nextRunLabel, scheduleLabel, toRow, validateChain, WEEKDAYS,
  type BotChain, type ChainDraft,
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
    <div className="mx-auto grid max-w-6xl gap-4 p-4 sm:p-6">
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
          <span className="text-xs text-fg-2">Jadwal dicek tiap 5 menit (WIB). Bila ada run lain berjalan, rangkaian menunggu giliran. Job: Update Receiving &amp; Update Kwitansi (hasil dikirim ke AR Workspace).</span>
        </div>
        <div className="overflow-x-auto">
          <table className={tableCls}>
            <thead><tr>
              <th className={th}>Rangkaian</th><th className={th}>Job</th><th className={th}>Jadwal</th><th className={th}>Aktif</th>
              <th className={th}>Berikutnya</th><th className={th}>Run terakhir</th><th className={th} />
            </tr></thead>
            <tbody>
              {!chains.length && <tr><td colSpan={7} className={emptyTd}>{loaded ? "Belum ada rangkaian — tekan Rangkaian baru." : "Memuat…"}</td></tr>}
              {chains.map((c) => {
                const last = lastRunOf(c.id);
                return (
                  <tr key={c.id}>
                    <td className={`${td} font-medium`}>{c.name}{c.dry_run && <span className="ml-1.5 rounded-full bg-accent/15 px-1.5 py-0.5 text-[10px] text-accent">uji coba</span>}</td>
                    <td className={td}>{chainJobsLabel(c.jobs)}</td>
                    <td className={td}>{scheduleLabel(c)}</td>
                    <td className={td}>
                      <input type="checkbox" checked={c.enabled} onChange={(e) => void toggle(c, e.target.checked)} aria-label={`Aktifkan ${c.name}`} />
                    </td>
                    <td className={`${td} text-fg-2`}>{nextRunLabel(c)}</td>
                    <td className={td}>
                      {last ? (
                        <span className="inline-flex items-center gap-1.5 text-xs">
                          <span aria-hidden className={`size-2 rounded-full ${statusDot(last)}`} />{STATUS_LABEL[last.status]} · {new Date(last.requested_at).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" })}
                          <span className="text-fg-2">({last.trigger === "schedule" ? "Jadwal" : "Manual"})</span>
                        </span>
                      ) : <span className="text-xs text-fg-2">-</span>}
                    </td>
                    <td className={`${td} text-right`}>
                      <span className="inline-flex flex-wrap justify-end gap-1.5">
                        <button type="button" className={btnGhost} disabled={blocked} onClick={() => void runNow(c, true)} title="Jalankan sekarang tanpa mengirim data"><Icon name="fact_check" />Uji Coba</button>
                        <button type="button" className={btnGhost} disabled={blocked} onClick={() => setAsk({ kind: "run", chain: c })}><Icon name="play_arrow" />Jalankan</button>
                        <button type="button" className={btnGhost} onClick={() => setEdit({ id: c.id, draft: { name: c.name, jobs: c.jobs, days: c.days, run_time: c.run_time, enabled: c.enabled, dry_run: c.dry_run } })}><Icon name="edit" />Ubah</button>
                        <button type="button" className={btnGhost} onClick={() => setAsk({ kind: "delete", chain: c })} aria-label={`Hapus ${c.name}`}><Icon name="delete" /></button>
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

      {edit && <ChainEditor value={edit.draft} isNew={!edit.id} saving={saving} onChange={(draft) => setEdit({ ...edit, draft })} onSave={() => void save()} onClose={() => setEdit(null)} />}

      <Modal open={ask?.kind === "run"} title={`Jalankan ${ask?.chain.name ?? ""}`} onClose={() => setAsk(null)}
        footer={<>
          <button type="button" className={btnGhost} onClick={() => setAsk(null)}>Batal</button>
          <button type="button" className={btnPrimary} onClick={() => ask && void runNow(ask.chain, false)}>Jalankan</button>
        </>}>
        <p className="text-[13px] leading-relaxed">
          Bot cloud akan menjalankan <b>{ask ? chainJobsLabel(ask.chain.jobs) : ""}</b> sekarang untuk semua akun EDI aktif, lalu mengirim
          data baru ke AR Workspace. Jadwal rutin tidak berubah.
        </p>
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

function ChainEditor({ value: v, isNew, saving, onChange, onSave, onClose }: {
  value: ChainDraft; isNew: boolean; saving: boolean; onChange: (v: ChainDraft) => void; onSave: () => void; onClose: () => void;
}) {
  const set = (p: Partial<ChainDraft>) => onChange({ ...v, ...p });
  const move = (i: number, d: -1 | 1) => {
    const jobs = [...v.jobs];
    [jobs[i], jobs[i + d]] = [jobs[i + d], jobs[i]];
    set({ jobs });
  };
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
          <span className="text-xs text-fg-2">Urutan job (dijalankan berurutan)</span>
          <ol className="grid gap-1.5">
            {v.jobs.map((j, i) => (
              <li key={`${j.id}-${i}`} className="flex items-center gap-2 rounded-lg border border-hairline px-2.5 py-1.5">
                <span className="w-5 text-fg-2">{i + 1}.</span>
                <span className="flex-1">{botJob(j.id)?.label ?? j.id}</span>
                <button type="button" className={btnGhost} disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Naikkan ${botJob(j.id)?.label}`}><Icon name="arrow_upward" /></button>
                <button type="button" className={btnGhost} disabled={i === v.jobs.length - 1} onClick={() => move(i, 1)} aria-label={`Turunkan ${botJob(j.id)?.label}`}><Icon name="arrow_downward" /></button>
                <button type="button" className={btnGhost} onClick={() => set({ jobs: v.jobs.filter((_, k) => k !== i) })} aria-label={`Hapus ${botJob(j.id)?.label}`}><Icon name="close" /></button>
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-1.5">
            {CHAIN_JOBS.map((id) => (
              <button key={id} type="button" className={btnGhost} disabled={v.jobs.length >= MAX_CHAIN_JOBS}
                onClick={() => set({ jobs: [...v.jobs, { id }] })}><Icon name="add" />{botJob(id).label}</button>
            ))}
          </div>
          <span className="text-xs text-fg-2">Periode bawaan: Receiving 30 hari terakhir, Kwitansi bulan berjalan. Inbox, Outbox &amp; Upload Faktur tetap dijalankan manual.</span>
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
          <label className="inline-flex items-center gap-2"><input type="checkbox" checked={v.dry_run} onChange={(e) => set({ dry_run: e.target.checked })} />Mode uji coba (tidak mengirim data)</label>
        </div>
        {err && <p className="text-xs text-warning">{err}</p>}
      </div>
    </Modal>
  );
}
