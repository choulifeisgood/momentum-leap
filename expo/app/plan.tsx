import { randomUUID } from "expo-crypto";
import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SegmentedControl } from "@/components/native";
import { confirmPlan, previewPlan, type ConfirmPlanOutput, type PreviewPlanOutput } from "@/lib/api.gen";
import { success } from "@/lib/haptics";
import { refreshReminders } from "@/lib/reminders";
import { useThemeColors } from "@/lib/theme";
import { addDay, dayKey, deviceTz } from "@/lib/time";

type PlanItem = PreviewPlanOutput["items"][number];

const EXAMPLE = "Board deck review 90 min !!\nInvestor call at 14:00 for 45 min\nReply to the term sheet 30 min by 17:00\nBreak 15 min";

export default function Plan() {
  const insets = useSafeAreaInsets();
  const c = useThemeColors();
  const today = dayKey(new Date());
  const tomorrow = dayKey(addDay(new Date(), 1));
  const handed = useLocalSearchParams<{ text?: string }>();
  const [text, setText] = useState(typeof handed.text === "string" ? handed.text : "");
  const [date, setDate] = useState(today);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewPlanOutput | null>(null);
  const [goalId, setGoalId] = useState<string | null>(null);
  const [result, setResult] = useState<ConfirmPlanOutput | null>(null);
  // One id per preview: approving twice, or a retry after a dropped connection, saves the batch once.
  const batch = useRef(randomUUID());

  const runPreview = async (t = text, d = date) => {
    if (!t.trim() || working) return;
    setWorking(true);
    setProblem(null);
    setResult(null);
    try {
      const res = await previewPlan({ text: t, date: d, tz: deviceTz() });
      batch.current = randomUUID();
      setPreview(res);
      setDate(res.date);
    } catch {
      setProblem("The preview couldn't be made. Nothing was saved. Try again.");
    } finally {
      setWorking(false);
    }
  };

  const placed = preview?.items.filter((i) => i.status === "placed" && i.startIso) ?? [];
  const conflicts = preview?.items.filter((i) => i.status === "conflict") ?? [];
  const unfit = preview?.items.filter((i) => i.status === "unfit") ?? [];

  const approve = async () => {
    if (!preview || placed.length === 0 || working) return;
    setWorking(true);
    setProblem(null);
    try {
      const res = await confirmPlan({
        batchId: batch.current,
        tz: preview.tz,
        goalId,
        items: placed.map((i) => ({ key: i.key, title: i.title, minutes: i.minutes, startIso: i.startIso ?? "", kind: i.kind })),
      });
      setResult(res);
      if (res.saved.length > 0) success();
      refreshReminders();
    } catch {
      setProblem("The plan wasn't saved. Approve again: it won't be saved twice.");
    } finally {
      setWorking(false);
    }
  };

  const rejectedKeys = new Set(result?.rejected.map((r) => r.key) ?? []);
  const leftover: PlanItem[] = [...unfit, ...conflicts.filter((i) => !i.fixed), ...placed.filter((p) => rejectedKeys.has(p.key) && !p.fixed)];
  const replan = (nextDay: boolean) => {
    // Flexible work moves; fixed commitments stay where they are for you to edit.
    const t = leftover.map((i) => `${i.title} ${i.minutes} min${i.priority === 1 ? " !!" : ""}${i.deadline ? ` by ${i.deadline}` : ""}`).join("\n");
    const d = nextDay ? tomorrow : date;
    setText(t);
    setDate(d);
    setPreview(null);
    void runPreview(t, d);
  };

  const Line = ({ i, tone }: { i: PlanItem; tone?: "bad" }) => (
    <View className="flex-row gap-item py-stack">
      <Text className="w-[92px] text-[15px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
        {i.label ?? "—"}
      </Text>
      <View className="flex-1 gap-inline">
        <Text className="text-[17px] leading-[22px] text-foreground">{i.title}</Text>
        <Text className={tone === "bad" ? "text-[13px] leading-[18px] text-destructive" : "text-[13px] leading-[18px] text-muted-foreground"}>
          {[`${i.minutes} min`, i.fixed ? "fixed" : null, i.priority === 1 ? "high priority" : null, i.deadline ? `due ${i.deadline}` : null, i.reason].filter(Boolean).join(" · ")}
        </Text>
      </View>
    </View>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.background }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 32, gap: 12, width: "100%", maxWidth: 768, alignSelf: "center" }}>
        {!preview ? (
          <>
            <Text className="text-[15px] leading-[20px] text-muted-foreground">One line per item. Add a length, “at 14:00” for a fixed call, “by 17:00” for a deadline, “!!” for priority.</Text>
            <TextInput
              accessibilityLabel="Tasks for the day"
              multiline
              value={text}
              onChangeText={setText}
              placeholder={EXAMPLE}
              placeholderTextColor={c.mutedForeground}
              textAlignVertical="top"
              className="min-h-[168px] rounded-card bg-card p-inset text-[17px] leading-[23px] text-foreground"
            />
            <SegmentedControl
              options={[
                { label: "Today", value: today },
                { label: "Tomorrow", value: tomorrow },
              ]}
              value={date === tomorrow ? tomorrow : today}
              onChange={setDate}
            />
            {problem ? <Text className="text-[15px] leading-[20px] text-destructive">{problem}</Text> : null}
            <Pressable accessibilityRole="button" accessibilityLabel="Preview plan" disabled={!text.trim() || working} onPress={() => void runPreview()} className={text.trim() ? "min-h-[50px] items-center justify-center rounded-full bg-primary active:opacity-80" : "min-h-[50px] items-center justify-center rounded-full bg-secondary"}>
              <Text className={text.trim() ? "text-[17px] font-semibold text-primary-foreground" : "text-[17px] text-muted-foreground"}>{working ? "Checking your availability…" : "Preview plan"}</Text>
            </Pressable>
            <Text className="text-[13px] leading-[18px] text-muted-foreground">Nothing is saved until you approve the preview.</Text>
          </>
        ) : !result ? (
          <>
            <Text className="text-[13px] leading-[18px] text-muted-foreground">
              {preview.date === today ? "Today" : preview.date === tomorrow ? "Tomorrow" : preview.date} · working hours {preview.workStart}–{preview.workEnd}.{" "}
              {!preview.calendarConnected
                ? "Google Calendar isn't connected, so only blocks already planned here were checked."
                : preview.calendarUnchecked
                  ? "Google Calendar couldn't be read just now, so these times are not checked against it."
                  : `Checked against ${preview.calendarEvents} Google Calendar event(s) and the blocks already planned here.`}
            </Text>
            {placed.length > 0 ? (
              <View>
                <Text className="text-[17px] font-semibold text-foreground">Fits ({placed.length})</Text>
                {placed.map((i) => (
                  <Line key={i.key} i={i} />
                ))}
              </View>
            ) : null}
            {conflicts.length > 0 ? (
              <View>
                <Text className="text-[17px] font-semibold text-foreground">Conflicts ({conflicts.length})</Text>
                {conflicts.map((i) => (
                  <Line key={i.key} i={i} tone="bad" />
                ))}
              </View>
            ) : null}
            {unfit.length > 0 ? (
              <View>
                <Text className="text-[17px] font-semibold text-foreground">Did not fit ({unfit.length})</Text>
                {unfit.map((i) => (
                  <Line key={i.key} i={i} tone="bad" />
                ))}
              </View>
            ) : null}
            {preview.goals.length > 0 && placed.length > 0 ? (
              <View className="gap-stack">
                <Text className="text-[13px] text-muted-foreground">Link the tasks to a goal (optional)</Text>
                <View className="flex-row flex-wrap gap-stack">
                  {preview.goals.slice(0, 6).map((g) => (
                    <Pressable
                      key={g.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: goalId === g.id }}
                      onPress={() => setGoalId(goalId === g.id ? null : g.id)}
                      className={goalId === g.id ? "min-h-[44px] justify-center rounded-full bg-primary px-inset" : "min-h-[44px] justify-center rounded-full bg-secondary px-inset active:opacity-80"}
                    >
                      <Text numberOfLines={1} className={goalId === g.id ? "max-w-[240px] text-[15px] font-semibold text-primary-foreground" : "max-w-[240px] text-[15px] text-foreground"}>
                        {g.title}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}
            {problem ? <Text className="text-[15px] leading-[20px] text-destructive">{problem}</Text> : null}
            {placed.length > 0 ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Approve plan" disabled={working} onPress={approve} className="min-h-[50px] items-center justify-center rounded-full bg-primary active:opacity-80">
                <Text className="text-[17px] font-semibold text-primary-foreground">{working ? "Checking again…" : `Approve ${placed.length} ${placed.length === 1 ? "block" : "blocks"}`}</Text>
              </Pressable>
            ) : (
              <Text className="text-[15px] leading-[20px] text-foreground">Nothing fits on this day as written.</Text>
            )}
            {leftover.length > 0 && placed.length === 0 ? (
              <Pressable accessibilityRole="button" onPress={() => replan(true)} className="min-h-[50px] items-center justify-center rounded-full bg-secondary active:opacity-80">
                <Text className="text-[17px] text-foreground">Try tomorrow</Text>
              </Pressable>
            ) : null}
            <Pressable accessibilityRole="button" accessibilityLabel="Edit the list" onPress={() => setPreview(null)} className="min-h-[50px] items-center justify-center rounded-full active:bg-secondary">
              <Text className="text-[17px] text-foreground">Edit the list</Text>
            </Pressable>
            <Text className="text-[13px] leading-[18px] text-muted-foreground">Approving saves these blocks to your schedule only. Nothing is added to Google Calendar or sent to anyone.</Text>
          </>
        ) : (
          <>
            <Text className="text-[22px] font-semibold leading-[28px] text-foreground">
              {result.saved.length === 0 ? "Nothing was saved" : result.repeated ? "Already saved" : `${result.saved.length} ${result.saved.length === 1 ? "block is" : "blocks are"} on your schedule`}
            </Text>
            {result.repeated ? <Text className="text-[15px] leading-[20px] text-muted-foreground">This plan was saved before, so nothing was added twice.</Text> : null}
            {result.rejected.length > 0 ? (
              <View>
                <Text className="text-[17px] font-semibold text-foreground">Changed since the preview ({result.rejected.length})</Text>
                {result.rejected.map((r) => (
                  <View key={r.key} className="py-stack">
                    <Text className="text-[17px] leading-[22px] text-foreground">{r.title}</Text>
                    <Text className="text-[13px] leading-[18px] text-destructive">{r.reason}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {result.calendarUnchecked ? <Text className="text-[13px] leading-[18px] text-muted-foreground">Google Calendar couldn't be read, so these times were not checked against it.</Text> : null}
            <Pressable accessibilityRole="button" accessibilityLabel="Open schedule" onPress={() => router.replace({ pathname: "/schedule", params: { day: date } })} className="min-h-[50px] items-center justify-center rounded-full bg-primary active:opacity-80">
              <Text className="text-[17px] font-semibold text-primary-foreground">Open schedule</Text>
            </Pressable>
            {leftover.length > 0 ? (
              <>
                <Pressable accessibilityRole="button" onPress={() => replan(false)} className="min-h-[50px] items-center justify-center rounded-full bg-secondary active:opacity-80">
                  <Text className="text-[17px] text-foreground">Replan the {leftover.length} left over</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => replan(true)} className="min-h-[50px] items-center justify-center rounded-full active:bg-secondary">
                  <Text className="text-[17px] text-foreground">Move them to tomorrow</Text>
                </Pressable>
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
