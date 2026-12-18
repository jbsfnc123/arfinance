# Rencana Migrasi: 10 Aplikasi GAS/VBA → 1 Website "AR Workspace" (GitHub + Vercel + Supabase)

## Context
Folder `Web Project` berisi 10 aplikasi keuangan/AR PT Penguin Trading yang terpisah-pisah:
- **Web app GAS (Google Apps Script)** yang terikat ke Google Sheets: Aplikasi Utama (App Shell), Tukar Faktur, Pembatalan & Revisi Faktur, Billing, Cek Selisih Harga, XML CoreTax.
- **Macro Excel (VBA)**: Mitra10 Tukar Faktur, Mutasi Bank vs Realisasi.
- **HTML statis**: MarketPlace, Presentasi (data disimpan di localStorage/IndexedDB).

Kondisi sekarang yang jadi masalah:
- Aplikasi saling tersambung hanya lewat iframe dan salinan sheet manual (`Invoice` = salinan `Update_Tagihan`, `Tukar Faktur`/`Jadwal Kolektor` = salinan sheet `Update`/`Jadwal`).
- Keamanannya lemah:
  - PIN default `123456`.
  - Admin secret Firebase terkirim ke browser (`getRtConfig`).
  - Halaman upload Tukar Faktur dan seluruh Pembatalan tidak punya auth.
- Data yang sama (invoice, payment, aging) diimpor berulang kali di beberapa aplikasi.

**Tujuan:** satu website Next.js di Vercel, dengan satu database Postgres (Supabase), satu login (Google @penguin.id), satu sidebar menu dengan ACL (hak akses per menu), dan data master yang dipakai bersama semua modul.

**Keputusan yang sudah diambil:**
- Login: **PIN 6 digit** saja. Keputusan 2026-09-25 menggantikan Google OAuth; detailnya di §7.
- Supabase: buat **project baru**.
- Email Billing: **tetap lewat endpoint GAS kecil**.
- Data historis: **diimpor semua**.

---

## 1. Arsitektur target

```
GitHub repo (ar-workspace)  ──push──▶  Vercel (Next.js, preview per PR, prod = main)
                                          │
                                          ├─ Supabase Auth (Google, hd=penguin.id)
                                          ├─ Supabase Postgres (RLS on semua tabel)
                                          ├─ Supabase Storage (tanda-terima, ltkp, uploads)
                                          ├─ Supabase Realtime (ganti Firebase RTDB)
                                          └─ GAS "mail-relay" (1 doPost, shared-secret) → GmailApp billing@penguin.id
```

- **Stack:**
  - Next.js 15 (App Router, TypeScript)
  - `@supabase/ssr`
  - Tailwind + tema token Google Workspace dark, sesuai `Halaman Utama/Design.md` dan `AppShellStyle.html`
  - TanStack Table, ECharts (`echarts-for-react`, supaya option Presentasi bisa dipakai ulang)
  - SheetJS (`xlsx`), `pdfjs-dist`, `pdf-lib`, Zod
- **Aturan parsing file:** semua parsing file (CSV/XLSX/PDF/XML) dijalankan **di browser atau Web Worker**, karena batas body request Vercel 4,5 MB. Browser hanya mengirim baris hasil parsing ke Supabase lewat Server Action/RPC. Pola ini sama dengan yang sekarang, jadi logikanya bisa dipindah hampir apa adanya.
- **Import idempotent** (pola yang sudah dipakai semua modul): satu RPC Postgres per jenis import menjalankan `delete by (tanggal/bulan/key) + insert` dalam satu transaksi, lalu mencatat ke `import_log`.
- **HTML→PDF:** Billing sekarang memakai konverter Google. Rencananya:
  - Render PDF di browser (`html2canvas` + `jsPDF`, atau `@react-pdf/renderer` untuk layout tagihan).
  - Kirim PDF itu sebagai base64 ke mail-relay.
  - Alternatif: mail-relay tetap menerima `kind:'html'` dan mengonversi di GAS seperti sekarang. **Ini jalur tercepat untuk fase awal.**

### Struktur repo
```
app/(auth)/login
app/(shell)/layout.tsx          ← sidebar dari MENU_REGISTRY + ACL
app/(shell)/dashboard/{collection,mitra10,tukar-faktur}
app/(shell)/collection/[name]
app/(shell)/tukar-faktur/{jadwal,upload}      app/kurir/  (mobile, light theme)
app/(shell)/faktur/{pengajuan,list,hold,ltkp}
app/(shell)/billing        app/(shell)/cek-harga    app/(shell)/coretax
app/(shell)/marketplace    app/(shell)/mitra10      app/(shell)/mutasi-bank
app/(shell)/presentasi     app/(shell)/pengaturan/{akun,acl,wa-template,update-tagihan,database}
lib/parsers/  (util tanggal/angka gabungan: ToDate2/ToNumber VBA + rawDate_/rawNum_ Presentasi)
lib/modules/<modul>/  (logika murni per modul, di-port dari JS/GAS/VBA)
supabase/migrations/*.sql   supabase/seed/   scripts/import-legacy/
gas/mail-relay/Code.gs
```

---

## 2. Skema database (ringkas, per domain)

**Inti & akses**
- `profiles(user_id, email, display_name, kind['sa','ctrl','coll','kurir'], role, collection_name)`
- `menu_acl(user_id, submenu_id)`. ID submenu memakai ID `MENU_REGISTRY` yang sudah ada (`dash.coll`, `tukar.upload`, …), deny-by-default; `'*'` untuk Super Admin.
- `app_settings(key, value jsonb)`: WA template, tax_name Mitra10, toleransi marketplace, `last_tagihan_update`.
- `import_log(id, module, kind, file_name, months text[], rows, user_id, at)`
- Fungsi `has_menu(submenu_id)` dipakai di policy RLS.

**Master AR bersama.** Menggantikan `Update_Tagihan`, `Invoice`, `Tagihan`, invoice/payment Mutasi, input Presentasi, dan aging Mitra10:
- `business_partners(key_no PK, search_key, name, payment_group, pic_ar, sales_agent, payment_term, marketing_group, customer_type, credit_limit, region, branch, first_sale, last_sale)`
- `ar_invoices(invoice_no PK, bp_key, payment_group, marketing, collection_name, invoice_date, due_date, amount, no_po, no_sj, branch, payment_term)`
- `ar_open_snapshot(as_of, invoice_no, open_amt, …)` untuk aging per upload. Status "Lunas" = invoice yang hilang dari snapshot berikutnya (logika Mitra10).
- `ar_payments(invoice_no, payment_doc, payment_date, amount)`, dengan UNIQUE(invoice_no, payment_doc).

**Collection (Aplikasi Utama)**
- `notes`: kategori enum Janji Bayar/Reminder/No Respon/Case/Administratif; kolom `done`, `closed_by`, `closed_at`, `created_at`, `created_by`.
- `payment_promises`, `contacts(bp PK, nama, no_wa)`
- `invoice_exchanges(invoice_no, metode[Kolektor,Ekspedisi,Sistem,WA,Email], tanggal, kode, resi, foto_path, kurir)`
- Realtime aktif untuk `notes` dan `ar_open_snapshot`.

**Tukar Faktur**
- `couriers`, `courier_schedules` (menggantikan Jadwal), `courier_updates` (menggantikan Update; status Done/Pending, kode, `photo_path`)
- Tidak perlu lagi sinkronisasi manual ke sheet utama: `invoice_exchanges` metode Kolektor cukup berupa **view** di atas `courier_updates`.

**Faktur Pajak**
- `tax_invoice_requests` (enum request/reason persis seperti sekarang), `tax_invoice_holds`, `ltkp_documents(no_ltkp, storage_path)`

**Billing**
- `billing_email_recipients`, `billing_filter_criteria`, `billing_email_history`, `billing_invoice_sent`
- Draft dan template email: pindah dari localStorage ke tabel per user.

**Cek Selisih Harga**
- `so_master` (dengan `no_po_clean` dan `is_manual` untuk suffix `-REV`)
- `po_so_cases`: status archived/completed, sehingga ARSIP dan TASK_COMPLETE jadi satu tabel.
- RPC `get_so_pivot(keys text[])`.

**XML CoreTax**
- `coretax_batches`, `coretax_invoices`, `coretax_items`: semua ID/NPWP bertipe `text`; `numeric(18,2)` untuk angka.
- `coretax_delete_list`
- View `coretax_tax_per_invoice`.

**MarketPlace**
- `mp_reports(report_id PK)`, dan tabel anak dengan ON DELETE CASCADE: `mp_orders` (biaya disimpan sebagai `fees jsonb`), `mp_items`, `mp_seller_fees`, `mp_adjustments`, `mp_shipping_discrepancies`, `mp_withdrawals`, `mp_balance_txns`, `mp_erp_rows`.

**Mitra10**
- `m10_worksheet(no_sj unique, …)`, `m10_gr(UNIQUE gr_no,item_code; sj_no)`, `m10_kwitansi(invoice_no unique)`
- Aging Mitra10 = filter `ar_open_snapshot` berdasarkan tax_name.

**Mutasi Bank**
- `bank_accounts` (seed 4888/0780/9797/3309/3435), `bank_mutations`, `collection_targets(month, invoice_no, open_amt)`
- View `v_mutasi_daily(month)`: `generate_series` + window SUM kumulatif, dipotong di `current_date`.

**Presentasi**
- `metric_values(key, ym, layer[manual,raw,excel], value)` + view resolusi prioritas (manual > raw > excel)
- `bp_sales_month`, `bp_aging_month`, `bp_payment_month`, `manual_rows(table_name, ym, data jsonb)`, `slide_texts`

**Storage buckets** (privat, akses lewat signed URL): `tanda-terima`, `ltkp`, `efaktur`, `uploads`.

---

## 3. Fase pengerjaan

**Fase 0 — Fondasi (±1 minggu)**
1. Buat project Supabase baru "ar-workspace" di ap-southeast-1 (`create_project`).
2. Buat repo GitHub `ar-workspace`; scaffold Next.js; hubungkan ke project Vercel **baru**. Project Vercel yang sudah ada (`fncjbs`, `distribusi-invoice`, …) tidak disentuh.
3. Aktifkan Google OAuth di Supabase dengan batasan `hd=penguin.id`, plus trigger `on auth.users insert` yang menolak domain lain.
   - Pengecualian: allowlist email untuk kurir yang tidak punya akun penguin.id.
4. Buat App Shell: login, sidebar dari `MENU_REGISTRY` (port dari `Halaman Utama/Aplikasi Utama/AppShellScript.html`), guard ACL, token tema.
5. Migrasi SQL inti: `profiles`, `menu_acl`, `app_settings`, `import_log`, master AR, RLS.
6. Env vars di Vercel: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `MAIL_RELAY_URL`, `MAIL_RELAY_SECRET`.

**Fase 1 — AR Collection inti** (paling sering dipakai; menggantikan Firebase)
- Halaman Pengaturan → Update Tagihan: port `processExcelUpload`, termasuk aturan kolom Blank_A4, filter marketing, dan tanggal > 01/01/2026.
- Tabel collection: filter, chips, bulk action, WA `wa.me`, lacak TIKI, export.
- Catatan dan janji bayar dengan Supabase Realtime.
- Dashboard controller: port `getSpvSummary` jadi SQL view/RPC.
- Kontak dan WA template.
- Dashboard Mitra10 (view).
- Pengaturan akun dan ACL.

**Fase 2 — Tukar Faktur + Faktur Pajak**
- App kurir mobile (`/kurir`): kompres foto di browser, upload ke Storage `tanda-terima`, submit transaksional.
- Upload jadwal: merge master CSV + aging.
- Dashboard tukar faktur.
- Pengajuan pembatalan/revisi, list + upload LTKP ke Storage, Hold, pencarian dan preview LTKP.

**Fase 3 — Modul upload/analitik** (logika sebagian besar sudah di browser, jadi port relatif langsung)
- **Cek Selisih Harga:** logika parsing dan rekonsiliasi dari `Cek Selisih Harga/Index.html`.
- **XML CoreTax:** parser DOMParser dan `genXML` dari `XML CoreTax/index.html`, apa adanya.
- **MarketPlace:** `buildRecon`, `buildAudit`, `buildErpRecon`, `SHOPEE_COLS`/`TIKTOK_COLS` dari `MarketPlace/index.html`. Grafik diganti ECharts; opsi lain Chart.js via `react-chartjs-2`.

**Fase 4 — Billing**
- Port parser CSV/PDF, `buildModel`, `renderCustomer`, dan merge pdf-lib dari `Billing/javascript.html` ke komponen React.
- Kriteria filter, history, dan recipients ke DB.
- **GAS mail-relay:** `doPost` memverifikasi `MAIL_RELAY_SECRET`, lalu memanggil `GmailApp.sendEmail` dengan alias. Kodenya diambil dari `sendTagihanEmail` dan `htmlToPdfBase64` di `Billing/Code.gs`, dan dipanggil lewat Next.js Route Handler (supaya secret tidak ada di browser).
- Riwayat pengiriman ditulis ke Supabase, bukan ke Sheets.

**Fase 5 — Konversi macro Excel**
- **Mutasi Bank:**
  - Port `mdlParse.bas` (NormHeader, FindHeaderRow, ToNumber, ToDate2) ke `lib/parsers`.
  - Port aturan import di `mdlImport.bas`: CR saja, abaikan "switching penguin", replace per tanggal periode, header `Periode :`.
  - Dashboard harian dan kumulatif dari `mdlDashboard.bas`.
  - Unduhan template XLSX.
- **Mitra10:**
  - Port `modAging`, `modGR` (CleanSJ `SJ/00123/XXVI/TRA`), `modKwitansi`.
  - ⚠ **Formula Kertas Kerja, kolom `Check` GR, dan Dashboard hanya ada di `VBA Mitra10 Tukar Faktur.xlsm`.** Langkah pertama fase ini: ekstrak formula workbook itu (openpyxl, read-only) dan dokumentasikan sebelum di-port ke SQL view.

**Fase 6 — Presentasi (AR Management Deck)**
- `js/core`, `js/data/parse.js`, `state.js`, `js/engine/metrics.js`, `insights.js` diubah jadi modul TS. Logikanya tetap, hanya ditambah `export`/`import`.
- UI slide ditulis ulang sebagai komponen React; option ECharts dipakai ulang; `drawer` menjadi renderer "section JSON".
- Sumber data berganti dari IndexedDB ke tabel Supabase (bentuk `state` direkonstruksi dari query).
- Export PDF lewat `window.print` tetap.

**Fase 7 — Migrasi data historis & cutover**
- `scripts/import-legacy/`: script Node yang membaca export XLSX/CSV dari tiap spreadsheet dan workbook, lalu insert ke Supabase dengan service role. Cakupannya:
  - Catatan, Janji Bayar, Kontak, Tukar Faktur/Ekspedisi/Sistem/WA/Email
  - Jadwal, Update, Kurir
  - Pengajuan, Hold Faktur
  - Sheet Billing: EmailDB, KriteriaFilter, HistoryEmail, InvoiceTerkirim
  - MASTER, ARSIP, TASK_COMPLETE
  - TaxInvoices
  - Sheet MUT_*, Invoice, Payment, Target
  - Sheet Mitra10
  - Snapshot Presentasi (`.json`)
  - Foto Drive "Tanda Terima" dan PDF LTKP → Storage (Drive API, atau GAS export sekali jalan)
- Karena `spreadsheet ID` tidak ada di kode (semua script bound), ID setiap sheet perlu diambil dari container project GAS (script ID tercatat di tiap `.clasp.json`).
- Cutover per modul:
  1. Jalankan paralel sekitar 1 minggu.
  2. Freeze sheet lama menjadi read-only.
  3. Delta import terakhir.
  4. Ganti link.
  5. Nonaktifkan deployment GAS lama, kecuali mail-relay.

---

## 4. Perbaikan keamanan yang otomatis didapat
- PIN diganti Google login; ACL deny-by-default ditegakkan di **server dan RLS**, bukan hanya di UI.
- Admin secret Firebase dan Firebase RTDB dihapus seluruhnya.
- Upload Tukar Faktur dan halaman Pembatalan sekarang wajib login; field audit `email` terisi dari `auth.uid()`.
- Storage privat dengan signed URL. Sekarang, file LTKP dan foto di-share "anyone with link".
- Guard formula injection (`sanitizeCell_`) tidak diperlukan lagi di DB, tetapi tetap diterapkan saat export XLSX.

---

## 5. Verifikasi
- **Parity test engine:** port asersi "golden number" dari `Presentasi/tools/build-snapshot.js` (misalnya TOP Sep = 63.158.053.929, open Agustus = 139.959.208.348, rata-rata telat Agustus = 1,21) ke Vitest, dan jalankan di GitHub Actions.
- **Unit test parser dengan file sampel yang sudah ada di repo:** `Billing/testing billing.csv`, `Data Pelengkap.csv`, `Cek Selisih Harga/template SO*.xlsx`, `PO RKM.xlsx`, dua file XML CoreTax (80 dan 79 faktur; cek jumlah faktur, jumlah item 178, dan XML hasil round-trip identik).
- **Perbandingan data:** setelah import legacy, bandingkan total per sheet dengan query SQL (jumlah baris, Σ open_amt, Σ selisih, Σ mutasi per rekening per bulan) terhadap angka di Sheets/Excel.
- **Supabase:** jalankan `get_advisors` (security dan performance) setelah setiap migrasi. Target: tidak ada tabel tanpa RLS.
- **Vercel:** setiap PR menghasilkan preview deployment. Uji E2E manual per modul dengan 3 akun uji (SA, controller, collection) untuk memastikan ACL; cek `get_runtime_logs` bila ada error.
- **Mail-relay:** kirim email uji ke alamat internal, lalu cek lampiran PDF tagihan + FP dan alias pengirim.
- **Realtime:** dua browser membuka collection yang sama; catatan dari satu browser harus muncul di browser lain tanpa reload.

