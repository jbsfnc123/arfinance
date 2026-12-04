// Penyimpanan kerja Upload Faktur — Fase 106: PER AKUN EDI.
//   data\work\faktur\akun-<id>\{manifest.json, split\*.pdf}
// Unggah PDF di satu akun hanya mengganti data akun itu; status hasil run tersimpan di akun yang dipakai run, sehingga tampil
// lagi saat akun itu dipilih. Data lama (sebelum Fase 106: data\work\faktur\{manifest.json, split\}) dipindah sekali ke akun
// yang sedang terpilih.
import fs from "node:fs";
import path from "node:path";
import { P, readJson, writeAtomic } from "~/core/paths";
import type { Config, JobParams } from "~/shared/types";
import type { FakturItem } from "./split";

export const FAKTUR_DIR = path.join(P.work, "faktur");
const LEGACY_MANIFEST = path.join(FAKTUR_DIR, "manifest.json");
const LEGACY_SPLIT = path.join(FAKTUR_DIR, "split");

export type FakturManifest = {
  source: string | null; createdAt: string | null; totalPages: number; items: FakturItem[];
  /** Fase 106: penanda PDF — akun pemilik & waktu unggah. */
  account?: string; uploadedAt?: string | null;
};
export const EMPTY_MANIFEST: FakturManifest = { source: null, createdAt: null, totalPages: 0, items: [] };

const safeId = (acc: string) => {
  if (!/^[\w-]{1,40}$/.test(acc)) throw new Error(`Akun EDI tidak valid: ${acc}`);
  return acc;
};
export const accountDir = (acc: string) => path.join(FAKTUR_DIR, `akun-${safeId(acc)}`);
export const splitDir = (acc: string) => path.join(accountDir(acc), "split");
const manifestFile = (acc: string) => path.join(accountDir(acc), "manifest.json");

/**
 * Akun Upload Faktur yang aktif — sama dengan UI & runner: param/akun terpilih di pengaturan job, lalu akun aktif pertama.
 * `null` bila belum ada akun EDI.
 */
export function fakturAccount(config: Config, params?: JobParams): string | null {
  const ids = config.edi.accounts.map((a) => a.id);
  const pick = params?.accounts?.[0] ?? config.jobs["edi.upload-faktur"]?.accounts?.[0];
  if (pick && ids.includes(pick)) return pick;
  return config.edi.accounts.find((a) => a.active)?.id ?? config.edi.accounts[0]?.id ?? null;
}

/** Pindahkan data lama (satu daftar untuk semua akun) ke `acc` — sekali, bila akun itu belum punya data. */
export function migrateLegacy(acc: string) {
  if (!fs.existsSync(LEGACY_MANIFEST) || fs.existsSync(accountDir(acc))) return false;
  fs.mkdirSync(accountDir(acc), { recursive: true });
  const m = readJson<FakturManifest>(LEGACY_MANIFEST) ?? EMPTY_MANIFEST;
  if (fs.existsSync(LEGACY_SPLIT)) fs.renameSync(LEGACY_SPLIT, splitDir(acc));
  writeAtomic(manifestFile(acc), JSON.stringify({ ...m, account: acc, uploadedAt: m.uploadedAt ?? m.createdAt }, null, 2));
  fs.rmSync(LEGACY_MANIFEST, { force: true });
  return true;
}

export const loadManifest = (acc: string): FakturManifest => readJson<FakturManifest>(manifestFile(acc)) ?? { ...EMPTY_MANIFEST, account: acc };
export const saveManifest = (acc: string, m: FakturManifest) => writeAtomic(manifestFile(acc), JSON.stringify({ ...m, account: acc }, null, 2));

/** PDF baru di `acc`: PDF lama akun itu dihapus; folder split akun disiapkan kosong untuk hasil pecah. */
export function resetSplit(acc: string) {
  fs.rmSync(splitDir(acc), { recursive: true, force: true });
  fs.mkdirSync(splitDir(acc), { recursive: true });
  return splitDir(acc);
}

/** Ubah satu item (dipakai UI & runner; tulis langsung agar status tersimpan bertahap). */
export function patchItem(acc: string, invoice: string, patch: Partial<FakturItem>) {
  const m = loadManifest(acc);
  const it = m.items.find((i) => i.invoice === invoice);
  if (!it) throw new Error(`Invoice ${invoice} tidak ada di daftar.`);
  Object.assign(it, patch);
  saveManifest(acc, m);
  return it;
}

/** Path PDF hasil pecah — hanya nama file di dalam folder split akun (cegah path traversal). */
export function splitFile(acc: string, name: string) {
  const f = path.join(splitDir(acc), path.basename(name));
  if (!fs.existsSync(f)) throw new Error(`File ${path.basename(name)} tidak ditemukan.`);
  return f;
}

export function clearFaktur(acc: string) {
  fs.rmSync(accountDir(acc), { recursive: true, force: true });
}

/** Akun yang punya data faktur (folder akun-<id> berisi manifest). */
export function listFakturAccounts(): string[] {
  try {
    return fs.readdirSync(FAKTUR_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory() && d.name.startsWith("akun-") && fs.existsSync(path.join(FAKTUR_DIR, d.name, "manifest.json")))
      .map((d) => d.name.slice(5));
  } catch { return []; }
}

/** Ringkasan per akun untuk pilihan akun & penanda: PDF, waktu unggah, jumlah & status. */
export type FakturSummary = { account: string; source: string | null; uploadedAt: string | null; total: number; uploaded: number; pending: number; failed: number };
export function summarize(acc: string, m: FakturManifest = loadManifest(acc)): FakturSummary {
  const uploaded = m.items.filter((i) => i.status.startsWith("Uploaded")).length;
  const pending = m.items.filter((i) => i.status === "Ready").length;
  return { account: acc, source: m.source, uploadedAt: m.uploadedAt ?? m.createdAt ?? null, total: m.items.length, uploaded, pending, failed: m.items.length - uploaded - pending };
}
