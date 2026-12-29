import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiHandlers, apiPost } from "@/lib/api-route";
import { Proposal, Tz, toProposal } from "@/lib/api-schemas/silicon";
import { confirmProposalImpl } from "@/lib/coach.server";

export const Route = createFileRoute("/api/public/proposals/confirm")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "confirmChatProposal",
        summary: "The only way chat saves a goal or task: the person reviewed the card and confirmed it.",
        input: z.object({
          messageId: z.uuid(),
          proposalId: z.uuid(),
          tz: Tz,
          title: z.string().trim().min(1).max(200),
          minutes: z.number().optional(),
          startLocal: z.string().max(20).nullable().optional(),
          date: z.string().max(10).optional(),
          deadline: z.string().max(10).nullable().optional(),
        }),
        output: z.object({
          ok: z.boolean(),
          proposal: Proposal.nullable(),
          calendarUnchecked: z.boolean(),
          message: z.string().nullable(),
          suggestionLocal: z.string().nullable(),
        }),
        handler: async ({ input, supabase, userId }) => {
          const { messageId, proposalId, tz, ...edit } = input;
          const res = await confirmProposalImpl({ supabase, userId }, { messageId, proposalId, tz, edit });
          return res.ok
            ? { ok: true, proposal: toProposal(res.proposal as unknown as Record<string, unknown>), calendarUnchecked: res.calendarUnchecked, message: null, suggestionLocal: null }
            : { ok: false, proposal: null, calendarUnchecked: false, message: res.message, suggestionLocal: res.suggestionLocal };
        },
      }),
    ),
  },
});
