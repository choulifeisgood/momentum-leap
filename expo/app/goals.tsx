import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { listGoals, type ListGoalsOutput } from "@/lib/api.gen";

type Goal = ListGoalsOutput["goals"][number];

export default function Goals() {
  const insets = useSafeAreaInsets();
  const [goals, setGoals] = useState<Goal[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setGoals((await listGoals()).goals);
    } catch {
      setFailed(true);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <FlatList
      className="flex-1 bg-background"
      data={goals ?? []}
      keyExtractor={(g) => g.id}
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 32, width: "100%", maxWidth: 768, alignSelf: "center" }}
      ItemSeparatorComponent={() => <View className="h-hairline bg-border" />}
      ListEmptyComponent={
        failed ? (
          <View className="items-start gap-item pt-group">
            <Text className="text-[17px] leading-[22px] text-foreground">Your goals couldn't be loaded.</Text>
            <Pressable accessibilityRole="button" onPress={() => void load()} className="min-h-[44px] justify-center rounded-full bg-secondary px-margin active:opacity-80">
              <Text className="text-[15px] font-semibold text-foreground">Try again</Text>
            </Pressable>
          </View>
        ) : goals === null ? (
          <View className="gap-item pt-item" accessibilityLabel="Loading goals">
            {[0, 1].map((i) => (
              <View key={i} className="h-[64px] rounded-control bg-secondary" />
            ))}
          </View>
        ) : (
          <View className="items-start gap-item pt-group">
            <Text className="text-[17px] leading-[22px] text-foreground">Goals you confirm in chat appear here, with the work behind them.</Text>
            <Pressable accessibilityRole="button" onPress={() => router.replace({ pathname: "/", params: { draft: "My goal for this quarter is " } })} className="min-h-[44px] justify-center rounded-full bg-primary px-margin active:opacity-80">
              <Text className="text-[15px] font-semibold text-primary-foreground">Set a goal in chat</Text>
            </Pressable>
          </View>
        )
      }
      renderItem={({ item }) => {
        const total = item.openTasks + item.doneTasks;
        const share = total ? item.doneTasks / total : 0;
        return (
          <View className="gap-stack py-inset">
            <Text className="text-[17px] font-semibold leading-[22px] text-foreground">{item.title}</Text>
            <Text className="text-[13px] leading-[18px] text-muted-foreground">
              {[item.deadline ? `By ${item.deadline}` : null, item.successMetric, item.status !== "active" ? item.status : null].filter(Boolean).join(" · ") || "No deadline set"}
            </Text>
            <View className="h-[6px] overflow-hidden rounded-full bg-secondary" accessibilityRole="progressbar" accessibilityLabel="Work done" accessibilityValue={{ min: 0, max: total, now: item.doneTasks }}>
              <View className="h-[6px] rounded-full bg-primary" style={{ width: `${Math.round(share * 100)}%` }} />
            </View>
            <Text className="text-[13px] text-muted-foreground">{total ? `${item.doneTasks} of ${total} tasks done` : "No tasks linked yet"}</Text>
          </View>
        );
      }}
    />
  );
}
