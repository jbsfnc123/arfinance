"use client";

import { useMemo, type ReactNode } from "react";
import { fmtDate, fmtTimestamp, monthLabel, rupiah } from "@/lib/format";
import { todayJakarta } from "@/lib/parsers/date";
import { m10Dashboard, type DashInput, type Stat } from "@/lib/modules/m10/compute";
import type { AgingLine, Schedule } from "@/lib/local/datasets";
import { card, inputCls, td, th } from "@/components/ui";
import { TableBox } from "@/components/table-box";
import { useViewState } from "@/lib/ui/view-state";
import { drillDay, drillJadwal, drillMonth, SELISIH_ADA, type DrillKind, type M10Drill } from "@/lib/modules/m10/drill";

const pct = (a: number, b: number) => (b ? `${(Math.floor((a / b) * 1000) / 10).toFixed(1)}%` : "0%");

type Scoped = { computed: DashInput; agingLines: AgingLine[]; schedule: Schedule[] };
export type DashSource = {
  computed: DashInput | null; agingLines: AgingLine[]; schedule: Schedule[]; lastAging: string | null;
  // Satu filter (Username / Cabang) yang memengaruhi seluruh data dashboard.
  filter?: { label: string; options: string[]; scope: (key: string) => Scoped | null };
};

// Port sheet Dashboard: dihitung di browser dari data lokal (dulu RPC SQL yang timeout).
// Dipakai Mitra10 & RKM (tanpa jadwal bayar → kartu Jadwal disembunyikan).
// Fase 124: `onDrill` (hanya Mitra10) → angka rincian bisa diklik dan membuka Kertas Kerja yang sudah tersaring.
export function M10Dashboard({ m, showJadwal = true, stateKey, onDrill }: { m: DashSource; showJadwal?: boolean; stateKey: string; onDrill?: (d: M10Drill) => void }) {
  const [month, setMonth] = useViewState<string | null>(`${stateKey}:dash:month`, null);
  const [key, setKey] = useViewState(`${stateKey}:dash:filter`, "");
  const src = useMemo<Scoped | null>(() => (key && m.filter ? m.filter.scope(key) : m.computed ? { computed: m.computed, agingLines: m.agingLines, schedule: m.schedule } : null),
    [key, m.filter, m.computed, m.agingLines, m.schedule]);
  const d = useMemo(() => (src ? m10Dashboard(src.computed, src.agingLines, src.schedule, { month, today: todayJakarta(), lastAging: m.lastAging, activeInvoices: stateKey === "mitra10" }) : null),
    [src, m.lastAging, month, stateKey]);

  if (!d) return <div className="h-40 animate-pulse rounded-xl bg-surface-2" />;
  const s = d.summary;
  const jadwal = d.daily.filter((x) => Number(x.jadwal) !== 0);
  // Angka yang bisa diklik (Mitra10): Username dashboard ikut menjadi filter Username Kertas Kerja.
  const user = m.filter ? key : "";
  const go = onDrill;
  const kk = (f: Record<string, string> = {}) => (go ? () => go({ tab: "kk", user, f }) : undefined);
  const n = (v: number, label: string, onClick?: () => void, text?: string) => <DrillNum n={v} label={label} onClick={onClick} text={text} />;

  return (
    <div className="space-y-4">
      {m.filter && (
        <div className="flex flex-wrap items-center gap-2">
          <select value={key} onChange={(e) => setKey(e.target.value)} className={`${inputCls} !w-auto`} aria-label={`Filter ${m.filter.label}`}>
            <option value="">{m.filter.label}: semua</option>
            {m.filter.options.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
          {key && (
            <>
              <span className="rounded-full bg-pill px-2 py-0.5 text-xs text-pill-fg">Filter {m.filter.label}: {key}</span>
              <button type="button" className="text-xs text-fg-2 underline hover:text-fg" onClick={() => setKey("")}>hapus filter</button>
            </>
          )}
        </div>
      )}
      <div className="text-sm text-fg-2">
        Update aging terakhir: {d.lastAging ? fmtTimestamp(d.lastAging) : "belum pernah"}
        {" · "}Pending {monthLabel(d.prevMonth)}: <b className="text-fg">{n(s.pendingPrev, `Pending ${monthLabel(d.prevMonth)}`, go && (() => go(drillMonth(d.prevMonth, "pending", user))))}</b>
        {" · "}Pending {monthLabel(d.curMonth)}: <b className="text-fg">{n(s.pendingCur, `Pending ${monthLabel(d.curMonth)}`, go && (() => go(drillMonth(d.curMonth, "pending", user))))}</b>
      </div>

      <div className={`grid gap-4 ${showJadwal ? "lg:grid-cols-3" : "lg:grid-cols-2"}`}>
        <section className={`${card} p-4`}>
          <h2 className="mb-2 text-sm font-medium">Ringkasan Kertas Kerja</h2>
          <Lines rows={[
            ["Total invoice di Kertas Kerja", n(s.total, "Total invoice di Kertas Kerja", kk())],
            ["Invoice outstanding", n(s.outstanding, "Invoice outstanding", kk())],
            ["Open Amt outstanding", n(s.openOutstanding, "Open Amt outstanding", kk(), rupiah(s.openOutstanding))],
            ...(stateKey === "mitra10" ? [] : [["Invoice lunas", s.lunas] as [string, number]]),
            ["GR pending (outstanding)", n(s.grPending, "GR pending", kk({ gr: "Pending" }))],
            ["Siap tukar faktur (GR Done, TF Pending)", n(s.siapTukar, "Siap tukar faktur", kk({ gr: "Done", tukar_faktur: "Pending" }))],
            ["Tukar faktur Done", <>{n(s.tfDone, "Tukar faktur Done", kk({ tukar_faktur: "Done" }))} ({pct(s.tfDone, s.outstanding)})</>],
            ["Selisih tidak nol (TF Done)", n(s.selisihNonZero, "Selisih tidak nol", kk({ tukar_faktur: "Done", selisih_ada: SELISIH_ADA }))],
            [stateKey === "mitra10" ? "Tolakan / LTKP / Litigasi" : "LTKP / Litigasi", <>
              {stateKey === "mitra10" && <>{n(s.tolakan, "Tolakan", kk({ tanda: "Tolakan" }))} / </>}
              {n(s.ltkp, "LTKP", kk({ tanda: "LTKP" }))} / {n(s.litigasi, "Litigasi", kk({ tanda: "Litigasi" }))}
            </>],
            ["Receiving perlu dicek (Check)", n(d.grCheck, "Receiving perlu dicek", go && (() => go({ tab: "gr", f: { check_status: "Check" } })))],
            ["Invoice aging belum masuk Kertas Kerja", d.agingNotInWorksheet],
          ]} />
        </section>
        <section className={`${card} p-4`}>
          <h2 className="mb-2 text-sm font-medium">Data Aging (Master Aging)</h2>
          <Lines rows={[
            ["Jumlah invoice aging", d.aging.count],
            ["Total Open Amt", rupiah(d.aging.totalOpen)],
            ...d.aging.buckets.map((b): [string, string] => [b.label, `${rupiah(b.value)} · ${pct(b.value, d.aging.totalOpen)}`]),
            ["Rata-rata umur (hari)", d.aging.avgDays],
          ]} />
        </section>
        {showJadwal && <section className={`${card} p-4`}>
          <h2 className="mb-2 text-sm font-medium">Jadwal Bayar {monthLabel(d.month)}</h2>
          <Lines rows={[
            ...jadwal.map((x): [string, ReactNode] => [fmtDate(x.date), n(Number(x.jadwal), `Jadwal bayar ${fmtDate(x.date)}`, go && (() => go(drillJadwal(x.date, user))), rupiah(x.jadwal))]),
            ["Total jadwal bayar", rupiah(jadwal.reduce((a, x) => a + Number(x.jadwal), 0))],
            ["Rata-rata tukar faktur → transfer", `${d.scheduleAvgDays ?? "-"} hari`],
          ]} />
        </section>}
      </div>

      <section className={`${card} p-4`}>
        <h2 className="text-sm font-medium">Rekap bulanan tukar faktur (berdasarkan Invoice Date)</h2>
        <StatTable first="Bulan" rows={d.monthly.map((m) => ({ ...m, key: m.month, label: monthLabel(m.month) }))}
          onDrill={go && ((k, kind) => go(drillMonth(k, kind, user)))} />
      </section>

      <section className={`${card} p-4`}>
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-medium">Detail harian</h2>
          <select value={d.month} onChange={(e) => setMonth(e.target.value)} className={`${inputCls} ml-auto !w-auto`}>
            {[...d.months].reverse().map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
        </div>
        <StatTable first="Tanggal" jadwal={showJadwal} siapTT={stateKey === "mitra10"} colorDone rows={d.daily.map((x) => ({ ...x, key: x.date, label: fmtDate(x.date) }))}
          onDrill={go && ((k, kind) => go(drillDay(k, kind, user)))} onJadwal={go && ((k) => go(drillJadwal(k, user)))} />
      </section>

    </div>
  );
}

/** Angka rincian; bila `onClick` ada & nilainya bukan 0 → tombol bergaya tautan (buka Kertas Kerja tersaring). */
function DrillNum({ n, label, onClick, text }: { n: number; label: string; onClick?: () => void; text?: string }) {
  const t = text ?? n.toLocaleString("id-ID");
  if (!onClick || !n) return <>{t}</>;
  return (
    <button type="button" onClick={onClick} title="Buka data ini (tersaring)" aria-label={`${label}: ${t} — buka data tersaring`}
      className="cursor-pointer rounded-sm tabular-nums underline decoration-current/40 decoration-dotted underline-offset-2 hover:text-accent hover:decoration-solid focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent">
      {t}
    </button>
  );
}

function Lines({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="space-y-1 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3 border-b border-line/40 py-1">
          <dt className="text-fg-2">{k}</dt>
          <dd className="text-right font-medium">{typeof v === "number" ? v.toLocaleString("id-ID") : v}</dd>
        </div>
      ))}
    </dl>
  );
}

