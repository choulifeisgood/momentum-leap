import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiHandlers, apiPost, apiPut } from "@/lib/api-route";
import { readMail, searchMail } from "@/lib/gmail.server";

const State = z.enum(["ok", "setup", "none", "reconnect", "error"]);
const Summary = z.object({ id: z.string(), from: z.string(), subject: z.string(), date: z.string(), snippet: z.string() });

export const Route = createFileRoute("/api/public/mail/search")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "searchMail",
        summary: "A search the caller typed, in their own Gmail. Returns at most five messages with sender, subject and date only.",
        input: z.object({ query: z.string().max(400) }),
        output: z.object({ state: State, results: z.array(Summary) }),
        handler: async ({ userId, input }) => searchMail(userId, input.query),
      }),
      // PUT keeps the message id out of the address; this is a read of one message the caller chose.
      apiPut({
        name: "readMailMessage",
        summary: "The text of one message the caller chose, bounded, for review before anything is used.",
        input: z.object({ id: z.string().max(80) }),
        output: z.object({
          state: State,
          message: Summary.extend({ excerpt: z.string(), truncated: z.boolean() }).nullable(),
          reply: z.object({ threadId: z.string(), messageId: z.string(), references: z.string(), to: z.string(), subject: z.string() }).nullable().optional(),
        }),
        handler: async ({ userId, input }) => readMail(userId, input.id),
      }),
    ),
  },
});
