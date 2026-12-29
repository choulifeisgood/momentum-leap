import { router } from "expo-router";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";

import { confirmChatProposal, dismissChatProposal, type GetChatOutput } from "@/lib/api.gen";
import { refreshReminders } from "@/lib/reminders";
import { useThemeColors } from "@/lib/theme";
import { clock, dayKey, dayLabel, deviceTz, localStamp } from "@/lib/time";

export type Proposal = GetChatOutput["messages"][number]["proposals"][number];

const STEPS = [15, 25, 30, 45, 60, 90, 120];

/** A proposed goal or block. Nothing is saved until the person presses Confirm; a refused time says why. */
export function ProposalCard({ messageId, proposal, onChange }: { messageId: string; proposal: Proposal; onChange: (p: Proposal) => void }) {
  const c = useThemeColors();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(proposal.title);
  const [minutes, setMinutes] = useState(proposal.minutes ?? 30);
  const [startLocal, setStartLocal] = useState<string | null>(proposal.start ? localStamp(proposal.start) : null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const isTask = proposal.type !== "goal";

  const when = startLocal
    ? `${dayLabel(`${startLocal}:00`)} ${startLocal.slice(11)}`
    : proposal.date
      ? proposal.date === dayKey(new Date())
        ? "Today, no set time"
        : `${proposal.date}, no set time`
      : null;

  if (proposal.status === "dismissed") return null;

  if (proposal.status === "saved") {
    return (
      <View className="flex-row items-center gap-item rounded-card bg-card px-inset py-item">
        <View className="flex-1 gap-inline">
          <Text className="text-[13px] text-muted-foreground">{isTask ? (proposal.start ? `Scheduled ${dayLabel(proposal.start)} ${clock(proposal.start)}` : "Saved to your tasks") : "Saved to your goals"}</Text>
          <Text className="text-[17px] leading-[22px] text-foreground">{proposal.title}</Text>
          {isTask && proposal.start ? <Text className="text-[13px] text-muted-foreground">Not on Google Calendar.</Text> : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isTask ? "Open schedule" : "Open goals"}
          onPress={() => (isTask ? router.push({ pathname: "/schedule", params: proposal.start ? { day: dayKey(new Date(proposal.start)) } : {} }) : router.push("/goals"))}
          className="min-h-[44px] justify-center rounded-full px-item active:bg-secondary"
        >
          <Text className="text-[15px] font-semibold text-primary">Open</Text>
        </Pressable>
      </View>
    );
  }

  const confirm = async (overrideStart?: string) => {
    if (busy || !title.trim()) return;
    setBusy(true);
    setProblem(null);
    try {
      const res = await confirmChatProposal({
        messageId,
        proposalId: proposal.id,
        tz: deviceTz(),
        title: title.trim(),
        ...(isTask ? { minutes, startLocal: overrideStart ?? startLocal } : {}),
        ...(proposal.date ? { date: proposal.date } : {}),
        ...(proposal.deadline ? { deadline: proposal.deadline } : {}),
      });
      if (res.ok && res.proposal) {
        onChange(res.proposal);
        refreshReminders();
      } else {
        setProblem(res.message ?? "This couldn't be saved. Nothing changed.");
        setSuggestion(res.suggestionLocal);
      }
    } catch {
      setProblem("This couldn't be saved. Nothing changed. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const dismiss = async () => {
    onChange({ ...proposal, status: "dismissed" });
    try {
      await dismissChatProposal({ messageId, proposalId: proposal.id });
    } catch {
      onChange(proposal);
    }
  };

  return (
    <View className="gap-item rounded-card border-hairline border-border bg-card p-inset">
      <Text className="text-[13px] text-muted-foreground">{isTask ? "Proposed block · not saved yet" : "Proposed goal · not saved yet"}</Text>
      {editing ? (
        <TextInput
          accessibilityLabel="Title"
          value={title}
          onChangeText={setTitle}
          placeholderTextColor={c.mutedForeground}
          className="min-h-[44px] rounded-control bg-background px-item py-stack text-[17px] text-foreground"
        />
      ) : (
        <Text className="text-[17px] font-semibold leading-[22px] text-foreground">{title}</Text>
      )}
      {isTask ? <Text className="text-[15px] leading-[20px] text-foreground">{[when, `${minutes} min`].filter(Boolean).join(" · ")}</Text> : null}
      {!isTask && proposal.deadline ? <Text className="text-[15px] text-foreground">By {proposal.deadline}</Text> : null}
      {proposal.why && !editing ? <Text className="text-[15px] leading-[20px] text-muted-foreground">{proposal.why}</Text> : null}
      {proposal.note && !editing ? <Text className="text-[13px] leading-[18px] text-muted-foreground">{proposal.note}</Text> : null}
      {editing && isTask ? (
        <View className="gap-stack">
          <Text className="text-[13px] text-muted-foreground">Length</Text>
          <View className="flex-row flex-wrap gap-stack">
            {STEPS.map((m) => (
              <Pressable
                key={m}
                accessibilityRole="button"
                accessibilityState={{ selected: m === minutes }}
                accessibilityLabel={`${m} minutes`}
                onPress={() => setMinutes(m)}
                className={m === minutes ? "min-h-[44px] min-w-[52px] items-center justify-center rounded-full bg-primary px-item" : "min-h-[44px] min-w-[52px] items-center justify-center rounded-full bg-secondary px-item active:opacity-80"}
              >
                <Text className={m === minutes ? "text-[15px] font-semibold text-primary-foreground" : "text-[15px] text-foreground"}>{m}</Text>
              </Pressable>
            ))}
          </View>
          {startLocal ? (
            <Pressable accessibilityRole="button" onPress={() => setStartLocal(null)} className="min-h-[44px] justify-center">
              <Text className="text-[15px] text-primary">Remove the set time</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {problem ? (
        <View className="gap-inline">
          <Text className="text-[15px] leading-[20px] text-destructive">{problem}</Text>
          {suggestion ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setStartLocal(suggestion);
                setSuggestion(null);
                void confirm(suggestion);
              }}
              className="min-h-[44px] justify-center"
            >
              <Text className="text-[15px] font-semibold text-primary">Use the next free time, {suggestion.slice(11)}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <View className="flex-row items-center gap-stack">
        <Pressable accessibilityRole="button" accessibilityLabel="Confirm" disabled={busy} onPress={() => confirm()} className="min-h-[44px] items-center justify-center rounded-full bg-primary px-margin active:opacity-80">
          <Text className="text-[15px] font-semibold text-primary-foreground">{busy ? "Checking…" : "Confirm"}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => setEditing((e) => !e)} className="min-h-[44px] items-center justify-center rounded-full px-item active:bg-secondary">
          <Text className="text-[15px] text-foreground">{editing ? "Done editing" : "Edit"}</Text>
        </Pressable>
        <View className="flex-1" />
        <Pressable accessibilityRole="button" onPress={dismiss} className="min-h-[44px] items-center justify-center rounded-full px-item active:bg-secondary">
          <Text className="text-[15px] text-muted-foreground">Dismiss</Text>
        </Pressable>
      </View>
    </View>
  );
}
