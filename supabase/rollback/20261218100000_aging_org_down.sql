-- Rollback Fase 112 (Aging per Organization). Menghapus Aging org lain (PT. Penguin Trans Nusantara /
-- PT. Penguin Yakin Terjamin); Aging PT. Penguin Trading tidak tersentuh.
drop function if exists public.pack_aging_orgs();
drop function if exists public.aging_org_commit(uuid);
drop table if exists public.ar_aging_org_lines;
drop table if exists public.ar_aging_org_snapshots;
delete from public.data_versions where key = 'aging_org';
