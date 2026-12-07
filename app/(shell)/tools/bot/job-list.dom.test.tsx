// @vitest-environment happy-dom
// Fase 107: Tools Support › BOT › Daftar Job — opsi per job, Uji Coba langsung, Jalankan dengan konfirmasi (aksi tulis).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { JobList } from "./job-list";
import type { Bot } from "../../mitra10/use-bot";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;
beforeEach(() => { sessionStorage.clear(); host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const mkBot = (o: Partial<Bot> = {}) => ({
  runs: [], active: null, loaded: true, error: null, busy: false, request: vi.fn(), runChain: vi.fn(),
  runJobs: vi.fn(async () => 42), cancel: vi.fn(), reload: vi.fn(), ...o,
}) as unknown as Bot & { runJobs: ReturnType<typeof vi.fn> };
const row = (label: string) => host.querySelector<HTMLLIElement>(`li[aria-label="Job ${label}"]`)!;
const btnIn = (el: Element, label: string) => [...el.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label))!;
const click = async (el: HTMLElement) => { await act(async () => { el.click(); }); };
const setValue = async (el: HTMLInputElement, v: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

describe("Daftar Job", () => {
  it("7 job dalam dua grup; opsi per job dipakai saat Uji Coba", async () => {
    const bot = mkBot();
    act(() => root.render(<JobList bot={bot} accounts={["PENGU338", "PENGU614"]} />));
    expect(host.querySelectorAll("li[aria-label^='Job ']")).toHaveLength(7);
    const gr = row("Update Receiving");
    await click(btnIn(gr, "Opsi"));
    await setValue(gr.querySelector<HTMLInputElement>('input[aria-label="Periode hari Receiving"]')!, "7");
    await click(btnIn(gr, "PENGU614"));
    expect(gr.textContent).toContain("Receiving (7 hari, 1 akun)");
    await click(btnIn(gr, "Uji Coba"));
    expect(bot.runJobs).toHaveBeenCalledWith([{ id: "edi.gr", params: { push: true, accounts: ["PENGU614"], days: 7 } }], true);
  });
  it("Jalankan minta konfirmasi; Inbox/Outbox memperingatkan aksi tulis", async () => {
    const bot = mkBot();
    act(() => root.render(<JobList bot={bot} accounts={[]} />));
    await click(btnIn(row("Inbox New/Completed"), "Jalankan"));
    expect(bot.runJobs).not.toHaveBeenCalled();
    expect(document.body.textContent).toMatch(/aksi tulis di EDI/);
    await click([...document.querySelectorAll<HTMLButtonElement>("button")].filter((b) => b.textContent?.trim() === "Jalankan").at(-1)!);
    expect(bot.runJobs).toHaveBeenCalledWith([{ id: "edi.invoice-inbox", params: { inboxMode: "completed", limit: 0 } }], false);
  });
  it("tombol nonaktif saat ada run aktif", () => {
    const bot = mkBot({ active: { id: 9, status: "running" } as never });
    act(() => root.render(<JobList bot={bot} accounts={[]} />));
    expect(btnIn(row("Aging Detail"), "Uji Coba").disabled).toBe(true);
    expect(host.textContent).toContain("Run #9 sedang berjalan");
  });
});
