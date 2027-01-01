import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiHandlers, apiPost, apiPut } from "@/lib/api-route";
import { saveMailDraft, sendMailDraft } from "@/lib/gmail.server";

const Draft = z.object({
  to: z.string().max(4000),
  cc: z.string().max(4000),
  bcc: z.string().max(4000),
  subject: z.string().max(1000),
  body: z.string().max(40000),
  reply: z.object({ threadId: z.string().max(80), messageId: z.string().max(320), references: z.string().max(8000) }).nullable().optional(),
});
const Out = z.object({
  state: z.enum(["ok", "setup", "none", "permission", "denied", "gone", "invalid", "error"]),
  draftId: z.string().nullable(),
  problems: z.array(z.string()),
  sent: z.array(z.object({ label: z.string(), value: z.string() })),
});

export const Route = createFileRoute("/api/public/mail/draft")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "saveMailDraft",
        summary: "Writes an email the caller typed to their own Gmail Drafts, or updates that draft. Sends nothing. Needs the separate drafts-and-sending permission.",
        input: z.object({ draft: Draft, draftId: z.string().max(120).nullable() }),
        output: Out,
        handler: async ({ userId, input }) => saveMailDraft(userId, input.draft, input.draftId, `silicon_${crypto.randomUUID()}`),
      }),
      apiPut({
        name: "sendMailDraft",
        summary: "Sends one saved draft from the caller's own Gmail, rewritten first with exactly the recipients and text they confirmed. Refused without confirmed: true.",
        input: z.object({ draft: Draft, draftId: z.string().min(1).max(120), confirmed: z.literal(true) }),
        output: Out,
        handler: async ({ userId, input }) => sendMailDraft(userId, input.draft, input.draftId, `silicon_${crypto.randomUUID()}`),
      }),
    ),
  },
});
