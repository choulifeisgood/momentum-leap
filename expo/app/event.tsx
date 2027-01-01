import * as Crypto from "expo-crypto";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Btn, Field, Tick } from "@/components/silicon/Controls";
import { createCalendarEvent, listCalendarEvents, previewCalendarChange, updateCalendarEvent, type ListCalendarEventsOutput } from "@/lib/api.gen";
import { CAL_STATE_TEXT, joinLocal, splitLocal } from "@/lib/calendar";
import { dayKey, deviceTz } from "@/lib/time";
import { cn } from "@/lib/utils";

type Ev = ListCalendarEventsOutput["events"][number];
type Cal = ListCalendarEventsOutput["calendars"][number];
const REPEATS = [
  { id: "none", label: "Once" },
  { id: "daily", label: "Daily" },
  { id: "weekly", label: "Weekly" },
  { id: "monthly", label: "Monthly" },
] as const;

function parseEvent(raw: string | string[] | undefined): Ev | null {
  if (typeof raw !== "string") return null;
  try {
    const e = JSON.parse(raw) as Ev;
    return typeof e?.id === "string" && typeof e.etag === "string" && typeof e.calendarId === "string" ? e : null;
  } catch {
    return null;
  }
}

/** Create or edit one Google Calendar event. The server words the exact change; it is written only on Confirm. */
export default function EventForm() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ e?: string; title?: string }>();
  const event = useMemo(() => parseEvent(params.e), [params.e]);
  const tz = deviceTz();
  const now = new Date(Math.ceil((Date.now() + 15 * 60_000) / 1_800_000) * 1_800_000);
  const two = (n: number) => String(n).padStart(2, "0");
  const startInit = event ? splitLocal(event.startLocal) : { date: dayKey(now), time: `${two(now.getHours())}:${two(now.getMinutes())}` };
  const later = new Date(now.getTime() + 3_600_000);
  const endInit = event ? splitLocal(event.endLocal) : { date: dayKey(later), time: `${two(later.getHours())}:${two(later.getMinutes())}` };

  const [cals, setCals] = useState<Cal[] | null>(null);
  const [calState, setCalState] = useState("ok");
  const [calendarId, setCalendarId] = useState(event?.calendarId ?? "");
  const [title, setTitle] = useState(event ? (event.title === "(no title)" ? "" : event.title) : typeof params.title === "string" ? params.title : "");
  const [sDate, setSDate] = useState(startInit.date);
  const [sTime, setSTime] = useState(startInit.time);
  const [eDate, setEDate] = useState(endInit.date);
  const [eTime, setETime] = useState(endInit.time);
  const [location, setLocation] = useState(event?.location ?? "");
  const [guests, setGuests] = useState(event?.guests.join(", ") ?? "");
  const [notes, setNotes] = useState(event?.notes ?? "");
  const [repeat, setRepeat] = useState<(typeof REPEATS)[number]["id"]>("none");
  const [count, setCount] = useState("4");
  const [notify, setNotify] = useState(false);
  const [requestId] = useState(() => Crypto.randomUUID());
  const [lines, setLines] = useState<string[] | null>(null);
  const [clashes, setClashes] = useState<Array<{ title: string; when: string }>>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (event) return;
    let live = true;
    listCalendarEvents({ calendarIds: [], from: dayKey(new Date()), days: 1, q: "", tz })
      .then((r) => {
        if (!live) return;
        setCalState(r.state);
        const writable = r.calendars.filter((c) => c.canWrite);
        setCals(writable);
        setCalendarId((writable.find((c) => c.primary) ?? writable[0])?.id ?? "");
      })
      .catch(() => live && setCalState("error"));
    return () => {
      live = false;
    };
  }, [event, tz]);

  const input = () => {
    const startLocal = joinLocal(sDate, sTime);
    const endLocal = joinLocal(eDate, eTime);
    if (!startLocal || !endLocal) return null;
    return { title, startLocal, endLocal, tz, location, notes, guests, repeat: event ? ("none" as const) : repeat, repeatCount: !event && repeat !== "none" ? Math.round(Number(count)) || 0 : 0 };
  };

  const review = async () => {
    const i = input();
    if (!i) return void setProblems(["Write dates as YYYY-MM-DD and times as HH:MM, for example 2026-03-08 and 14:30."]);
    setBusy(true);
    setProblems([]);
    setNote(null);
    setClashes([]);
    try {
      const r = await previewCalendarChange({ input: i, notify, before: event ? { title: event.title, start: event.start, end: event.end, allDay: event.allDay, location: event.location, notes: event.notes, guests: event.guests } : null });
      if (!r.ok) return void setProblems(r.problems);
      if (!r.changed) return void setNote("Nothing has been changed yet.");
      setLines(r.lines);
    } catch {
      setNote("The details couldn't be checked. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const write = async (allowOverlap: boolean) => {
    const i = input();
    if (!i) return;
    setBusy(true);
    setNote(null);
    try {
      const r = event
        ? await updateCalendarEvent({ calendarId: event.calendarId, eventId: event.id, etag: event.etag, input: i, notify, allowOverlap, confirmed: true })
        : await createCalendarEvent({ calendarId, input: i, requestId, notify, allowOverlap, confirmed: true });
      if (r.state === "clash") return void setClashes(r.clashes);
      if (r.state !== "ok") {
        setProblems(r.problems);
        setNote(r.problems.length ? null : (CAL_STATE_TEXT[r.state] ?? "Google Calendar could not be reached. Nothing was changed."));
        if (r.state === "invalid") setLines(null);
        return;
      }
      router.back();
    } catch {
      setNote(event ? "The connection dropped. Go back and reload to see whether the change was made before trying again." : "The connection dropped. You can press confirm again: the same event will not be created twice.");
    } finally {
      setBusy(false);
    }
  };

  const hasGuests = guests.trim().length > 0 || (event?.guests.length ?? 0) > 0;
  const blocked = !event && (calState !== "ok" || (cals !== null && cals.length === 0));

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={Platform.OS === "ios" ? 96 : 0}>
      <ScrollView className="flex-1 bg-background" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 32, gap: 14, width: "100%", maxWidth: 768, alignSelf: "center" }}>
        {blocked ? (
          <>
            <Text accessibilityRole="alert" className="text-[17px] leading-[22px] text-foreground">
              {calState === "none" ? "Google Calendar is not connected for your account." : calState === "ok" ? "Your Google account has no calendar you are allowed to change." : (CAL_STATE_TEXT[calState] ?? "Google Calendar could not be reached.").replace(" Nothing was changed.", "")}
            </Text>
            <Text className="text-[15px] leading-[20px] text-muted-foreground">You can still keep this as a private block in Silicon AI with Plan day.</Text>
            <Btn kind="primary" label="Open Plan day" onPress={() => router.replace("/plan")} />
          </>
        ) : lines ? (
          <>
            <Text accessibilityRole="header" className="text-[22px] font-semibold leading-[28px] text-foreground">{event ? "Confirm this change" : "Confirm this event"}</Text>
            <Text className="text-[15px] leading-[20px] text-muted-foreground">This is exactly what will be written to Google Calendar. Nothing else on the event is touched.</Text>
            <View className="gap-inline rounded-card bg-card p-inset">
              {lines.map((l) => (
                <Text key={l} className="text-[15px] leading-[21px] text-foreground">
                  {l}
                </Text>
              ))}
            </View>
            {clashes.length ? (
              <View accessibilityRole="alert" className="gap-inline">
                <Text className="text-[15px] font-semibold leading-[20px] text-foreground">This overlaps other events. Nothing was written.</Text>
                {clashes.map((c) => (
                  <Text key={`${c.title}${c.when}`} className="text-[15px] leading-[20px] text-foreground">
                    {c.title} · {c.when}
                  </Text>
                ))}
              </View>
            ) : null}
            {problems.map((x) => (
              <Text key={x} accessibilityRole="alert" className="text-[15px] leading-[20px] text-destructive">
                {x}
              </Text>
            ))}
            {note ? (
              <Text accessibilityRole="alert" className="text-[15px] leading-[20px] text-foreground">
                {note}
              </Text>
            ) : null}
            {clashes.length ? (
              <Btn kind="danger" label={busy ? "Working…" : event ? "Move it anyway" : "Create it anyway"} disabled={busy} onPress={() => void write(true)} />
            ) : (
              <Btn kind="primary" label={busy ? "Working…" : event ? "Confirm change" : "Confirm and create"} disabled={busy} onPress={() => void write(false)} />
            )}
            <Btn label="Back to edit" disabled={busy} onPress={() => (setLines(null), setClashes([]))} />
          </>
        ) : (
          <>
            <Text className="text-[15px] leading-[20px] text-muted-foreground">Nothing is written to Google Calendar until you review the change and confirm it. Times are in {tz}.</Text>
            {!event && cals && cals.length > 1 ? (
              <View>
                <Text className="text-[13px] leading-[18px] text-muted-foreground">Calendar</Text>
                {cals.map((c) => (
                  <Tick key={c.id} label={`${c.name}${c.primary ? " (main)" : ""}`} value={calendarId === c.id} onChange={() => setCalendarId(c.id)} />
                ))}
              </View>
            ) : null}
            <Field label="Title" value={title} onChangeText={setTitle} maxLength={200} />
            <View className="flex-row gap-item">
              <View className="flex-[3]">
                <Field label="Start date (YYYY-MM-DD)" value={sDate} onChangeText={setSDate} autoCapitalize="none" autoCorrect={false} keyboardType="numbers-and-punctuation" />
              </View>
              <View className="flex-[2]">
                <Field label="Time (HH:MM)" value={sTime} onChangeText={setSTime} autoCapitalize="none" autoCorrect={false} keyboardType="numbers-and-punctuation" />
              </View>
            </View>
            <View className="flex-row gap-item">
              <View className="flex-[3]">
                <Field label="End date (YYYY-MM-DD)" value={eDate} onChangeText={setEDate} autoCapitalize="none" autoCorrect={false} keyboardType="numbers-and-punctuation" />
              </View>
              <View className="flex-[2]">
                <Field label="Time (HH:MM)" value={eTime} onChangeText={setETime} autoCapitalize="none" autoCorrect={false} keyboardType="numbers-and-punctuation" />
              </View>
            </View>
            <Field label="Location (optional)" value={location} onChangeText={setLocation} maxLength={300} />
            <Field label="Guests (optional)" value={guests} onChangeText={setGuests} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" placeholder="name@company.com, another@company.com" />
            {hasGuests ? <Tick label="Have Google email the guests about this. Left unticked, nobody is emailed, but the event still appears on guests' calendars." value={notify} onChange={setNotify} /> : null}
            {!event ? (
              <View className="gap-inline">
                <Text className="text-[13px] leading-[18px] text-muted-foreground">Repeats</Text>
                <View className="flex-row flex-wrap gap-inline">
                  {REPEATS.map((r) => (
                    <Pressable key={r.id} accessibilityRole="button" accessibilityState={{ selected: repeat === r.id }} accessibilityLabel={`Repeats: ${r.label}`} onPress={() => setRepeat(r.id)} className={cn("min-h-[44px] items-center justify-center rounded-full px-margin active:opacity-80", repeat === r.id ? "bg-foreground" : "bg-secondary")}>
                      <Text className={cn("text-[15px]", repeat === r.id ? "text-background" : "text-foreground")}>{r.label}</Text>
                    </Pressable>
                  ))}
                </View>
                {repeat !== "none" ? <Field label="Number of times (2 to 100)" value={count} onChangeText={setCount} keyboardType="number-pad" maxLength={3} /> : null}
              </View>
            ) : event.recurring ? (
              <Text className="text-[13px] leading-[18px] text-muted-foreground">This is one occurrence of a repeating event. Your edit changes only this occurrence.</Text>
            ) : null}
            <Field label="Notes (optional)" value={notes} onChangeText={setNotes} multiline maxLength={2000} className="min-h-[88px]" />
            {problems.map((x) => (
              <Text key={x} accessibilityRole="alert" className="text-[15px] leading-[20px] text-destructive">
                {x}
              </Text>
            ))}
            {note ? (
              <Text accessibilityRole="alert" className="text-[15px] leading-[20px] text-foreground">
                {note}
              </Text>
            ) : null}
            <Btn kind="primary" label={busy ? "Checking…" : "Review"} disabled={busy || (!event && !calendarId)} onPress={() => void review()} />
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
