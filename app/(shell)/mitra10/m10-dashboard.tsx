"use client";

import { useMemo } from "react";
import { fmtDate, fmtTimestamp, monthLabel, rupiah } from "@/lib/format";
import { todayJakarta } from "@/lib/parsers/date";
import { m10Dashboard, type DashInput, type Stat } from "@/lib/modules/m10/compute";
import type { AgingLine, Schedule } from "@/lib/local/datasets";
import { card, inputCls, td, th } from "@/components/ui";
import { TableBox } from "@/components/table-box";
import { useViewState } from "@/lib/ui/view-state";

const pct = (a: number, b: number) => (b ? `${(Math.floor((a / b) * 1000) / 10).toFixed(1)}%` : "0%");

type Scoped = { computed: DashInput; agingLines: AgingLine[]; schedule: Schedule[] };
export type DashSource = {
  computed: DashInput | null; agingLines: AgingLine[]; schedule: Schedule[]; lastAging: string | null;
  // Satu filter (Username / Cabang) yang memengaruhi seluruh data dashboard.
  filter?: { label: string; options: string[]; scope: (key: string) => Scoped | null };
};

// Port sheet Dashboard: dihitung di browser dari data lokal (dulu RPC SQL yang timeout).
// Dipakai Mitra10 & RKM (tanpa jadwal bayar → kartu Jadwal disembunyikan).
export function M10Dashboard({ m, showJadwal = true, stateKey }: { m: DashSource; showJadwal?: boolean; stateKey: string }) {
  const [month, setMonth] = useViewState<string | null>(`${stateKey}:dash:month`, null);
  const [key, setKey] = useViewState(`${stateKey}:dash:filter`, "");
  const src = useMemo<Scoped | null>(() => (key && m.filter ? m.filter.scope(key) : m.computed ? { computed: m.computed, agingLines: m.agingLines, schedule: m.schedule } : null),
    [key, m.filter, m.computed, m.agingLines, m.schedule]);
  const d = useMemo(() => (src ? m10Dashboard(src.computed, src.agingLines, src.schedule, { month, today: todayJakarta(), lastAging: m.lastAging, activeInvoices: stateKey === "mitra10" }) : null),
    [src, m.lastAging, month, stateKey]);

  if (!d) return <div className="h-40 animate-pulse rounded-xl bg-surface-2" />;
  const s = d.summary;
  const jadwal = d.daily.filter((x) => Number(x.jadwal) !== 0);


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
        {" · "}Pending {monthLabel(d.prevMonth)}: <b className="text-fg">{s.pendingPrev}</b>
        {" · "}Pending {monthLabel(d.curMonth)}: <b className="text-fg">{s.pendingCur}</b>
      </div>

      <div className={`grid gap-4 ${showJadwal ? "lg:grid-cols-3" : "lg:grid-cols-2"}`}>
        <section className={`${card} p-4`}>
          <h2 className="mb-2 text-sm font-medium">Ringkasan Kertas Kerja</h2>
          <Lines rows={[
            ["Total invoice di Kertas Kerja", s.total],
            ["Invoice outstanding", s.outstanding],
            ["Open Amt outstanding", rupiah(s.openOutstanding)],
            ...(stateKey === "mitra10" ? [] : [["Invoice lunas", s.lunas] as [string, number]]),
            ["GR pending (outstanding)", s.grPending],
            ["Siap tukar faktur (GR Done, TF Pending)", s.siapTukar],
            ["Tukar faktur Done", `${s.tfDone} (${pct(s.tfDone, s.outstanding)})`],
            ["Selisih tidak nol (TF Done)", s.selisihNonZero],
            [stateKey === "mitra10" ? "Tolakan / LTKP / Litigasi" : "LTKP / Litigasi", stateKey === "mitra10" ? `${s.tolakan} / ${s.ltkp} / ${s.litigasi}` : `${s.ltkp} / ${s.litigasi}`],
            ["Receiving perlu dicek (Check)", d.grCheck],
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
            ...jadwal.map((x): [string, string] => [fmtDate(x.date), rupiah(x.jadwal)]),
            ["Total jadwal bayar", rupiah(jadwal.reduce((a, x) => a + Number(x.jadwal), 0))],
            ["Rata-rata tukar faktur → transfer", `${d.scheduleAvgDays ?? "-"} hari`],
          ]} />
        </section>}
      </div>

      <section className={`${card} p-4`}>
        <h2 className="text-sm font-medium">Rekap bulanan tukar faktur (berdasarkan Invoice Date)</h2>
        <StatTable first="Bulan" rows={d.monthly.map((m) => ({ ...m, key: m.month, label: monthLabel(m.month) }))} />
      </section>

      <section className={`${card} p-4`}>
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-medium">Detail harian</h2>
          <select value={d.month} onChange={(e) => setMonth(e.target.value)} className={`${inputCls} ml-auto !w-auto`}>
            {[...d.months].reverse().map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
        </div>
        <StatTable first="Tanggal" jadwal={showJadwal} siapTT={stateKey === "mitra10"} colorDone rows={d.daily.map((x) => ({ ...x, key: x.date, label: fmtDate(x.date) }))} />
      </section>

    </div>
  );
}

function Lines({ rows }: { rows: [string, string | number][] }) {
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

function StatTable({ first, rows, jadwal, siapTT, colorDone }: { first: string; jadwal?: boolean; siapTT?: boolean; colorDone?: boolean; rows: (Stat & { key: string; label: string; jadwal?: number; siapTT?: number })[] }) {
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
                <td className={`${td} text-right`}>{r.invoice}</td>
                <td className={`${td} text-right`}>{r.done}</td>
                <td className={`${td} text-right`}>{r.invoice - r.done}</td>
                {siapTT && <td className={`${td} text-right`}>{r.siapTT ?? 0}</td>}
                <td className={`${td} text-right`}>{pct(r.done, r.invoice)}</td>
                <td className={`${td} text-right`}>{r.avgLama ?? "-"}</td>
                {jadwal && <td className={`${td} text-right`}>{r.jadwal ? Number(r.jadwal).toLocaleString("id-ID") : ""}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </TableBox>
    </div>
  );
}
