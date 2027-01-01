import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiDelete, apiGet, apiHandlers } from "@/lib/api-route";
import { disconnectMail, mailStatus } from "@/lib/gmail.server";

export const Route = createFileRoute("/api/public/mail")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getMailStatus",
        summary: "Whether Gmail is set up for this app, whether the caller has connected their own account, and which of the two separate permissions (reading; drafts and sending) they allowed.",
        output: z.object({ configured: z.boolean(), connected: z.boolean(), read: z.boolean(), compose: z.boolean() }),
        handler: async ({ userId }) => mailStatus(userId),
      }),
      apiDelete({
        name: "disconnectMail",
        summary: "Removes the caller's own Gmail connection.",
        output: z.object({ ok: z.boolean() }),
        handler: async ({ userId }) => disconnectMail(userId),
      }),
    ),
  },
});
