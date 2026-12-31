import { useCallback, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

import { getReplyVersions, type GetReplyVersionsOutput } from "@/lib/api.gen";
import { stepVersion } from "@/lib/replyVersions";

type Earlier = GetReplyVersionsOutput["earlier"][number];
export type VersionView = { earlier: Earlier | null; at: string | null; failed: boolean; control: ReactNode };

/** Steps through the earlier answers of one reply. They load only when asked for and are read-only. */
export function ReplyVersions({ messageId, revisions, children }: { messageId: string; revisions: number; children: (v: VersionView) => ReactNode }) {
  const total = revisions + 1;
  const [st, setSt] = useState<{ total: number; pos: number; data: GetReplyVersionsOutput | null }>({ total, pos: total, data: null });
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const fresh = st.total === total;
  const position = fresh ? st.pos : total;
  const data = fresh ? st.data : null;

  const go = useCallback(
    async (by: -1 | 1) => {
      const next = stepVersion(position, total, by);
      if (next === position) return;
      let loaded = data;
      if (next < total && !loaded) {
        setStatus("loading");
        try {
          loaded = await getReplyVersions({ id: messageId });
        } catch {
          loaded = null;
        }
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
  const busy = status === "loading";
  const control =
    total < 2 ? null : (
      <View accessibilityRole="toolbar" accessibilityLabel="Reply versions" className="flex-row items-center">
        <Pressable accessibilityRole="button" accessibilityLabel="Earlier reply" accessibilityState={{ disabled: position <= 1 || busy }} disabled={position <= 1 || busy} onPress={() => void go(-1)} className="min-h-[44px] min-w-[44px] items-center justify-center rounded-full active:bg-secondary">
          <Text className={`text-[22px] leading-[24px] text-muted-foreground ${position <= 1 ? "opacity-40" : ""}`}>‹</Text>
        </Pressable>
        <Text accessibilityLabel={`Reply ${position} of ${total}`} accessibilityLiveRegion="polite" className="min-w-[36px] text-center text-[13px] text-muted-foreground">
          {position}/{total}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Later reply" accessibilityState={{ disabled: position >= total || busy }} disabled={position >= total || busy} onPress={() => void go(1)} className="min-h-[44px] min-w-[44px] items-center justify-center rounded-full active:bg-secondary">
          <Text className={`text-[22px] leading-[24px] text-muted-foreground ${position >= total ? "opacity-40" : ""}`}>›</Text>
        </Pressable>
      </View>
    );
  return <>{children({ earlier, at: earlier ? earlier.writtenAt : (data?.currentAt ?? null), failed: status === "error", control })}</>;
}
