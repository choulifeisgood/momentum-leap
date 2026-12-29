import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiHandlers, apiPost } from "@/lib/api-route";
import { dismissProposalImpl } from "@/lib/coach.server";

export const Route = createFileRoute("/api/public/proposals/dismiss")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "dismissChatProposal",
        input: z.object({ messageId: z.uuid(), proposalId: z.uuid() }),
        output: z.object({ ok: z.boolean() }),
        handler: async ({ input, supabase, userId }) => dismissProposalImpl({ supabase, userId }, input),
      }),
    ),
  },
});
