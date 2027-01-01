import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function signInLive(): Promise<boolean> {
  const ref = import.meta.env["VITE_SUPABASE_PROJECT_ID"];
  if (!ref) return false;
  try {
    const res = await fetch(`https://${ref}.supabase.co/.well-known/oauth-authorization-server/auth/v1`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return false;
    const meta = (await res.json()) as { authorization_endpoint?: unknown; token_endpoint?: unknown; registration_endpoint?: unknown };
    return typeof meta.authorization_endpoint === "string" && typeof meta.token_endpoint === "string" && typeof meta.registration_endpoint === "string";
  } catch {
    return false;
  }
}

/** Checks live whether assistants can actually sign in, and whether this person has paused them. */
export const getBridgeStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ active: boolean; paused: boolean }> => {
    const [active, profile] = await Promise.all([signInLive(), context.supabase.from("profiles").select("assistant_access_paused").eq("user_id", context.userId).maybeSingle()]);
    return { active, paused: profile.data?.assistant_access_paused === true };
  });

export const setBridgePaused = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ paused: z.boolean() }).parse(d))
  .handler(async ({ data, context }): Promise<{ paused: boolean }> => {
    const { data: row, error } = await context.supabase.from("profiles").update({ assistant_access_paused: data.paused }).eq("user_id", context.userId).select("assistant_access_paused").maybeSingle();
    if (error || !row) throw new Error("That change wasn't saved.");
    return { paused: row.assistant_access_paused };
  });

/** Runs the same read-only lookups an assistant would, as the signed-in person, and returns counts only. Changes nothing. */
export const runBridgeSmokeTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ tz: z.string().min(1).max(80) }).parse(d))
  .handler(async ({ data, context }) => {
    const { safeTz, focusSlots } = await import("@/lib/schedule");
    const { loadCoachContext } = await import("@/lib/coachContext.server");
    const { parseMethods } = await import("@/lib/bridge");
    const { currentEnvironment } = await import("@/lib/environment.server");
    const tz = safeTz(data.tz);
    const sb = context.supabase;
    const step = async (label: string, run: () => Promise<string>) => {
      try {
        return { label, ok: true, detail: await run() };
      } catch {
        return { label, ok: false, detail: "Couldn't be read" };
      }
    };
    const steps = await Promise.all([
      step("Assistant sign-in", async () => {
        if (!(await signInLive())) throw new Error("off");
        return "Switched on";
      }),
      step("Goals", async () => {
        const r = await sb.from("outcomes").select("id", { count: "exact", head: true }).eq("user_id", context.userId).is("deleted_at", null);
        if (r.error) throw new Error("goals");
        return `${r.count ?? 0} readable`;
      }),
      step("Scheduled work and focus slots", async () => {
        const c = await loadCoachContext(sb, context.userId, tz, { calendar: false });
        return `${c.busy.length} upcoming blocks, ${focusSlots({ now: c.now, tz, work: c.work, busy: c.busy, days: 2, minMinutes: 60 }).length} free slots in the next 2 days`;
      }),
      step("Approved founder methods", async () => {
        const r = await sb.rpc("approved_methods", { env: currentEnvironment() });
        if (r.error) throw new Error("methods");
        const m = parseMethods(r.data);
        return m.methods.length ? `${m.methods.length} in the live release` : "No founder release is live here yet";
      }),
    ]);
    return { steps };
  });
