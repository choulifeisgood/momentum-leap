import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiDelete, apiError, apiGet, apiHandlers, apiPatch } from "@/lib/api-route";
import { Chat, Message, toMessage } from "@/lib/api-schemas/silicon";
import { olderThanFilter, splitPage, validCursorTime } from "@/lib/chatCursor";

const PAGE = 60;

export const Route = createFileRoute("/api/public/chats/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getChat",
        summary: "One conversation with its newest messages, oldest first. Pass the returned nextCursor (`before` and `beforeId`) to read the page before it; messages written at the same instant are never skipped.",
        input: z.object({ id: z.uuid(), before: z.string().max(40).optional(), beforeId: z.uuid().optional() }),
        output: z.object({ chat: Chat, messages: z.array(Message), hasMore: z.boolean(), nextCursor: z.object({ before: z.string(), beforeId: z.string() }).nullable() }),
        handler: async ({ input, supabase }) => {
          const { data: c, error } = await supabase.from("conversations").select("id,title,pinned,last_message_at").eq("id", input.id).maybeSingle();
          if (error) throw error;
          if (!c) throw apiError(404, "Conversation not found");
          let q = supabase.from("conversation_messages").select("id,role,content,proposals,citations,mode,created_at,revision_count").eq("conversation_id", input.id);
          if (input.before) {
            if (!validCursorTime(input.before)) throw apiError(400, "Invalid cursor");
            // Without an id (older app builds) only the time can be used.
            q = input.beforeId ? q.or(olderThanFilter({ before: input.before, beforeId: input.beforeId })) : q.lt("created_at", input.before);
          }
          const page = await q.order("created_at", { ascending: false }).order("id", { ascending: false }).limit(PAGE + 1);
          if (page.error) throw page.error;
          const split = splitPage(page.data, PAGE);
          return {
            chat: { id: c.id, title: c.title, pinned: c.pinned, lastMessageAt: c.last_message_at },
            messages: split.page.map(toMessage),
            hasMore: split.next !== null,
            nextCursor: split.next,
          };
        },
      }),
      apiPatch({
        name: "updateChat",
        input: z.object({ id: z.uuid(), title: z.string().trim().min(1).max(120).optional(), pinned: z.boolean().optional() }),
        output: Chat,
        handler: async ({ input, supabase }) => {
          const patch: { title?: string; pinned?: boolean; updated_at: string } = { updated_at: new Date().toISOString() };
          if (input.title !== undefined) patch.title = input.title;
          if (input.pinned !== undefined) patch.pinned = input.pinned;
          const { data, error } = await supabase.from("conversations").update(patch).eq("id", input.id).select("id,title,pinned,last_message_at").maybeSingle();
          if (error) throw error;
          if (!data) throw apiError(404, "Conversation not found");
          return { id: data.id, title: data.title, pinned: data.pinned, lastMessageAt: data.last_message_at };
        },
      }),
      apiDelete({
        name: "deleteChat",
        input: z.object({ id: z.uuid() }),
        output: z.object({ ok: z.boolean() }),
        handler: async ({ input, supabase }) => {
          const { error } = await supabase.from("conversations").delete().eq("id", input.id);
          if (error) throw error;
          return { ok: true };
        },
      }),
    ),
  },
});