function StatTable({ first, rows, jadwal, siapTT, colorDone, onDrill, onJadwal }: {
  first: string; jadwal?: boolean; siapTT?: boolean; colorDone?: boolean; rows: (Stat & { key: string; label: string; jadwal?: number; siapTT?: number })[];
  onDrill?: (key: string, kind: DrillKind) => void; onJadwal?: (key: string) => void;
}) {
  const cell = (r: { key: string; label: string }, v: number, kind: DrillKind, name: string) =>
    <DrillNum n={v} label={`${name} ${r.label}`} onClick={onDrill && (() => onDrill(r.key, kind))} />;
  return (
    <div className="mt-3 overflow-hidden">
      <TableBox bare fill={false} maxHeight="max-h-[60vh]" className="mt-3">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line">
              <th className={th}>{first}</th><th className={`${th} text-right`}>Invoice</th><th className={`${th} text-right`}>Done</th>
              <th className={`${th} text-right`}>Pending</th>
              {siapTT && <th className={`${th} text-right`} title="Receiving Done & Kwitansi Pending">Siap TT</th>}
              <th className={`${th} text-right`}>% Done</th><th className={`${th} text-right`}>Rata2 hari</th>
              {jadwal && <th className={`${th} text-right`}>Jadwal Bayar</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              // Detail harian: hijau bila semua invoice sudah tukar faktur (100%), merah bila belum.
              <tr key={r.key} className={`border-b border-line/50 ${colorDone && r.invoice > 0 ? (r.done >= r.invoice ? "text-success" : "text-danger") : ""}`}>
                <td className={td}>{r.label}</td>
                <td className={`${td} text-right`}>{cell(r, r.invoice, "invoice", "Invoice")}</td>
                <td className={`${td} text-right`}>{cell(r, r.done, "done", "Done")}</td>
                <td className={`${td} text-right`}>{cell(r, r.invoice - r.done, "pending", "Pending")}</td>
                {siapTT && <td className={`${td} text-right`}>{cell(r, r.siapTT ?? 0, "siap", "Siap TT")}</td>}
                <td className={`${td} text-right`}>{pct(r.done, r.invoice)}</td>
                <td className={`${td} text-right`}>{r.avgLama ?? "-"}</td>
                {jadwal && <td className={`${td} text-right`}>{r.jadwal ? <DrillNum n={Number(r.jadwal)} label={`Jadwal bayar ${r.label}`} onClick={onJadwal && (() => onJadwal(r.key))} /> : ""}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </TableBox>
    </div>
  );
}
