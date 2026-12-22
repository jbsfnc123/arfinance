import type { Viewer } from "./auth";

export type Env = {
  DB: D1Database;
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY: string;
  /** Daftar origin (dipisah koma) yang boleh memanggil API lintas subdomain, mis. modal History di AR Workspace. */
  ALLOWED_ORIGINS: string;
};

export type Data = { viewer?: Viewer; token?: string };
export type Handler = PagesFunction<Env, string, Data>;
