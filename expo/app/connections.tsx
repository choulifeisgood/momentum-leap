import { router } from "expo-router";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/silicon/Icon";

const SITE = "https://momentum-leap.lovable.app";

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
        Each account is connected by you, read-only, and only for your own sign-in. Nothing is used in chat until you have reviewed it.
      </Text>
      <Row label="Gmail" detail="Search your own mail by a typed query, or paste text" onPress={() => router.push("/mail")} />
      <View className="h-hairline bg-border" />
      <Row label="Google Docs" detail="Find one of your documents by name and review an excerpt" onPress={() => router.push("/docs")} />
      <View className="h-hairline bg-border" />
      <Row
        label="Calendar"
        detail="Connected on the website. Plan day here uses the same busy times."
        onPress={() => void Linking.openURL(`${SITE}/connections`).catch(() => undefined)}
      />
      <Text className="pt-group text-[13px] leading-[18px] text-muted-foreground">
        When a calendar is connected, its events are treated as fixed and work is planned around them.
      </Text>
    </ScrollView>
  );
}
