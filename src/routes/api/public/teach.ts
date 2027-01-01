import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { isStudioEditor, saveTeachNoteImpl } from "@/lib/teach.server";

export const Route = createFileRoute("/api/public/teach")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getTeachAccess",
        summary: "Whether the signed-in person is the founder or an authorised editor. Returns no teaching content.",
        input: z.object({}),
        output: z.object({ editor: z.boolean() }),
        handler: async ({ supabase }) => ({ editor: await isStudioEditor(supabase) }),
      }),
      apiPost({
        name: "saveTeachDraft",
        summary: "Founder or editor only: saves a plain-English note as a draft. Drafts reach chat only after Apply update on the website.",
        input: z.object({ body: z.string().trim().min(1).max(6000), example: z.string().trim().max(3000).default("") }),
        output: z.object({ id: z.string() }),
        handler: async ({ input, supabase, userId }) => {
          if (!(await isStudioEditor(supabase))) throw apiError(403, "Only the founder or an authorised editor can teach Silicon AI.");
          return saveTeachNoteImpl(supabase, userId, { body: input.body, example: input.example, source: "phone" });
        },
      }),
    ),
  },
});
