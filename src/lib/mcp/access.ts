// Shared checks for every assistant tool: the caller's own session, and the person's pause switch.
import { ToolError, type ToolContext } from "@lovable.dev/mcp-js";
import { supabaseForUser } from "./supabase";

export const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

const TZ = /^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+){0,2}$/;

/** The caller's database session and settings. Refuses when the person has paused assistant access. */
export async function caller(ctx: ToolContext, timeZone?: string) {
  const userId = ctx.getUserId();
  if (!userId) throw new ToolError("Sign in to Silicon AI through your assistant first.");
  const sb = supabaseForUser(ctx);
  const { data, error } = await sb.from("profiles").select("assistant_access_paused,timezone").eq("user_id", userId).maybeSingle();
  if (error) throw new ToolError("Silicon AI could not check your settings. Try again.");
  if (data?.assistant_access_paused) throw new ToolError("Assistant access is paused. The person can resume it in Silicon AI under Connections.");
  const { safeTz } = await import("@/lib/schedule");
  const asked = timeZone && TZ.test(timeZone) ? timeZone : null;
  return { sb, userId, tz: safeTz(asked ?? data?.timezone ?? "UTC") };
}

export function reply<T extends Record<string, unknown>>(value: T) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value) }], structuredContent: value };
}
