import { Pressable, Text, View } from "react-native";

import { LiveTime } from "@/components/native";
import type { ListTasksOutput } from "@/lib/api.gen";
import { clock } from "@/lib/time";

export type Task = ListTasksOutput["tasks"][number];
export type TrackAction = "start" | "pause" | "finish" | "reopen";

function Act({ label, onPress, strong }: { label: string; onPress: () => void; strong?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} className={strong ? "min-h-[44px] min-w-[72px] items-center justify-center rounded-full bg-primary px-inset active:opacity-80" : "min-h-[44px] min-w-[72px] items-center justify-center rounded-full bg-secondary px-inset active:opacity-80"}>
      <Text className={strong ? "text-[15px] font-semibold text-primary-foreground" : "text-[15px] text-foreground"}>{label}</Text>
    </Pressable>
  );
}

/** One line of the day: when, what, and the one control that moves it forward. */
export function TaskRow({ task, onTrack, onOpen }: { task: Task; onTrack: (a: TrackAction) => void; onOpen?: () => void }) {
  const done = task.status === "done";
  const running = !!task.startedAt && !done;
  const paused = !running && !done && task.spentMinutes > 0;
  return (
    <View className="gap-stack py-item">
      <Pressable accessibilityRole={onOpen ? "button" : "text"} disabled={!onOpen} onPress={onOpen} className="flex-row gap-item">
        <Text className="w-[92px] pt-[2px] text-[15px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
          {task.start && task.end ? `${clock(task.start)}–${clock(task.end)}` : "Any time"}
        </Text>
        <View className="flex-1 gap-inline">
          <Text className="text-[17px] leading-[22px] text-foreground" style={done ? { textDecorationLine: "line-through" } : undefined}>
            {task.title}
          </Text>
          <Text className="text-[13px] leading-[18px] text-muted-foreground">
            {[
              task.minutes ? `${task.minutes} min` : null,
              task.goalTitle,
              done ? `Done${task.spentMinutes ? ` · ${task.spentMinutes} min spent` : ""}` : paused ? `Paused · ${task.spentMinutes} min spent` : null,
              task.start ? (task.onGoogle ? "On Google Calendar" : "Not on Google Calendar") : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
          {running && task.startedAt ? (
            <View className="flex-row items-center gap-inline">
              <Text className="text-[13px] font-semibold text-primary">In focus</Text>
              <LiveTime date={new Date(task.startedAt)} format="timer" />
            </View>
          ) : null}
        </View>
      </Pressable>
      <View className="flex-row gap-stack pl-[104px]">
        {done ? (
          <Act label="Reopen" onPress={() => onTrack("reopen")} />
        ) : running ? (
          <>
            <Act label="Pause" onPress={() => onTrack("pause")} />
            <Act label="Finish" strong onPress={() => onTrack("finish")} />
          </>
        ) : (
          <>
            <Act label={paused ? "Resume" : "Start"} strong onPress={() => onTrack("start")} />
            <Act label="Finish" onPress={() => onTrack("finish")} />
          </>
        )}
      </View>
    </View>
  );
}
