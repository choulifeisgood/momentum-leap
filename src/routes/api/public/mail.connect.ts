import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiHandlers, apiPost, apiPut } from "@/lib/api-route";
import { completeMailConnect, mailReturnUrl, mailStatus, startMailConnect } from "@/lib/gmail.server";

// Older installed builds name no permission and keep getting read-only.
const access = (i: { read?: boolean | undefined; compose?: boolean | undefined }) => (i.read === undefined && i.compose === undefined ? { read: true, compose: false } : { read: i.read === true, compose: i.compose === true });

export const Route = createFileRoute("/api/public/mail/connect")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "startMailConnect",
        summary: "Starts Gmail consent for the caller with exactly the permissions named (read-only when none are named) and returns the Google address to open.",
        input: z.object({ read: z.boolean().optional(), compose: z.boolean().optional() }).optional(),
        output: z.object({ authorizationUrl: z.string() }),
        handler: async ({ userId, request, input }) => {
          if (!(await mailStatus(userId)).configured) throw apiError(409, "Gmail is not set up for this app yet.");
          return startMailConnect(userId, mailReturnUrl(request, "/api/public/oauth/google-mail/app-return"), access(input ?? {}));
        },
      }),
      apiPut({
        name: "completeMailConnect",
        summary: "Finishes the caller's Gmail connection with the one-time code from consent.",
        input: z.object({ code: z.string().min(1).max(2000), read: z.boolean().optional(), compose: z.boolean().optional() }),
        output: z.object({ ok: z.boolean() }),
        handler: async ({ userId, input }) => {
          try {
            return await completeMailConnect(userId, input.code, access(input));
          } catch (e) {
            console.error("[gmail] completion failed", e);
            throw apiError(400, "The Gmail connection could not be finished.");
          }
        },
      }),
    ),
  },
});
