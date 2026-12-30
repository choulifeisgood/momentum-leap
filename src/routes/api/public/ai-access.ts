import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers, apiPatch } from "@/lib/api-route";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { aiAccess, aiStatus } from "@/lib/ai.server";

const Out = z.object({ state: z.string(), available: z.boolean(), reason: z.string().nullable(), optedIn: z.boolean() });

async function read(supabase: SupabaseClient<Database>) {
  const s = aiStatus(await aiAccess(supabase));
  const { data } = await supabase.from("profiles").select("remote_ai_opt_in").maybeSingle();
  return { state: s.state, available: s.available, reason: s.reason, optedIn: data?.remote_ai_opt_in === true };
}

export const Route = createFileRoute("/api/public/ai-access")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getAiAccess",
        summary: "Whether the language model is in use for this person, and which condition keeps it off.",
        input: z.object({}),
        output: Out,
        handler: async ({ supabase }) => read(supabase),
      }),
      apiPatch({
        name: "setAiOptIn",
        summary: "The person's own choice to let the language model process their messages. Changes nothing else.",
        input: z.object({ optIn: z.boolean() }),
        output: Out,
        handler: async ({ input, supabase, userId }) => {
          const { error } = await supabase.from("profiles").update({ remote_ai_opt_in: input.optIn }).eq("user_id", userId);
          if (error) throw new Error("Could not save the choice.");
          return read(supabase);
        },
      }),
    ),
  },
});
