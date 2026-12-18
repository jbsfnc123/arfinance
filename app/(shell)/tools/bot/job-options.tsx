"use client";

// Opsi satu job bot cloud (Fase 102/107): akun EDI, fitur, periode relatif, kirim ke AR Workspace.
// Dipakai editor Rangkaian & Jadwal dan Daftar Job (Tools Support › BOT).
import { inputCls, toggleChip } from "@/components/ui";
import { botJob } from "@/lib/modules/m10/bot";
import { AGING_ORGS, normalizeOrgs, toggleOrg } from "@/lib/modules/aging/org";
import { isEdiJob, normalizeParams, SJ_MAX_DAYS, type ChainJob } from "@/lib/modules/bot/chains";

/** Opsi satu job rangkaian (Fase 102): akun EDI, fitur, periode relatif, kirim ke AR Workspace. */
export function JobOptions({ job, accounts, onChange, compact }: { job: ChainJob; accounts: string[]; onChange: (j: ChainJob) => void; compact?: boolean }) {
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
            <span className="text-xs text-fg-2">Organization</span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Organization ${name}`}>
              {AGING_ORGS.map((o) => {
                const on = normalizeOrgs(p.orgs).includes(o);
                return <button key={o} type="button" aria-pressed={on} className={seg(on)} onClick={() => set({ orgs: toggleOrg(p.orgs, o) })}>{o}</button>;
              })}
            </div>
            <span className="mt-1 text-xs text-fg-2">Statement Date</span>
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
