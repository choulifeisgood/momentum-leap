import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiDelete, apiError, apiGet, apiHandlers, apiPost, apiPut } from "@/lib/api-route";
import { completeDocsConnect, disconnectDocs, docsStatus, startDocsConnect } from "@/lib/gdocs.server";
import { mailReturnUrl } from "@/lib/gmail.server";

const Part = z.object({ configured: z.boolean(), connected: z.boolean() });

export const Route = createFileRoute("/api/public/docs")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getDocsStatus",
        summary: "Whether Drive search and Docs reading are set up for this app and whether the caller has connected each with their own account.",
        output: z.object({ drive: Part, docs: Part }),
        handler: async ({ userId }) => docsStatus(userId),
      }),
      apiPost({
        name: "startDocsConnect",
        summary: "Starts read-only consent for Drive search or Docs reading and returns the Google address to open.",
        input: z.object({ part: z.enum(["drive", "docs"]) }),
        output: z.object({ authorizationUrl: z.string() }),
        handler: async ({ userId, input, request }) => {
          if (!(await docsStatus(userId))[input.part].configured) throw apiError(409, "This Google connection is not set up for this app yet.");
          return startDocsConnect(userId, input.part, mailReturnUrl(request, "/api/public/oauth/google-docs/app-return"));
        },
      }),
      apiPut({
        name: "completeDocsConnect",
        summary: "Finishes the caller's Drive or Docs connection with the one-time code from consent.",
        input: z.object({ code: z.string().min(1).max(2000) }),
        output: z.object({ ok: z.boolean(), part: z.enum(["drive", "docs"]) }),
        handler: async ({ userId, input }) => {
          try {
            return await completeDocsConnect(userId, input.code);
          } catch {
            console.error("[gdocs] completion failed");
            throw apiError(400, "The Google connection could not be finished.");
          }
        },
      }),
      apiDelete({
        name: "disconnectDocs",
        summary: "Removes the caller's own Drive and Docs connections.",
        output: z.object({ ok: z.boolean() }),
        handler: async ({ userId }) => disconnectDocs(userId),
      }),
    ),
  },
});
