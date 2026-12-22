// SPA arsip.tangki.space. Komponen & modul AR Workspace dipakai langsung lewat alias "@" ke akar repo
// (React diambil dari node_modules akar → satu instance). Hanya env publik NEXT_PUBLIC_* yang ditanam ke bundle.
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import { PREFS_SCRIPT } from "../lib/ui/prefs-script";

const here = fileURLToPath(new URL(".", import.meta.url));
const repo = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, repo, "NEXT_PUBLIC_"), ...pick(process.env) };
  for (const k of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]) {
    if (!env[k]) throw new Error(`${k} belum diisi (.env.local di akar repo atau variabel CI)`);
  }
  return {
    root: here,
    publicDir: fileURLToPath(new URL("../public", import.meta.url)),
    envDir: repo,
    resolve: {
      alias: [
        { find: /^@\//, replacement: repo },
        { find: /^next\/dynamic$/, replacement: `${here}src/shims/next-dynamic.tsx` },
      ],
      dedupe: ["react", "react-dom"],
    },
    define: {
      "process.env.NEXT_PUBLIC_SUPABASE_URL": JSON.stringify(env.NEXT_PUBLIC_SUPABASE_URL),
      "process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
    },
    plugins: [{ name: "tangki-prefs", transformIndexHtml: (html: string) => html.replace("<!--prefs-->", `<script>${PREFS_SCRIPT}</script>`) }],
    server: { port: 5174, strictPort: true, proxy: { "/api": "http://127.0.0.1:8788" } },
    build: {
      outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 3000, sourcemap: false,
      // "use client" milik Next tidak berarti apa-apa di SPA; laporan waktu plugin tidak perlu.
      rollupOptions: { onwarn(w, warn) { if (w.code === "MODULE_LEVEL_DIRECTIVE" || w.code === "PLUGIN_TIMINGS") return; warn(w); } },
    },
  };
});

function pick(e: NodeJS.ProcessEnv) {
  return Object.fromEntries(Object.entries(e).filter(([k, v]) => k.startsWith("NEXT_PUBLIC_") && v)) as Record<string, string>;
}
