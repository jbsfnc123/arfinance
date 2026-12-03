-- Rollback Fase 102: kembalikan private.bot_chain_jobs_ok ke versi Fase 101 (jalankan ulang bagian fungsinya dari
-- 20261202100000_bot_chains.sql) — rangkaian yang memuat job baru harus dihapus/diubah dulu. Hapus RPC akun:
drop function if exists public.bot_edi_usernames();
