"use client";

import { useMemo, useState } from "react";
import { monthLabel, rupiah } from "@/lib/format";
import {
  agingCards, categoryCounts, CATEGORY_CARDS, dueRecap, overdueByPg,
  type CollectionRow, type Filters,
} from "@/lib/modules/collection/view-model";
import { card, td, th } from "@/components/ui";
import { Icon } from "@/components/icons";

type Props = { rows: CollectionRow[]; filters: Filters; setFilters: (f: Filters) => void };

const AGING_CARDS: { key: Filters["aging"]; label: string; color: string }[] = [
  { key: "Belum Jatuh Tempo", label: "Belum Jatuh Tempo", color: "text-success" },
  { key: "Sudah Jatuh Tempo", label: "Total Sudah Jatuh Tempo", color: "text-danger" },
  { key: "1-30 Hari", label: "1 - 30 Hari", color: "text-warning" },
  { key: "31-60 Hari", label: "31 - 60 Hari", color: "text-orange-300" },
  { key: ">60 Hari", label: "> 60 Hari", color: "text-danger" },
];

const CATEGORY_COLOR: Record<string, string> = {
  Case: "text-danger",
  "Jadwal Bayar": "text-accent",
  Reminder: "text-orange-300",
  "No Respon": "text-fg-2",
  "Tidak Ada Catatan": "text-fg",
};

export function KpiPanel({ rows, filters, setFilters, loading }: Props & { loading: boolean }) {
  const [open, setOpen] = useState(false);
  const aging = useMemo(() => agingCards(rows), [rows]);
  const due = useMemo(() => dueRecap(rows), [rows]);
  const byPg = useMemo(() => overdueByPg(rows), [rows]);

  return (
    <section className={`${card} mt-4`}>
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-4 py-3 text-left">
        <Icon name={open ? "expand_less" : "expand_more"} size={20} />
        <span className="font-medium">KPI Aging &amp; Rekap</span>
      </button>
      {open && (
        <div className="space-y-4 border-t border-line p-4">
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {AGING_CARDS.map((c) => {
              const a = aging[c.key as string];
              const active = filters.aging === c.key;
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setFilters({ ...filters, aging: active ? "" : c.key })}
                  className={`rounded-xl border p-3 text-left ${active ? "border-accent bg-pill/40" : "border-line bg-surface-2"}`}
                >
                  <div className={`text-xs ${c.color}`}>{c.label}</div>
                  <div className="mt-1 font-medium">{loading ? "…" : rupiah(a?.nominal)}</div>
                  <div className="text-xs text-fg-2">{a?.count ?? 0} invoice</div>
                </button>
              );
            })}
          </div>

          <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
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
                          className={`border-t border-line ${g.key ? "cursor-pointer hover:bg-surface-2" : ""} ${active ? "bg-pill/40" : ""}`}
                        >
                          <td className={td}>{g.label}</td>
                          <td className={`${td} text-right`}>{g.count}</td>
                          <td className={`${td} text-right`}>{rupiah(g.nominal)}</td>
                        </tr>
                      );
                    })}
                    {byPg.groups.length === 0 && (
                      <tr className="border-t border-line"><td className={`${td} text-fg-2`} colSpan={3}>{loading ? "Memuat…" : "Tidak ada tagihan yang sudah jatuh tempo."}</td></tr>
                    )}
                    <tr className="border-t border-line font-medium">
                      <td className={td}>Semua Payment Group</td>
                      <td className={`${td} text-right`}>{byPg.total.count}</td>
                      <td className={`${td} text-right`}>{rupiah(byPg.total.nominal)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div className="overflow-x-auto">
              <h3 className="mb-2 text-sm font-medium">Rekap Jatuh Tempo · per Bulan (Due Date)</h3>
              <table className="w-full text-sm">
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
                        className={`cursor-pointer border-t border-line hover:bg-surface-2 ${active ? "bg-pill/40" : ""}`}
                      >
                        <td className={td}>{m.key === "__KOSONG__" ? "Tanpa Tanggal" : monthLabel(m.key)}</td>
                        <td className={`${td} text-right`}>{m.count}</td>
                        <td className={`${td} text-right`}>{rupiah(m.nominal)}</td>
                      </tr>
                    );
                  })}
                  <tr className="border-t border-line font-medium">
                    <td className={td}>Semua Bulan</td>
                    <td className={`${td} text-right`}>{due.total.count}</td>
                    <td className={`${td} text-right`}>{rupiah(due.total.nominal)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export function CategoryCards({ rows, filters, setFilters }: Props) {
  const counts = useMemo(() => categoryCounts(rows), [rows]);
  return (
    <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
      {CATEGORY_CARDS.map((c) => {
        const active = filters.category === c;
        return (
          <button
            key={c}
            type="button"
            onClick={() => setFilters({ ...filters, category: active ? "" : c })}
            className={`rounded-xl border px-3 py-2 text-left ${active ? "border-accent bg-pill/40" : "border-line bg-surface"}`}
          >
            <div className={`text-xs ${CATEGORY_COLOR[c]}`}>{c === "Tidak Ada Catatan" ? "Belum Dicatat" : c}</div>
            <div className="text-sm font-medium">{counts[c].count} inv</div>
            <div className="text-xs text-fg-2">{rupiah(counts[c].nominal)}</div>
          </button>
        );
      })}
    </div>
  );
}
