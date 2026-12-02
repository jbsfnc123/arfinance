import { menuGuard } from "@/lib/guard";
import { NoAccess } from "@/components/no-access";
import { BotChains } from "./bot-chains";

// Tools Support › BOT (Fase 101): Rangkaian & Jadwal bot cloud — sementara khusus Super Admin (menu needs "sa" + RLS is_sa).
export default async function ToolsBotPage() {
  const { allowed, label } = await menuGuard("tool.bot");
  if (!allowed) return <NoAccess label={label} />;
  return <BotChains />;
}
