import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Checks live whether assistants can actually sign in. Without it the bridge answers nobody. */
export const getBridgeStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async (): Promise<{ active: boolean }> => {
    const ref = import.meta.env["VITE_SUPABASE_PROJECT_ID"];
    if (!ref) return { active: false };
    try {
      const res = await fetch(`https://${ref}.supabase.co/.well-known/oauth-authorization-server/auth/v1`, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) return { active: false };
      const meta = (await res.json()) as { authorization_endpoint?: unknown; token_endpoint?: unknown };
      return { active: typeof meta.authorization_endpoint === "string" && typeof meta.token_endpoint === "string" };
    } catch {
      return { active: false };
    }
  });
