import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DateField, Toggle } from "@/components/native";
import { getAiAccess, getReminders, setAiOptIn, updateReminderSettings, type GetAiAccessOutput, type GetRemindersOutput } from "@/lib/api.gen";
import { useNotificationPermission } from "@/lib/os/notifications";
import { LEAD_MINUTES, readPrivatePreviews, refreshReminders, writePrivatePreviews } from "@/lib/reminders";
import { signOut, useSession } from "@/lib/supabase-auth";
import { deviceTz } from "@/lib/time";

type Settings = GetRemindersOutput["settings"];
const toDate = (hm: string) => {
  const [h, m] = hm.split(":").map(Number);
  const d = new Date();
  d.setHours(h ?? 0, m ?? 0, 0, 0);
  return d;
};
const toHm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const permission = useNotificationPermission();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [upcoming, setUpcoming] = useState(0);
  const [privatePreviews, setPrivatePreviews] = useState(true);
  const [explain, setExplain] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const supported = Platform.OS === "ios" || Platform.OS === "android";

  const load = useCallback(async () => {
    try {
      const res = await getReminders({ tz: deviceTz() });
      setSettings(res.settings);
      setUpcoming(res.items.length);
      setNote(null);
    } catch {
      setNote("Reminder settings couldn't be loaded.");
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  useEffect(() => {
    void readPrivatePreviews().then(setPrivatePreviews);
  }, []);

  const save = async (patch: Parameters<typeof updateReminderSettings>[0]) => {
    const before = settings;
    setSettings((s) => (s ? { ...s, ...patch } : s));
    try {
      setSettings(await updateReminderSettings(patch));
      refreshReminders();
    } catch {
      setSettings(before);
      setNote("That didn't save. Nothing changed.");
    }
  };

  const turnOn = async () => {
    setExplain(false);
    const allowed = permission.allowed || (await permission.ask());
    if (!allowed) {
      setNote("Notifications are off for Silicon AI in the phone's settings, so reminders stay off.");
      return;
    }
    await save({ enabled: true });
  };

  const on = !!settings?.enabled && permission.allowed;

  // The language model stays off until the person turns it on here; the account answers with the real state.
  const [ai, setAi] = useState<GetAiAccessOutput | null>(null);
  const [aiNote, setAiNote] = useState<string | null>(null);
  useEffect(() => {
    getAiAccess({})
      .then(setAi)
      .catch(() => setAiNote("The language model setting couldn't be loaded."));
  }, []);
  const chooseAi = async (optIn: boolean) => {
    const before = ai;
    setAiNote(null);
    if (ai) setAi({ ...ai, optedIn: optIn });
    try {
      setAi(await setAiOptIn({ optIn }));
    } catch {
      setAi(before);
      setAiNote("That didn't save. Nothing changed.");
    }
  };

  return (
    <ScrollView className="flex-1 bg-background" contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 32, gap: 12, width: "100%", maxWidth: 768, alignSelf: "center" }}>
      <Text className="text-[13px] text-muted-foreground">Language model</Text>
      <View className="gap-stack rounded-card bg-card px-inset py-inline">
        <Toggle label="Use Gemini 3.5 Flash-Lite for replies" detail="When on, your message and its planning context are sent to Google's Gemini service. When off, nothing is sent." value={!!ai?.optedIn} onChange={(v) => void chooseAi(v)} disabled={!ai} />
        <Text className="pb-inline text-[15px] leading-[20px] text-foreground">{ai ? (ai.available ? "In use for your account." : (ai.reason ?? "Not in use.")) : (aiNote ?? "Checking…")}</Text>
        {ai && aiNote ? <Text className="pb-inline text-[15px] leading-[20px] text-destructive">{aiNote}</Text> : null}
      </View>
      <Text className="text-[13px] text-muted-foreground">Reminders</Text>
      {!supported ? <Text className="text-[15px] leading-[20px] text-muted-foreground">Reminders are delivered by the phone, so they can only be turned on from the installed app.</Text> : null}
      <View className="rounded-card bg-card px-inset py-inline">
        <Toggle
          label="Remind me before scheduled work"
          detail={`${LEAD_MINUTES} minutes before a block, with one short technique`}
          value={on}
          disabled={!settings || !supported}
          onChange={(v) => {
            if (!v) return void save({ enabled: false });
            if (permission.allowed) return void save({ enabled: true });
            if (permission.state === "denied") return setNote("Notifications are off for Silicon AI in the phone's settings. Turn them on there first.");
            setExplain(true);
          }}
        />
      </View>
      {explain ? (
        <View className="gap-item rounded-card bg-card p-inset">
          <Text className="text-[17px] font-semibold text-foreground">A reminder before each block</Text>
          <Text className="text-[15px] leading-[20px] text-muted-foreground">Silicon AI notifies you {LEAD_MINUTES} minutes before work you scheduled, on this phone only. Nothing is sent when you have nothing planned, and never during quiet hours.</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Continue" onPress={() => void turnOn()} className="min-h-[50px] items-center justify-center rounded-full bg-primary active:opacity-80">
            <Text className="text-[17px] font-semibold text-primary-foreground">Continue</Text>
          </Pressable>
        </View>
      ) : null}
      {permission.state === "denied" && supported ? (
        <Pressable accessibilityRole="button" onPress={permission.openSettings} className="min-h-[44px] justify-center">
          <Text className="text-[15px] font-semibold text-primary">Open the phone's settings</Text>
        </Pressable>
      ) : null}
      {settings ? (
        <View className="gap-inline rounded-card bg-card px-inset py-inline">
          <Toggle label="Hide task names in reminders" detail="Shows only the time and the technique, also on the lock screen" value={privatePreviews} onChange={(v) => (setPrivatePreviews(v), void writePrivatePreviews(v))} />
          <DateField label="Quiet hours start" mode="time" value={toDate(settings.quietStart)} onChange={(d) => void save({ quietStart: toHm(d) })} />
          <DateField label="Quiet hours end" mode="time" value={toDate(settings.quietEnd)} onChange={(d) => void save({ quietEnd: toHm(d) })} />
        </View>
      ) : null}
      {settings ? (
        <Text className="text-[13px] leading-[18px] text-muted-foreground">
          {on ? `${upcoming} upcoming ${upcoming === 1 ? "block" : "blocks"} in the next three days. Reminders can be snoozed for 10 minutes from the notification. ` : ""}
          Finishing, moving or deleting a block removes its reminder; signing out removes them all. The app never listens in the background.
        </Text>
      ) : null}
      {note ? <Text className="text-[15px] leading-[20px] text-destructive">{note}</Text> : null}

      <Text className="pt-group text-[13px] text-muted-foreground">Account</Text>
      <View className="gap-stack rounded-card bg-card p-inset">
        <Text className="text-[17px] text-foreground">{session?.user.email ?? ""}</Text>
        <Text className="text-[13px] leading-[18px] text-muted-foreground">The same account, chats, goals and schedule as the Silicon AI website. Playbook, Connections and account export or deletion are managed there.</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Sign out" onPress={() => void signOut()} className="min-h-[50px] items-center justify-center rounded-full bg-secondary active:opacity-80">
        <Text className="text-[17px] text-foreground">Sign out</Text>
      </Pressable>
    </ScrollView>
  );
}
