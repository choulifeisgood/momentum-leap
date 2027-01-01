import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SegmentedControl } from "@/components/native";
import { TaskRow, type Task, type TrackAction } from "@/components/silicon/TaskRow";
import { useToast } from "@/components/ui/Toast";
import { listTasks, previewMissed, rescheduleMissed, trackTask, type PreviewMissedOutput } from "@/lib/api.gen";
import { success } from "@/lib/haptics";
import { refreshReminders, reminders } from "@/lib/reminders";
import { addDay, dayKey, deviceTz } from "@/lib/time";

export default function Schedule() {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const params = useLocalSearchParams<{ day?: string }>();
  const today = dayKey(new Date());
  const tomorrow = dayKey(addDay(new Date(), 1));
  const [day, setDay] = useState(params.day === tomorrow ? tomorrow : today);
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [missed, setMissed] = useState<PreviewMissedOutput | null>(null);
  const [moving, setMoving] = useState(false);
  const [moveNote, setMoveNote] = useState<string | null>(null);

  const load = useCallback(async (which: string) => {
    setFailed(false);
    try {
      const [t, m] = await Promise.all([listTasks({ day: which }), previewMissed({ tz: deviceTz() }).catch(() => null)]);
      setTasks(t.tasks);
      setMissed(m);
    } catch {
      setFailed(true);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load(day);
    }, [load, day]),
  );

  const track = async (task: Task, action: TrackAction) => {
    const before = tasks;
    const now = new Date().toISOString();
    // Shown at once; the account's answer replaces it.
    setTasks((list) =>
      (list ?? []).map((t) =>
        t.id !== task.id ? t : action === "start" ? { ...t, status: "in_progress", startedAt: now } : action === "pause" ? { ...t, status: "in_progress", startedAt: null } : action === "finish" ? { ...t, status: "done", startedAt: null } : { ...t, status: "pending", startedAt: null },
      ),
    );
    try {
      const saved = await trackTask({ id: task.id, action });
      setTasks((list) => (list ?? []).map((t) => (t.id === saved.id ? saved : t)));
      // Running or finished work drops its pending reminder now; a pause lets the sync plan it again.
      if (action === "finish" || action === "start") void reminders.done(task.id);
      refreshReminders();
      if (action === "finish") {
        success();
        toast.show({ message: `Finished “${task.title}”`, action: { label: "Undo", onPress: () => void track(saved, "reopen") } });
      }
    } catch {
      setTasks(before);
      toast.show({ message: "That didn't save. Nothing changed." });
    }
  };

  const movable = missed?.items.filter((i) => i.newStartIso) ?? [];
  const moveMissed = async () => {
    if (moving || movable.length === 0) return;
    setMoving(true);
    setMoveNote(null);
    try {
      const res = await rescheduleMissed({ tz: deviceTz(), items: movable.map((i) => ({ taskId: i.taskId, startIso: i.newStartIso ?? "" })) });
      setMoveNote(res.skipped > 0 ? `Moved ${res.moved}. ${res.skipped} no longer fit and stayed where they were.` : `Moved ${res.moved}.`);
      refreshReminders();
      await load(day);
    } catch {
      setMoveNote("Nothing was moved. Try again.");
    } finally {
      setMoving(false);
    }
  };

  const open = (tasks ?? []).filter((t) => t.status !== "done").length;

  return (
    <View className="flex-1 bg-background">
      <FlatList
        data={tasks ?? []}
        keyExtractor={(t) => t.id}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 152, width: "100%", maxWidth: 768, alignSelf: "center" }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load(day);
              setRefreshing(false);
            }}
          />
        }
        ItemSeparatorComponent={() => <View className="ml-[104px] h-hairline bg-border" />}
        ListHeaderComponent={
          <View className="gap-item pb-stack">
            <SegmentedControl
              options={[
                { label: "Today", value: today },
                { label: "Tomorrow", value: tomorrow },
              ]}
              value={day}
              onChange={(v) => {
                setDay(v);
                setTasks(null);
                void load(v);
              }}
            />
            {tasks && tasks.length > 0 ? (
              <Text className="text-[15px] text-muted-foreground">
                {open === 0 ? "Everything here is done." : `${open} of ${tasks.length} still open`}
              </Text>
            ) : null}
            {missed && missed.items.length > 0 ? (
              <View className="gap-stack rounded-card bg-card p-inset">
                <Text className="text-[17px] font-semibold text-foreground">
                  {missed.items.length} missed {missed.items.length === 1 ? "block" : "blocks"}
                </Text>
                {missed.items.map((i) => (
                  <View key={i.taskId} className="gap-inline">
                    <Text className="text-[15px] leading-[20px] text-foreground">{i.title}</Text>
                    <Text className="text-[13px] leading-[18px] text-muted-foreground">{i.newLabel ? `Was ${i.oldLabel} → next free ${i.newLabel}` : `Was ${i.oldLabel} · no free time found in working hours`}</Text>
                  </View>
                ))}
                <Text className="text-[13px] leading-[18px] text-muted-foreground">
                  {!missed.calendarConnected ? "Google Calendar isn't connected, so only blocks planned here were checked." : missed.calendarUnchecked ? "Google Calendar couldn't be read just now, so these times aren't checked against it." : "Checked against your Google Calendar and the blocks planned here."}
                </Text>
                {moveNote ? <Text className="text-[15px] text-foreground">{moveNote}</Text> : null}
                {movable.length > 0 ? (
                  <Pressable accessibilityRole="button" accessibilityLabel="Move missed blocks to the free times shown" disabled={moving} onPress={moveMissed} className="min-h-[44px] items-center justify-center self-start rounded-full bg-primary px-margin active:opacity-80">
                    <Text className="text-[15px] font-semibold text-primary-foreground">{moving ? "Checking again…" : `Move ${movable.length} to these times`}</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          failed ? (
            <View className="items-start gap-item pt-group">
              <Text className="text-[17px] leading-[22px] text-foreground">Your schedule couldn't be loaded.</Text>
              <Pressable accessibilityRole="button" onPress={() => void load(day)} className="min-h-[44px] justify-center rounded-full bg-secondary px-margin active:opacity-80">
                <Text className="text-[15px] font-semibold text-foreground">Try again</Text>
              </Pressable>
            </View>
          ) : tasks === null ? (
            <View className="gap-item pt-item" accessibilityLabel="Loading schedule">
              {[0, 1, 2].map((i) => (
                <View key={i} className="h-[56px] rounded-control bg-secondary" />
              ))}
            </View>
          ) : (
            <View className="gap-stack pt-group">
              <Text className="text-[17px] leading-[22px] text-foreground">Nothing is planned for {day === today ? "today" : "tomorrow"} yet.</Text>
              <Text className="text-[15px] leading-[20px] text-muted-foreground">Blocks you approve in Plan day or confirm in chat appear here.</Text>
            </View>
          )
        }
        renderItem={({ item }) => <TaskRow task={item} onTrack={(a) => void track(item, a)} onOpen={() => router.push({ pathname: "/task/[id]", params: { id: item.id } })} />}
      />
      <View style={{ position: "absolute", left: 0, right: 0, bottom: insets.bottom + 12 }} className="items-center px-margin" pointerEvents="box-none">
        <Pressable accessibilityRole="button" accessibilityLabel="Plan day" onPress={() => router.push("/plan")} className="min-h-[50px] w-full max-w-[420px] items-center justify-center rounded-full bg-foreground active:opacity-80">
          <Text className="text-[17px] font-semibold text-background">Plan day</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Goals" onPress={() => router.push("/goals")} className="mt-[8px] min-h-[44px] w-full max-w-[420px] items-center justify-center rounded-full bg-secondary active:opacity-80">
          <Text className="text-[17px] text-foreground">Goals</Text>
        </Pressable>
      </View>
    </View>
  );
}