---

## 6. Eksekusi Fase 0 — langkah konkret (disetujui user 2026-09-25)

Keputusan yang sudah diambil:
- Repo GitHub: `https://github.com/jbsfnc123/arfinance.git` (sudah dibuat oleh user).
- Folder lokal: `C:\Users\dearmando.manalu_pen\dev\ar-workspace`, di luar OneDrive.
- Nama project Supabase dan Vercel: `arfinance`.
- Organisasi Supabase: `jbsfnc123's Org` (id `hmoqocuckywsdgnjosvr`, paket free; 3 project lama sedang pause, jadi kuota project aktif tersedia).
- Tools yang ada: git 2.55, node 24, npm 11, clasp 3.3. Tidak ada gh, supabase CLI, atau vercel CLI. Karena itu Supabase dan Vercel dikerjakan lewat MCP, dan GitHub lewat `git push` (Git Credential Manager).

Langkah:
1. **Supabase:** `create_project(name="arfinance", region="ap-southeast-1", organization_id="hmoqocuckywsdgnjosvr")`. Tunggu sampai status `ACTIVE_HEALTHY` (`get_project`), lalu ambil URL dan publishable key (`get_project_url`, `get_publishable_keys`).
2. **Scaffold** di `C:\Users\dearmando.manalu_pen\dev\ar-workspace`:
   - `npx create-next-app@latest . --ts --tailwind --eslint --app --src-dir=false --import-alias "@/*" --use-npm`
   - Install dependency: `@supabase/ssr @supabase/supabase-js zod`
   - Install dev dependency: `vitest`
3. **File fondasi:**
   - `lib/supabase/{client,server,middleware}.ts` dan `middleware.ts`: refresh sesi, redirect ke `/login` bila belum login.
   - `app/(auth)/login/page.tsx`: tombol "Masuk dengan Google" (`signInWithOAuth`, `queryParams: { hd: 'penguin.id' }`).
   - `app/auth/callback/route.ts`
   - `lib/menu.ts`: port `MENU_REGISTRY` dari `Halaman Utama/Aplikasi Utama/AppShellScript.html`, dengan ID submenu yang sama.
   - `app/(shell)/layout.tsx` (sidebar 268px dan topbar 60px) dan `app/(shell)/page.tsx` (beranda).
   - Halaman placeholder "Segera hadir" untuk setiap menu yang belum di-port.
   - `app/globals.css`: token warna Workspace dark dari `AppShellStyle.html` (`--bg #1f1f1f`, `--surface #2d2d2d`, `--accent #8ab4f8`, …) dan font Google Sans/Roboto.
   - `.env.local.example`, `README.md` berisi cara setup.
4. **Migrasi SQL** `supabase/migrations/0001_core.sql` (disimpan di repo dan diterapkan via `apply_migration`):
   - Tabel `profiles`, `menu_acl`, `app_settings`, `import_log`, `email_allowlist`.
   - Trigger `handle_new_user` pada `auth.users`: menolak email di luar `@penguin.id` kecuali yang ada di `email_allowlist`; membuat baris `profiles`. Email user sendiri (`jobforkids@gmail.com`) dimasukkan ke allowlist sebagai Super Admin awal.
   - Fungsi `is_sa()` dan `has_menu(text)` (security definer). RLS aktif di semua tabel.
   - Lalu `generate_typescript_types` untuk menghasilkan `lib/database.types.ts`, dan `get_advisors(security)`.
5. **Git:**
   - `git init -b main`, `.gitignore` (node_modules, .next, .env*).
   - Commit awal, `git remote add origin https://github.com/jbsfnc123/arfinance.git`, `git push -u origin main`.
6. **Vercel:**
   - `create_git_project` bernama `arfinance` yang terhubung ke repo `jbsfnc123/arfinance`, framework nextjs.
   - `create_project_env`: `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_ANON_KEY` untuk production dan preview.
   - Pantau deployment pertama (`list_deployments`, `get_deployment`).
7. **Verifikasi Fase 0:**
   - `npm run build` sukses secara lokal.
   - Deployment Vercel berstatus READY, dan URL-nya menampilkan halaman login.
   - `get_advisors` tidak menemukan tabel tanpa RLS.

**Langkah yang harus dikerjakan user secara manual** (tidak bisa dilakukan lewat MCP):
- Google Cloud Console: buat OAuth Client ID (Web). Authorized redirect URI: `https://<ref>.supabase.co/auth/v1/callback`.
- Supabase Dashboard → Auth → Providers → Google: isi Client ID dan Secret.
- Supabase Dashboard → Auth → URL Configuration: Site URL = domain Vercel, lalu tambahkan `http://localhost:3000/**` dan `https://*-jbsfnc123*.vercel.app/**` ke Redirect URLs.
- Bila `git push` meminta login GitHub, selesaikan di jendela Git Credential Manager.
- Bila Vercel belum punya akses GitHub App ke repo `arfinance`, beri izin di pengaturan GitHub → Vercel.

Setelah Fase 0 selesai: lanjut ke Fase 1 (AR Collection) di branch `feat/collection`, dengan PR dan preview Vercel.

### Status Fase 0 (2026-09-25)
- ✅ Supabase `arfinance` (ref `knytaubhwnahnpamkhgz`) dengan migrasi 0001 dan 0002 diterapkan; advisor security bersih.
- ✅ Kode di-push ke `jbsfnc123/arfinance` (main).
- ✅ Vercel dibuat manual oleh user karena connector mendapat 403. Domain: **https://arfinance-eight.vercel.app**. Sudah dicek: `/` → 307 ke `/login`, dan `/login` → 200 dengan halaman login tampil.
- ❌ **Langkah Google OAuth di bawah DIBATALKAN.** User memilih login PIN (lihat §7). Bagian berikut disimpan hanya sebagai arsip.
- (arsip) Langkah 2: Google Cloud Console → OAuth Client ID (Web application):
  - Authorized JavaScript origins: `https://arfinance-eight.vercel.app`, `http://localhost:3000`
  - Authorized redirect URI: `https://knytaubhwnahnpamkhgz.supabase.co/auth/v1/callback`
  - OAuth consent screen: tipe **Internal** bila project Google Cloud berada di bawah Workspace penguin.id. Tipe Internal tidak mengizinkan akun @gmail.com; karena Super Admin awal adalah jobforkids@gmail.com, pilih **External** (mode Testing, tambahkan email sebagai test user) atau ganti Super Admin ke akun @penguin.id.
- ⏳ Langkah 3 (user): Supabase Dashboard:
  - Auth → Providers → Google: aktifkan, isi Client ID dan Secret.
  - Auth → URL Configuration:
    - Site URL = `https://arfinance-eight.vercel.app`
    - Redirect URLs: `https://arfinance-eight.vercel.app/**`, `https://arfinance-*.vercel.app/**` (preview), `http://localhost:3000/**`

---

## 7. Login PIN 6 digit (menggantikan Google OAuth) — keputusan user 2026-09-25

### Context
User tidak mau memakai OAuth. Yang diinginkan:
- Login cukup dengan **PIN 6 digit**, tanpa username.
- Setiap PIN **melekat pada satu role**.
- Hanya **Super Admin** yang bisa mengatur PIN dan role.
- PIN Super Admin: `060814`.

Keputusan tambahan dari user:
- Hak akses menu diatur **per role**, bukan per akun.
- **Semua akun, termasuk Collection, wajib memakai PIN.** Data yang dilihat akun Collection dibatasi ke `collection_name` miliknya.

### Desain
Supabase Auth tetap dipakai di belakang layar, supaya sesi cookie dan RLS berbasis `auth.uid()` tidak berubah:
- Setiap akun = 1 user Supabase Auth dengan email sintetis `<uuid>@pin.arfinance.local`.
- Password akun = `HMAC-SHA256(PIN_AUTH_SECRET, user_id)`, yang hanya diketahui server. User tidak pernah melihat password ini.
- **PIN disimpan sebagai `HMAC(pin, pepper)` di `profiles.pin_hash`**, dengan UNIQUE index, sehingga PIN otomatis unik dan bisa dicari tanpa username.
  - Pepper dibuat acak oleh migrasi di `private.config`. Nilainya tidak ada di repo.
- Karena ruang PIN hanya 1 juta kombinasi, ada **proteksi brute-force** di fungsi `pin_login`:
  - Maksimal 5 PIN salah per IP dalam 15 menit.
  - Maksimal 50 PIN salah secara global dalam 10 menit. Setelah itu login dikunci sementara.
  - Semua percobaan dicatat di `private.login_attempts`.

**Alur login:**
1. User mengetik 6 digit PIN.
2. Server action memanggil RPC `pin_login(pin, ip)` memakai service role.
3. RPC mengembalikan `user_id` bila cocok.
4. Server memanggil `signInWithPassword(email sintetis, password turunan)` lewat klien SSR, sehingga cookie sesi terpasang.

**Pengamanan pembuatan akun:** trigger `before insert` pada `auth.users` menolak user yang tidak punya `app_metadata.provisioned = true`. Nilai itu hanya bisa diset lewat Admin API, jadi pendaftaran publik lewat anon key tertutup.

### Migrasi `supabase/migrations/0003_pin_auth.sql`
**Dihapus:**
- `email_allowlist`
- trigger `on_auth_user_created` dan fungsi `handle_new_user`
- `menu_acl`, diganti `role_menus`
- kolom `profiles.kind` dan `profiles.role`

**Dibuat:**
- `public.roles(id uuid, name text unique, kind text check in ('sa','ctrl','coll','kurir'))`. Seed: Super Admin (sa), Manager (ctrl), Supervisor (ctrl), Collection (coll), Kurir (kurir).
  - `kind` menentukan syarat menu (`needs`) dan cakupan data. Contoh: `coll` hanya melihat data `collection_name` miliknya (dipakai di Fase 1).
- `public.role_menus(role_id, submenu_id)`. Super Admin melihat semua menu tanpa perlu entri.
- Kolom baru `profiles.role_id` (FK ke `roles`) dan `profiles.pin_hash` (unique). `display_name` wajib diisi.
- `private.config`: pepper, dengan `gen_random_bytes(32)` dari pgcrypto.
- `private.pin_hash(text)`
- `private.login_attempts(ip, success, at)`

**Fungsi:**
- `public.pin_login(p_pin text, p_ip text) returns jsonb` → `{status:'ok'|'invalid'|'locked', user_id, email}`. Security definer; EXECUTE hanya untuk `service_role`.
- `public.admin_set_pin(p_user uuid, p_pin text)`: security definer, dengan cek `private.is_sa()` di dalamnya. Format harus `^\d{6}$`. Pelanggaran unique menghasilkan pesan "PIN sudah dipakai akun lain".
- `private.is_sa()`, `private.has_menu()`, `private.my_kind()` dan `private.my_collection()` ditulis ulang supaya membaca `roles` dan `role_menus`.
- RLS untuk `roles` dan `role_menus`: semua yang login bisa membaca; hanya Super Admin yang bisa menulis.

### Kode
**Baru:**
- `lib/supabase/admin.ts`: klien service role, dengan `import "server-only"`.
- `lib/auth/pin.ts`: `derivePassword(userId)` dan `isValidPin()`.
- `app/login/page.tsx`: layar PIN dengan 6 kotak digit dan keypad angka (ramah layar sentuh untuk kurir). Submit otomatis saat digit ke-6 terisi. Pesan "PIN salah" atau "Terlalu banyak percobaan, coba lagi dalam 15 menit".
- `app/login/actions.ts`: server action `loginWithPin`. IP diambil dari header `x-forwarded-for`.
- `app/(shell)/pengaturan/akun/`: halaman dan server actions untuk Super Admin:
  - daftar akun (nama, role, collection name, aktif)
  - tambah akun (nama, role, collection name, PIN) lewat `auth.admin.createUser` dengan `app_metadata.provisioned=true`, lalu insert profil dan set PIN
  - reset PIN, ganti role, nonaktifkan
  - PIN tidak pernah ditampilkan ulang
- `app/(shell)/pengaturan/acl/`: tambah, ubah, atau hapus role, dan matriks role × menu berupa centang, dengan daftar menu dari `MENU_REGISTRY`.
- `scripts/create-account.mjs`: membuat akun Super Admin pertama lewat Admin API, dijalankan lokal dengan `.env.local`. PIN diberikan sebagai argumen, jadi `060814` **tidak pernah ditulis ke repo**.
- Tes vitest: `derivePassword` deterministik dan berbeda per user; validasi format PIN; akses menu per role.

**Diubah:**
- `lib/session.ts`: profil di-join dengan `roles(kind, name)`; menu diambil dari `role_menus` berdasarkan `role_id`.
- `lib/menu.ts`: `Access.kind` berasal dari role. Label menu jadi "Akun & PIN" (`set.akun`) dan "Role & Akses Menu" (`set.acl`). `set.pin` tetap dihapus, karena hanya Super Admin yang mengatur PIN.
- `app/(shell)/layout.tsx`: menampilkan nama dan role.
- `README.md`, `.env.local.example`, dan `docs/RENCANA-MIGRASI.md` disesuaikan.

**Dihapus:** `app/login/login-button.tsx`, `app/auth/callback/route.ts`.

### Environment variables baru (server-only)
- `SUPABASE_SERVICE_ROLE_KEY`: **user menyalin** dari Supabase Dashboard → Project Settings → API Keys → `secret`/`service_role`. MCP tidak menyediakan kunci ini.
- `PIN_AUTH_SECRET`: 32 byte acak yang dibuat Claude, lalu ditulis ke `.env.local`.
- Keduanya perlu **ditambahkan user ke Vercel** (Settings → Environment Variables, Production + Preview), lalu redeploy.

### Urutan eksekusi
1. Tulis dan terapkan `0003_pin_auth.sql` (`apply_migration`), lalu `get_advisors` dan `generate_typescript_types`.
2. Tulis kode di atas, lalu `npm test`, `npm run lint`, `npm run build`.
3. User menempel `SUPABASE_SERVICE_ROLE_KEY` ke `.env.local` → Claude menjalankan `node scripts/create-account.mjs --name "Super Admin" --role "Super Admin" --pin 060814`.
4. Commit dan push ke `main`. Aplikasi belum dipakai siapa pun, jadi tidak perlu branch terpisah.
5. User menambahkan kedua env var di Vercel dan redeploy.

### Verifikasi
- `execute_sql`: akun Super Admin ada, `pin_hash` terisi (bukan plaintext), role = Super Admin.
- Lokal (`npm run dev`) dan di https://arfinance-eight.vercel.app:
  - Login dengan PIN 060814 → beranda dengan semua menu.
  - PIN salah → "PIN salah".
  - 5× salah → pesan terkunci, tercatat di `private.login_attempts`.
- Buat akun uji role Collection dan beri 1 menu lewat matriks role. Login dengan PIN-nya: hanya menu itu yang tampil, dan halaman `/pengaturan/akun` menolak aksesnya.
- `signUp` publik dengan anon key harus ditolak oleh trigger.
- `get_advisors` security: 0 temuan.

### Catatan keamanan untuk user
- PIN 6 digit tanpa username jauh lebih lemah dari OAuth. Rate limit mengurangi risiko, tetapi PIN tidak boleh dibagikan.
- PIN Super Admin `060814` sudah tertulis di percakapan ini. Sebaiknya diganti lewat halaman Akun & PIN setelah login pertama.

**Status §7 (2026-09-25):** ✅ selesai.
- Migrasi 0003 dan 0004 sudah diterapkan. 0004 memperbaiki guard signup: sekarang berupa constraint trigger deferred, karena Admin API mengisi `app_metadata` sesudah INSERT.
- Akun Super Admin (PIN 060814) sudah dibuat.
- Login PIN tampil di produksi.

---

## 8. Fase 1 — AR Collection (disetujui untuk dikerjakan 2026-09-25)

### Context
Fase 1 memindahkan inti **Aplikasi Utama** (GAS + Firebase) ke website:
- upload tagihan Excel
- tabel collection dengan catatan, janji bayar, kontak, WA, dan tukar faktur
- Dashboard Controller
- log Case/Administratif
- Dashboard Mitra 10
- template WA

Spesifikasi diambil dari `Halaman Utama/Aplikasi Utama/Code.gs` dan `Script.html`, hasil eksplorasi 2026-09-25.

Keputusan user: **Target bulanan berasal dari file upload terpisah.** Dulu file ini di-paste ke sheet `Tagihan` dengan kolom A = Target, C = Marketing, D = Collection, E = BP, F = Invoice, H = Due, J = Branch.

Aturan dari sistem lama yang dipertahankan persis:
- **Lunas** = sisa ≤ 1000.
- **Aging** = hari ini (Asia/Jakarta) − Due Date. Bucket: ≤0 "Belum Jatuh Tempo", ≤30 "1-30 Hari", ≤60 "31-60 Hari", sisanya ">60 Hari". Tanpa due date → "-".
- **Tukar faktur per invoice:** prioritas sumber Kolektor → Ekspedisi → Sistem → WA → Email. Di dalam sumber yang sama, record **paling awal** yang dipakai.
- **Catatan terbaru per invoice:** record terakhir, berdasarkan `id` identity.
- **Janji Bayar tidak masuk tabel catatan.** Janji Bayar = record `payment_promises` **terbaru** per invoice. Ini asumsi pengganti XLOOKUP di `Update_Tagihan!L`.
- **Case KPI** = invoice yang **pernah** punya catatan kategori Case.

