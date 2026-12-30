import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const InputSchema = z.object({ goal: z.string().min(3).max(2000) });

export type Breakdown = {
  first_step: string;
  focus_block: string;
  subtask: string;
  checkpoint: string;
  obstacle: string;
  backup: string;
  unfinished: string;
  offline?: boolean;
};

export const generateBreakdown = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => InputSchema.parse(input))
  .handler(async ({ data, context }): Promise<Breakdown> => {
    const system = `You are a productivity coach grounded in behavioral psychology (implementation intentions, tiny steps, if-then planning).
Break down the user's goal into a concrete, non-overwhelming plan.
Return STRICT JSON only with exactly these keys: first_step, focus_block, subtask, checkpoint, obstacle, backup, unfinished.
Each value is one short, specific sentence (max ~200 chars). No markdown, no preamble.`;

    const { aiAccess, aiJSON } = await import("@/lib/ai.server");
    const parsed = ((await aiJSON({ access: await aiAccess(context.supabase), system, user: `Goal: ${data.goal}`, temperature: 0.6 })) ?? null) as Partial<Breakdown> | null;
    if (!parsed) {
      // Offline template: a generic structure the user edits, not an AI answer.
      const g = data.goal.replace(/\s+/g, " ").trim().slice(0, 120);
      return {
        first_step: `Spend 10 minutes listing the first three visible actions for: ${g}.`,
        focus_block: "Book one 45-minute block today for the first action.",
        subtask: "Finish only the first action in that block.",
        checkpoint: "At the end of the block, write one line: what is done and what is next.",
        obstacle: "Name the most likely interruption before you start.",
        backup: "If the block gets taken, do a 10-minute version right after.",
        unfinished: "Anything left over gets a new time tomorrow, not tonight.",
        offline: true,
      };
    }
    const keys: Array<Exclude<keyof Breakdown, "offline">> = [
      "first_step", "focus_block", "subtask", "checkpoint", "obstacle", "backup", "unfinished",
    ];
    const out = {} as Breakdown;
    for (const k of keys) {
      out[k] = String(parsed[k] ?? "").trim() || "—";
    }
    return out;
  });
