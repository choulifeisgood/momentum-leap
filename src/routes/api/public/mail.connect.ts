import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiHandlers, apiPost, apiPut } from "@/lib/api-route";
import { completeMailConnect, mailReturnUrl, mailStatus, startMailConnect } from "@/lib/gmail.server";

export const Route = createFileRoute("/api/public/mail/connect")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "startMailConnect",
        summary: "Starts read-only Gmail consent for the caller and returns the Google address to open.",
        output: z.object({ authorizationUrl: z.string() }),
        handler: async ({ userId, request }) => {
          if (!(await mailStatus(userId)).configured) throw apiError(409, "Gmail is not set up for this app yet.");
          return startMailConnect(userId, mailReturnUrl(request, "/api/public/oauth/google-mail/app-return"));
        },
      }),
      apiPut({
        name: "completeMailConnect",
        summary: "Finishes the caller's Gmail connection with the one-time code from consent.",
        input: z.object({ code: z.string().min(1).max(2000) }),
        output: z.object({ ok: z.boolean() }),
        handler: async ({ userId, input }) => {
          try {
            return await completeMailConnect(userId, input.code);
          } catch (e) {
            console.error("[gmail] completion failed", e);
            throw apiError(400, "The Gmail connection could not be finished.");
          }
        },
      }),
    ),
  },
});
