"use client";

import { useMemo } from "react";
import { fmtNum, rupiah } from "@/lib/format";
import { agingCards, dueLabel, dueRecap, overdueByPg, type CollectionRow, type Filters } from "@/lib/modules/collection/view-model";
import { AGING_MID_TEXT, card, td, th } from "@/components/ui";
import { PopoverButton } from "@/components/menu-button";

type Props = { rows: CollectionRow[]; filters: Filters; setFilters: (f: Filters) => void; loading: boolean };

const AGING_KPI: { key: Filters["aging"]; label: string; full: string; color: string }[] = [
  { key: "Belum Jatuh Tempo", label: "Belum JT", full: "Belum Jatuh Tempo", color: "text-success" },
  { key: "Sudah Jatuh Tempo", label: "Sudah JT", full: "Total Sudah Jatuh Tempo", color: "text-danger" },
  { key: "1-30 Hari", label: "1–30 hari", full: "Lewat jatuh tempo 1–30 hari", color: "text-warning" },
  { key: "31-60 Hari", label: "31–60 hari", full: "Lewat jatuh tempo 31–60 hari", color: AGING_MID_TEXT },
  { key: ">60 Hari", label: "> 60 hari", full: "Lewat jatuh tempo lebih dari 60 hari", color: "text-danger" },
];

/**
 * Fase 117: KPI Aging selalu terlihat sebagai satu strip tipis (klik = saring tabel, klik lagi = lepas); rekap per Payment
 * Group & per Bulan dibuka sebagai panel melayang supaya tabel tidak terdorong. Angka = seluruh invoice collection.
 */
export function KpiPanel({ rows, filters, setFilters, loading }: Props) {
  const aging = useMemo(() => agingCards(rows), [rows]);
  return (
    <section className="mt-2.5 flex items-center gap-2" aria-label="KPI Aging & Rekap">
      <PopoverButton label="Rekap" icon="table" title="Rekap jatuh tempo per Payment Group & per bulan" panelLabel="Rekap Jatuh Tempo" width={860} panelCls="sm:max-w-[calc(100vw-48px)] p-4">
        {() => <Recap rows={rows} filters={filters} setFilters={setFilters} loading={loading} />}
      </PopoverButton>
      <div className={`${card} !rounded-xl min-w-0 flex-1 overflow-x-auto`}>
        <div role="group" aria-label="KPI Aging" className="grid min-w-[780px] grid-cols-5 divide-x divide-hairline">
          {AGING_KPI.map((c) => {
            const a = aging[c.key as string];
            const active = filters.aging === c.key;
            return (
              <button key={c.key} type="button" aria-pressed={active} title={`${c.full} — klik untuk ${active ? "melepas saringan" : "menyaring tabel"}`}
                onClick={() => setFilters({ ...filters, aging: active ? "" : c.key })}
                className={`px-3 py-1 text-left leading-tight outline-offset-[-2px] transition-colors first:rounded-l-xl last:rounded-r-xl pointer-coarse:min-h-11 ${active ? "bg-selection" : "hover:bg-fg/[0.04]"}`}>
                <span className="flex items-baseline justify-between gap-2 text-[11px]">
                  <span className={`font-medium ${c.color}`}>{c.label}</span>
                  <span className="tabular-nums text-fg-2">{loading ? "…" : `${(a?.count ?? 0).toLocaleString("id-ID")} inv`}</span>
                </span>
                <span className="block truncate text-[13px] font-semibold tabular-nums">{loading ? "…" : rupiah(a?.nominal)}</span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function Recap({ rows, filters, setFilters, loading }: Props) {
  const due = useMemo(() => dueRecap(rows), [rows]);
  const byPg = useMemo(() => overdueByPg(rows), [rows]);
  return (
    <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
      {/* Fase 109: pengganti "Total Alokasi · per Hari" — tagihan sudah jatuh tempo per Payment Group. */}
      <div className="min-w-0 overflow-x-auto">
        <h3 className="mb-2 text-sm font-medium">Rekap Jatuh Tempo · per Payment Group</h3>
        <div className="max-h-[22rem] overflow-y-auto">
          <table className="w-full text-sm" aria-label="Rekap Jatuh Tempo per Payment Group">
            <thead>
              <tr>
                <th className={th}>Payment Group</th>
                <th className={`${th} text-right`}>Invoice</th>
                <th className={`${th} text-right`}>Nominal Jatuh Tempo</th>
              </tr>
            </thead>
            <tbody>
              {byPg.groups.map((g) => {
                const active = !!g.key && filters.pg === g.key;
                return (
                  <tr
                    key={g.key || "__kosong__"}
                    onClick={g.key ? () => setFilters({ ...filters, pg: active ? "" : g.key }) : undefined}
                    title={g.key ? (active ? "Klik untuk hapus filter Payment Group" : "Klik untuk filter tabel ke Payment Group ini") : undefined}
                    className={`border-t border-line ${g.key ? "cursor-pointer hover:bg-fg/8" : ""} ${active ? "bg-selection" : ""}`}
                  >
                    <td className={td}>{g.label}</td>
                    <td className={`${td} text-right`}>{fmtNum(g.count)}</td>
                    <td className={`${td} text-right`}>{rupiah(g.nominal)}</td>
                  </tr>
                );
              })}
              {byPg.groups.length === 0 && (
                <tr className="border-t border-line"><td className={`${td} text-fg-2`} colSpan={3}>{loading ? "Memuat…" : "Tidak ada tagihan yang sudah jatuh tempo."}</td></tr>
              )}
              <tr className="border-t border-line font-medium">
                <td className={td}>Semua Payment Group</td>
                <td className={`${td} text-right`}>{fmtNum(byPg.total.count)}</td>
                <td className={`${td} text-right`}>{rupiah(byPg.total.nominal)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="min-w-0 overflow-x-auto">
        <h3 className="mb-2 text-sm font-medium">Rekap Jatuh Tempo · per Bulan (Due Date)</h3>
        <div className="max-h-[22rem] overflow-y-auto">
          <table className="w-full text-sm" aria-label="Rekap Jatuh Tempo per Bulan">
            <thead>
              <tr>
                <th className={th}>Bulan</th>
                <th className={`${th} text-right`}>Invoice</th>
                <th className={`${th} text-right`}>Nominal</th>
              </tr>
            </thead>
            <tbody>
              {due.months.map((m) => {
                const active = filters.due === m.key;
                return (
                  <tr
                    key={m.key}
                    onClick={() => setFilters({ ...filters, due: active ? null : m.key })}
                    className={`cursor-pointer border-t border-line hover:bg-fg/8 ${active ? "bg-selection" : ""}`}
                  >
                    <td className={td}>{dueLabel(m.key)}</td>
                    <td className={`${td} text-right`}>{fmtNum(m.count)}</td>
                    <td className={`${td} text-right`}>{rupiah(m.nominal)}</td>
                  </tr>
                );
              })}
              <tr className="border-t border-line font-medium">
                <td className={td}>Semua Bulan</td>
                <td className={`${td} text-right`}>{fmtNum(due.total.count)}</td>
                <td className={`${td} text-right`}>{rupiah(due.total.nominal)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
