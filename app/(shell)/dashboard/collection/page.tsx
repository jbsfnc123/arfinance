import { menuGuard } from "@/lib/guard";
import { NoAccess } from "@/components/no-access";
import { DashboardView } from "./dashboard-view";
import { dashScope } from "@/lib/modules/collection/dash-scope";

export default async function DashboardCollectionPage() {
  const { session, allowed, label } = await menuGuard("dash.coll");
  if (!allowed) return <NoAccess label={label} />;

  // Fase 126: Super Admin semua; akun lain hanya collection yang dicentang di Akun & PIN (kosong = tidak tampil data).
  return <DashboardView scope={dashScope(session.access.kind, session.profile.dash_collections)} />;
}