Quirk lama yang **diperbaiki**:
- Open Amt berformat teks `1.234.567` sekarang di-parse benar lewat parser angka ID/EN.
- Aging dihitung saat ditampilkan, tidak basi lagi.
- Tanggal tukar selalu bertipe `date`.
- Baris "Tanpa Tanggal" ditaruh di urutan terakhir.

### Migrasi `supabase/migrations/0005_collection.sql`
**Tabel:**
- **`ar_invoices`** (pengganti `Update_Tagihan`; diganti penuh setiap upload):
  - kolom: `invoice_no` PK, `payment_group`, `marketing`, `collection_name`, `business_partner`, `bp_value text`, `invoice_date date`, `due_date date`, `open_amt numeric(18,2)`, `no_po text`, `no_sj text`
  - index pada `collection_name`
- **`ar_invoices_staging`**: `batch_id uuid` + kolom yang sama. Dipakai untuk upload bertahap, karena Blank_A4 bisa belasan ribu baris dan dikirim per 2.000 baris.
- **`ar_targets`** (pengganti sheet `Tagihan`; dipakai juga oleh Mutasi Bank di Fase 5):
  - kolom: `month char(7)`, `invoice_no`, `target numeric`, `marketing`, `collection_name`, `business_partner`, `due_date`, `branch`
  - PK `(month, invoice_no)`
- **`notes`**:
  - kolom: `id` identity, `invoice_no`, `kategori` check (Reminder, No Respon, Case, Administratif), `business_partner`, `isi`, `collection_name`, `invoice_date`, `no_po`, `no_sj`, `done bool`, `closed_by text`, `closed_at`, `created_at`, `created_by uuid default auth.uid()`
  - index `(invoice_no, id desc)` dan `(kategori)`
- **`payment_promises`**: `id`, `invoice_no`, `business_partner`, `promise_date date`, `isi`, `created_at`, `created_by`
- **`contacts`**: `business_partner` PK, `nama`, `no_wa`, `updated_at`, `updated_by`
- **`invoice_exchanges`**:
  - kolom: `id`, `invoice_no`, `metode` check (Kolektor, Ekspedisi, Sistem, WA, Email), `tanggal date`, `keterangan`, `resi`, `foto_path`, `kurir`, `created_at`, `created_by`
  - Fase 2 (aplikasi kurir) menulis metode Kolektor ke tabel ini. Data lama Ekspedisi/Sistem/WA/Email diimpor di Fase 7.
- **`data_versions`**: `key` PK, `updated_at`. Dipakai untuk badge "data baru", dengan key `ar_invoices` dan `ar_targets`.

**Fungsi RLS baru:** `private.can_see_collection(text)` = role jenis sa/ctrl → semua collection; role jenis coll → hanya `collection_name` miliknya.

**View** (`security_invoker = true`, supaya RLS tetap berlaku):
- **`v_collection_rows`**: `ar_invoices` dengan open_amt > 1000, diperkaya dengan:
  - aging dan days_overdue
  - catatan terbaru (`"[Kategori] - isi"`)
  - janji bayar terbaru
  - tukar faktur (status, metode, tanggal, keterangan, no_resi, foto_path)
- **`v_note_latest`**: catatan terbaru per invoice, untuk log Case/Administratif.

**RPC** (security definer, dengan cek hak akses di dalamnya):
- **Upload tagihan:** `ar_upload_start()`, `ar_upload_chunk(batch, rows jsonb)`, `ar_upload_finish(batch)`.
  - Hanya untuk role jenis sa/ctrl yang punya menu `set.update`.
  - `ar_upload_finish` berjalan dalam satu transaksi: kosongkan `ar_invoices`, insert dari staging, hapus staging, bump `data_versions`, dan catat `import_log`.
- **Upload target:** `ar_target_replace(month, rows jsonb)`. Mengganti semua baris target bulan itu, dengan cek menu `set.target`.
- **`get_spv_summary(p_month char(7)) returns jsonb`**: port persis `getSpvSummary`.
  - Target dari `ar_targets` bulan itu. Sisa = `open_amt` terbaru di `ar_invoices`, atau 0 bila invoice sudah tidak ada (lunas).
  - Output: `agData`, `caseData`, `byMarket`, `byBranch`, `byColl` (urut sisa ↓), `topOverdue` (10 teratas, juga per marketing), `forecastByDate`, `marketingList`, `lastTagihanUpdate`.
- **Aksi grup catatan:** `note_group_update`, `note_group_delete`, `note_group_done(cat, bp, isi, …)`. Hanya untuk role jenis sa/ctrl; mengenai semua baris dengan kunci Kategori + BP + isi yang sama.

**Policy:**
- Baca `ar_invoices`, `notes`, `payment_promises`, `invoice_exchanges`: lewat `can_see_collection`.
- Insert `notes` / `payment_promises` / `invoice_exchanges` (WA/Email) hanya bila invoice-nya terlihat oleh user (sama dengan validasi lama "invoice milik collection").
- `contacts`: semua user yang login boleh baca dan upsert, sama seperti sebelumnya.
- `ar_targets`: hanya sa/ctrl yang boleh baca.
- `app_settings.wa_template` boleh diubah oleh Super Admin atau pemilik menu `set.watpl`.

**Realtime:** tambahkan `notes`, `payment_promises`, `invoice_exchanges`, dan `data_versions` ke publikasi `supabase_realtime`.

### Kode
**Dependensi:** SheetJS (dari CDN resmi `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`, karena versi npm 0.18.5 punya CVE), `@tanstack/react-table`, `@tanstack/react-virtual`, `echarts`, `echarts-for-react`.

**Logika murni** (`lib/modules/collection/`, dengan tes vitest):
- `parse-blank-a4.ts`: port `processExcelUpload`.
  - Kolom A,C,D,G,H,K,L,M,N,Z,AA.
  - Whitelist marketing: 01-Traditional, 02-Modern Market, 03-Reseller, 16-Modern Market National, 04-Proyek.
  - Invoice date harus > 01/01/2026.
  - Dedup "lolos filter pertama menang".
  - Ringkasan jumlah baris yang dilewati karena Date, Marketing, dan Duplikat.
- `parse-target.ts`: mendeteksi header berdasarkan nama.
  - Wajib: `Invoice No` dan `Target`/`Open Amt`.
  - Opsional: Marketing, Collection Name, Business Partner, Due Date, Branch.
  - Kolom yang tidak ada diisi dari `ar_invoices`.
- `aging.ts`, `wa-message.ts`: port `buildMessage` dan `normalizePhone`, dengan format baris `inv | Jatuh Tempo dd/MM/yyyy | Rp x` dan placeholder `{{collection}}` / `{{total}}`.
- `lib/parsers/number.ts` dan `lib/parsers/date.ts`: gabungan `rawNum_`/`ToNumber` dan `rawDate_`/`ToDate2`. Juga dipakai fase berikutnya.
- `lib/format.ts`: `rupiah`, `monthLabel` (nama bulan Indonesia), `dd/MM/yyyy`.

**Halaman:**
- `pengaturan/update-tagihan` (`set.update`): pilih file, parse di browser, pratinjau ringkasan, upload bertahap dengan progress, lalu toast hasil.
- `pengaturan/target` (menu baru **`set.target`** "Upload Target Bulanan", needs ctrl): pilih bulan dan file, pratinjau, lalu `ar_target_replace`.
- `collection` (`coll.tagihan`):
  - **Pemilih collection:** sa/ctrl memilih dari dropdown; role Collection dikunci ke miliknya.
  - **Panel KPI** (bisa dilipat): 5 kartu aging, Rekap Tukar Faktur per bulan (sel bisa diklik sebagai filter), Rekap Jatuh Tempo per bulan, dan 5 kartu kategori.
  - **Filter:** pencarian (debounce 250 ms), Payment Group, BP, rentang tanggal invoice, chip filter, dan pilihan kolom (8 kolom tampil default).
  - **Tabel:** virtual scroll, checkbox, dan drag-select.
  - **Toolbar pilihan:** Foto, Resi (TIKI), Catatan/Janji Bayar, Print (A4 landscape, dikelompokkan per BP dengan subtotal), Export Excel, nomor WA + pemilih kontak, Kirim WA, Edit Pesan WA (override di localStorage), Tukar Faktur (WA/Email + tanggal).
  - **Realtime:** perubahan notes, janji bayar, dan tukar untuk collection itu langsung ditambal ke baris. `data_versions` berubah → titik merah di tombol Refresh.
- `dashboard/collection` (`dash.coll`):
  - Pemilih bulan target.
  - 5 KPI: Target, Terkumpul, Sisa, Case, Janji Bayar.
  - Donat Pencapaian dan Forecast; bar aging dengan persen.
  - Janji Bayar per tanggal (bisa dibuka per marketing, lalu per BP).
  - Top 10 BP jatuh tempo terlama, dengan filter marketing.
  - Tab Rincian per Marketing / Branch / Collection.
  - Realtime: catatan Case atau Janji Bayar baru → summary di-refresh (debounce 3 detik).
- `case/administratif` dan `case/collection`:
  - Log catatan dikelompokkan per Kategori + BP + isi.
  - Filter Belum Selesai / Selesai / Semua.
  - Detail per invoice, penanda "lewat bulan".
  - Aksi Done/undo, Edit, Hapus.
- `dashboard/mitra10` (`dash.mitra10`):
  - Filter: collection "Yovita Ulfa" dan payment group yang diawali "catur mitra sejati sentosa". Nilai-nilai ini disimpan di `app_settings`, bukan hardcode.
  - 3 KPI, 2 tabel per bulan invoice, dan log Administratif CMSS.
- `pengaturan/wa-template` (`set.watpl`): header dan footer, simpan, reset default.
- `pengaturan/database` (`set.database`): jumlah baris per tabel, upload terakhir, dan riwayat `import_log`.

**Menu:**
- Hapus `phase` dari item yang selesai.
- Tambah `set.target`.
- Placeholder tetap berlaku untuk menu yang belum dikerjakan.

### Urutan kerja (branch `feat/collection`, push → preview Vercel)
1. Migrasi 0005, lalu advisors dan generate types.
2. Parser, `lib/parsers`, format, beserta tes.
3. Update Tagihan dan Upload Target.
4. Halaman Collection.
5. Dashboard Controller, Case log, dan Mitra 10.
6. Template WA dan halaman Database.
7. Test, lint, build → push branch → user menguji di URL preview → merge ke `main`.

### Verifikasi
- **Vitest:**
  - Parser Blank_A4 dengan fixture sintetis: filter marketing dan tanggal, dedup, angka `1.234.567`, serial Excel.
  - Parser target.
  - Batas aging (0, 30, 31, 60, 61, null).
  - `buildMessage` (template default dan placeholder), `normalizePhone` (0812…, 812…, 62812…).
- **SQL** (`execute_sql` dengan data uji di skema, lalu dihapus):
  - Upload 3 batch, lalu finish menghasilkan jumlah baris yang tepat.
  - Aturan lunas ≤1000.
  - Prioritas tukar faktur.
  - Janji Bayar terbaru.
  - `get_spv_summary` cocok dengan hitungan manual.
  - Akun role Collection hanya melihat collection-nya sendiri (uji lewat JWT akun uji).
- **E2E di preview:**
  - User meng-upload file Blank_A4 dan target asli.
  - Total invoice dan nominal per collection dibandingkan dengan sheet lama (`Update_Tagihan` / Dashboard Controller GAS).
  - Uji Realtime: dua browser; catatan dari satu browser muncul di browser lain tanpa reload.
- `get_advisors` security dan performance.

**Butuh dari user:** file **Blank_A4** asli dan **file target bulanan** (contoh) untuk uji E2E dan penyesuaian nama header target.

## Domain & Workspace (Fase 16, aktif 2026-09-26)

Satu project Vercel (`arfinance`, region sin1) melayani tiga workspace; workspace dipilih dari host
di `lib/supabase/proxy.ts` + `lib/workspace.ts`.

| Host | Workspace | Route | Akses |
|---|---|---|---|
| `tangki.space` (`www.` → 308 ke apex) | Finance Workspace | `app/finance` (portal, `/akun`, `/acl`, `/database`) | khusus Super Admin |
| `ar.tangki.space` | AR Workspace | `app/(shell)` | centang `ws.ar` di Role & Akses |
| `ap.tangki.space` | AP Workspace | `app/ap` (kerangka) | centang `ws.ap` di Role & Akses |

- **DNS Hostinger** (nameserver Hostinger tetap): A `@` → `76.76.21.21`; CNAME `www`, `ar`, `ap` → `cname.vercel-dns.com`.
  Record parkir (A 2.57.91.91 + AAAA) sudah dihapus. Domain `arfinance-eight.vercel.app` dinonaktifkan.
- **Login bersama:** cookie sesi `sb-tangki-auth` dengan domain `.tangki.space` → login sekali berlaku di semua
  workspace. Nama cookie baru → semua pengguna login ulang sekali saat Fase 16 dirilis.
  Login action menolak akun yang tidak berhak masuk workspace host tsb sebelum sign-in.
- **Path lama AR** `/pengaturan/{akun,acl,database}` → 308 ke `https://tangki.space/{akun,acl,database}`.
  Route `/finance/*` dan `/ap/*` diblokir (404) di host AR.
- **Supabase Auth → URL Configuration:** Site URL `https://tangki.space`; Redirect URLs `https://tangki.space/**`,
  `https://*.tangki.space/**`, `http://localhost:3000/**`.
- **Dev lokal:** `http://localhost:3000` = AR, `http://finance.localhost:3000` = Finance, `http://ap.localhost:3000` = AP
  (cookie host-only di dev, login per host).

### Fase 17 (2026-09-26): satu pintu login & divisi akun
- **Login hanya di `tangki.space`** (Nama → PIN). `ar.`/`ap.` `/login` → 308 ke `tangki.space/login`; request tanpa sesi
  → 307 ke `tangki.space/login?next=<alamat asal>`. `next` hanya diterima untuk `https://*.tangki.space` (anti open-redirect).
- **Divisi akun** (`profiles.division`: `ar` / `ap` / `both`, diatur Super Admin di Akun & PIN) menggantikan centang
  `ws.ar`/`ws.ap`. Tujuan setelah login: SA & AR + AP → `tangki.space` (pemilih workspace; menu Akun/Role/Database
  khusus SA), AR → `ar.`, AP → `ap.`. Tombol "Ganti workspace" di topbar AR/AP untuk SA & AR + AP.
- **Nama di login:** RPC `login_names` (≥ 2 huruf, maks. 5 nama akun aktif, 30 permintaan/menit/IP) dan
  `pin_login_named` (nama + PIN, batas gagal sama seperti `pin_login`). Keduanya hanya untuk service role.

## Presentasi AR — berdiri sendiri, template Excel per bulan (Fase 24, 2026-09-27)
Menggantikan Fase 23 (snapshot/Tutup Bulan/Collection otomatis — semuanya dihapus di migrasi 0031).
- **Tidak terhubung dengan menu lain.** `aging_commit`/`erp_commit`/`bp_commit` tidak lagi menulis `deck_dirty`; tabel
  `deck_metrics`, `deck_periods`, `deck_bp_snapshot`, `deck_manual_rows`, `deck_texts`, `deck_derived`, `deck_dirty`,
  view `v_deck_*` dan RPC `deck_save`/`deck_close_*`/`deck_reopen_month` di-drop. Data lama dikosongkan (mulai dari nol).
- **Penyimpanan:** `deck_months` (1 baris per bulan `YYYY-MM`): `data` = JSON `{v, series, tables, texts}` di-gzip lalu
  base64 (dikompres di browser, `lib/modules/deck/store.ts`), plus kolom `sheets_filled/sheets_total/complete`,
  `file_name`, `uploaded_at/by`. RPC `deck_month_save` (menu `lap.presentasi`, maks 5 MB; `p_upload=false` untuk simpan
  teks slide tanpa mengubah status upload) dan `deck_month_delete` (ctrl/SA). `deck_state` hanya config (bulan, minggu W).
- **Template** (`lib/modules/deck/template.ts`, definisi tunggal `DECK_SHEETS`): Petunjuk + 8 sheet = 1 slide 1 sheet
  (Sales Performance, Sales Mix, Reseller & Site, Collection, Uncollected Watchlist, Aging & Overdue, AR Summary,
  Risiko Piutang). Blok `Kunci | Keterangan | Nilai` + blok `#TABEL <nama>`. Dibaca per nama sheet & kunci; angka
  format Rupiah teks dikenali. Template yang diunduh sudah terisi data tersimpan bulan itu.
- **Data Center** (`app/(shell)/presentasi/data-center.tsx`, modal di halaman induk): pilih bulan → unduh template →
  upload. Daftar cut-off 12 bulan terakhir: ✔ lengkap (semua sheet wajib terisi), `x/8 sheet` sebagian, ✖ belum ada.
- **App deck** (`public/presentasi-app`): fitur per-BP dihapus (slide Kinerja PIC & BP Explorer, top BP di drill,
  pelanggan tidak aktif); `STANDALONE_` di `engine/insights.js`. Tren antar bulan dibaca dari bulan-bulan tersimpan.

