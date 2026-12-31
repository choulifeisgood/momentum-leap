import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { completeDocsConnect, disconnectDocs, docsStatus, readDoc, searchDocs, startDocsConnect } from "@/lib/gdocs.server";
import { mailReturnUrl } from "@/lib/gmail.server";

export const getDocsStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => docsStatus(context.userId));

export const startGoogleDocsConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ part: z.enum(["drive", "docs"]) }).parse(d))
  .handler(async ({ data, context }) => {
    const request = getRequest();
    if (!request) throw new Error("OAuth must start from an app request.");
    return startDocsConnect(context.userId, data.part, mailReturnUrl(request, "/api/public/oauth/google-docs/return"));
  });

export const completeGoogleDocsConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ code: z.string().min(1).max(2000) }).parse(d))
  .handler(async ({ data, context }) => completeDocsConnect(context.userId, data.code));

export const disconnectGoogleDocs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => disconnectDocs(context.userId));

export const searchGoogleDocs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ query: z.string().max(400) }).parse(d))
  .handler(async ({ data, context }) => searchDocs(context.userId, data.query));

export const readGoogleDoc = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().max(120) }).parse(d))
  .handler(async ({ data, context }) => readDoc(context.userId, data.id));
