import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TaskRow, type Task, type TrackAction } from "@/components/silicon/TaskRow";
import { getTask, trackTask } from "@/lib/api.gen";
import { refreshReminders, reminders } from "@/lib/reminders";
import { dayLabel } from "@/lib/time";

/** Where a reminder lands: the one task, ready to start. */
export default function TaskScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [task, setTask] = useState<Task | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState("loading");
    try {
      setTask(await getTask({ id }));
      setState("ready");
    } catch (e) {
      setState(typeof e === "object" && e !== null && "status" in e && (e as { status: unknown }).status === 404 ? "missing" : "error");
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);

  const track = async (action: TrackAction) => {
    if (!task) return;
    setNote(null);
    try {
      setTask(await trackTask({ id: task.id, action }));
      if (action === "finish" || action === "start") void reminders.done(task.id);
      refreshReminders();
    } catch {
      setNote("That didn't save. Nothing changed.");
    }
  };

  return (
    <ScrollView className="flex-1 bg-background" contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 32, width: "100%", maxWidth: 768, alignSelf: "center" }}>
      {state === "loading" ? <View className="mt-item h-[72px] rounded-control bg-secondary" accessibilityLabel="Loading task" /> : null}
      {state === "missing" ? <Text className="pt-group text-[17px] leading-[22px] text-foreground">This task no longer exists. It may have been removed on another device.</Text> : null}
      {state === "error" ? (
        <View className="items-start gap-item pt-group">
          <Text className="text-[17px] leading-[22px] text-foreground">The task couldn't be loaded.</Text>
          <Pressable accessibilityRole="button" onPress={() => void load()} className="min-h-[44px] justify-center rounded-full bg-secondary px-margin active:opacity-80">
            <Text className="text-[15px] font-semibold text-foreground">Try again</Text>
          </Pressable>
        </View>
      ) : null}
      {state === "ready" && task ? (
        <View>
          {task.start ? <Text className="text-[15px] text-muted-foreground">{dayLabel(task.start)}</Text> : null}
          <TaskRow task={task} onTrack={(a) => void track(a)} />
          {note ? <Text className="text-[15px] text-destructive">{note}</Text> : null}
        </View>
      ) : null}
    </ScrollView>
  );
}
