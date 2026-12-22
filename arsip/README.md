# arsip.tangki.space

Menu arsip AR Workspace yang berjalan di **Cloudflare Pages + D1**, terpisah dari Vercel + Supabase:

| Menu | Path |
|---|---|
| Mutasi Bank vs Realisasi | `/mutasi-bank` |
| Presentasi AR | `/presentasi` |
| History Pembayaran BP | `/collection/history-pembayaran` |

## Cara kerja

- **Tampilan:** SPA Vite. Komponen dan modul AR Workspace dipakai langsung lewat alias `@` ke akar repo, dan React diambil dari `node_modules` akar.
- **Login:** tidak ada login sendiri. Cookie sesi `sb-tangki-auth` (domain `.tangki.space`) dipakai bersama. Kalau belum masuk, pengguna diarahkan ke `tangki.space/login?next=…`.
- **API** (`functions/api/*`): setiap permintaan membawa access token Supabase. Token diverifikasi dengan JWKS ES256, lalu hak menu dicek dengan `canAccess` di `lib/menu.ts` (aturannya sama dengan AR Workspace).
- **Database:** D1 `arsip-production` untuk produksi dan `arsip-preview` untuk uji. Skemanya ada di `migrations/`.

## Jalan lokal

```bash
npm ci                      # di akar repo
npm ci --prefix arsip
cd arsip
npm run db:local            # skema D1 lokal (.wrangler/)
npm run build && npm run pages:dev   # http://localhost:8788 (SPA + Functions + D1 lokal)
npm run dev                 # Vite di :5174, /api diteruskan ke :8788
```

`arsip/.dev.vars` (tidak di-commit) berisi `SUPABASE_PUBLISHABLE_KEY=…`, sama dengan `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` di `.env.local` akar.

Di mode lokal, SPA tidak punya halaman login. Masuk dulu di AR Workspace lokal (`http://localhost:3000`), lalu buka arsip lewat `http://localhost:8788`. Cookie localhost dipakai bersama antar port.

## Deploy

GitHub Action `.github/workflows/arsip.yml` berjalan setiap ada push ke `main` yang menyentuh arsip atau kode yang dipakai bersama. Urutannya: tes, build, migrasi D1, deploy Pages.

Secret repo yang dibutuhkan:

- `CLOUDFLARE_API_TOKEN`: hak Cloudflare Pages Edit + D1 Edit.
- `SUPABASE_PUBLISHABLE_KEY`: kunci publik Supabase.

Domain `arsip.tangki.space` adalah CNAME di DNS Hostinger yang mengarah ke `tangki-arsip.pages.dev`.
