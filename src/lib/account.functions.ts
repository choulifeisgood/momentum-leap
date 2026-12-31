import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { exportAccount, runAccountDeletion, type ExportClient } from "@/lib/account.server";

const GATEWAY = "https://connector-gateway.lovable.dev";

export const exportUserData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Only which accounts are linked and since when. The stored access key never leaves the server.
    const linked = await (supabaseAdmin as any).from("app_user_connections").select("connector_id,created_at").eq("user_id", userId).order("connector_id");
    if (linked.error) throw new Error("Could not read your linked accounts. Nothing was exported; try again.");
    const connections = ((linked.data ?? []) as Array<{ connector_id: string; created_at: string | null }>).map((r) => ({ connector_id: r.connector_id, connected_at: r.created_at }));
    const out = await exportAccount(supabase as unknown as ExportClient, userId, connections);
    // Rows are plain JSON from the database.
    return JSON.parse(JSON.stringify(out)) as { format_version: number; exported_at: string; user_id: string; notes: string[]; connections: typeof connections; data: Record<string, Array<Record<string, {}>>> };
  });

export const deleteAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    return runAccountDeletion({
      listConnections: async () => {
        const { data, error } = await admin.from("app_user_connections").select("connector_id").eq("user_id", userId);
        if (error) throw new Error("list failed");
        return ((data ?? []) as Array<{ connector_id: string }>).map((r) => r.connector_id);
      },
      revoke: async (connectorId) => {
        const { getConnectionKeyForUser } = await import("@/lib/appUserConnections.server");
        const key = await getConnectionKeyForUser(userId, connectorId);
        if (!key) return;
        const { disconnectAppUser } = await import("@/integrations/lovable/appUserConnector");
        try {
          await disconnectAppUser({ gatewayBaseUrl: GATEWAY, connectionAPIKey: key, connectorId });
        } catch (e) {
          // A key the provider no longer knows is already ended.
          if (e instanceof Error && /\((401|404)\)/.test(e.message)) return;
          console.error(`[account] could not end ${connectorId} access`);
          throw e;
        }
      },
      deleteRows: async (table) => {
        const { error } = await admin.from(table).delete().eq("user_id", userId);
        if (error) {
          console.error(`[account] delete failed for ${table}: ${String(error.code ?? "")}`);
          throw new Error("delete failed");
        }
      },
      deleteUser: async () => {
        const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
        if (error && error.status !== 404) {
          console.error(`[account] sign-in delete failed: ${String(error.status ?? "")}`);
          throw new Error("user delete failed");
        }
      },
    });
  });
