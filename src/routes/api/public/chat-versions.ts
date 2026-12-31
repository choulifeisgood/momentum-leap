import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiGet, apiHandlers } from "@/lib/api-route";
import { versionsFromRow } from "@/lib/replyRevision";

const Version = z.object({
  // Exactly as it was generated: never trimmed or rewritten.
  content: z.string(),
  mode: z.string().nullable(),
  writtenAt: z.string().nullable(),
});

export const Route = createFileRoute("/api/public/chat-versions")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getReplyVersions",
        summary: "Earlier answers kept for one reply of the signed-in person, oldest first. Text only: no cards or actions.",
        input: z.object({ id: z.uuid() }),
        output: z.object({ earlier: z.array(Version), currentAt: z.string().nullable() }),
        handler: async ({ input, supabase }) => {
          // Runs as the caller, so another person's message is simply not found.
          const { data, error } = await supabase.from("conversation_messages").select("meta,created_at").eq("id", input.id).eq("role", "assistant").maybeSingle();
          if (error) throw error;
          const v = versionsFromRow(data);
          if (!v) throw apiError(404, "Reply not found");
          return v;
        },
      }),
    ),
  },
});
