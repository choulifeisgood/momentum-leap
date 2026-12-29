import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { completeMailConnect, disconnectMail, mailReturnUrl, mailStatus, readMail, searchMail, startMailConnect } from "@/lib/gmail.server";

export const getGmailStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => mailStatus(context.userId));

export const startGmailConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const request = getRequest();
    if (!request) throw new Error("OAuth must start from an app request.");
    return startMailConnect(context.userId, mailReturnUrl(request, "/api/public/oauth/google-mail/return"));
  });

export const completeGmailConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ code: z.string().min(1).max(2000) }).parse(d))
  .handler(async ({ data, context }) => completeMailConnect(context.userId, data.code));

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
