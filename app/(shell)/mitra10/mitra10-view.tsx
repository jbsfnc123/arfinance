"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { optimistic } from "@/lib/local/store";
import { useTargetLink } from "@/lib/local/target-link";
import { TargetMark } from "@/components/target-mark";
import { LocalTable, type LCol } from "@/lib/local/table";
import type { Gr, Kwitansi, Schedule } from "@/lib/local/datasets";
import { invoicesByUsername, ketOptions, poInReceiving, receivingPoSet, type GrRow, type KwRow, type WorksheetRow } from "@/lib/modules/m10/compute";
import { TANDA, type RowFlagValue, type Tanda } from "@/lib/modules/row-flags";
import { TandaFilter } from "@/components/tanda-filter";
import { Tabs } from "@/components/tabs";
import { Modal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { btnGhost, btnPrimary, inputCls } from "@/components/ui";
import { M10Dashboard } from "./m10-dashboard";
import { M10Upload } from "./m10-upload";
import { useM10 } from "./use-m10";
import { setRemarks } from "@/lib/modules/remarks";
import { useViewState } from "@/lib/ui/view-state";
import { useRowMarks } from "@/lib/ui/use-row-marks";
import { RowMarkButton } from "@/components/row-mark-button";
import { SiapTfButton } from "./siap-tf";
import { parseDate } from "@/lib/parsers/date";
import { fmtDate } from "@/lib/format";
import { MultiSelectFilter } from "@/components/multi-select-filter";
import { Icon } from "@/components/icons";
import { useBot } from "./use-bot";
import { M10Bot } from "./m10-bot";
import { BotHeader } from "./bot-header";
import { importPo, toPoRows } from "./faktur-local";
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
const KK_KEY = "m10-kk";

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
function DateRange({ label, r }: { label: string; r: ReturnType<typeof useDateRange> }) {
  return (
    <span className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-fg-2">{label}</span>
      <input type="date" value={r.from} onChange={(e) => r.setFrom(e.target.value)} className={`${inputCls} !w-auto`} aria-label={`${label} dari`} />
      <span className="text-fg-2">s/d</span>
      <input type="date" value={r.to} onChange={(e) => r.setTo(e.target.value)} className={`${inputCls} !w-auto`} aria-label={`${label} sampai`} />
      {(r.from || r.to) && <button type="button" className={btnGhost} onClick={() => { r.setFrom(""); r.setTo(""); }}>Reset</button>}
    </span>
  );
}

/** Fase 111: baris Kertas Kerja + status relasi target (Invoice No di target bulan berjalan). */
type KkRow = WorksheetRow & { target: "Target" | "Non Target" };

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
    .map((r) => ({ ...r, target: tlHas(r.invoice_no) ? "Target" : "Non Target" })), [c, from, to, user, tlHas]);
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
  // Filter Keterangan = isi teks apa adanya; jumlah per Tanda untuk tombol filter (dari baris Kertas Kerja saat ini).
  const ketOpts = useMemo(() => ketOptions(kkRows), [kkRows]);
  const tandaCounts = useMemo(() => {
    const n: Record<Tanda, number> = { Normal: 0, Tolakan: 0, LTKP: 0, Litigasi: 0 };
    for (const r of kkRows) n[r.tanda]++;
    return n;
  }, [kkRows]);
  const flag = (sel: WorksheetRow[], clear: () => void, f: RowFlagValue | null) => { void m.flags.setFlags(sel.map((r) => r.id), f); clear(); };
  // KPI di samping judul: invoice yang sedang tampil di tabel Kertas Kerja (ikut cari/filter), per Username.
  const [shown, setShown] = useState<WorksheetRow[]>([]);
  const kpi = useMemo(() => invoicesByUsername(shown), [shown]);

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
        {tab === "kk" && <BotHeader bot={bot} users={ediUsers} />}
      </div>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      <div className="mt-4">
        {tab === "dash" && <M10Dashboard stateKey="mitra10" m={m} />}
        {tab === "bot" && <M10Bot bot={bot} users={ediUsers} />}
        {tab === "kk" && (
          <LocalTable title="Kertas Kerja" stateKey={KK_KEY} hideKey="m10-kk-v3" defaultHidden={["jadwal_bayar", "kuitansi_no"]} rows={kkRows} cols={kkCols} rowKey={(r) => r.id} loading={m.loading}
            onRowsChange={setShown}
            search={["invoice_no", "business_partner", "bp_short", "no_sj", "no_po", "username", "keterangan", "tanda", "kuitansi_no"]}
            filters={[
              { k: "gr", l: "Receiving", options: ["Done", "Pending"] },
              { k: "tukar_faktur", l: "Kwitansi", options: ["Done", "Pending"] },
              { k: "tanda", l: "Tanda", options: TANDA },
              { k: "ket_isi", l: "Keterangan", options: ketOpts },
              ...(tl.ready ? [{ k: "target" as const, l: "Target", options: ["Target", "Non Target"] }] : []),
            ]}
            onEdit={(r, _k, v) => setKeterangan([r], String(v ?? ""))}
            exportExtra={(sel, shown) => (
              <>
                <button type="button" className={btnGhost} onClick={() => void importToBot(sel, shown)}
                  title="Kirim Invoice No, No PO, No SJ & Open Amt ke tab BOT › Upload Faktur Pajak di browser ini saja — tidak ada data yang dikirim ke server (baris tercentang; bila tidak ada, semua baris tampil)">
                  <Icon name="smart_toy" size={16} />Import to BOT{sel.length ? ` (${sel.length})` : ""}
                </button>
                <button type="button" className={btnGhost} disabled={!!arBusy} onClick={() => void importToArBot(sel, shown)}
                  title="Kirim Invoice No, No PO, No SJ & Open Amt langsung ke aplikasi AR Bot yang sedang terbuka di PC ini (127.0.0.1) — diterapkan seperti Excel PO (baris tercentang; bila tidak ada, semua baris tampil)">
                  <Icon name={arBusy ? "progress_activity" : "desktop_windows"} size={16} className={arBusy ? "animate-spin" : ""} />
                  {arBusy === "perm" ? "Menunggu izin…" : arBusy ? "Mengirim…" : `Import to AR BOT${sel.length ? ` (${sel.length})` : ""}`}
                </button>
              </>
            )}
            toolbar={(
              <span className="flex flex-wrap items-center gap-2 text-sm">
                <SiapTfButton stateKey={KK_KEY} label="Siap Kwitansi" />
                <TandaFilter stateKey={KK_KEY} counts={tandaCounts} />
                <span className="text-fg-2">Invoice Date</span>
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inputCls} !w-auto`} />
                <span className="text-fg-2">s/d</span>
                <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${inputCls} !w-auto`} />
                <select value={user} onChange={(e) => setUser(e.target.value)} className={`${inputCls} !w-auto`}>
                  <option value="">Username: semua</option>
                  {users.map((u) => <option key={u}>{u}</option>)}
                </select>
                {(from || to || user) && <button type="button" className={btnGhost} onClick={() => { setFrom(""); setTo(""); setUser(""); }}>Reset</button>}
                <MultiSelectFilter label="Jadwal Bayar" unit="tanggal" options={jbOpts} selected={jbSel} onChange={setJbSel} />
              </span>
            )}
            selectable
            // Penanda warna baris (anotasi bersama, Supabase row_marks); hanya Kertas Kerja.
            rowMark={(r) => marks.map.get(r.id)}
            selectMark={tl.ready ? (r) => (r.target === "Target" ? <TargetMark label={tl.label} /> : null) : undefined}
            actions={(sel, clear, info) => (
              <span className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1" role="group" aria-label="Tandai invoice terpilih">
                  <button type="button" className={`${btnGhost} !text-accent`} onClick={() => flag(sel, clear, "tolakan")}>Tandai Tolakan</button>
                  <button type="button" className={`${btnGhost} !text-warning`} onClick={() => flag(sel, clear, "ltkp")}>Tandai LTKP</button>
                  <button type="button" className={`${btnGhost} !text-danger`} onClick={() => flag(sel, clear, "litigasi")}>Tandai Litigasi</button>
                  <button type="button" className={btnGhost} onClick={() => flag(sel, clear, null)}>Jadikan Normal</button>
                </span>
                <input list="m10-ket" value={ket} onChange={(e) => setKet(e.target.value)} placeholder="Keterangan (kosong = hapus)" className={`${inputCls} !w-56`} />
                <datalist id="m10-ket"><option value="new inbox" /></datalist>
                <button type="button" className={btnGhost} onClick={() => { setKeterangan(sel, ket); clear(); }}>Simpan untuk {sel.length}</button>
                <RowMarkButton ids={sel.map((r) => r.id)} hidden={info.hidden} marks={marks.map}
                  onApply={(color) => void marks.setMarks(sel.map((r) => r.id), color)} />
              </span>
            )} />
        )}
        {tab === "gr" && (
          <LocalTable title="Receiving" hideKey="m10-gr" rows={grRows} toolbar={<DateRange label="GR Date" r={grRange} />} cols={GR_COLS} rowKey={(r) => r.id} loading={m.loading}
            search={["gr_no", "po_no", "sj_no", "item_name", "delivery_to", "vendor_ship_no", "item_code"]}
            filters={[{ k: "check_status", l: "Check", options: ["Done", "Check"] }]}
            onEdit={(r, k, v) => editRow("gr", r.id, k, v)}
            onAdd={() => setAdd({ table: "gr", fields: GR_EDIT })}
            selectable onDelete={(rows) => deleteRows("gr", rows.map((r) => r.id))} />
        )}
        {tab === "kw" && (
          <LocalTable title="KW Update" hideKey="m10-kw" rows={kwRows} toolbar={<DateRange label="Kuitansi Date" r={kwRange} />} cols={KW_COLS} rowKey={(r) => r.id} loading={m.loading}
            search={["invoice_no", "vendor_invoice_no", "kuitansi_no", "po_no", "username"]}
            onEdit={(r, k, v) => editRow("kwitansi", r.id, k, v)}
            onAdd={() => setAdd({ table: "kwitansi", fields: KW_EDIT })}
            selectable onDelete={(rows) => deleteRows("kwitansi", rows.map((r) => r.id))} />
        )}
        {tab === "jadwal" && (
          <LocalTable title="Jadwal Bayar" rows={jadwalRows} toolbar={<DateRange label="Jadwal Bayar" r={jadwalRange} />} cols={JADWAL_COLS} rowKey={(r) => r.no_kw} loading={m.loading}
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