## QC/QA UI tabel (Fase 25, 2026-09-27)
- Audit browser otomatis (Playwright, 30 halaman × 1366/1920/2560 + HP kurir). Temuan utama: lebar halaman dikunci
  (max-w 5xl–1600px), kotak tabel melewati bawah layar & scrollbar bertumpuk (65vh/68vh), Mutasi Data 1.800 baris
  non-virtual, kurir HP sempit, modal rincian dibatasi 500 baris, query daftar >1.000 baris terpotong (max_rows REST).
- **Pola tabel:** `LocalTable` (`lib/local/table.tsx`) = tabel standar (virtual + measureElement, `render`, `text`,
  `sum`, `wrap`, `rowClass`, `onRowClick`, tombol Teks penuh, filter basi diabaikan, kosong di akhir sort).
  Tabel non-virtual dibungkus `TableBox` (`components/table-box.tsx`, header sticky). Tinggi = sisa layar lewat
  `useFillHeight` (`lib/ui/fill-height.ts`, max-height, satu scrollbar per halaman); JANGAN pakai `max-h-[65vh]`.
- Halaman bertabel lebar penuh (`w-full`); dashboard `max-w-[1800px]`; form tetap sempit.
- Query daftar dari tabel yang bisa >1.000 baris WAJIB lewat `fetchAll` (`lib/supabase/fetch-all.ts`).
- `DataTableModal` tanpa batas baris (virtual) + Excel; `Modal` punya ukuran `xl` (96vw).

## Collection › History Pembayaran BP (Fase 26, 2026-09-27)
- Menu `coll.payhist` → `/collection/history-pembayaran` (migrasi 0032; role ber-`coll.tagihan` otomatis diberi akses).
- Dihitung di browser (`lib/modules/collection/payment-history.ts`) dari dataset `erp` + `aging`; TIDAK ada tabel baru.
  `pack_erp` kini ikut mengirim `due_date`, `payment_term`, `bp_name`, `bp_location` invoice.
- Periode = 3 bulan kalender penuh sebelum bulan berjalan, berdasarkan payment date (Sep → Jun–Agu).
  Hanya invoice ber-tempo (`/^Net N Days/`, termasuk Tolerance); CBD/Immediate diabaikan.
  Lama bayar = payment date − due date per transaksi (pembayaran parsial dihitung terpisah); rata-rata tertimbang nominal.
- Sisa outstanding & overdue (due date < hari ini) dari Master Aging terbaru per `bp_key`.
- Riwayat bulan lama cukup di-upload lewat laporan ERP Payment (upsert menumpuk); halaman menandai bulan tanpa data.

## State tampilan diingat saat pindah menu (Fase 27, 2026-09-27)
- `useViewState(key, initial, { set? })` (`lib/ui/view-state.ts`) = pengganti `useState` untuk state tampilan; disimpan di
  `sessionStorage` (`view:<key>`) → bertahan saat pindah menu & refresh, hilang saat tab ditutup. Dibaca lewat
  `useSyncExternalStore` (aman untuk hidrasi). `useScrollMemory(ref, key, ready)` untuk posisi scroll tabel.
- Pemilik state = akun (`ensureViewOwner` di ShellChrome); akun lain di tab yang sama → dibersihkan; logout → `clearViewState`.
- LocalTable otomatis mengingat cari/filter/urutan/centang/Teks penuh/scroll (`table:<stateKey ?? hideKey ?? title>`) + tombol
  Reset filter. Daftar Tagihan mengingat collection terpilih (tanpa `?c=`), filter & centang per collection, kolom, scroll.
  Tab/bulan/filter halaman lain memakai kunci `<rute>:<nama>`. Form input, modal, dan login sengaja tidak diingat.
- Perbaikan: `getEntry` dataset yang belum dimuat kini mengembalikan objek kosong yang sama (sebelumnya objek baru tiap
  panggilan → peringatan React "getSnapshot should be cached" saat navigasi pertama).

## History Pembayaran BP v2 (Fase 28, 2026-09-27)
- KPI dihapus. Switch **Per BP / Per Group** (`payhist:mode`). Group = `payment_group` ≠ nama marketing tanpa prefix angka
  (`groupOf`, mis. PG "Proyek" + marketing "04-Proyek" → tanpa group). Mode Group: BP ber-group digabung per payment group
  (outstanding & overdue = seluruh BP group di aging terbaru), BP tanpa group tetap baris BP.
- TikTok/Shopee diabaikan seluruhnya (`isMarketplace`: PG aging atau bp_key/bp_name berawalan Shopee-/TikTok-).
  Batasan: status group dari aging terbaru (BP lunas semua = tanpa group).
- Default 20 baris dengan rata-rata lama terlama sampai cari/filter aktif (`LocalTable` `defaultSort` + `defaultLimit`).
- `LocalTable` kini memakai **filter dinamis** (`filterOptions`): opsi tiap filter dari baris yang lolos filter lain + cari,
  dengan jumlah baris — berlaku untuk semua tabel standar.
- Modal ringkasan `components/payment-history-modal.tsx` (per bulan, 3 terlama, per BP dalam group, semua transaksi +
  Excel); juga dari Daftar Tagihan → tombol "Lihat History Pembayaran" (centang dari satu BP; bila ber-group pilih BP/Group;
  hanya untuk akun berakses `coll.payhist`).
- Fase 28b: mode dipisah — "BP tanpa group" (hanya BP tanpa group) dan "Payment Group" (hanya group). BP/Group dengan
  transaksi telat > 365 hari (`hasOld`, `OLD_DAYS`) tidak ikut daftar default 20 teratas (`LocalTable` `limitWhere`,
  `topRows`); angka tetap memuat transaksi tsb dan barisnya diberi penanda "> 365 hr" saat dicari / Tampilkan semua.

## Audit database (Fase 29, 2026-09-27)
- Diterapkan (migrasi 0033, tanpa hapus data): `detectKind` + `aging_commit` menolak file Target sebagai Aging (dulu
  file Target bisa menimpa snapshot aging bulan yang sama); `erp_commit` tidak menyimpan payment_doc gabungan "A/…/B/…"
  yang menduplikasi doc tunggal; `pack_erp` kirim `terms` & `labels` (kamus) + indeks `t`/`l` per invoice (invoice
  7,5 → 5,2 MB; `decodeErp` membaca format lama & baru); RLS `bank_accounts` satu policy SELECT.
- m10_worksheet / rkm_worksheet BUKAN duplikat: buku SJ append-only (SJ yang keluar dari aging = Lunas di dashboard).
- Fase 29b (migrasi 0035, disetujui user): snapshot aging palsu dari file Target dihapus (6.415 baris); `aging_commit`
  menyimpan snapshot terbaru + 1 sebelumnya; Master BP dihapus (tabel business_partners, bp_commit, jenis upload bpmaster);
  pin_login, m10_set_keterangan, v_target_months di-drop; index private.upload_rows dibangun ulang (2,8 MB → 32 kB).
  Duplikat erp_payments sudah hilang lewat upload ERP berikutnya (erp_commit mencegahnya).

## Dashboard Tukar Faktur & Laporan & Jadwal Kolektor (Fase 30, 2026-09-27)
- Dashboard Tukar Faktur: digantikan Fase 81 (2026-11-18) — `lib/modules/tukar/by-method.ts` + RPC `pack_tf_summary`:
  jumlah invoice sudah TF per metode (Kolektor, Ekspedisi, EDI Mitra10) per bulan tanggal TF; hanya angka & tabel
  (kesimpulan otomatis, tanpa grafik & tanpa perbandingan antarbulan). Tampilan lama per kelompok (summary.ts) dihapus.
- Tabel harian kolektor lama → menu `tukar.jadwal` kini "Laporan & Jadwal Kolektor" (tab Jadwal / Laporan Harian, tanpa KPI).
- Migrasi 0034: `pack_m10`/`pack_rkm`/`pack_activity`/`pack_remarks`/`pack_aging` terbuka untuk `dash.tukar`
  (aging & remarks semua collection hanya untuk akun non-collection); `pack_tukar` juga untuk `tukar.jadwal`.
- Fase 30b: klik baris Dashboard Tukar Faktur → rincian (`TfRow`, LocalTable) di bawahnya: kolom default BP, Invoice,
  Invoice Date, Tgl Tukar Faktur, Nominal, Keterangan; No SJ / Due Date / Status TF / Lama TF / Collection tersembunyi
  bawaan (`LocalTable` `defaultHidden`; pilihan kolom kini disimpan termasuk `[]`). Kertas Kerja Mitra10/RKM punya `tf_date`.

## Aplikasi Kolektor & login tanpa PIN (Fase 31, 2026-09-28)
- Workspace `kolektor` (host `kolektor.tangki.space` / `kolektor.localhost`) → `app/kolektor` (KurirApp tanpa sidebar,
  kerangka HP `kolektor-chrome.tsx`). Punya halaman `/login` sendiri (tidak dipindah ke tangki.space). Akses =
  Super Admin atau menu `tukar.detail`; role Kurir diarahkan ke sini setelah login (`homeWorkspace`). Role Kurir diberi
  menu `tukar.detail` (sebelumnya hanya Beranda).
- Login: Nama → Masuk. PIN kosong → RPC `name_login` (service role; batas percobaan sama `pin_login_named`): akun
  `profiles.pin_optional` (dicentang Super Admin di Akun & PIN) langsung masuk, lainnya `need_pin` → keypad PIN.
  Role Super Admin tidak bisa tanpa PIN (trigger `guard_pin_optional` + validasi aksi). Perangkat mengingat nama yang
  wajib PIN. Tujuan login di host yang sama dimuat penuh oleh browser (`go`), karena redirect server action merender
  rute tanpa rewrite workspace.
- Migrasi 0036.
- Fase 31b: langkah 1 login = dropdown nama (tanpa ketik). Daftar dari `loginNamesFor` (lib/auth/login-names.ts):
  kolektor.tangki.space → hanya akun role Kurir; login lain → semua akun aktif kecuali Kurir. Akun "tanpa PIN" →
  hanya tombol Masuk; akun ber-PIN → langsung keypad. Server menolak akun Kurir di login utama & non-Kurir di
  kolektor (`loginAllowedHere`). `searchNames` dihapus (RPC `login_names` tidak dipakai lagi).
- Fase 31c: Super Admin tidak pernah tampil di dropdown; masuk lewat `tangki.space/login?admin` (ketik nama → PIN,
  nama tidak disimpan di perangkat). kolektor.tangki.space mandiri: logout kembali ke login kolektor, header tanpa tautan
  portal, WorkspaceDenied tanpa tautan host lain, tujuan login dipaksa tetap kolektor (`staysOnKolektor`). Cookie sesi
  persisten 400 hari (`AUTH_COOKIE_MAX_AGE`) → tetap masuk sampai Keluar.

## Tukar Faktur › Ekspedisi (Fase 32, 2026-09-29)
- Menu `tukar.ekspedisi` (`/tukar-faktur/ekspedisi`): tab Pilih Invoice = invoice aging terbaru (filter Payment Group,
  BP, Key BP, Status TF default "Belum TF", invoice date; `LocalTable` `defaultFilter`) + panel Masukkan No Resi &
  tanggal tukar faktur; tab Riwayat Resi (ubah/hapus). Logika di `lib/modules/tukar/ekspedisi.ts`;
  `pickExchanges` diekspor dari `collection/rows.ts`.
- Migrasi 0037: RPC `ekspedisi_save` / `ekspedisi_edit` / `ekspedisi_delete` menulis `invoice_exchanges` metode
  Ekspedisi, **satu baris per invoice** (simpan ulang = ganti resi/tanggal). Validasi di `private.ekspedisi_check`
  (No Resi wajib ≤ 60 karakter, tanggal wajib & tidak melebihi hari ini WIB). `pack_aging` / `pack_activity` terbuka
  untuk `tukar.ekspedisi` (aging semua collection hanya untuk akun non-collection). Menu awal: role Controller.
- Hasilnya langsung mengisi Tgl Tukar Faktur & No Resi di Daftar Tagihan (prioritas Kolektor → Ekspedisi → …).

## Akses menu per akun (Fase 33, 2026-09-29)
- Migrasi 0038: tabel `profile_menus(user_id, submenu_id)` = menu yang boleh dibuka **tiap akun**; di-backfill sama
  persis dengan `role_menus` saat itu. `private.has_menu` kini membaca `profile_menus` (Super Admin tetap semua menu).
  RLS: akun membaca miliknya sendiri, hanya Super Admin yang menambah/menghapus.
- `role_menus` = **default** untuk akun baru (trigger `profile_menus_default` saat `profiles` dibuat) dan saat Super
  Admin mengganti role sambil memilih "ganti menu dengan default role baru". Mengubah default role TIDAK mengubah akun lama.
- Akun & PIN: tombol Akses menu per akun (checklist bersama `MenuChecklist`, tanda +/− terhadap default role, tombol
  Samakan dengan default role, badge "Menu disesuaikan"). Role & Akses = pengaturan default menu. Beranda tidak lagi
  terhapus saat menyimpan menu role. Sesi (`lib/session.ts`) & login membaca `profile_menus`.

## Perbaikan audit: collection terbuka & paket History Pembayaran (Fase 35, 2026-09-29)
- Keputusan user: **tidak ada batas data antar collection**. Akun jenis Collection (`coll`) melihat semua collection;
  halaman tetap diatur centang menu per akun (`profile_menus`). Collection Name di profil hanya collection awal Daftar
  Tagihan (opsional; bila tidak ada di aging → layar pilih collection).
- Migrasi 0039: `private.can_see_collection` = true untuk sa/ctrl/coll; `pack_aging`, `pack_activity`, `pack_erp`,
  `pack_targets`, `pack_remarks`, `private.can_remark` membuka akses `coll` (penggantian teks yang dicek, pola 0034).
- RPC baru `pack_erp_recent` (dataset `payhist`, dipakai History Pembayaran): hanya invoice ber-tempo (Net N Days,
  due date terisi) yang dibayar sejak awal 3 bulan sebelum bulan berjalan + pembayarannya; `counts` = jumlah SEMUA
  pembayaran per bulan (untuk peringatan bulan belum di-upload). Format sama dengan `pack_erp` (kamus terms/labels).
- Uji: Ulfa (coll) → 6 paket berhasil, aging 21.033 baris / 4 collection; Firman (kurir) → `pack_aging` &
  `pack_erp_recent` ditolak 42501; `counts` identik dengan hitungan dari `pack_erp`; tidak ada data berubah.
- Ukuran: `pack_erp` 6,85 MB (51.263 invoice / 54.901 bayar) → `pack_erp_recent` 5,56 MB (42.614 / 42.678) — hanya
  ±19% lebih kecil karena data ERP yang di-upload memang sebagian besar ±4 bulan terakhir.
- Produksi (Super Admin, ar.tangki.space/collection/history-pembayaran): kunjungan pertama (browser baru) 11,0 →
  7,1–7,8 dtk; kunjungan kedua (cache) 1,2 → 0,8–0,9 dtk. 1 dari 3 kunjungan pertama gagal (lihat risiko di bawah).
- **Risiko tersisa (sudah ada sebelum Fase 35):** paket JSON besar (aging 5,6 MB, ERP 5,5–6,9 MB) kadang melewati
  `statement_timeout` 8 dtk role `authenticated` saat CPU Supabase Free sedang tinggi → RPC 500 dan halaman tertahan
  "Memuat…" tanpa coba ulang. 24 jam sebelum Fase 35: `pack_erp` 2/17 panggilan 500, 15 statement timeout. Uji beban
  bersamaan: aging+`pack_erp` 1/4 gagal, aging+`pack_erp_recent` 0/4. Query `pack_erp_recent` sendiri ±1,2 dtk di
  server; sisanya serialisasi/pengiriman JSON. Kandidat tindak lanjut: coba ulang otomatis di `useDataset`, paket
  lebih kecil (kolom/rentang), atau naikkan statement_timeout khusus RPC paket.

## Redesign UI "macOS-inspired Enterprise AR Workspace" — iterasi 1 (Fase 39, 2026-09-30)
- Hanya lapisan tampilan; logika bisnis, API/RPC, routing, auth/ACL, perhitungan, dan data tidak berubah.
- **Token & tema** (app/globals.css): token baru (`--background`, `--surface(-elevated/-glass)`, `--border`,
  `--text-primary/secondary`, `--accent`, `--success/warning/danger`, radius, shadow, blur) + alias token lama
  (`--bg`, `--surface-2`, `--text`, …) sehingga kelas Tailwind existing tetap berfungsi. Gelap = bawaan; terang lewat
  `<html data-theme="light">`. Preferensi tema (Gelap/Terang/Sistem) & kepadatan (Nyaman/Padat) di localStorage
  (`lib/ui/prefs.ts`), diterapkan sebelum paint oleh skrip inline (`lib/ui/prefs-script.ts`). Font Inter. Warna chart
  terpusat di `lib/ui/palette.ts` (`chartTheme()` membaca token); `components/chart.tsx` render ulang saat tema berganti.
- **Shell AR** (`app/(shell)/shell/*`, `shell-chrome.tsx`; sidebar dihapus): Top bar kaca 44px, **Dock** mengambang
  (grup `visibleMenu(access)` + Semua aplikasi; klik grup → submenu mengambang), **App Launcher**, **Spotlight**
  Ctrl/Cmd+K (menu; BP & No Invoice dari dataset aging lokal bila sudah dimuat & akun punya Daftar Tagihan),
  **Control Center** (tema, kepadatan, layar penuh, refresh, "Data aging per"). HP <768px: bottom nav. Konten
  `padding-bottom: var(--dock-reserve)` dan `useFillHeight` membaca padding itu → tabel tinggi-layar tidak tertutup
  Dock; toast & ActionBar Daftar Tagihan di atas Dock. Refresh Top bar = `reloadLoaded()` + `router.refresh()`.
