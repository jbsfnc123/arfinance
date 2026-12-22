-- arsip.tangki.space — skema awal D1 (Fase 120).
-- Data salinan dari Supabase disimpan sebagai paket (format compressJson: gzip + base64 JSON) per dataset & bulan,
-- dipotong ≤1,5 MB per baris karena batas D1 2 MB per baris. Mutasi Bank & Presentasi AR pindah penuh ke sini.

CREATE TABLE packs (
  dataset   TEXT    NOT NULL,              -- erp_payments | erp_invoices | ar_targets | aging
  period    TEXT    NOT NULL,              -- YYYY-MM, atau '-' bila tanpa bulan
  chunk     INTEGER NOT NULL DEFAULT 0,    -- urutan potongan, 0..chunks-1
  chunks    INTEGER NOT NULL DEFAULT 1,
  data      TEXT    NOT NULL,
  version   TEXT,                          -- token versi data_versions Supabase saat disalin
  rows      INTEGER NOT NULL DEFAULT 0,    -- jumlah baris (untuk verifikasi sebelum hapus di Supabase)
  total     REAL    NOT NULL DEFAULT 0,    -- total nominal (idem)
  synced_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  synced_by TEXT,
  PRIMARY KEY (dataset, period, chunk)
);

CREATE TABLE sync_state (
  dataset    TEXT PRIMARY KEY,
  version    TEXT,
  checked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Mutasi Bank (sama dengan public.bank_accounts / bank_mutations / bank_mutation_exclusions di Supabase).
CREATE TABLE bank_accounts (
  code   TEXT    PRIMARY KEY,
  last4  TEXT    NOT NULL,
  sort   INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE bank_mutations (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  account    TEXT NOT NULL,
  tx_date    TEXT NOT NULL,                -- YYYY-MM-DD
  amount     REAL NOT NULL DEFAULT 0,
  keterangan TEXT,
  catatan    TEXT
);
CREATE INDEX bank_mutations_date ON bank_mutations (tx_date);

-- Tanda "dikecualikan" disimpan per isi baris (bukan id) agar tetap berlaku saat file yang sama di-upload ulang.
CREATE TABLE bank_mutation_exclusions (
  account    TEXT NOT NULL,
  tx_date    TEXT NOT NULL,
  amount     REAL NOT NULL,
  keterangan TEXT NOT NULL DEFAULT '',
  catatan    TEXT NOT NULL DEFAULT '',
  note       TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (account, tx_date, amount, keterangan, catatan)
);

-- Presentasi AR (sama dengan public.deck_months / deck_state).
CREATE TABLE deck_months (
  month         TEXT    PRIMARY KEY,       -- YYYY-MM
  data          TEXT    NOT NULL,
  sheets_filled INTEGER NOT NULL DEFAULT 0,
  sheets_total  INTEGER NOT NULL DEFAULT 0,
  complete      INTEGER NOT NULL DEFAULT 0,
  file_name     TEXT,
  uploaded_at   TEXT,
  uploaded_by   TEXT,
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by    TEXT
);

CREATE TABLE deck_state (
  id       INTEGER PRIMARY KEY CHECK (id = 1),
  state    TEXT NOT NULL,                  -- JSON
  saved_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  saved_by TEXT
);

CREATE TABLE audit_log (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  user_id TEXT,
  action  TEXT NOT NULL,
  detail  TEXT
);
CREATE INDEX audit_log_at ON audit_log (at);
