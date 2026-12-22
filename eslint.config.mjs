import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Aplikasi Presentasi lama (JS klasik) disalin apa adanya.
    "public/presentasi-app/**",
    // Bot ERP lokal: paket npm terpisah (automation/erp-bot).
    "automation/**",
    // arsip.tangki.space (Cloudflare Pages): hasil build & state lokal wrangler.
    "arsip/dist/**",
    "arsip/.wrangler/**",
    "arsip/node_modules/**",
  ]),
]);

export default eslintConfig;