- **Komponen bersama:** `card` radius 16 + shadow, `chip`, `cardTitle`; `components/skeleton.tsx`, `popover.tsx`,
  `theme-toggle.tsx` (Finance & Kolektor: tombol tema, layout tetap tanpa Dock); modal & toast bergaya kaca.
- **Dashboard Collection** (referensi): KPI dengan aksen semantik, grid 12 kolom (4·4·4 / 7·5 / 12), donut dengan
  metrik tengah besar, aging tooltip nominal·invoice·%, Top 10 BP chip aging, rekonsiliasi 3 angka + tabel penyebab,
  skeleton. Angka sebelum/sesudah identik (44 nilai Rp, bulan sama).
- Iterasi berikutnya: redesign per halaman lain, notifikasi (belum ada backend), jendela utilitas mengambang.

## Refinement macOS tahap 2 (Fase 40, 2026-09-30)
- Hanya presentasi; API/DB/perhitungan/auth/ACL tidak berubah. Angka Dashboard Collection identik dengan kode main
  pada hari yang sama (48 nilai Rp + semua persen, urutan sama).
- **Material bertingkat** (globals.css): `.glass-soft` (Top bar, blur 20) < `.glass` (popover/Control Center/tooltip,
  opasitas 0,93–0,94 agar isi terbaca) < `.glass-strong` (Dock, Spotlight, Launcher, modal; blur 40). Token baru:
  `--hairline`, `--highlight`, `--surface-glass-soft/-strong`, `--shadow-md/-popover/-floating/-dock`,
  `--panel-radius` 18, `--dock-radius` 24. Palet graphite (gelap) & frosted cool-gray (terang), wallpaper 3 gradien
  + noise SVG ringan, scrollbar tipis, animasi `drop-in`/`fade-in`.
- **Dock**: pembesaran mengikuti kursor (kurva cosinus, `app/(shell)/shell/dock-math.ts` + tes) 44→56 px (tablet
  38→46), ukuran tombol benar-benar bertambah; plate ber-tint per grup (`plateStyle`/`tintOf` di components/ui.ts,
  dipetakan dari id grup lib/menu tanpa mengubah logika menu); tooltip kaca berjeda 250 ms; submenu di atas ikon yang
  diklik, dijepit ke viewport, dengan panah.
- TopBar 40px ala menu bar (`toolbarBtn`, breadcrumb grup › halaman); Spotlight 640px dengan kategori; Launcher grid
  ubin ber-tint + navigasi panah; Control Center modul-modul (tile layar penuh/refresh, segmented tema & kepadatan).
- Modal: `variant="window"` (bilah judul + titik merah tutup, tanpa minimize/maximize palsu) untuk pratinjau data
  (DataTableModal) & History Pembayaran; modal form tetap header biasa.
- Tabel: `tableCls` (header sticky semi-transparan, hairline, hover), dipakai Dashboard Collection; LocalTable,
  TableBox, Daftar Tagihan hanya diganti kelas. Palet chart punya varian gelap/terang (`seriesColors`, `agingColors`).

## Penyempurnaan UI macOS 27 "Golden Gate" (Fase 41, 2026-09-30)
- Hanya presentasi; API/RPC/DB/perhitungan/auth/ACL/`lib/menu.ts`/`lib/modules` tidak berubah, tanpa dependency baru.
  Angka Dashboard Collection (48 nilai Rp + 19 persen), hitungan filter Daftar Tagihan, dan export Excel rincian
  Dashboard TF (1702 baris, hash sama) identik dengan main pada hari yang sama.
- **Ikon SVG lokal**: font Material Symbols dihapus. `components/icons/` = registry glyph (turunan Lucide, ISC) berkunci
  nama Material lama + `<Icon>` + `<AppIcon>` (squircle bergradien). Peta warna/glyph grup, submenu & workspace di
  `lib/ui/app-icons.ts`. Tes `glyphs.test.ts` memeriksa semua nama ikon di source ada di registry.
- **Token**: palet #F2F2F7/#FFFFFF/#1D1D1F (terang) & #1C1C1E/#242426/#F5F5F7 (gelap). Aksen dipisah agar kontras
  ≥ 4.5:1: `--accent` (teks), `--accent-fill` (tombol, teks putih), `--accent-tint` (fokus/indikator); `--selection`
  untuk baris terpilih; `--separator`, `--fill-tertiary`, `--control-h`; lapisan `--z-dock` 40 < topbar 45 < popover 60
  < overlay 70 < modal 80 < toast 90 (pakai `z-(--z-*)`). Font sistem (SF Pro / Segoe UI), Inter hanya cadangan.
- **Kurangi transparansi** (Control Center, `prefs:transparency`, diterapkan pre-paint) & fallback tanpa
  backdrop-filter → kaca jadi solid.
- **Overlay**: `components/use-dialog.ts` — tumpukan Escape (hanya teratas), kurungan Tab, fokus kembali ke pemicu,
  latar `inert` (toast dikecualikan), kunci scroll. Dipakai Modal, Spotlight, Launcher, Popover (non-modal).
- **Shell**: Top bar 38px dengan AppIcon workspace & label ⌘K/Ctrl K; Dock/Launcher/Spotlight memakai AppIcon, Dock
  mengecil otomatis bila tidak muat (`dockFitBase`); bottom nav HP bergaya tab bar (44px).
- **Tabel**: kepadatan mengatur tinggi baris virtual (`lib/ui/density.ts`: LocalTable 34/28, Daftar Tagihan 40/32,
  virtualizer diukur ulang); header punya tombol urutkan (Enter/Spasi) + `aria-sort`; centang baris lewat keyboard.
- `Tabs` otomatis segmented (≤3) atau strip bergulir; chart kpi-panel/mutasi/marketplace memakai
  `seriesColors`/`categoryColors`/`chartTheme` per tema (`CHART_GRID`/`CHART_TEXT`, `plateStyle`/`tintOf` dihapus).
- Login/PIN, Finance, AP, Kolektor & placeholder memakai kartu kaca + AppIcon. Presentasi: frame mengisi area shell di
  atas Dock dan membuka deck dengan `?theme=` aktif; `window.ARDeckBridge` tidak berubah.
- Diuji: 27 route × 6 ukuran (1440×900 … 320, 720×450 = zoom 200%), ACL akun non-SA, overlay/fokus/keyboard, tema
  gelap & terang. Keterbatasan: SF Pro belum diuji di Mac asli; ganti tema aplikasi memuat ulang iframe Presentasi.

## Penyempurnaan UI tahap 3 (Fase 42, 2026-09-30)
Menutup kekurangan hasil audit Fase 41. Hanya presentasi/aksesibilitas/pengukuran layout; API/RPC, query, schema,
auth, ACL/menu, `lib/modules`, parser, kalkulasi, import/export dan dependency tidak berubah. Base `ce9e2da`.
- **A. Overlay** (`components/use-dialog.ts`, `app/(shell)/shell/use-command-k.ts`): lapisan berjenis `modal` /
  `overlay` (Spotlight, Launcher) / `popover`. Ctrl/Cmd+K diabaikan selama dialog modal halaman aktif (form tetap aktif,
  isi utuh). z-index lapisan = token jenis + kedalaman tumpukan (`calc(var(--z-modal) + n)`), inert (atribut) & kunci
  scroll ber-refcount, daftar focusable melewati tabIndex negatif/`:disabled`/`[hidden]`/inert/tak terlihat.
  Tes interaksi `components/use-dialog.dom.test.tsx` (happy-dom, Modal/Popover/Spotlight asli).
- **B. Tema Sistem** (`lib/ui/prefs.ts`, `components/prefs-sync.tsx` di root layout): satu listener OS + `storage`
  menerapkan preferensi ke `<html>` lalu memberi tahu komponen; mode eksplisit tidak ditimpa OS. Tes
  `lib/ui/prefs.dom.test.tsx`.
- **C. Kontras & sentuh**: `--accent-fill-hover` gelap `#0a64d0` (putih 5,6:1; sebelumnya 4,0:1), subtitle terpilih
  Spotlight tanpa opacity (4,8/5,3:1), `glass-strong` .84/.88 (teks sekunder ≥ 4,5:1 pada komposisi terburuk),
  placeholder `fg-2` penuh. `@media (pointer: coarse)`: `--topbar-h` 48, `--control-h` 44; toolbar, tutup
  modal/Launcher, item menu, segmen, header tabel ≥ 44×44; desktop tetap 38/28 px.
- **D. Presentasi**: iframe tidak lagi di-key/di-src dengan tema. Tema & transparansi dikirim via `postMessage`
  (`ar-deck:theme`, divalidasi source/origin/tipe/nilai); boot deck membaca tema `<html>` induk. Slide, bulan,
  toggle/tab, mode edit & teks yang sedang diketik tetap (render ditunda sampai fokus lepas). Chrome editor memakai
  token `--ui-*` (graphite/frosted seperti aplikasi, font sistem); slide & cetak tetap. Layar ≤ 760px: rail strip
  horizontal, toolbar ikon, drawer penuh. `ARDeckBridge` tidak berubah.
- **E. Konsistensi modul**: CoreTax & Marketplace memakai `Tabs`; filter status memakai `segGroup/segItem`; chip
  toggle `toggleChip`; `EmptyState` & `emptyTd` untuk keadaan kosong. Control Center di layar < 640px menempel ke tepi
  kanan viewport (sebelumnya terpotong di lebar 320px).
- **Hasil QA (dev lokal, Chromium/Playwright di Windows 11)**: lint 0 error (3 warning lama TanStack Virtual), 43 file /
  246 tes, typegen + tsc, build lulus. 27 route × 1440×900/1366×768/768×1024/390×844/320×640/720×450 tanpa overflow &
  error konsol (`/presentasi` hanya tercatat "teks kosong" karena isinya iframe). ACL Ulfa/Mando sesuai. Angka
  Dashboard Collection, hitungan filter Daftar Tagihan & isi sel export TF Mitra10 identik dengan baseline hari yang
  sama; cetak & export Excel Presentasi identik pada data sintetis (bridge di-stub, tanpa tulis database).
- Keterbatasan: SF Pro/⌘K belum diuji di Mac asli; zoom 200% hanya disetarakan dengan viewport 720×450 (bukan zoom
  browser sungguhan); data Presentasi produksi kosong di dev sehingga uji deck memakai data sintetis.

## Semua menu tampil, menu tanpa akses bertitik merah (Fase 43, 2026-09-30)
- Permintaan user: di AR Workspace semua akun melihat semua ikon menu; menu tanpa akses diberi titik kecil merah dan
  saat diklik tetap di halaman sekarang dengan pesan "tidak memiliki akses". Portal Finance & AP tidak berubah.
- `navMenu(access)` (lib/menu.ts) = seluruh MENU_REGISTRY dengan `locked = !canAccess(...)` per submenu dan
  `group.locked` bila semua anak terkunci. ACL (`canAccess`, profile_menus, needs) tidak berubah; halaman tetap dijaga
  `menuGuard` + RLS, jadi URL yang diketik langsung tetap menampilkan "Tidak ada akses".
- Shell: layout mengirim `navMenu` + `homeLocked`; `ToastProvider` membungkus seluruh shell; `denyAccess` menampilkan
  "Tidak memiliki akses Grup › Menu" tanpa navigasi (kalimat "hubungi Super Admin" dihapus atas permintaan user).
  Dock (grup/Beranda/submenu), Launcher (ubin jadi tombol), Spotlight (bisa dicari, meta "Tidak ada akses") dan navigasi
  bawah HP (grup yang bisa diakses didahulukan) memakai `LockDot` (components/lock-dot.tsx) + label aksesibel
  "— tidak ada akses". Prefetch & pencarian BP/Invoice hanya untuk menu yang bisa diakses.
- Uji: `navMenu` (lib/menu.test.ts), tes DOM `app/(shell)/shell/locked-menu.dom.test.tsx`, Playwright akun Ulfa
  (Dock 10 ikon, Launcher 28 ubin: 17 bertitik merah = terkunci, 11 bisa dibuka; klik → pesan, URL tetap), Mando & SA
  (tanpa titik), HP 390 terang/gelap.

## Penanda warna baris Kertas Kerja Mitra10 & RKM (Fase 44, 2026-09-30)
- Hanya `hideKey="m10-kk"` dan `hideKey="rkm-kk"`. Pilih baris (checkbox) → **Warna baris** → Biru / Mint / Lavender /
  Hapus warna. Anotasi manual bersama: tidak mengubah/menafsirkan GR, Tukar Faktur, nominal, Keterangan, maupun ekspor.
- **Database** (diterapkan ke produksi atas keputusan user, setelah uji lokal PGlite 37/37, backup snapshot, dan dry-run
  ber-rollback di skema produksi): `0040_row_marks` = satu tabel `row_marks(module 'm10'|'rkm', worksheet_id, color
  'blue'|'mint'|'lavender', updated_by, updated_at, PK (module, worksheet_id))`, RLS baca per `has_menu('rek.mitra10' /
  'tukar.rkm')`, tanpa policy tulis, trigger `bump_version('row_marks')`, RPC `pack_row_marks(p_module)` dan
  `row_marks_set(p_module, p_ids, p_color|null)` (atomik; semua id harus ada di worksheet modul; maks 5000).
  `0041_row_marks_grants` mencabut hak tulis/TRUNCATE default Supabase (authenticated hanya SELECT).
  Tidak ada perubahan pada m10_worksheet/rkm_worksheet/tabel faktur (hitungan & total identik sebelum/sesudah).
  Rollback: `supabase/rollback/0040_row_marks_down.sql`.
- Identitas: `worksheet.id` stabil (worksheet hanya ditambah saat No SJ baru, tidak dihapus/diganti); modul memisahkan id
  serupa Mitra10/RKM.
- Klien: dataset `m10Marks`/`rkmMarks` (registry dataset kini mendukung argumen RPC), hook `lib/ui/use-row-marks.ts`
  (tampilan segera, hanya request terbaru yang menentukan, gagal → muat ulang dari server + pesan, "Warna tersimpan"
  setelah konfirmasi server), `LocalTable` prop opsional `rowMark` (`tr[data-mark]`, `data-selected`) dan argumen
  `actions(…, {hidden})`, token `--mark-*` terang/gelap di globals.css (selected menang, garis aksen 3px tetap),
  `components/row-mark-button.tsx` (menu radio, Campuran, "N baris dipilih · M di luar filter", 44px di layar sentuh).
- Kontras badge (Fase 44b): di `tr[data-mark]` badge status memakai latar opak `color-mix(status 20%, --surface)` +
  teks `--badge-{success,warning,danger}-fg` → Done 5,02 / Pending 5,06 (terang), 5,15 / 6,53 (gelap), sama pada
  normal/hover/terpilih (diukur computed & piksel di browser; sebelumnya 3,05–3,6 di tema terang). Tes regresi
  `lib/ui/badge-contrast.test.ts` menghitung dari token globals.css. Badge di baris tanpa warna & tabel lain tidak
  diubah (di tema terang tetap ±3,9–4,0:1, keterbatasan lama).

## Tanda LTKP / Litigasi Kertas Kerja Mitra10 (Fase 82, 2026-11-18)
- Migrasi `20261118120000_row_flags.sql` (rollback `supabase/rollback/20261118120000_row_flags_down.sql`): tabel
  `row_flags(module m10|rkm, worksheet_id, flag ltkp|litigasi, updated_by, updated_at, PK (module, worksheet_id))`, Normal =
  tanpa baris; RLS baca per `has_menu`, tanpa policy tulis; trigger `bump_version('row_flags')`; RPC `pack_row_flags(p_module)`
  dan `row_flags_set(p_module, p_ids, p_flag|null)` (atomik, maks. 5000, cek hak menu & id worksheet).
- Pengisian awal (keputusan user): Keterangan lama yang MENGANDUNG "litigasi" → litigasi, selain itu yang mengandung
  "ltkp" → ltkp (61 baris: 54 Litigasi, 7 LTKP). Teks Keterangan tidak diubah.
- Browser: dataset `m10Flags`, hook `lib/ui/use-row-flags.ts` (pola use-row-marks). `computeM10` → kolom `tanda`
  (Normal/LTKP/Litigasi) & `ket_isi`. Kertas Kerja: kolom Tanda, tombol filter Semua/Normal/LTKP/Litigasi
  (`tanda-filter.tsx`, state filter LocalTable yang sama), aksi baris tercentang Tandai LTKP / Tandai Litigasi / Jadikan
  Normal. Filter Keterangan kini isi teks apa adanya (`ketKategori` dihapus). Dashboard Mitra10 menghitung LTKP / Litigasi
  dari tanda; RKM (tanpa tanda) tetap dari isi Keterangan persis.
- Fase 82b: tanda ketiga **Tolakan** (migrasi `20261118130000_row_flags_tolakan.sql`: check constraint & validasi
  `row_flags_set`), urutan Tolakan · LTKP · Litigasi; pengisian awal Keterangan yang mengandung "tolakan" (9 baris).
  Dashboard Mitra10: "Tolakan / LTKP / Litigasi".

