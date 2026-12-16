// Penjelasan per halaman untuk chatbot AR Helpdesk (Fase 63). Teks keterangan/aturan yang dulu tampil di halaman
// dipindah ke sini; tampilan hanya menampilkan data. `menu` = nilai yang dikirim ke chatbot (menuLabel(href)).
// Dipakai scripts/export-menu-help.mjs untuk membangkitkan MenuHelp.js di Apps Script.

export type MenuHelp = { href: string; menu: string; text: string[] };

export const MENU_HELP: MenuHelp[] = [
  { href: "/dashboard/collection", menu: "Dashboard › Collection", text: [
    "Memantau kinerja collection & piutang outstanding per bulan target.",
    "Total Target = jumlah target bulan terpilih (Pengaturan › Upload Target Bulanan). Sudah Terkumpul = target − sisa di Aging. Sisa Outstanding = invoice target yang belum lunas. Jadwal Bayar = invoice target yang punya Jadwal Bayar (dari Daftar Tagihan atau upload Jadwal Bayar Mitra10).",
    "Terkumpul + Jadwal Bayar = perkiraan pencapaian bila semua jadwal bayar terealisasi.",
    "10 BP · Jatuh Tempo Terlama = invoice target yang belum lunas, diurutkan dari umur jatuh tempo terlama.",
    "Rincian Pencapaian = target, terkumpul, sisa & jadwal bayar per kelompok (Marketing / Branch / Collection).",
    "Business Partner Outstanding = BP yang masih punya invoice target belum lunas bulan terpilih: Marketing, Collection, Outstanding, Overdue (lewat jatuh tempo per cut off) & Not Overdue. All diurut outstanding terbesar; Overdue / Not Overdue hanya menampilkan BP yang punya nilai itu dan diurut nilainya. Filter Marketing & Collection; tabel bisa dicari & diekspor Excel.",
    "Business Partner Outstanding punya dua tab: Summary (per BP, di atas) dan Detail (per invoice: semua invoice target bulan terpilih, termasuk yang Lunas). Detail menampilkan Group (Payment Group dari file target; bila kosong dari Aging), Business Partner, Collection, Invoice No, Amnt (sisa per cut off) & Status (Overdue / Not Overdue / Lunas); kolom lain (Marketing, Branch, No SJ, Jatuh Tempo, Target, dll.) ada di Kolom tersembunyi. Klik nama BP di Summary untuk membuka Detail BP itu. Filter Group & Business Partner (dinamis: pilihannya menyesuaikan filter lain dan tab aktif — Summary tanpa invoice Lunas) berlaku di kedua tab. Filter All/Overdue/Not Overdue, Marketing & Collection berlaku di kedua tab; keduanya bisa diunduh ke Excel.",
    "Bila kosong: belum ada data Aging/target — upload lewat Pengaturan › Pusat Upload Data / Upload Target Bulanan.",
    "Closing Bulan mengunci angka bulan itu (snapshot); bulan yang sudah closing tidak berubah walau data baru di-upload. Riwayat Closing menampilkan revisi.",
  ] },
  { href: "/dashboard/tukar-faktur", menu: "Dashboard › Tukar Faktur", text: [
    "Periode = bulan invoice date. Rata-rata hari = tanggal tukar faktur − invoice date.",
    "Klik salah satu baris untuk melihat rincian invoice.",
  ] },
  { href: "/mutasi-bank", menu: "Dashboard › Mutasi Bank vs Realisasi", text: [
    "Penjualan {bulan} = total penjualan periode (Invoice Create). Uang masuk = dana diterima selama bulan itu. Target tagihan = tagihan periode sebelum bulan itu.",
    "Target bulan M tidak mencakup penjualan bulan M. Keempat pos alokasi tidak tumpang tindih: pembayaran dicocokkan ke target dulu, lalu penjualan bulan M, sisanya tagihan lain.",
    "Dikecualikan manual = transaksi mutasi yang ditandai tidak dihitung sebagai uang masuk.",
    "Upload Mutasi Rekening: boleh beberapa file & beberapa sheet; rekening dikenali dari 4 digit terakhir (nama sheet atau baris \"No. rekening :\"); hanya baris CR yang disimpan; \"SWITCHING PENGUIN\" diabaikan; tanggal yang tercakup file diganti.",
    "Upload Invoice & Payment: laporan ERP \"Invoice and Payment Date Comparison\" (per tanggal invoice atau payment), atau file berheader Invoice No., Invoice Amount, Invoice Date / Payment Document, Payment Amount, Payment Date. Data yang sama dipakai Presentasi & Marketplace — upload sekali saja.",
    "Upload Target: header Invoice No, Open Amt; mengganti seluruh target bulan terpilih (tabel target yang sama dengan Dashboard Collection).",
  ] },
  { href: "/collection", menu: "Collection › Daftar Tagihan", text: [
    "Pilih collection untuk melihat daftar tagihan. \"Data per\" = waktu update Aging terakhir.",
    "Bila kosong: belum ada data tagihan — upload Aging lewat Pengaturan › Pusat Upload Data.",
    "Bila tidak ada invoice yang cocok: ubah atau hapus filter/kata cari.",
    "Tombol Keterangan: keterangan invoice bersama — sama dengan Mitra10 & Hold Faktur Pajak.",
    "Catatan › Jadwal Bayar: tanggal rencana bayar per invoice; satu field yang sama dengan Jadwal Bayar Mitra10 dan Dashboard Collection; nilai terakhir yang diisi yang berlaku.",
    "Tukar Faktur Via Kolektor: untuk kolektor yang lupa update di Aplikasi Kolektor. Tanpa foto; dicatat sebagai input manual atas nama pengisi dan ikut Jadwal Kolektor & Laporan Harian Kolektor. Invoice yang sudah diupdate kolektor dilewati.",
    "KPI Aging & Rekap › Rekap Jatuh Tempo per Payment Group: total tagihan yang sudah lewat jatuh tempo (1-30, 31-60, >60 hari) per Payment Group collection terpilih, urut nominal terbesar; totalnya sama dengan kartu Total Sudah Jatuh Tempo. Klik baris untuk menyaring tabel ke Payment Group itu (klik lagi untuk hapus).",
    "Edit Pesan WA: placeholder {{collection}} = nama collection, {{total}} = total tagihan. Pesan ini hanya tersimpan di perangkat tersebut.",
  ] },
  { href: "/collection/case", menu: "Collection › Case", text: [
    "Log catatan Case (collection) dan Administratif dari seluruh Collection.",
  ] },
  { href: "/collection/history-pembayaran", menu: "Collection › History Pembayaran BP", text: [
    "Periode = payment date. Hanya invoice ber-tempo (Net N Days) dan tanpa TikTok/Shopee.",
    "\"belum ada data\" pada bulan = data pembayaran bulan itu belum di-upload (Invoice & Payment).",
  ] },
  { href: "/tukar-faktur/jadwal", menu: "Tukar Faktur › Laporan & Jadwal Kolektor", text: [
    "Laporan Harian: kolom merah = hari Minggu. Total = penjumlahan nilai harian.",
    "Export Excel = tabel per tanggal seperti di layar. Export Detail = data per invoice hasil Aplikasi Kolektor (Tanggal Tukar, Business Partner, No Invoice, Kolektor, Kode Unik) + sheet Titik Lokasi (satu baris per Kode Unik: jumlah BP & invoice); mengikuti Bulan & Kolektor yang dipilih.",
    "Kode Unik dibuat satu kali setiap kolektor menyimpan di Aplikasi Kolektor (format tanggal-jam, mis. 02-10-26-101500). Titik Lokasi per hari = jumlah Kode Unik yang berbeda pada hari itu; satu simpan bisa mencakup beberapa BP/invoice.",
  ] },
  { href: "/tukar-faktur/kurir", menu: "Tukar Faktur › Aplikasi Kolektor", text: [
    "Payment Group bersifat opsional, untuk menyaring toko.",
  ] },
  { href: "/tukar-faktur/ekspedisi", menu: "Tukar Faktur › Ekspedisi", text: [
    "Catat No Resi invoice yang dikirim lewat ekspedisi; data diambil dari Aging terbaru.",
    "Langkah: centang invoice di tabel Pilih Invoice, lalu isi No Resi & tanggal tukar faktur. Tersimpan sebagai tukar faktur metode Ekspedisi.",
  ] },
  { href: "/tukar-faktur/upload", menu: "Tukar Faktur › Upload Jadwal", text: [
    "Jadwal kurir diganti seluruhnya setiap upload. Hasil kunjungan kurir yang sudah tercatat tidak terhapus.",
    "File 1 Data Master Kirim (.csv): data mulai baris 6. Kolom B = Send Date, H = Business Partner, O = No Invoice, P = Date Invoice (dd/MM/yyyy atau dd-MM-yyyy). Delimiter koma, titik koma, atau tab terdeteksi otomatis.",
    "File 2 Data Aging (opsional): bila dikosongkan, Payment Group, Marketing, dan Open Amt diambil dari data tagihan terakhir.",
    "Bot ERP juga meng-upload jadwal ini otomatis setiap hari kerja.",
  ] },
  { href: "/mitra10", menu: "Tukar Faktur › Mitra10 Tukar Faktur", text: [
    "Upload 1 Aging: file MASTER AGING / Blank_A4 — laporan yang sama dengan Update Tagihan, cukup sekali (di sini atau di Pusat Upload). Mitra10 membaca baris dengan Tax Name terpilih; Aging terbaru menggantikan data aktif. Invoice yang tidak ada di Aging terbaru keluar dari dashboard & Kertas Kerja; keterangan, tanggal tukar faktur, warna & data pendukung tetap tersimpan.",
    "Upload 2 Receiving: GR_Report_Detail.csv (pemisah \";\"). SJ NO dibentuk dari Vendor Ship No; baris baru (GR No + Item Code belum ada) ditambahkan.",
    "Upload 3 Kwitansi: Invoice_Summary.csv (pemisah \";\"). Invoice No yang sudah ada dilewati. Kuitansi Date otomatis menjadi Tgl Tukar Faktur di Daftar Tagihan (metode \"Kwitansi EDI\") bila invoice belum dicatat tukar faktur manual/kurir/ekspedisi.",
    "Kertas Kerja menampilkan kolom Kuitansi Date (tanggal Kwitansi pertama invoice). Kolom Receiving = status GR (Done/Pending). Filter rentang Invoice Date di atas tabel. Filter Jadwal Bayar = daftar tanggal Jadwal Bayar yang ada (dengan jumlah invoice); centang satu, beberapa, atau Pilih semua; (Tanpa Jadwal) = invoice yang belum punya Jadwal Bayar. Filter ini tetap berlaku walau kolomnya disembunyikan. Kuitansi No (nomor Kwitansi yang sama) dan Jadwal Bayar disembunyikan bawaan — tampilkan lewat tombol kolom tersembunyi di atas tabel.",
    "Upload 4 Jadwal Bayar: Excel dengan header NO KW, SPP, NILAI KW, TGL TUKAR FAKTUR, JADWAL TRANSFER, Notes. No KW yang sudah ada diperbarui; Jadwal Bayar invoice di KW tersebut ikut terisi (satu field dengan Daftar Tagihan).",
    "Centang banyak baris sekaligus: tekan di kotak centang lalu seret ke atas/bawah — baris yang dilewati ikut dicentang; mulai dari baris yang sudah tercentang untuk menghapus centang. Berlaku di semua tabel bercentang Mitra10 (Kertas Kerja, Receiving, Kwitansi, Jadwal Bayar).",
    "Tanda ✔ di kolom No PO Kertas Kerja = PO itu sudah ada di tab Receiving (kolom PO No, seluruh data Receiving). Hanya tampilan: tidak ikut ke Excel, pencarian, Import to BOT, maupun Import to AR BOT.",
    "Siap Kwitansi = Receiving sudah Done, Kwitansi masih Pending (kolom Kwitansi = status tukar faktur lewat Kwitansi EDI).",
    "Dashboard › Detail harian: kolom Siap TT = jumlah invoice per Invoice Date dengan Receiving Done & Kwitansi Pending (bagian dari kolom Pending; definisi sama dengan Siap Kwitansi).",
    "Tanda Tolakan / LTKP / Litigasi: centang invoice di Kertas Kerja lalu klik Tandai Tolakan, Tandai LTKP, Tandai Litigasi, atau Jadikan Normal (bisa banyak sekaligus). Tombol Semua / Normal / Tolakan / LTKP / Litigasi menyaring tabel; Dashboard menghitung Tolakan / LTKP / Litigasi dari tanda ini. Filter Keterangan hanya menyaring isi teks Keterangan.",
    "Tanda tersambung dengan Arsip / Task Complete Cek Selisih Harga lewat No PO: menandai invoice yang No PO-nya ada di sana ikut mengubah tanda PO itu dan semua invoice lain dengan No PO sama — begitu juga sebaliknya.",
    "Bot cloud EDI Mitra10 (tanpa AR Bot di PC): Update Receiving (GR Report Detail), Update Kwitansi (Invoice Summary per bulan), Inbox New/Completed (Create Invoice / Accept PFI) & Outbox Create Kuitansi dijalankan dari tombol BOT di kanan atas Kertas Kerja; tab BOT berisi Upload Faktur Pajak. Uji Coba = hanya membaca/mencari tanpa mengirim data atau mengubah EDI; Jalankan pada Inbox, Outbox & Upload Faktur meminta konfirmasi. Satu run berjalan pada satu waktu. Riwayat Run (status, durasi, ringkasan, log, Batalkan) di tab BOT tersembunyi bawaan — tekan Tampilkan Riwayat Run. Akun EDI kosong = semua akun aktif.",
    "Tombol BOT di kanan atas Kertas Kerja (Receiving · Kwitansi · Inbox · Outbox) membuka form job (param, Uji Coba, Jalankan); titik kecil = status run terakhir. Selama run berjalan, KPI progres tampil di sebelahnya, mis. 'Receiving · Akun 1/4 · ✓Login › Download CSV › Upload CSV' atau 'Inbox Completed · Create Invoice 1/10' (× = batalkan). Setelah Update Receiving / Kwitansi selesai, data Kertas Kerja otomatis dimuat ulang.",
    "Import to BOT (di sebelah tombol Excel): kirim Invoice No, No PO, No SJ & Open Amt baris tercentang — bila tidak ada yang dicentang, semua baris yang tampil — ke tab BOT › Upload Faktur Pajak (pengganti Excel PO / Tempel PO). Proses hanya terjadi di browser ini: data disimpan di browser, tidak dikirim ke server. PDF Faktur Coretax dipecah per faktur di browser dan disimpan di browser ini; saat dijalankan PDF dalam antrean hanya transit sementara ke bot dan dihapus setelah run selesai.",
    "Import to AR BOT (tombol terpisah, di sebelah Import to BOT): kirim data yang sama langsung ke aplikasi AR Bot yang sedang terbuka di PC yang sama (127.0.0.1) — tidak lewat server, tidak mengubah tab BOT. Di AR Bot diterapkan otomatis seperti Excel PO (daftar faktur dicentang sesuai data, sheet Invoice diganti, ikut dipakai saat PDF faktur baru diunggah). Bila AR Bot belum dibuka, muncul pesan 'AR Bot tidak ditemukan di PC ini'. Saat pertama kali, Chrome/Edge menanyakan izin AR Workspace mengakses aplikasi di perangkat ini (tombol berubah menjadi 'Menunggu izin…') — pilih Izinkan; pengiriman berlanjut otomatis. Bila izin pernah ditolak: di PWA klik menu ⋮ di bilah judul › Info aplikasi / Setelan situs (di tab browser: ikon di kiri bilah alamat › Setelan situs), ubah 'Aplikasi di perangkat ini' / 'Jaringan lokal' menjadi Izinkan, muat ulang, lalu coba lagi. Bila AR Bot sedang menjalankan bot, kirim ulang setelah selesai.",
    "Tab BOT › Upload Faktur Pajak: filter Status (centang satu/beberapa status, gaya filter Excel) dan tombol Excel (unduh baris yang tampil pada mode aktif). Centang semua hanya mengenai baris yang tampil. Mode Isi No Invoice+Upload FP: faktur Ready hanya bila data lengkap — invoice cocok dengan data Import to BOT, No PO dan No SJ terisi; selain itu Belum Ready (keterangan menyebut yang kurang) dan tidak ikut antrean. Lengkapi di Kertas Kerja lalu Import to BOT lagi. Mode Upload FP & Isi No Invoice tidak memakai Belum Ready.",
  ] },
  { href: "/rkm", menu: "Tukar Faktur › RKM Tukar Faktur", text: [
    "Upload Aging: MASTER AGING / Blank_A4 (cukup sekali, di sini atau di Pusat Upload). RKM membaca baris dengan Tax Name terpilih; No SJ baru otomatis masuk Kertas Kerja dan invoice yang hilang dari aging berstatus Lunas.",
    "Upload Receiving: Excel portal RKM (No. GRPO, No. Pengiriman, Tanggal GRPO, Jumlah GRPO/GRN, No. Faktur Pajak, Cabang, dst.). No. Pengiriman dicocokkan dengan No SJ aging. Mengganti seluruh isi Receiving.",
    "Upload Kwitansi: Excel portal RKM (No. GRPO, No. Pengiriman, No. Faktur Pajak, Jumlah Faktur Pajak, Pembuat, Tanggal Input, dst.). SJ yang ada di sini = Tukar Faktur Done. Mengganti seluruh isi Kwitansi.",
  ] },
  { href: "/monitor-surat-jalan", menu: "Tukar Faktur › Monitor Surat Jalan", text: [
    "Data SJ = isi update TERAKHIR saja (Laporan Serah Terima Surat Jalan By Shipment Date, nomor berawalan SJ/): setiap update mengganti seluruh data lama. Tidak bergantung pada Aging.",
    "Marketing Group diambil dari laporan Invoice by Date (BP Name = Business Partner; bila lebih dari satu, dari invoice terbaru) dan digabung sebelum dikirim. BP tanpa invoice di rentang yang sama tampil (tanpa Marketing Group).",
    "Rata-rata waktu penerimaan = Receive Date tersimpan (Receiver yang diakui) − Tanggal SJ (hari kalender), satu nilai per SJ; durasi negatif & tanggal masa depan tidak dihitung. Umur belum diterima = hari ini − Tanggal SJ. Filter (Dashboard & Kertas Kerja sama): periode Tanggal SJ, Area, Business Partner (ketik lalu pilih dari daftar), Marketing Group.",
    "Dashboard: ringkasan per Business Partner per bulan Tanggal SJ — tiap bulan (judul bulan di atas, dipisah garis & warna lembut berselang) berisi Qty SJ, Diterima, Belum Diterima, ditambah grup Total & % Diterima. Klik nama BP untuk melihat SJ-nya di Kertas Kerja; tabel bisa dicari, diurutkan & diekspor ke Excel.",
    "Setting › Business Partner, Area & Marketing Group yang ditampilkan: hapus centang untuk menyembunyikan BP/Area/Marketing Group dari Dashboard & Kertas Kerja (berlaku untuk semua user; hanya Controller/Super Admin yang dapat mengubah). BP/Area/Marketing Group baru otomatis tercentang; daftar urut A-Z.",
    "Upload manual: file CSV Laporan Serah Terima Surat Jalan By Shipment Date (wajib) + file Excel Invoice by Date (opsional, untuk Marketing Group). Data SJ lama diganti seluruhnya. Per SJ disimpan Tanggal SJ, Area, Business Partner, Marketing Group, Locator, Send Date, serta Receive Date & Receiver.",
    "Aturan upload: per SJ dipakai baris pertama dengan Receiver diakui & Receive Date valid (disaring server). Bila upload gagal di tengah, ulangi — data selalu diganti dari awal.",
    "Receiver yang diakui: hanya baris dengan Receiver aktif di daftar yang disimpan (tanpa beda huruf besar/kecil & spasi). Menonaktifkan Receiver membuat SJ yang diterimanya kembali \"Belum diterima\"; menambah Receiver berlaku untuk upload berikutnya; data tersimpan tidak diubah; perubahan dicatat di jejak perubahan.",
    "AR Bot (job Pengkinian Data Surat Jalan) setiap hari kerja mengunduh Serah Terima SJ & Invoice by Date 60 hari terakhir, menggabungkan Marketing Group di PC, lalu mengganti data SJ di sini. Data invoice/penjualan tidak dikirim.",
  ] },
  { href: "/faktur/pengajuan", menu: "Faktur Pajak › Pengajuan Pembatalan & Revisi", text: [
    "Satu pengajuan bisa berisi beberapa invoice. Request, alasan, dan keterangan terbawa ke invoice berikutnya.",
  ] },
  { href: "/faktur/list", menu: "Faktur Pajak › Daftar Pengajuan", text: [
    "Keterangan invoice sama dengan Collection, Mitra10 & Hold.",
    "Dokumen LTKP: PDF maksimal 10 MB, disimpan privat — hanya bisa dibuka pengguna yang login.",
  ] },
  { href: "/faktur/ltkp", menu: "Faktur Pajak › LTKP", text: [
    "LTKP = Laporan Tindakan Koreksi & Pencegahan dari pengajuan pembatalan/revisi faktur.",
  ] },
  { href: "/coretax", menu: "Faktur Pajak › XML CoreTax", text: [
    "Muat file XML bulk faktur pajak dari CoreTax lewat tombol Pilih XML.",
    "Faktur yang dihapus tidak ikut diekspor atau disimpan.",
  ] },
  { href: "/billing/komisi", menu: "Billing › Komisi dan Cashback", text: [
    "Tab Komisi adalah kalkulator PPh komisi; angka yang diisi tidak disimpan ke database dan hilang saat halaman ditutup.",
    "Orang Pribadi (PPh 21, penerima bukan pegawai): DPP = 50% × jumlah komisi bruto, lalu dikenai tarif progresif Pasal 17: 0–60 juta 5%, 60–250 juta 15%, 250–500 juta 25%, 500 juta–5 miliar 30%, di atas 5 miliar 35%.",
    "Untuk beberapa baris, tarif progresif dihitung dari akumulasi DPP semua baris; setiap baris Transaksi adalah komisi satu transaksi; semua transaksi satu kelompok sehingga lapisan bersambung. Tabel Rincian Lapisan menampilkan potongan tiap transaksi per lapisan (mis. 50/80/20 jt: Trx 1 50 jt @5%, Trx 2 70 jt @5% + 10 jt @15%, Trx 3 20 jt @15%, total PPh 5,25 jt).",
    "Badan (PPh 23): PPh = 2% × jumlah komisi bruto.",
    "Diterima = jumlah komisi − PPh. Tidak ada pilihan tanpa NPWP karena NIK berlaku sebagai NPWP. Pembulatan rupiah ke bawah.",
    "Tab Cashback masih dalam pengembangan.",
  ] },
  { href: "/billing/email-customer", menu: "Billing › Email Customer", text: [
    "Email penagihan per Business Partner, 4 tab: BP CBD, Group CBD, BP TOP, Group TOP. Payment Group, Collection & Marketing yang kosong diisi dari database (Aging terkini, cadangan invoice ERP) lewat Key BP; nilai abu-abu = diisi dari database.",
    "Value (Key BP) mis. 1000258-PKP dicocokkan ke database; Payment Group dikosongkan agar diambil dari database. Tab Group: PIC AR & email mengikuti Payment Group (berlaku untuk semua BP di grup); menghapus grup juga mengarsipkan BP anggotanya. Catatan Email contoh: \"Kirim ke Adm Sales Surabaya\".",
    "Kolom minggu dipotong setiap Sabtu (mis. Okt: 1–3, 4–10, 11–17, 18–24, 25–31). ✓ kuning = ada penjualan, email belum dikirim; klik → ✓ hijau = email sudah dikirim (klik lagi untuk membatalkan); ✗ = tidak ada penjualan. KPI Total/Pending/Done mengikuti bulan, tab & filter tabel.",
    "Sumber penjualan TOP: invoice ERP \"Invoice and Payment Date Comparison\" (Pusat Upload), dicocokkan lewat Key BP.",
    "Sumber penjualan CBD: tombol Upload CBD Sales — file ERP Payment/Receipt; dipakai AR Receipt (Prepaid) & (Prepaid-ESPAY), tanggal = Transaction Date, dokumen Reversed diabaikan, Value = teks setelah \"_\" terakhir di Business Partner. Hanya tanda (Value + tanggal) yang disimpan, tanpa nominal.",
  ] },
  { href: "/cek-harga", menu: "Rekonsiliasi › Cek Selisih Harga PO/SO", text: [
    "Upload SO: file Excel SO dari ERP (tab Sheet0). Kolom: Document No, Date PO, No PO Customer (atau no_po), Business Partner, Price List, Document Status, Grand Total. SO hanya disimpan di browser ini (tidak dikirim ke server), menggantikan SO sebelumnya, dan terhapus saat logout. Tab Data MASTER menampilkan SO lokal ini. Filter awalan Business Partner: pisahkan koma, kosongkan = semua. Filter Document Status: persis, kosongkan = semua.",
    "Upload PO: kategori menentukan tipe file & kolom — Mitra10: CSV, No PO di kolom A, Total IDR di kolom U; RKM: Excel, No PO (Docnum) kolom A, Total kolom E. Boleh lebih dari 1 file. Rekonsiliasi diproses di browser dengan SO lokal dan hasilnya tetap tersimpan di browser sampai dihapus/logout.",
    "PO berstatus Selisih otomatis masuk Arsip — hanya No PO yang belum ada di Arsip / Task Complete; PO yang sudah ada tidak ditambahkan lagi. Kolom Arsip: Baru masuk Arsip, Sudah di Arsip, atau Sudah Selesai.",
    "Database hanya menyimpan Arsip & Task Complete.",
    "Arsip & Task Complete: centang PO lalu Tandai Tolakan / LTKP / Litigasi / Jadikan Normal, isi Keterangan (Simpan untuk N, atau klik sel Keterangan), Tandai Completed (Arsip) / Kembalikan ke Arsip (Task Complete), atau Hapus. Tombol Semua / Normal / Tolakan / LTKP / Litigasi menyaring tabel.",
    "Tanda tersambung dua arah dengan Mitra10 Tukar Faktur lewat No PO: menandai PO di sini ikut menandai semua invoice Mitra10 dengan No PO itu (termasuk invoice yang muncul kemudian), dan menandai invoice di Mitra10 ikut mengubah tanda PO-nya di sini. Keterangan tidak ikut. Menghapus PO di sini tidak menghapus tanda invoice Mitra10.",
  ] },
  { href: "/marketplace", menu: "Rekonsiliasi › Marketplace", text: [
    "Laporan yang didukung: Laporan Penghasilan Shopee (sheet Summary + Penghasilan), Riwayat Saldo Shopee (Transaction Report), Laporan TikTok (Laporan + Detail pesanan).",
    "Mode arus kas: upload Laporan Penghasilan periode ini untuk grafik & rekonsiliasi. Dana dilepas = dana yang diterima penjual; Saldo Keluar = penarikan + penyesuaian.",
  ] },
  { href: "/presentasi", menu: "Dashboard › Presentasi AR", text: [
    "Template berisi 1 sheet per slide dan terisi data yang tersimpan untuk bulan itu. Data presentasi berdiri sendiri — tidak mengambil data dari menu lain. Bulan tercentang bila semua sheet wajib terisi.",
  ] },
  { href: "/tools/bot", menu: "Tools Support › BOT", text: [
    "Khusus Super Admin (sementara). Rangkaian & Jadwal bot cloud: rangkaian = urutan job yang dijalankan berurutan + hari & jam (WIB). Berjalan di bot cloud — PC tidak perlu menyala.",
    "Job yang bisa dimasukkan: EDI Mitra10 — Update Receiving, Update Kwitansi, Inbox New/Completed, Outbox Create Kuitansi; Jaspersoft — Aging Detail, Send Invoice To Customer, Pengkinian Data Surat Jalan. Upload Faktur tetap manual (butuh PDF).",
    "Opsi per job (tombol Opsi di editor): akun EDI (Semua akun aktif atau pilih), Kirim ke AR Workspace, Receiving N hari terakhir, Kwitansi bulan berjalan/bulan lalu, Inbox Completed (Create Invoice) / New (Accept PFI) + maks dokumen per akun, Aging Statement Date hari ini / akhir bulan lalu (dikirim per tanggal posisinya), Send Invoice minggu berjalan, Pengkinian SJ rentang hari. Periode dihitung saat rangkaian berjalan.",
    "Inbox/Outbox melakukan aksi tulis di EDI otomatis sesuai jadwal tanpa konfirmasi (badge 'aksi tulis') — coba dulu dengan Mode uji coba.",
    "Daftar Job (di bawah Rangkaian & Jadwal): jalankan satu job sekarang secara manual — Opsi (akun, fitur, periode, kirim) diingat di tab browser ini; Uji Coba langsung jalan tanpa mengirim data / aksi tulis; Jalankan meminta konfirmasi. Status run terakhir tiap job tampil di barisnya; semua run ada di Riwayat Run BOT.",
    "Jadwal dicek tiap 5 menit: rangkaian jalan paling lambat ±5 menit setelah jamnya, sekali per hari. Bila ada run BOT lain sedang berjalan, rangkaian menunggu giliran (hari yang sama). Mengubah hari/jam membuat rangkaian boleh jalan lagi hari itu bila jam barunya belum lewat.",
    "Mode uji coba: rangkaian hanya membaca EDI tanpa mengirim data. Tombol Uji Coba / Jalankan menjalankan rangkaian sekarang tanpa mengubah jadwal. Riwayat Run Rangkaian menampilkan pemicu (Jadwal/Manual), status, durasi & log.",
  ] },
  { href: "/tools/pdf-editor", menu: "Tools Support › PDF Editor", text: [
    "Semua diproses di browser — file tidak dikirim ke server; dokumen hanya tersimpan di memori tab (tutup/refresh = daftar kosong).",
    "Format gambar: JPG, PNG, WebP, GIF, BMP (dikonversi otomatis). HEIC/HEIF dari iPhone belum bisa dibaca browser — ubah dulu ke JPG.",
    "Foto → PDF: setiap foto jadi satu halaman; seret untuk mengurutkan, putar bila perlu; foto tidak gepeng/terpotong.",
    "Gabung: semua halaman tampil; seret untuk mengatur urutan, putar atau hapus per halaman, lalu terapkan.",
    "Halaman terakhir → pertama: memindahkan halaman terakhir menjadi halaman pertama untuk satu atau semua dokumen; nama file tetap.",
    "Tempel gambar: klik halaman, tempel dengan Ctrl+V, Pilih foto, atau seret foto ke halaman; geser untuk memindah, tarik sudut kanan bawah untuk ubah ukuran (tahan Shift untuk bebas).",
    "Kompres: Aman = struktur PDF disimpan ulang (0–25% lebih kecil, teks tetap bisa dipilih). Kuat = setiap halaman jadi gambar (jauh lebih kecil, teks tidak bisa dipilih lagi).",
  ] },
  { href: "/pengaturan/upload", menu: "Pengaturan › Pusat Upload Data", text: [
    "Upload laporan ERP sekali di sini — datanya tersimpan satu kali dan langsung dipakai semua menu terkait. Upload ulang file yang sama tidak membuat data dobel.",
    "File yang diterima: Aging (Blank_A4), Invoice & Payment Date Comparison, Target bulanan, Mutasi rekening; boleh banyak sekaligus.",
    "Checklist: status kembali silang setiap ganti hari (WIB). Target cukup sekali per bulan.",
    "Bot ERP meng-upload Aging otomatis setiap hari kerja.",
  ] },
  { href: "/pengaturan/target", menu: "Pengaturan › Upload Target Bulanan", text: [
    "Target menjadi dasar Total Target & Sudah Terkumpul di Dashboard Collection. Upload ulang untuk bulan yang sama mengganti target bulan itu.",
    "Kolom wajib: Invoice No dan Target (atau Open Amt). Opsional: Marketing, Collection Name, Business Partner, Due Date, Branch — bila kosong diambil dari data tagihan. Tata letak lama sheet \"Tagihan\" (A = Target, F = Invoice, J = Branch) juga diterima.",
  ] },
  { href: "/pengaturan/arsip", menu: "Pengaturan › Arsip Data", text: [
    "Arsip Data: data historis yang sudah dipindah dari Supabase ke Google Drive (Pembayaran ERP, Invoice ERP, Snapshot Aging, Target Collection, Mutasi Bank). Pilih jenis data & periode → tabel bisa dicari, difilter, dan diunduh Excel.",
    "Pembayaran ERP di arsip membawa salinan data invoice-nya (BP, tanggal invoice, jatuh tempo, termin).",
    "Cadangan mingguan (khusus Super Admin): setiap Senin 01:00 WIB semua tabel master (pelanggan & email customer, kontak, catatan, jadwal bayar, tukar faktur, Mitra10/RKM, akun tanpa PIN, pengaturan, data closing) disalin ke Google Drive; 12 cadangan terakhir disimpan. Bisa dicadangkan manual & diunduh sebagai Excel (1 sheet per tabel).",
    "Hak baca arsip mengikuti hak baca data aslinya (mis. pemegang menu Mutasi Bank bisa membaca arsip mutasi & ERP).",
    "Hapus Data Upload (khusus Super Admin): pilih jenis data (Mutasi Rekening, Pelunasan/Pembayaran ERP, Invoice ERP, Target, Snapshot Aging, Penerimaan SJ, Kwitansi & GR Mitra10, CBD Sales, CoreTax, Jadwal Kolektor, RKM, SO Master) dan periode → pratinjau jumlah baris & nominal → Unduh cadangan Excel → Hapus periode, lalu ketik periode (mis. 2026-09) untuk konfirmasi. Penghapusan permanen & tercatat. Target periode Closed dan Aging aktif / yang dipakai periode Open tidak bisa dihapus. Bila periode sudah diarsip ke Google Drive, centang \"hapus juga arsip\" agar halaman tidak lagi menampilkannya dari arsip.",
  ] },
  { href: "/pengaturan/wa-template", menu: "Pengaturan › Template WA", text: [
    "Template bawaan untuk semua collection; collection tetap bisa mengubah pesan di perangkatnya lewat \"Edit Pesan WA\".",
    "Placeholder {{collection}} = nama collection, {{total}} = total tagihan.",
  ] },
  { href: "/", menu: "Beranda", text: [
    "Portal (Finance): pilih workspace; login berlaku di semua workspace tangki.space. AR Workspace = piutang (collection, tukar faktur, faktur pajak, rekonsiliasi); AP Workspace = hutang usaha (menyusul); Aplikasi Kolektor = tukar faktur kolektor di HP.",
    "Navigasi: komputer memakai Dock di bawah layar & Ctrl+K untuk mencari; HP memakai tombol ^ di tengah bawah — ketuk atau geser ke atas untuk memunculkan deretan menu, lalu pilih grup atau Cari aplikasi.",
    "Tab: setiap menu yang dibuka menjadi tab di bawah bar atas (maks. 10; tab paling lama tidak dipakai ditutup otomatis). Pindah tab tidak memuat ulang halaman — filter, isian & posisi gulir tetap. × atau klik tengah = tutup tab; klik kanan = Muat ulang tab / Tutup tab lain. Daftar tab tetap ada setelah refresh browser, tetapi isian yang belum disimpan hilang. Beranda, Marketplace, Upload Target & Template WA dimuat ulang saat tabnya dibuka kembali.",
    "Chat AR Helpdesk (tombol hijau, bisa digeser ke posisi lain; klik ganda = kembali ke pojok kanan bawah): pilih topik yang ditawarkan untuk jawaban langsung, atau Lainnya untuk mengetik pertanyaan sendiri.",
  ] },
  { href: "/akun", menu: "/akun", text: [
    "Akun & PIN: setiap akun masuk dengan nama & PIN 6 digit; PIN tidak pernah ditampilkan ulang — gunakan Reset PIN bila lupa. Akun tanpa PIN wajib membuat PIN saat pertama masuk; setiap akun bisa mengganti PIN & foto profil dari menu akun.",
    "Hanya role Kurir yang boleh \"Masuk Aplikasi Kolektor tanpa PIN\". Akses menu diatur per akun (tombol Akses menu); akun baru mendapat default menu role-nya. Tanda +/− di Akses menu = berbeda dari default role. \"Menu disesuaikan\" = akses menu berbeda dari default role. Ganti role: tidak dicentang = akses menu akun tetap.",
    "Akses chatbot AR Helpdesk diaktifkan di formulir Tambah/Ubah akun; Super Admin selalu punya akses. Collection awal = collection yang terbuka pertama kali di Daftar Tagihan. Akun sistem (mis. Bot ERP) dipakai otomasi dan tidak bisa login dari halaman login.",
  ] },
  { href: "/acl", menu: "/acl", text: [
    "Role & Akses Menu: menu yang dicentang adalah default untuk akun baru dengan role tersebut; mengubahnya tidak mengubah akun yang sudah ada (akses tiap akun diatur di Akun & PIN). Super Admin otomatis melihat semua menu.",
  ] },
  { href: "/database", menu: "/database", text: [
    "Database Supabase project arfinance: isi tabel utama & riwayat import. ar_aging_snapshots/lines = Aging per bulan; erp_invoices/erp_payments = laporan Invoice & Payment; ar_targets = target bulanan; notes = catatan collection; payment_promises = Jadwal Bayar; invoice_exchanges = tukar faktur; invoice_remarks = keterangan invoice bersama; courier_updates = laporan harian kolektor; contacts = kontak WA per BP.",
    "Pembersihan Data: data yang invoice/SJ-nya sudah tidak ada di Aging terbaru (lunas) masuk daftar, tetapi TIDAK dihapus otomatis. Pilih kategori, periksa, centang, lalu hapus (permanen). Server hanya menghapus baris yang masih memenuhi syarat; penghapusan dicatat. Unduh Excel sebagai cadangan sebelum menghapus. Kontak tidak pernah masuk daftar ini.",
    "Egress/bandwidth tidak bisa dibaca dari database — lihat dashboard Supabase › Usage.",
    "Arsip ke Google Drive (Fase 66): Supabase hanya menyimpan data operasional. Yang tetap di Supabase: snapshot Aging terbaru + snapshot periode Collection yang masih terbuka, pembayaran ERP bulan berjalan + bulan Collection terbuka, invoice ERP yang masih di Aging / punya pembayaran yang masih disimpan / terbit di bulan yang disimpan, target bulan yang belum Closed, mutasi bank bulan berjalan + bulan terbuka. Selain itu menjadi kandidat arsip.",
    "Tombol Arsipkan: data diekspor, disimpan di Google Drive (folder AR Workspace Arsip, file .json.gz per dataset & periode), diverifikasi (ukuran + sha256 dibaca ulang dari Drive), dicatat, baru dihapus dari Supabase. Bila data berubah sejak diekspor, penghapusan ditolak (arsipkan ulang). Arsipkan ulang periode yang sama menggabungkan file lama + baris baru.",
    "Urutan: Pembayaran ERP dulu — invoice ERP baru menjadi kandidat setelah pembayarannya diarsip. Data arsip tetap bisa dilihat di menu Arsip Data, dan History Pembayaran, Mutasi Bank & Email Customer otomatis mengambil bulan lama dari arsip.",
    "Pembersihan Data kini hanya untuk catatan invoice lunas & sisa proses; data ERP & mutasi tidak lagi dihapus permanen di sana (pakai Arsip ke Google Drive).",
  ] },
  { href: "/ai-settings", menu: "/ai-settings", text: [
    "Pengaturan AI: atur agent, API key, model, dan prioritas cadangan AR Helpdesk (khusus Super Admin).",
  ] },
];
