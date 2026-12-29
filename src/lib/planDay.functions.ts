import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { confirmDayPlanImpl, previewDayPlanImpl } from "@/lib/planDay.server";

// The logic lives in planDay.server.ts so the phone API runs exactly the same code.
export type { PlanPreviewItem, PlanPreview, PlanConfirm } from "@/lib/planDay.server";

const Tz = z.string().min(1).max(64);

export const previewDayPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ text: z.string().min(1).max(6000), date: z.string().max(10), tz: Tz }).parse(i))
  .handler(async ({ data, context }) => previewDayPlanImpl(context, data));

export const confirmDayPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        batchId: z.string().uuid(),
        tz: Tz,
        goalId: z.string().uuid().nullable(),
        items: z
          .array(
            z.object({
              key: z.string().regex(/^\d{1,3}$/),
              title: z.string().trim().min(1).max(200),
              minutes: z.number().int().min(5).max(480),
              startIso: z.string().max(40),
              kind: z.enum(["task", "meeting", "break"]),
            }),
          )
          .min(1)
          .max(30),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => confirmDayPlanImpl(context, data));