## Cek Selisih Harga: SO & rekonsiliasi lokal, arsip otomatis (Fase 83, 2026-11-19)
- SO (Upload SO) & hasil rekonsiliasi hanya di browser: IndexedDB `arw-local` (`lib/local/kv.ts`, hook
  `app/(shell)/cek-harga/use-local.ts`), dikosongkan saat logout (`kvClear` di shell-chrome). Pivot SO lokal
  `soPivotLocal`/`poClean` (port `get_so_pivot`). Data MASTER = LocalTable atas SO lokal.
- Selisih otomatis masuk Arsip lewat RPC `po_so_cases_archive(p_rows)` (migrasi `20261119100000_cekharga_local.sql`):
  `on conflict (po_customer) do nothing` → hanya No PO yang belum ada di Arsip/Task Complete; kolom Arsip di hasil:
  Baru masuk Arsip / Sudah di Arsip / Sudah Selesai. Tombol manual "Pindahkan ke Arsip" dihapus.
- Tabel `so_master` + RPC `so_master_load`/`get_so_pivot` TIDAK di-drop (keputusan user) — kosong & tidak dipakai
  aplikasi. SO dikeluarkan dari checklist upload (tidak lagi tercatat di import_log).

## Cek Selisih Harga: Arsip & Task Complete bertanda, sinkron dua arah dengan Mitra10 (Fase 84, 2026-11-20)
- Arsip & Task Complete (`cases-view.tsx`) = LocalTable pola Kertas Kerja Mitra10: centang → Tandai Tolakan / LTKP /
  Litigasi / Jadikan Normal, Keterangan (sel atau "Simpan untuk N"), Tandai Completed / Kembalikan ke Arsip, Hapus.
  Tombol filter Tanda (`components/tanda-filter.tsx`, dipakai juga Mitra10). Form klik-baris, Aksi (termasuk "Internal")
  & Tindakan Koreksi dihapus dari UI; kolom `aksi`/`tindakan` dibiarkan di DB (usang).
- Migrasi `20261120100000_cekharga_tanda.sql`: kolom `po_so_cases.tanda` (tolakan|ltkp|litigasi|null), diisi dari aksi
  lama lalu dari tanda Mitra10 terbaru per PO. Relasi `upper(trim(m10_worksheet.no_po)) = po_customer`.
  `private.sync_po_tanda(pos, flag)` = satu-satunya jalur sinkron (tanda PO + row_flags m10 semua invoice PO itu).
  RPC `po_so_cases_set_tanda`, `po_so_cases_delete` (tanda Mitra10 dibiarkan); `row_flags_set` (m10) ikut menyinkronkan
  PO yang ada di Cek Harga (`synced_pos`); `po_so_cases_archive` mewarisi tanda Mitra10; trigger statement-level pada
  `m10_worksheet` (insert / update no_po) memberi tanda PO ke invoice baru (`on conflict do nothing`). Insert/update/
  delete langsung ke `po_so_cases` dicabut; hanya update (keterangan, status, completed_at) yang boleh langsung.
  Rollback: `supabase/rollback/20261120100000_cekharga_tanda_down.sql`.

## Monitor Surat Jalan (Fase 45, 2026-09-30)
- Menu baru **Tukar Faktur › Monitor Surat Jalan** (`tukar.monitor_sj`, `/monitor-surat-jalan`, glyph `fact_check`):
  Dashboard / Kertas Kerja / Upload & Setting, pola & gaya mengikuti Mitra10 Tukar Faktur. Tidak ada akses default untuk
  non-SA (centang lewat Akses menu per akun). Lihat = semua akun ber-menu; **upload & daftar Receiver = Controller/Super
  Admin** (dicek server `private.sj_can_manage()`; UI menonaktifkan kontrol dengan penjelasan).
- **Sumber**: `LaporanSerahTerimaSuratJalan*.csv` — koma, RFC 4180 (Description bisa multi-baris), UTF-8 (BOM opsional),
  18 kolom: Area, SJ No., Tanggal SJ, Business Partner, Locator, Send Date, Sender, Receive Date, Receiver, Jumlah Hari,
  Faktur, Description, No. Route, Shipper 1, No. Plat, Driver, Shipper 2, Send Receipt Doc No. Wajib: SJ No., Tanggal SJ,
  Receive Date, Receiver (hilang → error jelas); kolom tambahan diabaikan & dilaporkan. Tanggal `DD Mon YYYY` diurai ketat
  (format lain/mustahil → kosong + ditandai, tidak ditebak); `-` = kosong. File contoh: 25.513 baris, 18.805 SJ unik,
  6.659 SJ berulang (≤ 3 baris), 0 baris bermasalah; `Jumlah Hari` = Receive Date − Tanggal SJ (cocok 13.227/13.227 acuan).
- **Aturan** (satu definisi `lib/modules/sj/compute.ts` untuk Dashboard, Kertas Kerja & ekspor):
  identitas SJ = `upper(trim(SJ No.))`; satu baris CSV = satu kejadian (riwayat, tidak digabung). Receiver diakui = nama
  aktif di daftar (trim + spasi tunggal + tanpa beda kapital, tanpa fuzzy; awal: Bintang Anugia Arragi, Wienda Aswar).
  **Acuan = kejadian pertama yang diakui menurut urutan sumber (urutan publikasi upload, lalu nomor baris file)** — bukan
  urutan tabel/tanggal. Receive Date acuan kosong → tetap Sudah diterima + "Tanggal terima belum valid" (acuan tidak
  diganti). **Rata-rata waktu penerimaan** = rata-rata (Receive Date acuan − Tanggal SJ) hari kalender, satu nilai per SJ;
  negatif / masa depan (Asia/Jakarta) / tanggal kosong dikeluarkan dan dihitung sebagai "dikecualikan"; tanpa sampel → "—".
  Umur belum diterima = hari ini − Tanggal SJ; bucket 0–3 / 4–7 / 8–14 / 15–30 / > 30. Penanda: laporan penerimaan ganda,
  hanya Receiver di luar daftar, Receive Date tanpa Receiver, tanggal SJ tidak valid, durasi negatif, tanggal masa depan,
  SJ sama Area/BP berbeda. Periode bawaan = bulan Tanggal SJ terbaru (bukan masa depan); filter periode & Area dipakai
  bersama Dashboard & Kertas Kerja (KPI total = jumlah baris Kertas Kerja = SJ di ekspor riwayat).
- **Duplikasi antar-upload**: `event_key` = sha256 seluruh nilai mentah 18 kolom (nomor baris tidak ikut) dan unik →
  upload ulang identik/tumpang tindih melewati kejadian yang sama, kejadian baru tetap masuk; tidak ada dedup berdasarkan
  nomor SJ saja, tidak ada yang dihapus/diubah oleh upload. Kejadian dari upload yang lebih awal tetap menjadi acuan.
- **Upload**: parse & validasi di browser → pratinjau (pemetaan kolom, statistik, Receiver di luar daftar, baris bermasalah
  dengan nomor baris) → `sj_upload_begin` → `sj_upload_rows` (potongan 2.000; staging bertipe, kirim ulang aman) →
  `sj_upload_commit` (atomik: staging harus lengkap; hasil baru/identik/bermasalah dari server). Gagal di tengah → tidak
  ada yang tampil, ulangi = batch baru. Maks. 60.000 baris per upload. Staging > 1 hari dibersihkan otomatis.
- **Receiver**: tambah / ubah / nonaktifkan (tidak pernah dihapus), nama unik setelah normalisasi (klien & server 23505),
  pratinjau dampak (jumlah SJ berubah status / acuan) sebelum simpan, jejak perubahan `sj_receiver_log`.
- **Database** (produksi, pola Fase 44: uji lokal PGlite 48/48 (+41/41 tanpa 0044) → snapshot → dry-run ber-rollback →
  apply → advisors → bandingkan snapshot): `0042_monitor_sj` (sequence `sj_publish_seq`; `sj_batches`, `private.sj_stage`,
  `sj_events`, `sj_receivers` + seed, `sj_receiver_log`; RLS baca `has_menu('tukar.monitor_sj')`, authenticated hanya
  SELECT (insert/update/delete/TRUNCATE dicabut), trigger `bump_version('sj')`; RPC `pack_sj`, `sj_events_of`,
  `sj_upload_begin/rows/commit`, `sj_receiver_save`), `0043_sj_receiver_log_idx` (indeks FK, saran advisor),
  `0044_sj_upload_perf` (uji beban 25.513 baris di produksi: commit 4,3 → 2,4 dtk di bawah batas 8 dtk authenticated —
  hash/tanggal dihitung per potongan, `sj_date` SQL tanpa EXCEPTION, indeks tanggal tak terpakai dihapus, batas 60.000).
  Tidak menyentuh tabel faktur/worksheet Mitra10/RKM; satu-satunya tabel bersama yang ditulis: `import_log` (module `sj`).
  `pack_sj` 25.513 kejadian ≈ 0,5 dtk / 5,3 MB JSON.
- **Rollback**: `supabase/rollback/0044_sj_upload_perf_down.sql` (kembali ke definisi 0042; ditolak bila staging berisi —
  tunggu upload selesai/hapus batch staging), lalu `supabase/rollback/0042_monitor_sj_down.sql` (hapus seluruh objek modul
  termasuk data SJ & baris `import_log` module `sj`; indeks 0043 ikut terhapus). Kode: revert commit Fase 45.
- **Penerapan kode**: merge ke `main` → deploy Vercel. Setelah deploy, Super Admin mencentang menu Monitor Surat Jalan
  untuk akun yang perlu (Controller agar bisa upload), lalu upload file CSV pertama.

## Kotak Cari LocalTable responsif (Fase 45b, 2026-09-30)
- Keluhan: peringatan INP "Event handlers … blocked UI updates for 982.5ms" pada kotak **Cari…** LocalTable.
  Penyebab: tiap ketukan me-render ulang tabel secara sinkron (cari per kolom + `toLowerCase`, opsi filter dinamis,
  urut ulang semua baris dengan `localeCompare` yang membuat collator baru per perbandingan, render & ukur ulang baris).
- Perbaikan (`lib/local/table.tsx`, berlaku untuk semua tabel): `SearchBox` dengan state sendiri (huruf tampil seketika)
  + `startTransition` untuk penyaringan; indeks teks cari dibangun sekali per data (`buildSearchIndex`/`searchMatcher`);
  urut sekali per data/urutan lalu disaring; satu `Intl.Collator`; formatter angka bersama `fmtNum` (`lib/format.ts`,
  juga `rupiah`/`lamaTxt`); kata cari tetap diingat di sessionStorage tetapi dibaca sekali saat tabel dibuka
  (`useViewStateInitial`, simpan `writeViewState(…, { silent: true })`) — berlangganan store yang berubah di tengah render
  konkuren memaksa render sinkron. Hasil cari & urutan identik (tes kesetaraan).
- Ukur (build produksi, Event Timing, INP maks per ketukan): Monitor SJ 18.805 SJ sintetis 416 → 24 ms, History
  Pembayaran 160 → 16 ms, Mitra10 Receiving/Kertas Kerja ±30 → 16–32 ms. CPU diperlambat 4×: handler ≤ ±120 ms; puncak
  sesekali 200–450 ms di tabel 18 rb baris (render latar satu komponen belum bisa disela).


## Monitor Surat Jalan model baru: relasi Aging (Fase 46, 2026-10-01)
- Permintaan user: hanya SJ No. yang ada di No SJ **Aging** yang disimpan; yang disimpan per SJ hanya **Receive Date &
  Receiver**; setiap upload hanya mengisi SJ yang **belum punya Receive Date**; filter Receiver yang diakui tetap; struktur
  & data lama dihapus, diganti model baru yang kosong. Keputusan user: tanggal awal = **Invoice Date aging**; daftar =
  **semua No SJ di Aging terbaru**; SJ yang keluar dari aging → **penerimaannya ikut dihapus**.
- **Database** (`0045_monitor_sj_v2`, diterapkan ke produksi setelah PGlite 27/27, snapshot, dry-run ber-rollback dengan
  data upload user & salinan aging penuh): hapus `sj_events`, `sj_batches`, `private.sj_stage`, `sj_publish_seq`, RPC
  upload lama, baris `import_log` module `sj` (data lama: 25.513 baris + 1 upload staging yang tidak selesai). Tetap:
  `sj_receivers`, `sj_receiver_log`, `sj_receiver_save`, `sj_can_manage`. Baru:
  - `private.sj_aging_keys()` — kunci SJ dari snapshot aging terbaru (`order by month desc`), No SJ dipecah di setiap
    `SJ/` (sama dengan `splitSj`), per kunci Invoice Date terkecil, invoice pertama, BP, Area, jumlah invoice (24.618 kunci).
  - `sj_receipts(sj_key PK, sj_no, receive_date, receiver, file_name, recorded_at, recorded_by)` — RLS baca per menu,
    authenticated hanya SELECT, `bump_version('sj')`.
  - `sj_receipts_apply(p_file_name, p_rows)` — kelola saja, maks 60.000, atomik; server menyaring ulang (aging terbaru,
    Receiver aktif, tanggal valid), `on conflict do nothing` (Receive Date tidak ditimpa), `import_log('sj')`.
  - Trigger `sj_after_aging` AFTER INSERT (statement) pada `ar_aging_lines` → `sj_prune()` menghapus penerimaan SJ yang
    tidak ada di aging terbaru (hanya INSERT agar commit ulang aging bulan yang sama tidak menghapus keliru). Tambahan
    waktu commit aging ±0,1–0,25 dtk.
  - `pack_sj()` → aging, receipts, receivers, log, uploads, agingAt, canManage (kosong 2,8 MB / 0,4 dtk).
  - Rollback: `supabase/rollback/0045_monitor_sj_v2_down.sql` (data lama tidak bisa dikembalikan).
- **Klien**: `lib/modules/sj/compute.ts` ditulis ulang (`buildRows` per SJ aging, durasi = Receive Date − Invoice Date,
  umur = hari ini − Invoice Date, Receiver nonaktif → Belum diterima + penanda, nama Receiver baku dari daftar,
  `receiverImpact` atas data tersimpan); `parse.ts` `receiptCandidates` (per SJ baris pertama dengan Receiver diakui &
  Receive Date valid; kolom wajib kini SJ No., Receive Date, Receiver); dataset `sj` deps `["sj","aging"]`. UI: filter
  periode Invoice Date, banner "Belum ada data penerimaan", Kertas Kerja per SJ aging (Invoice No, ekspor bawaan; modal
  riwayat dihapus), Upload: pratinjau cocok aging / sudah ada / akan disimpan → satu RPC → hasil server.
- File contoh (pratinjau saja): 13.240 SJ dengan penerimaan diakui → 9.532 cocok aging terbaru (akan disimpan), 3.708 tidak
  ada di aging. Model di produksi dibiarkan **kosong**; data uji Playwright dihapus.


## Siklus data, impor Database Lama & Pembersihan (Fase 47, 2026-10-01)
- **Arsitektur relasi**: Aging terbaru (`ar_aging_snapshots` order by month desc) adalah acuan "data hidup". Tabel
  operasional diikat ke Aging lewat kunci alami (tanpa FK, karena aging diganti tiap upload):
  invoice (`upper(trim(invoice_no))`) → `invoice_exchanges`, `courier_updates`, `courier_schedules`, `notes`,
  `payment_promises`, `tax_invoice_holds`; ref keterangan (`remark_ref(no_sj, invoice_no)`) → `invoice_remarks`;
  No SJ (dipecah) → `sj_receipts` (Fase 46). Helper: `private.aging_latest_id()`, `aging_invoice_keys()`, `aging_remark_refs()`.
- **Tidak permanen** (keputusan user): Keterangan, Tukar Faktur & Ekspedisi, laporan harian kolektor dihapus otomatis
  oleh trigger `ephemeral_after_aging` (AFTER INSERT `ar_aging_lines`, seperti `sj_after_aging`) → `prune_ephemeral`.
  **Pengaman**: bila satu upload akan menghapus > 30% (dan > 20 baris) → ditahan di `private.cleanup_hold`, muncul sebagai
  banner di halaman Pembersihan; Super Admin menjalankan `cleanup_run_pending()`. Aging kosong → tidak menghapus apa pun.
- **Kontak**: `contacts` kini `id` PK + `kode_bp`, beberapa orang/nomor per BP (unik per BP + digit No WA), simpan lewat
  RPC `contacts_save` (ber-id = ubah, tanpa id = tambah/gabung). Collection: nomor otomatis = kontak pertama BP. Permanen.
- **Pembersihan manual** (Finance › Database, khusus Super Admin): `cleanup_overview(cutoff)`, `cleanup_preview`,
  `cleanup_delete(category, keys, cutoff)` (server hanya menghapus key yang MASIH memenuhi syarat), audit `cleanup_log`.
  Kategori (`lib/modules/cleanup.ts`, tes memastikan sama dengan SQL): keterangan / tukar & ekspedisi / laporan kolektor /
  jadwal kolektor / catatan / janji bayar / hold faktur (di luar aging); upload terbengkalai (> 1 hari), riwayat upload &
  log login (sebelum tanggal batas); pembayaran ERP, invoice ERP (di luar aging & tanpa pembayaran setelah batas), mutasi
  bank (sebelum tanggal batas). Ringkasan ±2,5 dtk.
- **Migrasi** `0046_data_lifecycle` (produksi, setelah PGlite 26/26; data eksisting 100% masih di aging → tidak ada yang
  terhapus saat penerapan). Rollback: `supabase/rollback/0046_data_lifecycle_down.sql`. Backup JSON tabel terdampak
  disimpan di luar repo sebelum migrasi.
