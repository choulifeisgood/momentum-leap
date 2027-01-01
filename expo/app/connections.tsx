import { router } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/silicon/Icon";

function Row({ label, detail, onPress }: { label: string; detail: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={detail} onPress={onPress} className="min-h-[64px] flex-row items-center gap-item py-stack active:opacity-70">
      <View className="flex-1">
        <Text className="text-[17px] leading-[22px] text-foreground">{label}</Text>
        <Text className="text-[15px] leading-[20px] text-muted-foreground">{detail}</Text>
      </View>
      <Icon name="chevron.right" size={16} />
    </Pressable>
  );
}

/** One place to reach each account a person can connect. Each screen shows its own live status. */
export default function Connections() {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView className="flex-1 bg-background" contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 32, width: "100%", maxWidth: 768, alignSelf: "center" }}>
      <Text className="pb-stack text-[15px] leading-[20px] text-muted-foreground">
        Each account is connected by you and only for your own sign-in. Reading is read-only. Sending an email or changing a calendar event happens only after you review the exact change and confirm it.
      </Text>
      <Row label="Your brief" detail="Choose what Silicon AI may read, then get a brief when you ask" onPress={() => router.push("/brief")} />
      <View className="h-hairline bg-border" />
      <Row label="Google Calendar" detail="See your events; add, move or cancel one after you confirm it" onPress={() => router.push("/calendar")} />
      <View className="h-hairline bg-border" />
      <Row label="Write an email" detail="Save a draft to your Gmail and send it after you confirm it" onPress={() => router.push("/compose")} />
      <View className="h-hairline bg-border" />
      <Row label="Gmail search" detail="Search your own mail by a typed query, or paste text" onPress={() => router.push("/mail")} />
      <View className="h-hairline bg-border" />
      <Row label="Google Docs" detail="Find one of your documents by name and review an excerpt" onPress={() => router.push("/docs")} />
      <Text className="pt-group text-[13px] leading-[18px] text-muted-foreground">
        When a calendar is connected, its events are treated as fixed and work is planned around them. Blocks you keep only in Silicon AI stay private.
      </Text>
    </ScrollView>
  );
}
