import type { Handler } from "../_lib/env";
import { json } from "../_lib/http";

// Siapa yang masuk + menu arsip yang boleh dibuka (dipakai SPA untuk menampilkan tab).
export const onRequestGet: Handler = async ({ data }) => {
  const v = data.viewer!;
  return json({ id: v.id, name: v.name, kind: v.kind, menus: v.menus });
};