- **Impor `Inject Database Lama.xlsx`** (fungsi sementara service-role, dihapus setelah dipakai; data tidak di-commit):
  hanya data yang invoice/SJ-nya ada di Aging terbaru, tanpa menimpa data yang ada, dedup per invoice:
  Keterangan 13 dari 51 (38 sudah lunas, tidak disimpan sesuai aturan), Tukar Faktur 1.782 invoice → `invoice_exchanges`
  Kolektor + `courier_updates` (Done, kode & kurir), Ekspedisi 403 invoice (resi 12 digit utuh), Kontak 85 dari 87
  (2 nomor ganda untuk BP yang sama), 82 BP, 15 Kode BP.
- Catatan: 2 upload ERP terbengkalai (28.060 baris, ±28 MB staging, 30/09/2026) tampil di kategori "Upload terbengkalai"
  untuk dihapus Super Admin bila sudah tidak diperlukan.

## Monitor Surat Jalan lepas dari Aging; laporan By Shipment Date (Fase 85, 2026-11-20)
- AR Bot `jasper.sj` memakai *Laporan Serah Terima Surat Jalan By Shipment Date (NEW)* (filter Tanggal SJ; input
  StartDate/EndDate & 18 kolom sama dengan laporan lama; berisi juga MR/… retur). Bawaan 60 hari, maks. 92 per run.
- Migrasi `20261120130000_sj_by_shipment.sql` (tanpa DROP/DELETE): tabel `sj_docs` (satu baris per SJ/… dari laporan:
  Tanggal SJ, Area, BP, Locator, Send Date paling awal), `private.sj_receipts_insert` (aturan penerimaan bersama, TANPA
  filter Aging), RPC `sj_report_apply(file, docs, receipts)` (atomik), `sj_receipts_apply` tanpa Aging (notInAging = 0,
  kompatibel bot lama), `pack_sj` → `docs` + `docsAt` (tanpa aging/agingAt). `sj_aging_keys/info` dibiarkan, tidak dipakai.
- Monitor: daftar = `sj_docs`; tanggal awal durasi = Tanggal SJ; filter periode Tanggal SJ + Area + **Locator** (laporan
  tidak punya kolom Branch); tabel Per Area & Per Locator; KPI "SJ dipantau". Dataset `sj` tidak lagi bergantung pada
  versi `aging`. Pembersihan Data: kategori `penerimaan_sj` (berbasis Aging) disembunyikan (`hidden`).
- Daftar Tagihan (Receive Date SJ, `pack_sj_receive`) tidak berubah.

## Monitor Surat Jalan: Dashboard per BP per bulan, centang BP/Area, filter BP (Fase 86, 2026-11-23)
- Dashboard ditulis ulang: `bpMonthSummary` (lib/modules/sj/compute.ts) — satu baris per Business Partner, kolom per bulan
  Tanggal SJ (SJ / Sudah / Belum) + Total & % Sudah (LocalTable: cari, urut, Excel, baris total). Klik BP → Kertas Kerja
  terfilter. Grafik/KPI lama, Per Area & Per Locator dihapus (`summarize`, `trendSeries`, `AGE_BUCKETS`, `fmtAvg`,
  `defaultPeriod` dihapus; periode bawaan = semua periode).
- Filter bersama: periode Tanggal SJ + Area + **Business Partner** (input + datalist, ±10 ribu BP); Locator tidak lagi
  jadi filter (kolom tetap ada).
- Migrasi `20261123100000_sj_hidden.sql`: tabel `sj_visibility (kind bp|area, value, hidden)` + RPC
  `sj_visibility_set(kind, values[], hidden)` (sj_can_manage; upsert, tanpa DELETE) + `pack_sj.hidden`. Setting
  (`sj-visibility.tsx`): centang Area & BP (A-Z, cari, centang/hapus centang massal, simpan sekaligus). Yang tidak
  dicentang disaring `applyVisibility` sebelum filter → hilang dari Dashboard & Kertas Kerja, untuk semua user.

## Surat Jalan: ganti total setiap update + Marketing Group (Fase 87, 2026-11-24)
- Migrasi `20261124100000_sj_replace.sql`: `sj_docs.marketing_group`; RPC `sj_report_replace(file, part, parts, docs,
  receipts)` — potongan 1 menghapus seluruh `sj_docs` & `sj_receipts`, potongan berikutnya menambah; Receiver aktif &
  tanggal disaring server (baris pertama yang diakui per SJ); `import_log` sekali per update. Data SJ lama DIHAPUS saat
  migrasi (permintaan user). Daftar Tagihan (Receive Date SJ) ikut data terbaru. `sj_report_apply`/`sj_receipts_apply`
  tidak dipakai lagi.
- AR Bot: job baru `jasper.sj-update` "Pengkinian Data Surat Jalan" = Serah Terima SJ + Invoice by Date (rentang sama,
  bawaan 60 hari; Status "---" = semua) → gabung lokal (`lib/modules/sj/marketing.ts`: BP Name → Marketing Group dari
  invoice terbaru) → `sj_report_replace` per 5.000. Bot tidak membaca data apa pun dari Workspace; data invoice tidak
  dikirim. `jasper.sj` jadi unduh saja; rangkaian tersimpan dipindah otomatis ke `jasper.sj-update`.
- Monitor: kolom Marketing Group (Kertas Kerja & Dashboard) + filter Marketing Group; upload manual = CSV Serah Terima +
  Excel Invoice by Date (opsional), ganti total. Uji coba 2026-11-24: 89,7% SJ ber-Marketing Group.

## Monitor Surat Jalan: header per bulan bertingkat + centang Marketing Group (Fase 88, 2026-11-25)
- `LocalTable` (lib/local/table.tsx): opsi kolom `group` (baris header atas, kolom berurutan ber-grup sama digabung
  dengan colSpan; awal grup diberi pembatas kiri di header/sel/total) & `tone` (warna lembut kolom). `fullLabel`
  ("Sep 2026 · Qty SJ") untuk aria-label, daftar kolom tersembunyi & header Excel; `headerGroups` diuji. Tabel lain
  tidak berubah (tanpa `group`).
- Dashboard SJ: grup per bulan (Qty SJ · Diterima · Belum Diterima), bulan berselang `bg-accent/[0.06]`, grup Total
  (`bg-fg/[0.05]`) + % Diterima.
- Migrasi `20261125100000_sj_visibility_mg.sql`: `sj_visibility.kind` + `'mg'`, `sj_visibility_set` menerima `mg`.
  Setting: daftar centang Marketing Group (A-Z) di antara Area & Business Partner; `applyVisibility` menyaring `mgOf`.

## Dashboard Collection: BP Outstanding menggantikan Alokasi Target & Rekonsiliasi (Fase 89, 2026-11-25)
- Kartu "Alokasi Target · per Tanggal" & "Rekonsiliasi Terkumpul vs Allocated in Target" dihapus dari Dashboard
  (perhitungannya tetap ada untuk workbook Excel closing).
- Kartu baru "Business Partner Outstanding" (LocalTable): invoice target bulan terpilih yang belum lunas per BP —
  Marketing, Collection, Jml Inv, Outstanding, Overdue (days > 0 per cut off), Not Overdue; mode All/Overdue/Not Overdue
  (saring + urut nilai mode), filter Marketing & Collection (tingkat invoice). Data: field TAMBAHAN `openInvoices` di
  evaluator closing-v1 (aritmetika lama tidak berubah) + fungsi murni `bpOutstanding` (spv-summary.ts).

## Mitra10: kolom Kuitansi No di Kertas Kerja (Fase 90, 2026-11-25)
- `WorksheetRow.kuitansi_no` = No Kuitansi kwitansi pertama invoice (sama dengan Kuitansi Date). Kolom Kertas Kerja
  "Kuitansi No" tersembunyi bawaan (`hideKey` m10-kk-v3, pengaturan sembunyi kolom kembali ke bawaan sekali), bisa dicari.

## Mitra10: header Receiving + filter Jadwal Bayar (Fase 91, 2026-11-26)
- Kertas Kerja: kolom/filter "GR" berganti label "Receiving" (data tetap kolom `gr`); filter rentang Jadwal Bayar
  (`useDateRange("kk-jb")`) di toolbar, berlaku walau kolom Jadwal Bayar tersembunyi.

## Mitra10: filter Jadwal Bayar multi-centang (Fase 92, 2026-11-26)
- Rentang Jadwal Bayar Fase 91 diganti `components/multi-select-filter.tsx` (generik, gaya AutoFilter Excel):
  daftar tanggal distinct + jumlah invoice, centang > 1, Pilih semua (indeterminate), cari, Reset; opsi "(Tanpa Jadwal)".
- State `useViewState("mitra10:kk:jb")`: `null` = semua, array = hanya nilai itu, `[]` = kosong; semua dicentang → `null`.
- Opsi dihitung dari `kkBase` (outstanding + Invoice Date + Username) sebelum filter Jadwal Bayar.

## Mitra10: tab BOT — bot cloud EDI dari AR Workspace (Fase 93, 2026-11-27)
- Repo privat `jbsfnc123/ARBOT` (GitHub Actions, gratis 2.000 mnt/bln): `arbot-run.yml` checkout `arfinance` (sparse
  `automation/ar-bot` + `lib`), `npm ci`, `node scripts/build-cloud.mjs`, `runner.mjs --cloud`. Secrets: `ARBOT_CONFIG`
  (akun EDI + koneksi AR Workspace) & `ARBOT_SECRETS` (botPassword, edi:<id>) — disalin dari AR Bot lokal (DPAPI → sealed box).
- AR Bot: inti run dipindah ke `src/runner/run.ts` (`executeRun`); `src/runner/cloud.ts` = mode cloud (rahasia dari env,
  Chrome Linux `--no-sandbox`, akun = username EDI, whitelist param, sheet kerja faktur dari params, log tiap 5–15 dtk,
  status cancelled → file .cancel, event `item` = status per invoice). Mode lokal tidak berubah.
- Supabase `20261127100000_bot_runs.sql`: `bot_runs` + RPC `bot_run_request` (menu rek.mitra10, satu run aktif, run basi
  ditandai gagal), `bot_run_dispatch_failed`, `bot_run_cancel`, `bot_runs_recent`; runner (akun sistem): `bot_run_start/log/finish`.
  Bucket privat `bot-transit` (PDF faktur transit; unggah peminta run queued, baca/hapus akun bot; runner menghapus setelah run).
- API `/api/bot/dispatch` & `/api/bot/cancel` (token `ARBOT_GH_TOKEN` di env Vercel; `ARBOT_CODE_REF` = branch kode bot).
- UI: tab BOT (`m10-bot.tsx`: 4 kartu job + Upload Faktur Pajak + Riwayat Run), tombol ringkas kanan atas Kertas Kerja
  (`bot-header.tsx`, popover `BotJobForm`), `LocalTable.exportExtra` → Import to BOT. Faktur: `lib/modules/m10/faktur.ts`
  (logika bersama AR Bot), pecah PDF di browser `faktur-browser.ts`, data kerja di IndexedDB `faktur-local.ts`.

## Mitra10: tab BOT ringkas + KPI progres bot (Fase 94, 2026-11-27)
- Tab BOT hanya Upload Faktur Pajak; Receiving/Kwitansi/Inbox/Outbox lewat tombol BOT kanan atas Kertas Kerja. Riwayat Run
  tersembunyi bawaan (tombol Tampilkan/Sembunyikan, localStorage `mitra10:bot:history-shown`).
- Runner: event `progress` ({steps, step, done/total, account/accounts, skipped}) lewat `ctx.progress` di gr/kwitansi
  (`perAccount`), inbox, outbox, faktur; mode cloud mengirim log + progres terakhir tiap 3 dtk via RPC baru `bot_run_progress`.
- Supabase `20261127130000_bot_progress.sql`: kolom `bot_runs.progress`; `bot_runs_recent` ikut progres; `bot_run_finish` mengosongkan.
- UI: `progressView` (lib/modules/m10/bot.ts) + `BotProgress` (chip KPI + Batalkan) di baris judul Kertas Kerja & kartu Upload Faktur.
  Perbaikan: interval polling `use-bot` hanya diganti saat ada/tidaknya run aktif berubah (sebelumnya tiap objek run baru).

## Mitra10: label "Tukar Faktur" → "Kwitansi" di Kertas Kerja (Fase 95, 2026-11-27)
- Kertas Kerja Mitra10: kolom & filter **Tukar Faktur** → **Kwitansi**; tombol **Siap Tukar Faktur** → **Siap Kwitansi** (prop `label` baru di `SiapTfButton`; RKM tetap "Siap Tukar Faktur"). Ekspor Excel ikut label kolom.
- Hanya label — kunci data `tukar_faktur`, filter tersimpan & tombol Siap tetap kompatibel. Dashboard, judul menu & RKM tidak diubah.

## Mitra10 › BOT: Upload Faktur — Excel, filter Status, Ready / Belum Ready (Fase 96, 2026-11-30)
- Tombol **Excel** di kartu Upload Faktur Pajak: baris yang tampil pada mode aktif (Invoice, Faktur, Hal, No PO, No SJ, Open Amt, Cocok PO, Status, Status Tersimpan, Uji Coba).
- **Filter Status** (`MultiSelectFilter`, per mode, `mitra10:bot:faktur-status:<mode>`); status dikelompokkan `statusGroup` ("Uploaded · …" → "Uploaded", "Failed: …" → "Failed"). Centang semua = baris tampil saja.
- Mode **Isi No Invoice+Upload FP**: `fakturComplete` = cocok Import to BOT (`in_po`) + No PO + No SJ. Tidak lengkap → status tampil **Belum Ready** (+ keterangan yang kurang) dan tidak masuk antrean (`fakturQueue`); lengkap → Ready (termasuk yang masih "Not Found in Draft" dari mode Upload FP). Status tersimpan tidak diubah. Mode Upload FP & Isi No Invoice tidak terpengaruh. Runner tidak berubah.

## Mitra10: Import to BOT juga ke AR Bot lokal (Fase 97, 2026-12-01)
- **Import to BOT** (Kertas Kerja) kini juga mengirim data PO (Invoice No, No PO, No SJ, Open Amt) **langsung dari browser ke AR Bot di PC yang sama** (`http://127.0.0.1:39271–39275`, `lib/bot/arbot-local.ts`), paralel dengan data BOT cloud. Hasil di toast: diterapkan / tidak terbuka / gagal; kegagalan lokal tidak menggagalkan import.
- **AR Bot lokal** (`automation/ar-bot`): jalur `/api/link/ping` & `/api/link/po` (`src/faktur/link.ts`) — pengecualian sempit dari token sesi: Origin wajib persis `https://arfinance-eight.vercel.app` / `http://localhost:3000|3100` (+ env `ARBOT_LINK_ORIGINS`), body JSON (preflight), CORS + `Access-Control-Allow-Private-Network`, maks 20.000 baris / 5 MB, ditolak 409 saat bot berjalan. Endpoint lain tetap wajib token.
- Diterapkan otomatis seperti Excel PO: daftar faktur (pilih cepat), sheet Invoice diganti, data PO terakhir disimpan (`data/work/faktur-po.json`) dan diterapkan ke PDF faktur baru. Excel PO / Tempel PO juga memperbarui data PO terakhir. Jendela AR Bot menerima event SSE `faktur-link` → muat ulang + toast; baris "Data PO: N invoice dari …".
- Port: 39271, bila terpakai 39272–39275, baru acak. Chrome/Edge bisa meminta izin "jaringan lokal" sekali di domain produksi.

## Mitra10: Import to BOT & Import to AR BOT dipisah (Fase 98, 2026-12-01)
- Kertas Kerja punya dua tombol terpisah sebelum Excel (baris tercentang, bila tidak ada → semua baris tampil):
  - **Import to BOT**: Kertas Kerja → tab BOT › Upload Faktur Pajak **hanya di browser ini** (IndexedDB, `importPo`) — diverifikasi tanpa satu pun permintaan jaringan.
  - **Import to AR BOT** (ikon `desktop_windows`): hanya ke aplikasi AR Bot yang sedang terbuka di PC yang sama (`sendToLocalArBot`, 127.0.0.1:39271–39275, jalur `/api/link` Fase 97); tab BOT tidak berubah. AR Bot tidak ditemukan → toast peringatan "buka aplikasi AR Bot lalu coba lagi".
- AR Bot lokal: label sumber data menjadi "AR Workspace (Import to AR BOT)".

