// Rangkaian & Jadwal: susun urutan job, atur hari/jam, daftarkan ke Task Scheduler Windows.
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { useToast } from "@/components/toast";
import { btnGhost, btnPrimary, inputCls, toggleChip } from "@/components/ui";
import { AGING_ORGS, normalizeOrgs, toggleOrg } from "@/lib/modules/aging/org";
import { JOBS, jobInfo, nextRun, SJ_MAX_DAYS, WEEKDAYS } from "~/shared/catalog";
import { CHAIN_JOB_IDS, chainDefaults, chainJobLabel, initialChainParams, isWriteJob, normalizeChainParams } from "~/shared/chain-params";
import type { Chain, Config, JobId, JobParams, JobSpec } from "~/shared/types";
import { api, fmtTime } from "../api";
import { useApp } from "../store";
import { Card, Confirm, Field, PageHeader, Switch } from "../parts/common";
import { RunButtons, useSaveConfig } from "../parts/run";

type TaskRow = { chainId: string; task: { state: string; next: string | null; last: string | null; lastResult: number | null } | null };
// Fase 103: semua job kecuali Upload Faktur; opsi per job (akun, fitur, periode relatif, kirim) seperti Tools Support › BOT.
const CHAINABLE = JOBS.filter((j) => CHAIN_JOB_IDS.includes(j.id));

export function ChainsPage() {
  const { state } = useApp();
  const save = useSaveConfig();
  const toast = useToast();
  const chains = state!.config.chains;
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [edit, setEdit] = useState<Chain | null>(null);
  const [del, setDel] = useState<Chain | null>(null);
  const [runAsk, setRunAsk] = useState<{ chain: Chain; go: () => void } | null>(null);
  const reload = () => api<TaskRow[]>("/api/schedules").then(setTasks).catch((e) => toast((e as Error).message, "danger"));
  useEffect(() => { void reload(); }, [chains]); // eslint-disable-line react-hooks/exhaustive-deps

  const store = async (c: Chain) => {
    const exists = chains.some((x) => x.id === c.id);
    await save((cfg) => ({ ...cfg, chains: exists ? cfg.chains.map((x) => (x.id === c.id ? c : x)) : [...cfg.chains, c] }));
    try {
      await api("/api/schedule/apply", { chainId: c.id });
      toast(c.schedule.enabled ? "Rangkaian disimpan & jadwal Windows diperbarui." : "Rangkaian disimpan; jadwal Windows dinonaktifkan.", "success");
    } catch (e) { toast(`Jadwal Windows gagal: ${(e as Error).message}`, "danger", 8000); }
    setEdit(null);
    void reload();
  };
  const remove = async (c: Chain) => {
    await api("/api/schedule/remove", { chainId: c.id }).catch(() => {});
    await save((cfg) => ({ ...cfg, chains: cfg.chains.filter((x) => x.id !== c.id) }), "Rangkaian dihapus.");
  };

  return (
    <div className="grid gap-4">
      <PageHeader title="Rangkaian & Jadwal">
        <button type="button" className={btnPrimary} onClick={() => setEdit({ id: `rangkaian-${Date.now().toString(36)}`, name: "", jobs: [], schedule: { enabled: false, days: [1, 2, 3, 4, 5], time: "10:00" } })}>
          <Icon name="add" />Rangkaian
        </button>
      </PageHeader>
      {chains.map((c) => {
        const t = tasks.find((x) => x.chainId === c.id)?.task;
        const at = nextRun(c.schedule);
        return (
          <Card key={c.id} title={c.name} actions={<>
            <RunButtons jobs={c.jobs} pushable confirm={c.jobs.some((j) => isWriteJob(j.id)) ? (go) => setRunAsk({ chain: c, go }) : undefined} />
            <button type="button" className={btnGhost} onClick={() => setEdit(structuredClone(c))}><Icon name="edit" />Ubah</button>
            <button type="button" className={btnGhost} onClick={() => setDel(c)} aria-label={`Hapus ${c.name}`}><Icon name="delete" /></button>
          </>}>
            <div className="grid gap-1 text-[13px]">
              <div>{c.jobs.map((j) => chainJobLabel(j.id, j.params, state!.config.edi.accounts)).join(" → ") || "-"}</div>
              {c.jobs.some((j) => isWriteJob(j.id)) && (
                <div className="text-xs text-warning">Memuat Invoice Inbox / Outbox Invoice: aksi tulis di EDI berjalan otomatis sesuai jadwal tanpa konfirmasi.</div>
              )}
              <div className="text-fg-2">
                {c.schedule.enabled ? `${WEEKDAYS.filter((w) => c.schedule.days.includes(w.d)).map((w) => w.short).join(", ")} · ${c.schedule.time}` : "Jadwal nonaktif"}
                {at && ` · berikutnya ${fmtTime(at.toISOString())}`}
              </div>
              <div className="text-xs text-fg-2">
                Task Scheduler: {t ? `${t.state === "Ready" ? "terdaftar" : t.state}${t.last ? ` · terakhir ${fmtTime(t.last)}` : ""}` : c.schedule.enabled ? "belum terdaftar — buka Ubah lalu Simpan" : "tidak terdaftar"}
              </div>
            </div>
          </Card>
        );
      })}
      {edit && <ChainEditor chain={edit} config={state!.config} onCancel={() => setEdit(null)} onSave={store} />}
      <Confirm open={!!runAsk} title={`Jalankan ${runAsk?.chain.name ?? ""}`} confirmLabel="Jalankan" onClose={() => setRunAsk(null)} onConfirm={() => runAsk?.go()}>
        Rangkaian ini memuat <b>Invoice Inbox / Outbox Invoice</b>: Create Invoice / Accept / Create Kuitansi dijalankan di EDI Mitra 10 dan tidak bisa
        dibatalkan dari aplikasi. Jalankan Uji Coba dulu bila ragu.
      </Confirm>
      <Confirm open={!!del} title="Hapus rangkaian" confirmLabel="Hapus" danger onClose={() => setDel(null)} onConfirm={() => del && remove(del)}>
        Rangkaian <b>{del?.name}</b> dan jadwal Windows-nya dihapus.
      </Confirm>
    </div>
  );
}

