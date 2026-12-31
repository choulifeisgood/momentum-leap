import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiHandlers, apiPost, apiPut } from "@/lib/api-route";
import { readDoc, searchDocs } from "@/lib/gdocs.server";

const State = z.enum(["ok", "setup", "none", "reconnect", "error"]);
const Part = z.enum(["drive", "docs"]).nullable();
const Summary = z.object({ id: z.string(), title: z.string(), modified: z.string(), owner: z.string(), link: z.string() });

export const Route = createFileRoute("/api/public/docs/search")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "searchDocs",
        summary: "A name search the caller typed, in their own Drive, for Google Docs only. Returns at most five documents with title, owner and date.",
        input: z.object({ query: z.string().max(400) }),
        output: z.object({ state: State, part: Part, results: z.array(Summary) }),
        handler: async ({ userId, input }) => searchDocs(userId, input.query),
      }),
      // PUT keeps the document id out of the address; this is a read of one document the caller chose.
      apiPut({
        name: "readDoc",
        summary: "The text of one Google Doc the caller chose, bounded, for review before anything is used.",
        input: z.object({ id: z.string().max(120) }),
        output: z.object({ state: State, part: Part, document: Summary.extend({ excerpt: z.string(), truncated: z.boolean() }).nullable() }),
        handler: async ({ userId, input }) => readDoc(userId, input.id),
      }),
    ),
  },
});
