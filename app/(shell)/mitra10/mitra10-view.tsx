"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { optimistic } from "@/lib/local/store";
import { useTargetLink } from "@/lib/local/target-link";
import { TargetMark } from "@/components/target-mark";
import { LocalTable, type LCol } from "@/lib/local/table";
import { PanelField, type FilterChip } from "@/lib/local/table-toolbar";
import type { Gr, Kwitansi, Schedule } from "@/lib/local/datasets";
import { invoicesByUsername, ketOptions, poInReceiving, receivingPoSet, type GrRow, type KwRow, type WorksheetRow } from "@/lib/modules/m10/compute";
import { TANDA, type RowFlagValue } from "@/lib/modules/row-flags";
import { Tabs } from "@/components/tabs";
import { Modal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { btnPrimary, inputCls } from "@/components/ui";
import { M10Dashboard } from "./m10-dashboard";
import { M10Upload } from "./m10-upload";
import { useM10 } from "./use-m10";
import { setRemarks } from "@/lib/modules/remarks";
import { useViewState, writeViewState } from "@/lib/ui/view-state";
import { drillWrites, KK_STATE, SELISIH_ADA, SELISIH_NOL, type M10Drill } from "@/lib/modules/m10/drill";
import { useRowMarks } from "@/lib/ui/use-row-marks";
import { RowMarkButton } from "@/components/row-mark-button";
import { SiapTfButton } from "./siap-tf";
import { parseDate } from "@/lib/parsers/date";
import { fmtDate } from "@/lib/format";
import { MultiSelectList, selectionText } from "@/components/multi-select-filter";
import { MenuButton, PopoverButton } from "@/components/menu-button";
import { DateRange, DateRangeButton } from "@/components/date-range-button";
import { useBot } from "./use-bot";
import { M10Bot } from "./m10-bot";
import { BotHeader } from "./bot-header";
import { importPo, toPoRows } from "./faktur-local";
import { useFillQueue } from "./use-fill-queue";
import { fromWorksheet } from "@/lib/modules/m10/fill-queue";
import { localSendText, sendToLocalArBot } from "@/lib/bot/arbot-local";

const TABS = [
  { key: "dash", label: "Dashboard", icon: "monitoring" },
  { key: "bot", label: "BOT", icon: "smart_toy" }, // Fase 93: bot cloud EDI Mitra10
  { key: "kk", label: "Kertas Kerja", icon: "table" },
  { key: "gr", label: "Receiving", icon: "inventory" },
  { key: "kw", label: "Kwitansi", icon: "receipt_long" },
  { key: "jadwal", label: "Jadwal Bayar", icon: "event" },
  { key: "upload", label: "Upload & Setting", icon: "upload_file" },
] as const;
type Tab = (typeof TABS)[number]["key"];

// Kunci state tabel Kertas Kerja (cari/filter/urutan). Tombol Siap Kwitansi menulis filter ke kunci yang SAMA —
// jangan diturunkan dari hideKey (hideKey boleh berganti versi untuk mereset kolom tersembunyi bawaan).
const KK_KEY = KK_STATE;

const OK = "bg-success/20 text-success";
const WAIT = "bg-warning/20 text-warning";
const BAD = "bg-danger/20 text-danger";

const KK_COLS: LCol<WorksheetRow>[] = [
  { k: "username", l: "Username" }, { k: "bp_short", l: "Business Partner" }, { k: "invoice_no", l: "Invoice No" },
  { k: "invoice_date", l: "Invoice Date", d: true }, { k: "due_date", l: "Due Date", d: true }, { k: "open_amt", l: "Open Amt", n: true },
  { k: "no_po", l: "No PO" }, { k: "no_sj", l: "No SJ" },
  { k: "gr", l: "Receiving", badge: { Done: OK, Pending: WAIT } },
  { k: "tukar_faktur", l: "Kwitansi", badge: { Done: OK, Pending: WAIT } },
  { k: "selisih", l: "Selisih", n: true }, { k: "keterangan", l: "Keterangan", edit: "text", w: 200 },
  // Tanda Tolakan / LTKP / Litigasi dari tombol (Fase 82), terpisah dari Keterangan.
  { k: "tanda", l: "Tanda", badge: { Tolakan: "bg-accent/15 text-accent", LTKP: WAIT, Litigasi: BAD, Normal: "bg-surface-2 text-fg-2" } },
  // Kuitansi Date (Kwitansi pertama invoice ini) = Tgl Tukar Faktur di Daftar Tagihan (metode "Kwitansi EDI").
  { k: "kuitansi_no", l: "Kuitansi No" }, // Fase 90 — tersembunyi bawaan
  { k: "tf_date", l: "Kuitansi Date", d: true },
  { k: "jadwal_bayar", l: "Jadwal Bayar", d: true },
];
const GR_EDIT: { k: keyof Gr & string; l: string; t?: "number" }[] = [
  { k: "store_no", l: "Store No" }, { k: "delivery_to", l: "Delivery To" }, { k: "gr_no", l: "GR No" }, { k: "gr_date", l: "GR Date" },
  { k: "po_no", l: "PO No" }, { k: "po_date", l: "PO Date" }, { k: "vendor_ship_no", l: "Vendor Ship No" }, { k: "item_code", l: "Item Code" },
  { k: "item_name", l: "Item Name" }, { k: "uom", l: "UOM" }, { k: "qty_order", l: "Qty Order", t: "number" },
  { k: "qty_received", l: "Qty Received", t: "number" }, { k: "status", l: "Status" }, { k: "sj_no", l: "SJ NO" },
];
const GR_COLS: LCol<GrRow>[] = [
  ...GR_EDIT.map((f): LCol<GrRow> => ({ k: f.k, l: f.l, n: f.t === "number", edit: f.t === "number" ? "number" : "text" })),
  { k: "po_aging", l: "PO Aging" }, { k: "check_status", l: "Check", badge: { Done: OK, Check: BAD } },
];
const KW_EDIT: { k: keyof Kwitansi & string; l: string; t?: "number" | "date" }[] = [
  { k: "username", l: "Username" }, { k: "invoice_no", l: "Invoice No" }, { k: "vendor_invoice_no", l: "Vendor Invoice No" },
  { k: "invoice_date", l: "Invoice Date", t: "date" }, { k: "kuitansi_no", l: "Kuitansi No" }, { k: "kuitansi_date", l: "Kuitansi Date", t: "date" },
  { k: "accepted_date", l: "Accepted Date", t: "date" }, { k: "pfi_no", l: "PFI No" }, { k: "gr_no", l: "GR No" }, { k: "po_no", l: "PO No" },
  { k: "total_net", l: "Total Net", t: "number" },
];
const KW_COLS: LCol<KwRow>[] = [
  ...KW_EDIT.map((f): LCol<KwRow> => ({ k: f.k, l: f.l, n: f.t === "number", d: f.t === "date", edit: f.t ?? "text" })),
  { k: "jadwal_bayar", l: "Jadwal Bayar", d: true }, { k: "aging", l: "Aging", n: true }, { k: "selisih", l: "Selisih", n: true },
];
const JADWAL_COLS: LCol<Schedule>[] = [
  { k: "no_kw", l: "NO KW" }, { k: "spp", l: "SPP" }, { k: "nilai_kw", l: "Nilai KW", n: true },
  { k: "tgl_tukar_faktur", l: "Tgl Tukar Faktur", d: true }, { k: "jadwal_transfer", l: "Jadwal Bayar", d: true }, { k: "notes", l: "Notes" },
];

/** Filter rentang tanggal (Dari … s/d …) per tabel; diingat selama tab browser terbuka. Nilai tanggal baris harus ISO. */
function useDateRange(key: string) {
  const [from, setFrom] = useViewState(`mitra10:${key}:from`, "");
  const [to, setTo] = useViewState(`mitra10:${key}:to`, "");
  const inRange = (iso: string | null | undefined) => (!from && !to) || (!!iso && (!from || iso >= from) && (!to || iso <= to));
  return { from, to, setFrom, setTo, inRange };
}
/** Chip filter aktif untuk rentang tanggal (kosong bila tidak disaring). */
function rangeChip(key: string, label: string, r: { from: string; to: string; setFrom: (v: string) => void; setTo: (v: string) => void }): FilterChip[] {
  if (!r.from && !r.to) return [];
  const text = r.from && r.to ? `${fmtDate(r.from)} – ${fmtDate(r.to)}` : r.from ? `sejak ${fmtDate(r.from)}` : `s/d ${fmtDate(r.to)}`;
  return [{ key, label: `${label}: ${text}`, clear: () => { r.setFrom(""); r.setTo(""); } }];
}

/** Fase 111: baris Kertas Kerja + status relasi target (Invoice No di target bulan berjalan). Fase 124: + ada/tidak selisih. */
type KkRow = WorksheetRow & { target: "Target" | "Non Target"; selisih_ada: string };

type AddKind = { table: "gr" | "kwitansi"; fields: { k: string; l: string; t?: "number" | "date" }[] } | null;

// Port workbook "VBA Mitra10 Tukar Faktur.xlsm". Semua rumus dihitung di browser (use-m10);
// edit tampil seketika lalu disimpan ke server di belakang layar.
export function Mitra10View() {
  const supabase = useMemo(() => createClient(), []);
  const toast = useToast();
  const [tab, setTab] = useViewState<Tab>("mitra10:tab", "dash");
  const [ket, setKet] = useState("");
  const [add, setAdd] = useState<AddKind>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const m = useM10();
  const marks = useRowMarks("m10");
  const c = m.computed;

  const fail = (e: unknown) => toast(`Gagal menyimpan: ${(e as Error).message}`, "danger", 6000);
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await supabase.rpc(fn as never, args as never);
    if (error) throw error;
    return data as unknown;
  };

  // Keterangan invoice bersama (sama dengan Collection & Hold Faktur Pajak).
  function setKeterangan(rows: WorksheetRow[], text: string) {
    setRemarks(rows.map((r) => ({ no_sj: r.no_sj, invoice_no: r.invoice_no })), text, "mitra10").catch(fail);
  }

  // Filter Kertas Kerja: rentang Invoice Date & Username.
  const [from, setFrom] = useViewState("mitra10:kk:from", "");
  const [to, setTo] = useViewState("mitra10:kk:to", "");
  const [user, setUser] = useViewState("mitra10:kk:user", "");
  const users = useMemo(() => [...new Set((c?.worksheet ?? []).map((r) => r.username))].sort(), [c]);
  // Fase 93: bot cloud EDI (tab BOT + tombol kanan atas Kertas Kerja). Akun = Username EDI yang ada di data.
  const bot = useBot();
  const ediUsers = useMemo(() => users.filter(Boolean), [users]);
  // Sumber data kedua tombol Import: baris tercentang, atau semua baris tampil bila tidak ada yang dicentang.
  const importSrc = (sel: WorksheetRow[], shown: WorksheetRow[]) => {
    const src = sel.length ? sel : shown;
    if (!src.length) toast("Tidak ada baris untuk dikirim.", "danger");
    return src;
  };
  // Import to BOT (Fase 98): Kertas Kerja → tab BOT › Upload Faktur Pajak HANYA di browser ini (IndexedDB) — tanpa server.
  async function importToBot(sel: WorksheetRow[], shown: WorksheetRow[]) {
    const src = importSrc(sel, shown);
    if (!src.length) return;
    try {
      const r = await importPo(toPoRows(src));
      toast(`${r.rows.toLocaleString("id-ID")} invoice dikirim ke tab BOT › Upload Faktur Pajak (disimpan di browser ini, tidak dikirim ke server)${r.fakturItems ? ` · ${r.matched} cocok dengan PDF faktur` : ""}.`, "success", 7000);
    } catch (e) {
      toast(`Import to BOT gagal: ${(e as Error).message}`, "danger", 6000);
    }
  }
  // Import to AR BOT (Fase 98): langsung ke aplikasi AR Bot yang sedang terbuka di PC ini (127.0.0.1) — terpisah dari tab BOT.
  // Fase 99: Chrome/Edge menahan permintaan ke 127.0.0.1 sampai user menjawab pertanyaan izin → tombol "Menunggu izin…".
  const [arBusy, setArBusy] = useState<false | "send" | "perm">(false);
  async function importToArBot(sel: WorksheetRow[], shown: WorksheetRow[]) {
    const src = importSrc(sel, shown);
    if (!src.length) return;
    setArBusy("send");
    try {
      const s = await sendToLocalArBot(toPoRows(src).filter((r) => r.invoice.trim()), {
        onWaiting: () => {
          setArBusy("perm");
          toast("Browser akan menanyakan izin AR Workspace mengakses aplikasi di perangkat ini (AR Bot) — pilih Izinkan.", "info", 12000);
        },
      });
      toast(localSendText(s), s.status === "ok" ? "success" : s.status === "offline" || s.status === "unanswered" ? "warning" : "danger", s.status === "blocked" ? 20000 : 10000);
    } finally {
      setArBusy(false);
    }
  }
  // Kertas Kerja hanya menampilkan invoice outstanding; yang sudah lunas otomatis hilang.
  // Fase 111: relasi Target ↔ Aging (Invoice No di target bulan berjalan) → kolom bantu `target` untuk ikon & filter.
  const tl = useTargetLink();
  const tlHas = tl.has;
  const kkBase = useMemo((): KkRow[] => (c?.worksheet ?? []).filter((r) => r.status === "Outstanding" &&
    (!from || (r.invoice_date ?? "") >= from) && (!to || (r.invoice_date ?? "") <= to) && (!user || r.username === user))
    .map((r) => ({ ...r, target: tlHas(r.invoice_no) ? "Target" : "Non Target", selisih_ada: r.selisih !== 0 ? SELISIH_ADA : SELISIH_NOL })), [c, from, to, user, tlHas]);
  // Fase 92: filter Jadwal Bayar = daftar tanggal distinct (centang, bisa > 1, Pilih semua); null = semua.
  // Berlaku walau kolom Jadwal Bayar disembunyikan. "" = invoice yang belum punya Jadwal Bayar.
  const [jbSel, setJbSel] = useViewState<string[] | null>("mitra10:kk:jb", null);
  const jbOpts = useMemo(() => {
    const n = new Map<string, number>();
    for (const r of kkBase) { const v = r.jadwal_bayar ?? ""; n.set(v, (n.get(v) ?? 0) + 1); }
    return [...n].sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)))
      .map(([value, count]) => ({ value, count, label: value ? fmtDate(value) : "(Tanpa Jadwal)" }));
  }, [kkBase]);
  // Fase 104: ✔ di No PO yang sudah ada di tab Receiving (kolom PO No, seluruh data). Hanya tampilan (render) — Excel,
  // pencarian, Import to BOT & Import to AR BOT tetap memakai nilai No PO mentah.
  const poSet = useMemo(() => receivingPoSet(c?.gr ?? []), [c]);
  const kkCols = useMemo((): LCol<KkRow>[] => KK_COLS.map((col) => (col.k !== "no_po" ? col : {
    ...col,
    render: (r: KkRow) => (
      <>
        {r.no_po}
        {poInReceiving(r.no_po, poSet) && (
          <span className="ml-1 text-success" title="PO ini sudah ada di tab Receiving (kolom PO No)" aria-label="ada di Receiving">✔</span>
        )}
      </>
    ),
  })), [poSet]);
  const kkRows = useMemo(() => {
    if (!jbSel) return kkBase;
    const s = new Set(jbSel);
    return kkBase.filter((r) => s.has(r.jadwal_bayar ?? ""));
  }, [kkBase, jbSel]);
  // Filter tanggal: Receiving (GR Date, teks "yyyy.MM.dd" dari EDI → ISO), Kwitansi (Kuitansi Date), Jadwal Bayar.
  const grRange = useDateRange("gr"), kwRange = useDateRange("kw"), jadwalRange = useDateRange("jadwal");
  const grRows = useMemo(() => (c?.gr ?? []).filter((r) => grRange.inRange(parseDate(r.gr_date))), [c, grRange.from, grRange.to]); // eslint-disable-line react-hooks/exhaustive-deps
  const kwRows = useMemo(() => (c?.kwitansi ?? []).filter((r) => kwRange.inRange(r.kuitansi_date)), [c, kwRange.from, kwRange.to]); // eslint-disable-line react-hooks/exhaustive-deps
  const jadwalRows = useMemo(() => m.schedule.filter((r) => jadwalRange.inRange(r.jadwal_transfer)), [m.schedule, jadwalRange.from, jadwalRange.to]); // eslint-disable-line react-hooks/exhaustive-deps
  // Filter Keterangan = isi teks apa adanya.
  const ketOpts = useMemo(() => ketOptions(kkRows), [kkRows]);
  const kkChips: FilterChip[] = [
    ...(user ? [{ key: "user", label: `Username: ${user}`, clear: () => setUser(""), quick: true }] : []),
    ...rangeChip("invoice_date", "Invoice Date", { from, to, setFrom, setTo }).map((c) => ({ ...c, quick: true })),
    ...(jbSel ? [{ key: "jb", label: `Jadwal Bayar: ${selectionText(jbOpts, jbSel, "tanggal")}`, clear: () => setJbSel(null) }] : []),
  ];
  // Fase 114: dua tujuan kirim dalam satu menu (baris utama & bilah pilihan).
  const sendMenu = (sel: WorksheetRow[], shown: WorksheetRow[], up?: boolean) => (
    <MenuButton up={up} width={340} disabled={!!arBusy} icon={arBusy ? "progress_activity" : "smart_toy"} iconCls={arBusy ? "animate-spin" : ""} short={up || arBusy ? undefined : "Kirim"}
      label={arBusy === "perm" ? "Menunggu izin…" : arBusy ? "Mengirim…" : "Kirim ke BOT"} panelLabel="Kirim ke BOT"
      title={`Kirim Invoice No, No PO, No SJ & Open Amt ${sel.length ? `${sel.length.toLocaleString("id-ID")} baris tercentang` : "semua baris tampil"}`}
      entries={[
        { key: "bot", icon: "smart_toy", label: `Import to BOT${sel.length ? ` (${sel.length})` : ""}`, hint: "Ke tab BOT › Upload Faktur Pajak, tersimpan di browser ini saja",
          onSelect: () => void importToBot(sel, shown) },
        { key: "arbot", icon: "desktop_windows", label: `Import to AR BOT${sel.length ? ` (${sel.length})` : ""}`, hint: "Ke aplikasi AR Bot yang sedang terbuka di PC ini",
          onSelect: () => void importToArBot(sel, shown) },
      ]} />
  );
  const flag = (sel: WorksheetRow[], clear: () => void, f: RowFlagValue | null) => { void m.flags.setFlags(sel.map((r) => r.id), f); clear(); };
  // KPI di samping judul: invoice yang sedang tampil di tabel Kertas Kerja (ikut cari/filter), per Username.
  const [shown, setShown] = useState<WorksheetRow[]>([]);
  const kpi = useMemo(() => invoicesByUsername(shown), [shown]);
  // Fase 124: Isi No Invoice langsung dari Kertas Kerja (tombol BOT kanan atas) — baris tercentang, atau semua baris tampil;
  // akun dari kolom Username, dijalankan per akun berurutan. Yang gagal → tab BOT › Isi No Invoice.
  const fillQ = useFillQueue(bot);
  const [kkSel] = useViewState<Set<string | number>>(`table:${KK_KEY}:sel`, new Set(), { set: true });
  async function fillFromKk() {
    const src = importSrc(kkRows.filter((r) => kkSel.has(r.id)), shown);
    if (!src.length) return;
    try {
      const { queue, breakdown } = await fillQ.start(fromWorksheet(src), { source: "kk" });
      const skip = queue.results.length;
      toast(`Isi No Invoice dimulai${breakdown ? `: ${breakdown}` : ""}${queue.steps.length > 1 ? " — dijalankan berurutan per akun" : ""}` +
        `${skip ? ` · ${skip.toLocaleString("id-ID")} dilewati (Username / No PO kosong)` : ""}.`, "success", 8000);
    } catch (e) {
      toast(`Isi No Invoice: ${(e as Error).message}`, "danger", 7000);
    }
  }

  function editRow(table: "gr" | "kwitansi", id: number, key: string, value: unknown) {
    const fn = table === "gr" ? "m10_gr_save" : "m10_kw_save";
    optimistic("m10", (d) => ({ ...d, [table]: (d[table] as { id: number }[]).map((r) => (r.id === id ? { ...r, [key]: value } : r)) }),
      () => rpc(fn, { p_id: id, p_row: { [key]: value } })).catch(fail);
  }

  function deleteRows(table: "gr" | "kwitansi", ids: number[]) {
    optimistic("m10", (d) => ({ ...d, [table]: (d[table] as { id: number }[]).filter((r) => !ids.includes(r.id)) }),
      () => rpc("m10_rows_delete", { p_table: table, p_ids: ids })).catch(fail);
  }

  async function addRow() {
    if (!add) return;
    const row: Record<string, unknown> = {};
    for (const f of add.fields) {
      const v = (draft[f.k] ?? "").trim();
      row[f.k] = v === "" ? null : f.t === "number" ? Number(v.replace(/\./g, "").replace(",", ".")) : v;
    }
    const table = add.table;
    const tempId = -Date.now();
    setAdd(null);
    setDraft({});
    try {
      const id = await optimistic("m10", (d) => ({ ...d, [table]: [...(d[table] as unknown[]), { id: tempId, ...row }] }),
        () => rpc(table === "gr" ? "m10_gr_save" : "m10_kw_save", { p_id: null, p_row: row }));
      // Ganti id sementara dengan id dari server.
      await optimistic("m10", (d) => ({ ...d, [table]: (d[table] as { id: number }[]).map((r) => (r.id === tempId ? { ...r, id: Number(id) } : r)) }), async () => null);
      toast("Baris ditambahkan.", "success");
    } catch (e) { fail(e); }
  }

  // Fase 124: angka Dashboard diklik → tulis saringan tabel tujuan (view-state) lalu pindah tab.
  function drill(d: M10Drill) {
    for (const w of drillWrites(d)) writeViewState(w.key, w.value, { set: w.set });
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const deleteSchedule = (rows: Schedule[]) =>
    optimistic("m10", (d) => ({ ...d, schedule: d.schedule.filter((s) => !rows.some((r) => r.no_kw === s.no_kw)) }),
      () => rpc("m10_schedule_delete", { p_no_kw: rows.map((r) => r.no_kw) })).catch(fail);

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[22px] font-semibold tracking-tight">Mitra10 Tukar Faktur</h1>
        {tab === "kk" && !m.loading && (
          <div className="flex flex-wrap items-center gap-1.5" aria-label="Invoice tampil per Username">
            <span className="rounded-full bg-accent/15 px-2.5 py-0.5 text-xs font-medium text-accent tabular-nums">
              {kpi.total.toLocaleString("id-ID")} invoice
            </span>
            {kpi.users.map((u) => (
              <span key={u.username} className="rounded-full bg-surface-2 px-2.5 py-0.5 text-xs tabular-nums">
                <span className="text-fg-2">{u.username}</span> · {u.invoices.toLocaleString("id-ID")}
              </span>
            ))}
          </div>
        )}
        {m.error && <span className="text-sm text-danger">Gagal memuat: {m.error.message}</span>}
        {/* Fase 93: tombol BOT ringkas di ruang kosong kanan atas (Kertas Kerja). */}
        {tab === "kk" && <BotHeader bot={bot} users={ediUsers} fill={fillQ} onFill={() => void fillFromKk()} />}
      </div>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      <div className="mt-4">
        {tab === "dash" && <M10Dashboard stateKey="mitra10" m={m} onDrill={drill} />}
        {tab === "bot" && <M10Bot bot={bot} users={ediUsers} fill={fillQ} />}
        {tab === "kk" && (
          <LocalTable title="Kertas Kerja" layout="compact" stateKey={KK_KEY} hideKey="m10-kk-v3" defaultHidden={["jadwal_bayar", "kuitansi_no"]} rows={kkRows} cols={kkCols} rowKey={(r) => r.id} loading={m.loading}
            onRowsChange={setShown}
            search={["invoice_no", "business_partner", "bp_short", "no_sj", "no_po", "username", "keterangan", "tanda", "kuitansi_no"]}
            filters={[
              { k: "gr", l: "Receiving", options: ["Done", "Pending"] },
              { k: "tukar_faktur", l: "Kwitansi", options: ["Done", "Pending"] },
              { k: "tanda", l: "Tanda", options: TANDA },
              { k: "selisih_ada", l: "Selisih", options: [SELISIH_ADA, SELISIH_NOL] },
              { k: "ket_isi", l: "Keterangan", options: ketOpts },
              ...(tl.ready ? [{ k: "target" as const, l: "Target", options: ["Target", "Non Target"] }] : []),
            ]}
            onEdit={(r, _k, v) => setKeterangan([r], String(v ?? ""))}
            exportExtra={(sel, shown) => sendMenu(sel, shown)}
            quick={(
              <>
                <select value={user} onChange={(e) => setUser(e.target.value)} aria-label="Filter Username" title="Filter Username"
                  className={`${inputCls} !w-auto ${user ? "!border-accent text-accent" : ""}`}>
                  <option value="">Username</option>
                  {users.map((u) => <option key={u}>{u}</option>)}
                </select>
                <DateRangeButton label="Invoice Date" from={from} to={to} onChange={(f, t) => { setFrom(f); setTo(t); }} />
                <SiapTfButton stateKey={KK_KEY} label="Siap Kwitansi" />
              </>
            )}
            mainKeys={["gr", "tukar_faktur"]}
            chips={kkChips}
            panel={(
              <>
                <PanelField label={`Jadwal Bayar: ${selectionText(jbOpts, jbSel, "tanggal")}`} wide>
                  <MultiSelectList label="Jadwal Bayar" options={jbOpts} selected={jbSel} onChange={setJbSel} maxH="max-h-40" />
                </PanelField>
              </>
            )}
            selectable
            // Penanda warna baris (anotasi bersama, Supabase row_marks); hanya Kertas Kerja.
            rowMark={(r) => marks.map.get(r.id)}
            selectMark={tl.ready ? (r) => (r.target === "Target" ? <TargetMark label={tl.label} /> : null) : undefined}
            actions={(sel, clear, info) => (
              <>
                <MenuButton up label="Tandai" icon="fact_check" width={200} panelLabel="Tandai invoice terpilih" entries={[
                  { key: "tolakan", label: "Tandai Tolakan", tone: "text-accent", onSelect: () => flag(sel, clear, "tolakan") },
                  { key: "ltkp", label: "Tandai LTKP", tone: "text-warning", onSelect: () => flag(sel, clear, "ltkp") },
                  { key: "litigasi", label: "Tandai Litigasi", tone: "text-danger", onSelect: () => flag(sel, clear, "litigasi") },
                  { key: "normal", label: "Jadikan Normal", section: true, onSelect: () => flag(sel, clear, null) },
                ]} />
                <PopoverButton up label="Keterangan" icon="edit_note" width={300} panelLabel="Isi Keterangan" panelCls="p-3">
                  {(close) => (
                    <form onSubmit={(e) => { e.preventDefault(); close(); setKeterangan(sel, ket); clear(); }}>
                      <input autoFocus list="m10-ket" value={ket} onChange={(e) => setKet(e.target.value)} placeholder="Keterangan (kosong = hapus)" aria-label="Keterangan" className={inputCls} />
                      <datalist id="m10-ket"><option value="new inbox" /></datalist>
                      <div className="mt-2.5 flex justify-end"><button type="submit" className={btnPrimary}>Simpan untuk {sel.length.toLocaleString("id-ID")}</button></div>
                    </form>
                  )}
                </PopoverButton>
                <RowMarkButton bar ids={sel.map((r) => r.id)} hidden={info.hidden} marks={marks.map}
                  onApply={(color) => void marks.setMarks(sel.map((r) => r.id), color)} />
                {sendMenu(sel, [], true)}
              </>
            )} />
        )}
        {tab === "gr" && (
          <LocalTable title="Receiving" hideKey="m10-gr" rows={grRows} layout="compact" panel={<DateRange label="GR Date" {...grRange} />} chips={rangeChip("gr_date", "GR Date", grRange)} cols={GR_COLS} rowKey={(r) => r.id} loading={m.loading}
            search={["gr_no", "po_no", "sj_no", "item_name", "delivery_to", "vendor_ship_no", "item_code"]}
            filters={[{ k: "check_status", l: "Check", options: ["Done", "Check"] }]}
            onEdit={(r, k, v) => editRow("gr", r.id, k, v)}
            onAdd={() => setAdd({ table: "gr", fields: GR_EDIT })}
            selectable onDelete={(rows) => deleteRows("gr", rows.map((r) => r.id))} />
        )}
        {tab === "kw" && (
          <LocalTable title="KW Update" hideKey="m10-kw" rows={kwRows} layout="compact" panel={<DateRange label="Kuitansi Date" {...kwRange} />} chips={rangeChip("kuitansi_date", "Kuitansi Date", kwRange)} cols={KW_COLS} rowKey={(r) => r.id} loading={m.loading}
            search={["invoice_no", "vendor_invoice_no", "kuitansi_no", "po_no", "username"]}
            onEdit={(r, k, v) => editRow("kwitansi", r.id, k, v)}
            onAdd={() => setAdd({ table: "kwitansi", fields: KW_EDIT })}
            selectable onDelete={(rows) => deleteRows("kwitansi", rows.map((r) => r.id))} />
        )}
        {tab === "jadwal" && (
          <LocalTable title="Jadwal Bayar" rows={jadwalRows} layout="compact" panel={<DateRange label="Jadwal Bayar" {...jadwalRange} />} chips={rangeChip("jadwal_transfer", "Jadwal Bayar", jadwalRange)} cols={JADWAL_COLS} rowKey={(r) => r.no_kw} loading={m.loading}
            search={["no_kw", "spp", "notes"]} selectable onDelete={deleteSchedule} />
        )}
        {tab === "upload" && <M10Upload version={0} onDone={() => undefined} />}
      </div>

      <Modal open={!!add} title={add?.table === "gr" ? "Tambah baris GR" : "Tambah kwitansi"} onClose={() => setAdd(null)} wide
        footer={<button type="button" className={btnPrimary} onClick={addRow}>Simpan</button>}>
        <div className="grid gap-3 sm:grid-cols-2">
          {add?.fields.map((f) => (
            <label key={f.k} className="text-sm">
              <span className="text-fg-2">{f.l}{add.table === "kwitansi" && f.k === "invoice_no" ? " *" : ""}</span>
              <input type={f.t === "date" ? "date" : "text"} value={draft[f.k] ?? ""} onChange={(e) => setDraft({ ...draft, [f.k]: e.target.value })} className={`${inputCls} mt-1`} />
            </label>
          ))}
        </div>
      </Modal>
    </div>
  );
}
