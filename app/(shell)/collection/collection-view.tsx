"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useDataset } from "@/lib/local/store";
import { useTargetLink } from "@/lib/local/target-link";
import { collectionSummary } from "@/lib/modules/collection/rows";
import { arOf, collectionRowsOf } from "@/lib/local/derived";
import { setRemarks, useRemarks } from "@/lib/modules/remarks";
import { todayJakarta } from "@/lib/parsers/date";
import { fmtTimestamp, rupiah } from "@/lib/format";
import { withReceive,
  applyExchange, DEFAULT_COLUMNS, EMPTY_FILTERS, filterRows, sortRows, withSearch,
  type CollectionRow, type CollectionSort, type ColumnKey, type Filters,
} from "@/lib/modules/collection/view-model";
import type { WaTemplate } from "@/lib/modules/collection/wa-message";
import { useViewState, writeViewState } from "@/lib/ui/view-state";
import { findTarget } from "@/lib/modules/collection/payment-history";
import { PaymentHistoryModal, type PayHistTarget } from "@/components/payment-history-modal";
import { btnGhost, card, inputCls } from "@/components/ui";
import { KpiPanel } from "./kpi-panel";
import { FilterBar } from "./filter-bar";
import { RowsTable } from "./rows-table";
import { ActionBar } from "./action-bar";
import { Icon } from "@/components/icons";
import { AGING_ORGS, DEFAULT_ORG, isAgingOrg, isDefaultOrg, orgsFor, type OrgCollections } from "@/lib/modules/aging/org";
import type { AgingLine, Datasets } from "@/lib/local/datasets";

// Fase 112: Aging Organization lain = hanya lihat → tanpa catatan/jadwal/tukar faktur/keterangan PT. Penguin Trading.
const NO_ACTIVITY: Datasets["activity"] = { notes: [], promises: [], exchanges: [] };
const NO_REMARKS = new Map<string, string>();

export type Patch = (invoiceNos: string[], fn: (r: CollectionRow) => CollectionRow) => void;

