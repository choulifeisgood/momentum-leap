import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiHandlers, apiPost } from "@/lib/api-route";
import { Message, Tz, toMessage } from "@/lib/api-schemas/silicon";
import { sendCoachMessageImpl } from "@/lib/coach.server";

export const Route = createFileRoute("/api/public/chat-messages")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "sendChatMessage",
        summary: "Stores the message exactly as written and returns the reply. Ids come from the phone, so a retry never duplicates.",
        input: z.object({
          conversationId: z.uuid(),
          clientMessageId: z.uuid(),
          message: z.string().min(1).max(8000).refine((v) => v.trim().length > 0),
          tz: Tz,
          replaceMessageId: z.uuid().optional(),
        }),
        output: z.object({ conversationId: z.string(), title: z.string(), message: Message }),
        handler: async ({ input, supabase, userId }) => {
          const res = await sendCoachMessageImpl({ supabase, userId }, input);
          const m = res.message;
          return { conversationId: res.conversationId, title: res.title, message: toMessage({ ...m, created_at: m.created_at }) };
        },
      }),
    ),
  },
});