function ChainEditor({ chain, config, onSave, onCancel }: { chain: Chain; config: Config; onSave: (c: Chain) => void; onCancel: () => void }) {
  const accountIds = config.edi.accounts.map((a) => a.id);
  // Opsi awal: params tersimpan, atau (rangkaian lama tanpa params) pengaturan job tersimpan → perilaku sama seperti sebelumnya.
  const [c, setC] = useState<Chain>(() => ({
    ...chain, jobs: chain.jobs.map((j) => ({ id: j.id, params: initialChainParams(j.id, j.params, config.jobs[j.id], accountIds) })),
  }));
  const [open, setOpen] = useState<number | null>(null);
  const add = (id: JobId) => { setC({ ...c, jobs: [...c.jobs, { id, params: normalizeChainParams(id, chainDefaults(id), accountIds) }] }); setOpen(c.jobs.length); };
  const setJob = (i: number, j: JobSpec) => setC({ ...c, jobs: c.jobs.map((x, k) => (k === i ? j : x)) });
  const move = (i: number, d: -1 | 1) => {
    const jobs = [...c.jobs];
    const j = i + d;
    if (j < 0 || j >= jobs.length) return;
    [jobs[i], jobs[j]] = [jobs[j], jobs[i]];
    setC({ ...c, jobs });
    setOpen(null);
  };
  const valid = c.name.trim() && c.jobs.length && /^([01]\d|2[0-3]):[0-5]\d$/.test(c.schedule.time);
  const save = () => onSave({ ...c, name: c.name.trim(), jobs: c.jobs.map((j) => ({ id: j.id, params: normalizeChainParams(j.id, j.params, accountIds) })) });
  return (
    <Card title={chain.name ? `Ubah ${chain.name}` : "Rangkaian baru"} className="ring-2 ring-accent-tint/40">
      <div className="grid gap-4">
        <Field label="Nama" className="max-w-sm"><input className={inputCls} value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} /></Field>
        <div className="grid gap-1.5">
          <span className="text-xs text-fg-2">Urutan job (dijalankan berurutan) — tekan Opsi untuk akun, fitur &amp; periode</span>
          {!c.jobs.length && <span className="text-[13px] text-fg-2">Belum ada job — tambahkan di bawah.</span>}
          <ol className="grid gap-1.5">
            {c.jobs.map((j, i) => {
              const info = jobInfo(j.id);
              return (
                <li key={`${j.id}-${i}`} className="rounded-lg border border-hairline">
                  <div className="flex items-center gap-2 px-2.5 py-1.5 text-[13px]">
                    <span className="w-5 text-fg-2">{i + 1}.</span>
                    <span className="flex-1">
                      {info?.label ?? j.id}
                      <span className="block text-xs text-fg-2">{chainJobLabel(j.id, j.params, config.edi.accounts)}{isWriteJob(j.id) && <span className="ml-1 text-warning">· aksi tulis EDI</span>}</span>
                    </span>
                    {j.id !== "jasper.send-invoice" && (
                      <button type="button" className={btnGhost} aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                        <Icon name={open === i ? "expand_less" : "expand_more"} />Opsi
                      </button>
                    )}
                    <button type="button" className={btnGhost} disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Naikkan ${info?.label}`}><Icon name="arrow_upward" /></button>
                    <button type="button" className={btnGhost} disabled={i === c.jobs.length - 1} onClick={() => move(i, 1)} aria-label={`Turunkan ${info?.label}`}><Icon name="arrow_downward" /></button>
                    <button type="button" className={btnGhost} onClick={() => { setC({ ...c, jobs: c.jobs.filter((_, k) => k !== i) }); setOpen(null); }} aria-label={`Hapus ${info?.label}`}><Icon name="close" /></button>
                  </div>
                  {(open === i || j.id === "jasper.send-invoice") && (
                    <JobOptions spec={j} config={config} onChange={(x) => setJob(i, x)} />
                  )}
                </li>
              );
            })}
          </ol>
          {(["jasper", "edi"] as const).map((g) => (
            <div key={g} className="flex flex-wrap items-center gap-1.5">
              <span className="w-24 text-xs text-fg-2">{g === "jasper" ? "Jaspersoft" : "EDI Mitra 10"}</span>
              {CHAINABLE.filter((j) => j.group === g).map((j) => (
                <button key={j.id} type="button" className={btnGhost} disabled={c.jobs.length >= 10} onClick={() => add(j.id)}><Icon name="add" />{j.short}</button>
              ))}
            </div>
          ))}
          {c.jobs.some((j) => isWriteJob(j.id)) && (
            <p className="rounded-lg bg-warning/10 px-2.5 py-1.5 text-xs text-warning">
              Invoice Inbox / Outbox Invoice melakukan <b>aksi tulis di EDI</b> (Create Invoice / Accept PFI / Create Kuitansi) otomatis sesuai jadwal,
              tanpa konfirmasi dan tidak bisa dibatalkan. Coba dulu dengan Uji Coba.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <Switch checked={c.schedule.enabled} onChange={(v) => setC({ ...c, schedule: { ...c.schedule, enabled: v } })} label="Jadwal otomatis" />
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Hari">
            {WEEKDAYS.map((w) => {
              const on = c.schedule.days.includes(w.d);
              return <button key={w.d} type="button" aria-pressed={on} className={toggleChip(on)}
                onClick={() => setC({ ...c, schedule: { ...c.schedule, days: on ? c.schedule.days.filter((d) => d !== w.d) : [...c.schedule.days, w.d].sort() } })}>{w.short}</button>;
            })}
          </div>
          <Field label="Jam" className="w-32"><input className={inputCls} type="time" value={c.schedule.time} onChange={(e) => setC({ ...c, schedule: { ...c.schedule, time: e.target.value } })} /></Field>
        </div>
        <div className="flex gap-2">
          <button type="button" className={btnPrimary} disabled={!valid} onClick={save}><Icon name="save" />Simpan</button>
          <button type="button" className={btnGhost} onClick={onCancel}>Batal</button>
        </div>
      </div>
    </Card>
  );
}

/** Opsi satu job rangkaian (Fase 103): akun EDI, fitur, periode relatif, kirim ke AR Workspace. */
function JobOptions({ spec, config, onChange }: { spec: JobSpec; config: Config; onChange: (j: JobSpec) => void }) {
  const accountIds = config.edi.accounts.map((a) => a.id);
  const p = normalizeChainParams(spec.id, spec.params, accountIds);
  const set = (x: Partial<JobParams>) => onChange({ ...spec, params: normalizeChainParams(spec.id, { ...p, ...x }, accountIds) });
  const info = jobInfo(spec.id);
  const chosen = p.accounts ?? [];
  const chip = (on: boolean) => toggleChip(on);
  return (
    <div className="grid gap-3 border-t border-hairline px-3 py-2.5 text-[13px]" role="group" aria-label={`Opsi ${info?.label}`}>
      {info?.group === "edi" && (
        <div className="grid gap-1">
          <span className="text-xs text-fg-2">Akun EDI</span>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" aria-pressed={!chosen.length} className={chip(!chosen.length)} onClick={() => set({ accounts: [] })}>Semua akun aktif</button>
            {config.edi.accounts.map((a) => {
              const on = chosen.includes(a.id);
              return <button key={a.id} type="button" aria-pressed={on} className={chip(on)} title={a.active ? undefined : "Akun nonaktif"}
                onClick={() => set({ accounts: on ? chosen.filter((x) => x !== a.id) : [...chosen, a.id] })}>{a.label || a.username}{!a.active && " (nonaktif)"}</button>;
            })}
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-4">
        {spec.id === "edi.invoice-inbox" && (
          <>
            <div className="grid gap-1">
              <span className="text-xs text-fg-2">Fitur</span>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" aria-pressed={p.inboxMode !== "new"} className={chip(p.inboxMode !== "new")} onClick={() => set({ inboxMode: "completed" })}>Completed · Create Invoice</button>
                <button type="button" aria-pressed={p.inboxMode === "new"} className={chip(p.inboxMode === "new")} onClick={() => set({ inboxMode: "new" })}>New · Accept</button>
              </div>
            </div>
            <Field label="Maks. dokumen per akun (0 = semua)" className="w-56">
              <input className={inputCls} type="number" min={0} max={200} value={p.limit ?? 0} onChange={(e) => set({ limit: Number(e.target.value) })} aria-label={`Maks dokumen ${info?.label}`} />
            </Field>
          </>
        )}
        {spec.id === "edi.gr" && (
          <Field label="Periode (hari terakhir, 1–90)" className="w-48">
            <input className={inputCls} type="number" min={1} max={90} value={p.days ?? 30} onChange={(e) => set({ days: Number(e.target.value) })} aria-label={`Periode hari ${info?.label}`} />
          </Field>
        )}
        {(spec.id === "edi.kwitansi" || spec.id === "jasper.invoice-by-date") && (
          <div className="grid gap-1">
            <span className="text-xs text-fg-2">{spec.id === "edi.kwitansi" ? "Bulan" : "Periode tanggal invoice"}</span>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" aria-pressed={p.month !== "previous"} className={chip(p.month !== "previous")} onClick={() => set({ month: "current" })}>Bulan berjalan</button>
              <button type="button" aria-pressed={p.month === "previous"} className={chip(p.month === "previous")} onClick={() => set({ month: "previous" })}>Bulan lalu</button>
            </div>
          </div>
        )}
        {spec.id === "jasper.aging" && (
          <div className="grid gap-1">
            <span className="text-xs text-fg-2">Organization</span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Organization">
              {AGING_ORGS.map((o) => {
                const on = normalizeOrgs(p.orgs).includes(o);
                return <button key={o} type="button" aria-pressed={on} className={chip(on)} onClick={() => set({ orgs: toggleOrg(p.orgs, o) })}>{o}</button>;
              })}
            </div>
            <span className="mt-1 text-xs text-fg-2">Statement Date</span>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" aria-pressed={p.statement !== "prev_month_end"} className={chip(p.statement !== "prev_month_end")} onClick={() => set({ statement: "today" })}>Hari ini</button>
              <button type="button" aria-pressed={p.statement === "prev_month_end"} className={chip(p.statement === "prev_month_end")} onClick={() => set({ statement: "prev_month_end" })}>Akhir bulan lalu</button>
            </div>
          </div>
        )}
        {(spec.id === "jasper.sj" || spec.id === "jasper.sj-update") && (
          <Field label={`Rentang hari (termasuk hari ini, 1–${SJ_MAX_DAYS})`} className="w-60">
            <input className={inputCls} type="number" min={1} max={SJ_MAX_DAYS} value={p.days ?? 60} onChange={(e) => set({ days: Number(e.target.value) })} aria-label={`Rentang hari ${info?.label}`} />
          </Field>
        )}
        {spec.id === "jasper.send-invoice" && <span className="text-xs text-fg-2">Periode: minggu berjalan (Senin s/d hari ini).</span>}
        {"push" in p && (
          <Switch checked={p.push !== false} onChange={(v) => set({ push: v })} label="Kirim ke AR Workspace" />
        )}
      </div>
    </div>
  );
}
