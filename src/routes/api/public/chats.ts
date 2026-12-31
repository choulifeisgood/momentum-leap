import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";
import { Chat } from "@/lib/api-schemas/silicon";

const PAGE = 100;
const COLS = "id,title,pinned,last_message_at";
const toChat = (c: { id: string; title: string; pinned: boolean; last_message_at: string }) => ({ id: c.id, title: c.title, pinned: c.pinned, lastMessageAt: c.last_message_at });

export const Route = createFileRoute("/api/public/chats")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listChats",
        summary: "The caller's conversations, pinned then newest first, a page at a time: pass offset to read further back. q searches titles and the exact message text.",
        input: z.object({ q: z.string().max(120).optional(), offset: z.string().regex(/^\d{1,6}$/).optional() }),
        output: z.object({ chats: z.array(Chat), hasMore: z.boolean() }),
        handler: async ({ input, supabase }) => {
          const term = (input.q ?? "").trim().replace(/[%_\\]/g, (ch) => `\\${ch}`);
          const offset = Number(input.offset ?? 0);
          if (!term) {
            const { data, error } = await supabase.from("conversations").select(COLS).order("pinned", { ascending: false }).order("last_message_at", { ascending: false }).order("id").range(offset, offset + PAGE);
            if (error) throw error;
            return { chats: data.slice(0, PAGE).map(toChat), hasMore: data.length > PAGE };
          }
          const [byTitle, byText] = await Promise.all([
            supabase.from("conversations").select(COLS).ilike("title", `%${term}%`).order("last_message_at", { ascending: false }).limit(50),
            supabase.from("conversation_messages").select("conversation_id").ilike("content", `%${term}%`).order("created_at", { ascending: false }).limit(200),
          ]);
          if (byTitle.error) throw byTitle.error;
          if (byText.error) throw byText.error;
          const found = new Map(byTitle.data.map((c) => [c.id, c]));
          const more = [...new Set(byText.data.map((m) => m.conversation_id))].filter((id) => !found.has(id)).slice(0, 50);
          if (more.length) {
            const { data, error } = await supabase.from("conversations").select(COLS).in("id", more);
            if (error) throw error;
            for (const c of data) found.set(c.id, c);
          }
          return { chats: [...found.values()].sort((a, b) => b.last_message_at.localeCompare(a.last_message_at)).map(toChat), hasMore: false };
        },
      }),
    ),
  },
});