// Baris collection dihitung di browser dari dataset lokal (aging snapshot + aktivitas + setting);
// perubahan dari aksi/realtime ditambal sebagai "override" sampai dataset versi baru tiba.
export function CollectionView(props: {
  initial: string;
  preferred: string | null; // Collection Name akun (opsional): collection awal bila ada di aging
  canPayHist?: boolean;
}) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  // Fase 112: pilihan Aging per Organization (pojok kanan atas). PT. Penguin Trading = Aging utama (perilaku lama).
  const [storedOrg, setOrg] = useViewState<string>("collection:org", DEFAULT_ORG);
  const aging = useDataset("aging");
  const agingOrgs = useDataset("agingOrgs");
  const settings = useDataset("settings");
  // Fase 117: collection yang punya tagihan per Organization (aturan sama dengan isi tabel) → menentukan pilihan Organization.
  const byOrg = useMemo(() => {
    const names = (l: AgingLine[]) => new Set(collectionSummary(arOf(l, settings.data ?? null)).map((c) => c.name));
    const out: OrgCollections = {};
    if (aging.data) out[DEFAULT_ORG] = names(aging.data.lines);
    if (agingOrgs.data) for (const o of AGING_ORGS) if (!isDefaultOrg(o)) out[o] = names(agingOrgs.data.orgs[o]?.lines ?? []);
    return out;
  }, [aging.data, agingOrgs.data, settings.data]);
  const pickedOrg = isAgingOrg(storedOrg) ? storedOrg : DEFAULT_ORG;
  // Collection dari tautan/Spotlight yang tidak ada di Organization terakhir → kembali ke PT. Penguin Trading, bukan tabel kosong.
  const orgMiss = !isDefaultOrg(pickedOrg) && !!props.initial && !!byOrg[DEFAULT_ORG]?.has(props.initial) && byOrg[pickedOrg]?.has(props.initial) === false;
  const org = orgMiss ? DEFAULT_ORG : pickedOrg;
  useEffect(() => { if (orgMiss) setOrg(DEFAULT_ORG); }, [orgMiss, setOrg]);
  const other = !isDefaultOrg(org);
  const orgAging = other ? agingOrgs.data?.orgs[org] ?? null : null;
  const orgLoaded = !!agingOrgs.data;
  const lines = useMemo(() => (other ? orgAging?.lines ?? (orgLoaded ? [] : null) : aging.data?.lines ?? null),
    [other, orgAging, orgLoaded, aging.data]);
  // State tampilan per Organization (key PT. Penguin Trading tetap sama seperti sebelumnya).
  const ns = other ? `collection@${org}` : "collection";
  const activity = useDataset("activity");
  const sjReceive = useDataset("sjReceive");
  const remarks = useRemarks();
  // Pengaturan (template WA, waktu update) dari dataset lokal — halaman server tanpa query tambahan.
  const lastUpdate = other ? orgAging?.uploadedAt ?? null : (settings.data?.last_tagihan_update as string | undefined) ?? aging.data?.uploadedAt ?? null;
  // Collection terpilih, filter, kolom & centang diingat selama tab terbuka: kembali dari menu lain (tanpa ?c=)
  // langsung ke collection & tampilan yang sama. Filter & centang disimpan per collection.
  // Semua akun ber-menu Daftar Tagihan melihat semua collection (keputusan user 2026-09-29).
  const [storedColl, setColl] = useViewState(`${ns}:coll`, "");
  const ar = useMemo(() => (lines ? arOf(lines, settings.data ?? null) : []), [lines, settings.data]);
  const collections = useMemo(() => collectionSummary(ar), [ar]);
  const preferred = props.preferred && collections.some((c) => c.name === props.preferred) ? props.preferred : "";
  const coll = props.initial || storedColl || preferred;
  useEffect(() => {
    if (props.initial && props.initial !== storedColl) setColl(props.initial);
  }, [props.initial, storedColl, setColl]);
  const [storedFilters, setFilters] = useViewState<Filters>(`${ns}:${coll}:filters`, EMPTY_FILTERS);
  const [columns, setColumns] = useViewState<ColumnKey[]>("collection:columns", DEFAULT_COLUMNS);
  // Urutan dari header tabel (diingat selama tab terbuka, sama dengan kolom).
  const [sort, setSort] = useViewState<CollectionSort>("collection:sort", null);
  const [selection, setSelection] = useViewState<string[]>(`${ns}:${coll}:sel`, []);

  // Hitungan dibagi antar halaman (lib/local/derived): tidak diulang saat kembali ke menu ini.
  const plain = useMemo(() => (coll && (other || activity.data)
    ? collectionRowsOf(ar, other ? NO_ACTIVITY : activity.data!, other ? NO_REMARKS : remarks.map, coll, todayJakarta()) : []),
  [ar, activity.data, coll, remarks.map, other]);
  // Kolom Receive Date SJ dari Monitor Surat Jalan (kosong bila data penerimaan belum ada / tidak berhak).
  const received = useMemo(() => new Map((sjReceive.data?.rows ?? []).map((x) => [x.sj_key, x.receive_date])), [sjReceive.data]);
  // Fase 111: relasi Target ↔ Aging — tandai invoice yang ada di target bulan berjalan (Invoice No).
  const tl = useTargetLink();
  // Target hanya untuk Aging PT. Penguin Trading.
  const tlReady = tl.ready && !other, tlHas = tl.has;
  const base = useMemo(() => {
    const b = withReceive(plain, received);
    return tlReady ? b.map((r) => ({ ...r, target: tlHas(r.invoice_no) })) : b;
  }, [plain, received, tlReady, tlHas]);
  const [wrap, setWrap] = useViewState("collection:wrap", false);
  // Bilah pilihan melayang menutupi bagian bawah layar → tinggi tabel dikurangi setinggi bilah.
  const [barH, setBarH] = useState(0);

  const [overrides, setOverrides] = useState<{ base: CollectionRow[]; map: Map<string, CollectionRow> }>({ base, map: new Map() });
  if (overrides.base !== base) setOverrides({ base, map: new Map() }); // data versi baru → override lama dibuang
  const rows = useMemo(() => (overrides.map.size ? base.map((r) => overrides.map.get(r.invoice_no) ?? r) : base), [base, overrides]);
  const loading = other ? !agingOrgs.data || agingOrgs.loading : !aging.data || !activity.data || aging.loading;
  // Filter Target diabaikan selama relasi target belum siap / tidak bisa dibaca (atau Organization lain).
  const filters = useMemo(() => (tlReady || !storedFilters.target ? storedFilters : { ...storedFilters, target: "" as const }), [tlReady, storedFilters]);

  function reload() {
    void agingOrgs.reload();
    void settings.reload();
    if (other) return;
    void aging.reload();
    void activity.reload();
  }

  const patch: Patch = useCallback((invoiceNos, fn) => {
    setOverrides((prev) => {
      const map = new Map(prev.map);
      const byInv = new Map(prev.base.map((r) => [r.invoice_no, r]));
      for (const inv of invoiceNos) {
        const cur = map.get(inv) ?? byInv.get(inv);
        if (cur) map.set(inv, fn(cur));
      }
      return { base: prev.base, map };
    });
  }, []);

  // Realtime: catatan / jadwal bayar / tukar faktur dari pengguna lain langsung ditambal ke baris.
  useEffect(() => {
    if (!coll || other) return;
    const filter = `collection_name=eq.${coll}`;
    const channel = supabase
      .channel(`collection:${coll}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notes", filter }, ({ new: n }) => {
        const catatan = `[${n.kategori}]${n.isi ? " - " + n.isi : ""}`;
        patch([n.invoice_no], (r) => withSearch({ ...r, catatan }));
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "payment_promises", filter }, ({ new: p }) => {
        patch([p.invoice_no], (r) => withSearch({ ...r, janji_bayar: p.promise_date }));
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "invoice_exchanges", filter }, ({ new: x }) => {
        patch([x.invoice_no], (r) => applyExchange(r, x as Parameters<typeof applyExchange>[1]));
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [coll, supabase, patch, other]);

  const filtered = useMemo(() => filterRows(rows, filters), [rows, filters]);
  // Kolom yang dipakai untuk urut disembunyikan → kembali ke urutan asli.
  const activeSort = sort && columns.includes(sort.k) ? sort : null;
  const sorted = useMemo(() => sortRows(filtered, activeSort), [filtered, activeSort]);
  const byInvoice = useMemo(() => new Map(rows.map((r) => [r.invoice_no, r])), [rows]);
  const selectedRows = useMemo(
    () => selection.map((inv) => byInvoice.get(inv)).filter((r): r is CollectionRow => !!r),
    [selection, byInvoice],
  );
  // Tombol "Lihat History Pembayaran": hanya bila centang berasal dari satu BP (dan akun punya akses menunya).
  const [histTarget, setHistTarget] = useState<PayHistTarget | null>(null);
  const history = useMemo(() => {
    // Riwayat Pembayaran memakai data ERP PT. Penguin Trading → tidak untuk Organization lain.
    if (!props.canPayHist || !selectedRows.length || other) return undefined;
    const bps = new Set(selectedRows.map((r) => r.business_partner));
    if (bps.size > 1) return "multi" as const;
    const t = aging.data ? findTarget([...bps][0], aging.data.lines) : null;
    return t ?? ("none" as const);
  }, [props.canPayHist, selectedRows, aging.data, other]);

  function pick(name: string) {
    // Ganti collection: filter & centang tersimpan per collection (kembali ke collection lama = tampilan lama).
    setColl(name);
    router.replace(name ? `/collection?c=${encodeURIComponent(name)}` : "/collection");
  }
  // Ganti Organization: tetap di collection yang sama (pilihannya hanya org yang punya collection ini).
  function pickOrg(v: string) {
    if (coll) writeViewState(`${isDefaultOrg(v) ? "collection" : `collection@${v}`}:coll`, coll);
    setOrg(v);
    router.replace(coll ? `/collection?c=${encodeURIComponent(coll)}` : "/collection");
  }
  const orgs = orgsFor(coll, byOrg, org);
  const orgSelect = orgs.length < 2 ? <span className="text-[13px] text-fg-2" title={coll ? "Collection ini hanya punya tagihan di Organization ini" : undefined}>{org}</span> : (
    <select value={org} onChange={(e) => pickOrg(e.target.value)} className={`${inputCls} !w-auto`} aria-label="Organization Aging"
      title="Organization yang punya tagihan untuk collection ini. Dashboard & menu lain tetap memakai PT. Penguin Trading.">
      {orgs.map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );
  const readOnlyBadge = other && (
    <span className="rounded-full bg-warning/15 px-2.5 py-0.5 text-xs font-medium text-warning" title="Aging Organization lain hanya bisa dilihat, diekspor Excel & dikirim via WA">
      Hanya lihat · {org}
    </span>
  );

  if (!coll) {
    return (
      <div className="mx-auto max-w-5xl">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-[22px] font-semibold tracking-tight">Collection</h1>
          {readOnlyBadge}
          <span className="ml-auto">{orgSelect}</span>
        </div>
        <p className="mt-1 text-sm text-fg-2">Data per: {fmtTimestamp(lastUpdate)}</p>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {collections.map((c) => (
            <button key={c.name} type="button" onClick={() => pick(c.name)} className={`${card} p-4 text-left hover:border-accent`}>
              <div className="font-medium">{c.name}</div>
              <div className="mt-1 text-sm text-fg-2">
                {c.invoices.toLocaleString("id-ID")} invoice · {rupiah(c.total)}
              </div>
            </button>
          ))}
          {collections.length === 0 && (
            <p className="text-sm text-fg-2">{loading ? "Memuat data…" : other
              ? `Belum ada Aging ${org} — jalankan AR Bot › Aging Detail (centang Organization ini) atau upload di Pengaturan › Pusat Upload Data.`
              : "Belum ada data tagihan."}</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <select value={coll} onChange={(e) => pick(e.target.value)} className={`${inputCls} !w-auto text-base font-medium`} aria-label="Collection">
          {collections.map((c) => (
            <option key={c.name} value={c.name}>{c.name}</option>
          ))}
        </select>
        <span className="text-xs text-fg-2">Data per: {fmtTimestamp(lastUpdate)}</span>
        {readOnlyBadge}
        <span className="ml-auto">{orgSelect}</span>
        <button type="button" className={`${btnGhost} relative`} onClick={reload} disabled={loading}>
          <Icon name="refresh" size={20} />
          Refresh
        </button>
      </div>

      <KpiPanel rows={rows} filters={filters} setFilters={setFilters} loading={loading} />

      <FilterBar
        rows={rows}
        filters={filters}
        setFilters={setFilters}
        columns={columns}
        setColumns={setColumns}
        shown={filtered.length}
        loading={loading}
        target={tlReady ? tl.label : null}
        wrap={wrap}
        setWrap={setWrap}
      />

      <RowsTable
        key={`${org}:${coll}`}
        scrollKey={`${ns}:${coll}:scroll`}
        rows={sorted}
        columns={columns}
        wrap={wrap}
        loading={loading}
        targetLabel={tl.label}
        reserve={barH ? barH - 4 : 0}
        sort={activeSort}
        onSort={(k) => setSort(activeSort?.k === k ? (activeSort.dir === 1 ? { k, dir: -1 } : null) : { k, dir: 1 })}
        onHide={(k) => setColumns(columns.filter((c) => c !== k))}
        selection={selection}
        setSelection={setSelection}
        onEditKeterangan={other ? undefined : (row) => {
          const inv = row.invoice_no, current = row.keterangan;
          const text = window.prompt(`Keterangan ${row.no_sj || inv} (terikat No SJ — sama dengan Mitra10 & Hold Faktur Pajak):`, current);
          if (text === null) return;
          patch([inv], (r) => withSearch({ ...r, keterangan: text.trim() }));
          setRemarks([{ no_sj: row.no_sj, invoice_no: inv }], text, "collection").catch(() => patch([inv], (r) => withSearch({ ...r, keterangan: current })));
        }}
      />

      {/* HP: bilah pilihan tinggi & tabel sudah di batas minimum → sediakan ruang gulir agar baris terakhir bisa dilihat. */}
      {barH > 0 && <div aria-hidden className="sm:hidden" style={{ height: barH }} />}

      <ActionBar
        collection={coll}
        selected={selectedRows}
        columns={columns}
        clear={() => setSelection([])}
        patch={patch}
        serverTemplate={(settings.data?.wa_template as Partial<WaTemplate> | undefined) ?? null}
        history={history}
        onHistory={setHistTarget}
        readOnly={other}
        onHeight={setBarH}
      />
      <PaymentHistoryModal target={histTarget} onClose={() => setHistTarget(null)} />
    </div>
  );
}
