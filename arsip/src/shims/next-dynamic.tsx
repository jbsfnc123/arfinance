// Pengganti next/dynamic untuk Vite: React.lazy + Suspense dengan komponen loading yang sama.
import { lazy, Suspense, type ComponentType, type ReactNode } from "react";

type Loader<P> = () => Promise<{ default: ComponentType<P> } | ComponentType<P>>;
type Opts = { ssr?: boolean; loading?: () => ReactNode };

export default function dynamic<P extends object>(load: Loader<P>, opts: Opts = {}) {
  const Lazy = lazy(async () => {
    const m = await load();
    return "default" in (m as object) ? (m as { default: ComponentType<P> }) : { default: m as ComponentType<P> };
  });
  return function Dynamic(props: P) {
    return <Suspense fallback={opts.loading?.() ?? null}><Lazy {...props} /></Suspense>;
  };
}
