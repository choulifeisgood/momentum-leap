import { useCallback, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { stepVersion, versionsFromRow, type ReplyVersion } from "@/lib/replyRevision";

type Loaded = { earlier: ReplyVersion[]; currentAt: string | null };

/** Earlier answers of one reply, fetched only when the person steps back. Read-only. */
export function useReplyVersions(messageId: string, revisions: number) {
  const total = revisions + 1;
  const [st, setSt] = useState<{ total: number; pos: number; data: Loaded | null }>({ total, pos: total, data: null });
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  // A new answer changes the count: go back to the current one and drop what was loaded.
  const fresh = st.total === total;
  const position = fresh ? st.pos : total;
  const data = fresh ? st.data : null;

  const go = useCallback(
    async (by: -1 | 1 | "current") => {
      const next = by === "current" ? total : stepVersion(position, total, by);
      if (next === position) return;
      let loaded = data;
      if (next < total && !loaded) {
        setStatus("loading");
        // Runs as the signed-in person, so only their own message can be read.
        const { data: row, error } = await supabase.from("conversation_messages").select("meta,created_at").eq("id", messageId).maybeSingle();
        loaded = error ? null : versionsFromRow(row);
        if (!loaded || !loaded.earlier[next - 1]) {
          setStatus("error");
          return;
        }
      }
      setStatus("idle");
      setSt({ total, pos: next, data: loaded });
    },
    [data, messageId, position, total],
  );

  const earlier = position < total ? (data?.earlier[position - 1] ?? null) : null;
  return { total, position, earlier, status, go, at: earlier ? earlier.writtenAt : (data?.currentAt ?? null) };
}

export function ReplyVersionControl({ v }: { v: ReturnType<typeof useReplyVersions> }) {
  if (v.total < 2) return null;
  const btn = "grid h-11 w-11 place-items-center rounded-lg hover:bg-accent hover:text-foreground disabled:opacity-40 disabled:hover:bg-transparent md:h-8 md:w-8";
  return (
    <div role="group" aria-label="Reply versions" className="flex items-center">
      <button type="button" className={btn} aria-label="Earlier reply" disabled={v.position <= 1 || v.status === "loading"} onClick={() => void v.go(-1)}>
        <ChevronLeft className="h-4 w-4" />
      </button>
      <span aria-live="polite" aria-label={`Reply ${v.position} of ${v.total}`} className="min-w-9 text-center text-xs tabular-nums">
        {v.position}/{v.total}
      </span>
      <button type="button" className={btn} aria-label="Later reply" disabled={v.position >= v.total || v.status === "loading"} onClick={() => void v.go(1)}>
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}

export const versionTime = (at: string | null) => (at ? new Date(at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "time not recorded");
