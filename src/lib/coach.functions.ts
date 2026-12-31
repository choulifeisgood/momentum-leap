import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { AiStatus } from "@/lib/coachTypes";
import { EditInput, Tz, Uuid } from "@/lib/coachSchemas";
import { aiAccess, aiStatus, aiTranscribe } from "@/lib/ai.server";
import {
  applyRescheduleImpl,
  confirmProposalImpl,
  dismissProposalImpl,
  getCoachHomeImpl,
  previewRescheduleImpl,
  pushTaskToGoogleImpl,
  sendCoachMessageImpl,
} from "@/lib/coach.server";

// The logic lives in coach.server.ts so the phone API runs exactly the same code.
export type { CoachHome, SendResult, ConfirmResult, RescheduleItem, ReschedulePreview } from "@/lib/coach.server";

export const getAiStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AiStatus> => aiStatus(await aiAccess(context.supabase)));

export const getCoachHome = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ tz: Tz }).parse(i))
  .handler(async ({ data, context }) => getCoachHomeImpl(context, data));

export const sendCoachMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        conversationId: Uuid,
        clientMessageId: Uuid,
        // Stored exactly as written: no trimming or normalising.
        message: z.string().min(1).max(8000).refine((v) => v.trim().length > 0),
        tz: Tz,
        replaceMessageId: Uuid.optional(),
      })
      .parse(i),
  )
  // If the person presses Stop, the browser drops the request and the wait for the model ends with it.
  .handler(async ({ data, context }) => sendCoachMessageImpl(context, data, getRequest()?.signal));

export const confirmProposal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ messageId: Uuid, proposalId: Uuid, tz: Tz, edit: EditInput }).parse(i))
  .handler(async ({ data, context }) => confirmProposalImpl(context, data));

export const dismissProposal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ messageId: Uuid, proposalId: Uuid }).parse(i))
  .handler(async ({ data, context }) => dismissProposalImpl(context, data));

export const pushTaskToGoogle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ taskId: Uuid }).parse(i))
  .handler(async ({ data, context }) => pushTaskToGoogleImpl(context, data));

export const previewReschedule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ tz: Tz }).parse(i))
  .handler(async ({ data, context }) => previewRescheduleImpl(context, data));

export const applyReschedule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ tz: Tz, items: z.array(z.object({ taskId: Uuid, startIso: z.string().max(40) })).min(1).max(20) }).parse(i),
  )
  .handler(async ({ data, context }) => applyRescheduleImpl(context, data));

// ---------------------------------------------------------------------------
// Dictation — audio is held in memory for this request only and never stored
// ---------------------------------------------------------------------------

export const transcribeDictation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ audioBase64: z.string().min(100).max(12_000_000), mime: z.string().max(60) }).parse(i))
  .handler(async ({ data, context }): Promise<{ ok: true; text: string } | { ok: false }> => {
    const b64 = data.audioBase64.includes(",") ? (data.audioBase64.split(",")[1] ?? "") : data.audioBase64;
    const mime = (data.mime.split(";")[0] ?? "audio/webm").trim() || "audio/webm";
    const text = await aiTranscribe(b64, mime, { access: await aiAccess(context.supabase) });
    if (text == null) return { ok: false };
    return { ok: true, text: text.trim() };
  });