## Mitra10: perbaikan koneksi Import to AR BOT di PWA/Chrome (Fase 99, 2026-12-01)
- Gejala: Import to AR BOT dari PWA AR Workspace (produksi) selalu "AR Bot tidak ditemukan" walau AR Bot terbuka & sehat (ping 200 dengan Origin produksi).
- Akar masalah (direproduksi dengan Chrome 158 terpasang): Local Network Access Chrome **menahan** permintaan situs publik ke 127.0.0.1 sampai user menjawab pertanyaan izin "akses aplikasi di perangkat ini" (izin `loopback-network`). Kode Fase 97 membatalkan ping setelah 1,5 dtk → pertanyaan izin hilang sebelum sempat diklik. Uji Fase 97/98 di localhost tidak memicu pertanyaan izin.
- Perbaikan (`lib/bot/arbot-local.ts`): `linkPermission()` (navigator.permissions `loopback-network` / `local-network-access`); ping port utama (terakhir / 39271) dengan batas 60 dtk, port lain paralel setelahnya; status `blocked` bila izin ditolak + langkah membuka izin (`UNBLOCK_HELP`); `onWaiting` → tombol "Menunggu izin…" & toast "pilih Izinkan".
- **Penyebab kedua (utama)**: produksi AR Workspace ada di **tangki.space** (ar. / ap. / portal), bukan arfinance-eight.vercel.app (alias itu kini 404 DEPLOYMENT_NOT_FOUND). Daftar Origin AR Bot hanya berisi arfinance-eight → semua panggilan dari PWA ditolak 403. `LINK_ORIGINS` kini `https://tangki.space`, `https://ar.tangki.space`, `https://ap.tangki.space` (+ localhost); arfinance-eight dikeluarkan (bukan milik proyek lagi). AR Bot lokal dipasang ulang.
- Status baru `unanswered`: izin ditanyakan tapi tidak dijawab → pesan "pilih Izinkan, lalu coba lagi" (bukan "AR Bot tidak ditemukan").
- Catatan pemasangan ulang AR Bot: deploy-local mematikan server tetapi jendela Edge AR Bot lama tetap terbuka dengan token lama; membuka AR Bot lagi memakai ulang jendela itu → server baru mati karena idle. Tutup jendela AR Bot lama sebelum membuka lagi.
- Uji produksi (Chrome 158 terpasang, ar.tangki.space): izin diberikan → "2 invoice dikirim ke AR Bot lokal" dan data masuk ke AR Bot user; izin belum diberikan → tombol "Menunggu izin…" + toast "pilih Izinkan", menunggu 60 dtk.

## AR Bot › Aging Detail mode "Akhir bulan" bisa dikirim ke AR Workspace (Fase 100, 2026-12-01)
- Switch **Kirim ke AR Workspace** kini aktif juga di mode Statement Date "Akhir bulan". Tiap file dikirim per **tanggal cut off-nya** (`pushAging(ctx, file, sheets, cutoff)` → reportDate = cut off, bulan Collection = bulan cut off; bulan berjalan = hari ini) dan mengganti snapshot bulan itu saja (`aging_commit`).
- Periode Collection **Closed** ditolak database (data lama aman) → bulan itu hanya diunduh, dicatat "Closed (hanya diunduh)". Bulan tanpa periode → dikirim & periode dibuat Open (sama dengan Pusat Upload). Galat kirim lain tidak menghentikan bulan berikutnya tetapi membuat job gagal. Helper murni `src/jobs/jasper/aging-push.ts` (+ tes).
- UI: kirim > 1 bulan meminta konfirmasi (snapshot beberapa bulan diganti). Mode "Hari ini" tidak berubah.
- Uji sungguhan (Jaspersoft + AR Workspace produksi, AR Bot uji): Uji Coba Nov + Des → 2 file, tidak dikirim; kirim Nov 2026 → snapshot 2026-11 = file per 30-11-2026 (22.665 baris, report_date 30-11, periode Nov Open tertaut, 120 invoice baru ke Kertas Kerja Mitra10).

## Tools Support › BOT: Rangkaian & Jadwal bot cloud (Fase 101, 2026-12-02)
- Submenu baru **Tools Support › BOT** (`tool.bot`, `/tools/bot`, `needs: "sa"` → khusus Super Admin; RLS `private.is_sa()`). Grup Tools Support kini BOT + PDF Editor.
- **Rangkaian** (`public.bot_chains`): nama, urutan job (tahap awal `edi.gr` / `edi.kwitansi` — tanpa aksi tulis di EDI; divalidasi `private.bot_chain_jobs_ok`), hari ISO + jam WIB, aktif, mode uji coba, `last_fired_on`.
- **Penjadwal**: pg_cron `bot-schedule-tick` tiap 5 menit → `private.bot_schedule_tick()` (satu rangkaian jatuh tempo per tick; antre bila ada run aktif) → baris `bot_runs` (`trigger='schedule'`, `chain_id`) → `net.http_post` ke `/api/bot/scheduled` dengan header rahasia dari **Vault** (`bot_cron_secret`, `bot_app_url` = https://ar.tangki.space). Route (path publik di proxy) memverifikasi rahasia lewat `bot_sched_claim` di database (rahasia tidak pernah keluar dari Vault) lalu `dispatchRun` seperti run manual; gagal → `bot_sched_fail`.
- **Jalankan sekarang**: `bot_chain_run_now` (SA) → `/api/bot/dispatch`. Antrean bersama `private.bot_run_enqueue` (kunci advisory, run basi, satu run aktif).
- UI `app/(shell)/tools/bot/bot-chains.tsx`: daftar rangkaian (jadwal, berikutnya, run terakhir), editor (urutan job, hari, jam, aktif, uji coba), Uji Coba / Jalankan / Ubah / Hapus, progres (`BotProgress`), Riwayat Run Rangkaian (`RunHistory` difilter). Logika murni `lib/modules/bot/chains.ts`.

## Rangkaian & Jadwal: Inbox/Outbox + Jaspersoft + opsi per job (Fase 102, 2026-12-03)
- Job rangkaian: `edi.gr`, `edi.kwitansi`, `edi.invoice-inbox`, `edi.outbox-invoice` (aksi tulis — badge & peringatan), `jasper.aging`, `jasper.send-invoice`, `jasper.sj-update` (migrasi `20261203100000_bot_chains_jobs.sql`; maks 8 job). RPC `bot_edi_usernames()` (SA) = pilihan akun.
- Opsi per job di `params` (`normalizeParams` di `lib/modules/bot/chains.ts`): akun EDI, push, Receiving `days`, Kwitansi `month`, Inbox `inboxMode`/`limit`, Aging `statement` (today / prev_month_end), Pengkinian SJ `days`. Periode relatif dihitung runner cloud saat run (`toSpecs`, WIB).
- Jaspersoft dari runner GitHub: `report.tangki.id` terjangkau (HTTP 200, workflow `jasper-probe.yml`); `ARBOT_CONFIG` + `ARBOT_SECRETS` kini berisi `jasper` & `jasperPassword` (disalin dari AR Bot lokal).
- Katalog `JASPER_CLOUD_JOBS` + `botJob()` gabungan (`lib/modules/m10/bot.ts`) untuk label riwayat/KPI.

## AR Bot lokal › Rangkaian & Jadwal: opsi per job seperti Tools Support › BOT (Fase 103, 2026-12-03)
- `automation/ar-bot/src/shared/chain-params.ts`: job rangkaian = semua kecuali Upload Faktur (Invoice Inbox / Outbox Invoice boleh — aksi tulis, diperingatkan & Jalankan minta konfirmasi); opsi per job di `JobSpec.params` (akun EDI berdasar id, push, GR `days`, Kwitansi/Invoice by Date `month`, Inbox `inboxMode`/`limit`, Aging `statement`, Serah Terima/Pengkinian SJ `days`); `normalizeChainParams`, `initialChainParams` (rangkaian lama tanpa params → pengaturan job tersimpan), `resolveRelative` (dipakai `runJob` → periode relatif dihitung saat jalan), `chainJobLabel`.
- Server `cleanConfig`: hanya Upload Faktur yang ditolak; params dinormalkan. UI `src/ui/pages/chains.tsx`: editor berurutan + Opsi per job (sama dengan AR Workspace).
- Uji instance uji: rangkaian Invoice Inbox (New, 1 akun, maks 1) → GR Report (7 hari) tersimpan & Uji Coba menerapkan opsi (mode New 1 akun maks 1; periode 26-11 s/d 03-12, 4 akun).

## Mitra10 Kertas Kerja: ✔ di No PO yang sudah ada di Receiving (Fase 104, 2026-12-04)
- Kolom No PO Kertas Kerja menampilkan `✔` (hijau, tooltip "PO ini sudah ada di tab Receiving") bila No PO ada di kolom PO No data Receiving (`receivingPoSet` / `poInReceiving` di `lib/modules/m10/compute.ts`; tanpa beda huruf besar/kecil & spasi tepi; seluruh data Receiving, bukan filter tampilan tab).
- Hanya tampilan (`LCol.render`): Excel & pencarian LocalTable memakai nilai mentah, Import to BOT / Import to AR BOT memakai `toPoRows` (nilai mentah) — tanda tidak ikut.

## LocalTable: centang sambil diseret (Fase 105, 2026-12-04)
- Seperti Collection › Daftar Tagihan: tekan di kolom centang lalu seret → baris yang dilewati ikut dicentang (atau dihapus centangnya bila baris awal sudah tercentang). Mulai hanya dari kolom centang agar salin teks sel & klik ganda edit tetap normal; keyboard: Tab + Spasi.
- Berlaku untuk semua `LocalTable selectable` (Mitra10 Kertas Kerja/Receiving/Kwitansi/Jadwal Bayar, RKM, Cek Harga, Ekspedisi).
- Bilah tindakan pilihan ditahan selama seret (`barFrozen`) — sebelumnya bilah muncul saat centang pertama dan menggeser tabel satu baris di bawah kursor.

## AR Bot › Upload Faktur Pajak: PDF faktur per akun EDI (Fase 106, 2026-12-04)
- Penyimpanan `data\work\faktur\akun-<id>\{manifest.json, split\}` (`src/faktur/store.ts`: semua fungsi menerima akun; `fakturAccount` = param / akun terpilih / akun aktif pertama — sama dengan UI & runner). Unggah PDF di satu akun mengganti data akun itu saja (`resetSplit`); Kosongkan hanya akun itu.
- Penanda PDF: manifest menyimpan `account` & `uploadedAt`; UI menampilkan kartu "Akun X · PDF · diunggah · N faktur · Uploaded/Belum/Lainnya" dan ringkasan per akun di pilihan akun (`GET /api/faktur/accounts`). Ganti akun → daftar & status akun itu dimuat.
- Runner `edi.upload-faktur` memakai & menyimpan status ke akun run; Import to AR BOT menerapkan data PO ke semua akun yang punya data; runner cloud menulis ke folder akun job.
- Migrasi sekali: data lama satu daftar dipindah ke akun yang sedang terpilih (`migrateLegacy`). Sheet Invoice (mode Isi No Invoice) tetap satu.

## Tools Support › BOT: Daftar Job — jalankan manual per job (Fase 107, 2026-12-07)
- Kartu **Daftar Job** di bawah Rangkaian & Jadwal (`app/(shell)/tools/bot/job-list.tsx`): 7 job bot cloud dalam grup EDI Mitra10 / Jaspersoft; per job: deskripsi, ringkasan opsi + Opsi (komponen bersama `job-options.tsx`), status run terakhir, Uji Coba (langsung) & Jalankan (konfirmasi; Inbox/Outbox = peringatan aksi tulis). Opsi diingat per tab (`tools:bot:job:<id>`).
- RPC `bot_job_run_now(p_jobs, p_dry_run)` (SA, validasi `bot_chain_jobs_ok`, antrean `bot_run_enqueue`) → `useBot.runJobs` → `/api/bot/dispatch`. Riwayat di halaman BOT kini "Riwayat Run BOT" (semua run).

## Dashboard Collection › Business Partner Outstanding: tab Summary & Detail (Fase 108, 2026-12-07)
- Kartu dipindah ke `app/(shell)/dashboard/collection/bp-outstanding-card.tsx`. Tab **Summary** = tabel lama (sel BP kini tautan → Detail tersaring BP itu, chip "BP: … ✕"). Tab **Detail** = satu baris per invoice target bulan terpilih (termasuk Lunas): Group, Business Partner, Collection, Invoice No, Amnt (sisa per cut off), Status (Overdue / Not Overdue / Lunas); kolom lain di Kolom tersembunyi (`hideKey dash-coll-bp-detail`). Filter mode/Marketing/Collection bersama; Excel per tab (kolom tampil).
- Data: field tambahan `targetInvoices` di `computeSpvSummary` (closing-v1; aritmetika lama tidak berubah) + fungsi murni `bpDetail` (spv-summary.ts). Status Lunas = sisa ≤ 1000 (aturan lama); Overdue = hari lewat jatuh tempo > 0 → total Detail Overdue/Not Overdue = total Summary.
- Group = kolom **Payment Group** file target (parser alias `paymentgroup`/`pg`, kolom baru `ar_targets.payment_group`, migrasi `20261208100000_target_payment_group.sql` mem-patch `ar_target_replace`, `collection_source(_v1)`, `pack_targets` dari definisi live). Target lama / snapshot Closed tanpa nilai → Payment Group baris Aging invoice itu.

## BP Outstanding: filter dinamis BP & Group · Daftar Tagihan: Rekap Jatuh Tempo per Payment Group (Fase 109, 2026-12-16)
- Dashboard Collection › Business Partner Outstanding: dropdown **Group** & **Business Partner** di toolbar bersama (kedua tab; state `dash-coll:bp-group` / `dash-coll:bp-bp`). Opsi dinamis dari `bpFilterOptions` (invoice yang lolos filter lain & field satunya; Summary tanpa Lunas). `OpenInvoice.group` (tambahan evaluator closing-v1) agar Summary bisa disaring per Group. Klik BP di Summary mengisi dropdown BP (chip BP dihapus).
- Collection › Daftar Tagihan › KPI Aging & Rekap: chart "Total Alokasi · per Hari" dihapus, diganti tabel **Rekap Jatuh Tempo · per Payment Group** (`overdueByPg`, view-model.ts: aging lewat jatuh tempo, urut nominal; total = kartu Total Sudah Jatuh Tempo; klik baris = toggle filter Payment Group). Wrapper `collectionAllocationOf` (derived.ts) dihapus; modul `collection/allocation.ts` tetap.

## Mitra10 Dashboard: kolom Siap TT di Detail harian (Fase 110, 2026-12-16)
- Tukar Faktur › Mitra10 › Dashboard › Detail harian: kolom **Siap TT** setelah Pending = invoice per Invoice Date dengan Receiving (`gr`) Done & Kwitansi (`tukar_faktur`) Pending (`m10Dashboard` → `daily[].siapTT`, memakai `count()` yang sama; total sebulan = definisi kartu Siap tukar faktur). Hanya Mitra10 (`StatTable siapTT`); Rekap bulanan & RKM tidak berubah. Tanpa migrasi.

## Relasi Target ↔ Aging: penanda Target di Daftar Tagihan & Mitra10 (Fase 111, 2026-12-16)
- Relasi lewat **Invoice No** (trim + huruf besar): `lib/modules/collection/target-link.ts` (`targetMonthFor` = bulan berjalan WIB, fallback bulan target terbaru ≤ bulan berjalan; `targetInvoiceSet`, `targetLabel`) + hook `useTargetLink()` (`lib/local/target-link.ts`, dataset `targets` / `pack_targets` — peran ctrl/sa/coll; gagal → penanda & filter disembunyikan).
- Daftar Tagihan: `CollectionRow.target`, `Filters.target` ("" | target | non; `passes()` → `filterRows`/`optionCounts`/KPI), `targetCounts`; dropdown **Target** + chip di FilterBar; ikon `TargetMark` (components/target-mark.tsx) di sel centang RowsTable.
- Mitra10 Kertas Kerja: kolom bantu `target` ("Target"/"Non Target") di baris, filter LocalTable **Target**, prop baru `LocalTable.selectMark` (penanda di sel centang). Excel/Import tidak berubah. Tanpa migrasi.

## Aging per Organization: AR Bot Aging Detail + Daftar Tagihan (Fase 112, 2026-12-18)
- Organization: PT. Penguin Trading (bawaan = tabel Aging lama, dipakai semua konsumen tanpa perubahan), PT. Penguin Trans Nusantara, PT. Penguin Yakin Terjamin. Konstanta & helper: `lib/modules/aging/org.ts` (`AGING_ORGS`, `normalizeOrgs`, `toggleOrg`, `orgSearchText`, `orgsLabel`).
- Migrasi `20261218100000_aging_org.sql` (+ rollback): tabel `ar_aging_org_snapshots` / `ar_aging_org_lines` (RLS tanpa policy, akses lewat RPC), `aging_org_commit(p_batch)` (take_batch `aging`, wajib `meta.organization` org lain, guard file Target, retensi 2 bulan per org, bump `data_versions('aging_org')`, tanpa efek samping Mitra10/RKM/periode Collection), `pack_aging_orgs()` (kolom sama dengan `pack_aging`).
- Upload: `commitRpc` (lib/uploads/commit.ts) memilih `aging_org_commit` bila `meta.organization` bukan PT. Penguin Trading; `runUpload({ organization })`; Pusat Upload punya dropdown Organization Aging (org lain: tanpa Bulan Collection tujuan).
- Daftar Tagihan: dropdown **Organization Aging** di kanan atas (`collection:org`), dataset `agingOrgs` (`useDataset(..., { enabled })` hanya saat org lain), state collection/filter/centang per org, aktivitas/remarks/Target/Riwayat Pembayaran dikosongkan untuk org lain, `ActionBar readOnly` (WA/Excel/Cetak tetap).
- AR Bot (lokal + cloud): param `orgs` untuk `jasper.aging` (JobParams, chain-params, cloud `toSpecs`, web `BotParams`/`lib/modules/bot/chains.ts`/job-options); `agingJob` berulang per org (gagal satu org → lanjut org berikutnya, job gagal di akhir), `pickOrganization(ids, org)` mengetik nama tanpa "PT. ", nama file berakhiran singkatan org, kunci dedupe `jasper.aging:<org>`. UI: centang Organization di halaman job & Opsi rangkaian (AR Bot lokal) dan Tools Support › BOT.
- Di luar cakupan: Hapus/Arsip Data, Mitra10, RKM, Dashboard, closing tetap PT. Penguin Trading. Filter setting Collection (whitelist Marketing) juga berlaku untuk org lain.
