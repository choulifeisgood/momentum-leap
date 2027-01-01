import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { completeMailConnect, disconnectMail, mailReturnUrl, mailStatus, readMail, saveMailDraft, searchMail, sendMailDraft, startMailConnect } from "@/lib/gmail.server";

const Access = z.object({ read: z.boolean(), compose: z.boolean() }).default({ read: true, compose: false });
const Draft = z.object({
  to: z.string().max(4000),
  cc: z.string().max(4000),
  bcc: z.string().max(4000),
  subject: z.string().max(1000),
  body: z.string().max(40000),
  reply: z.object({ threadId: z.string().max(80), messageId: z.string().max(320), references: z.string().max(8000) }).nullable().optional(),
});

export const getGmailStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => mailStatus(context.userId));

export const startGmailConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ access: Access }).default({ access: { read: true, compose: false } }).parse(d))
  .handler(async ({ context, data }) => {
    const request = getRequest();
    if (!request) throw new Error("OAuth must start from an app request.");
    return startMailConnect(context.userId, mailReturnUrl(request, "/api/public/oauth/google-mail/return"), data.access);
  });

export const completeGmailConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ code: z.string().min(1).max(2000), access: Access }).parse(d))
  .handler(async ({ data, context }) => completeMailConnect(context.userId, data.code, data.access));

export const disconnectGmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => disconnectMail(context.userId));

export const searchGmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ query: z.string().max(400) }).parse(d))
  .handler(async ({ data, context }) => searchMail(context.userId, data.query));

export const readGmailMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().max(80) }).parse(d))
  .handler(async ({ data, context }) => readMail(context.userId, data.id));

/** Writes the draft to the person's own Gmail Drafts. Sends nothing. */
export const saveGmailDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ draft: Draft, draftId: z.string().max(120).nullable() }).parse(d))
  .handler(async ({ data, context }) => saveMailDraft(context.userId, data.draft, data.draftId, `silicon_${crypto.randomUUID()}`));

/** Sends one saved draft, only with the person's explicit confirmation of the exact recipients and text. */
export const sendGmailDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ draft: Draft, draftId: z.string().min(1).max(120), confirmed: z.literal(true) }).parse(d))
  .handler(async ({ data, context }) => sendMailDraft(context.userId, data.draft, data.draftId, `silicon_${crypto.randomUUID()}`));
