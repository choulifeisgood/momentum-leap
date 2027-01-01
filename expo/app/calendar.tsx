import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Linking, Platform, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Btn, Field, Tick } from "@/components/silicon/Controls";
import { Sheet } from "@/components/silicon/Sheet";
import { cancelCalendarEvent, listCalendarEvents, type ListCalendarEventsOutput } from "@/lib/api.gen";
import { CAL_STATE_TEXT } from "@/lib/calendar";
import { dayKey, deviceTz } from "@/lib/time";
import { cn } from "@/lib/utils";

type Ev = ListCalendarEventsOutput["events"][number];
const SITE = "https://momentum-leap.lovable.app";
const RANGES = [1, 7, 30] as const;

/** The person's real Google calendars and events. Cancelling needs a confirmation that names the event. */
export default function Calendar() {
  const insets = useSafeAreaInsets();
  const [data, setData] = useState<ListCalendarEventsOutput | null>(null);
  const [failed, setFailed] = useState(false);
  const [from, setFrom] = useState(dayKey(new Date()));
  const [days, setDays] = useState<number>(7);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [open, setOpen] = useState<Ev | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [series, setSeries] = useState(false);
  const [notify, setNotify] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const turn = useRef(0);

  const load = useCallback(
    async (over?: { from?: string; days?: number; q?: string; picked?: string[] }) => {
      const f = over?.from ?? from;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return;
      const mine = ++turn.current;
      setFailed(false);
      try {
        const r = await listCalendarEvents({ calendarIds: over?.picked ?? picked, from: f, days: over?.days ?? days, q: (over?.q ?? q).trim(), tz: deviceTz() });
        // A slower earlier request must not replace the newer one.
        if (mine === turn.current) setData(r);
      } catch {
        if (mine === turn.current) setFailed(true);
      }
    },
    [from, days, q, picked],
  );
  useFocusEffect(
    useCallback(() => {
      void load();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const calendars = data?.calendars ?? [];
  const shown = picked.length ? picked : calendars.filter((c) => c.primary).map((c) => c.id);
  const toggle = (id: string) => {
    const next = shown.includes(id) ? shown.filter((x) => x !== id) : [...shown, id];
    setPicked(next);
    void load({ picked: next });
  };
  const close = () => {
    if (busy) return;
    setOpen(null);
    setCancelling(false);
    setNote(null);
  };

  const cancel = async () => {
    if (!open) return;
    setBusy(true);
    setNote(null);
    try {
      const r = await cancelCalendarEvent({ calendarId: open.calendarId, eventId: open.id, etag: open.etag, series, notify, confirmed: true });
      if (r.state !== "ok" && r.state !== "gone") return void setNote(r.problems[0] ?? CAL_STATE_TEXT[r.state] ?? "Google Calendar could not be reached. Nothing was changed.");
      setOpen(null);
      setCancelling(false);
      await load();
    } catch {
      setNote("The connection dropped. Reload the list to see whether it was cancelled before trying again.");
    } finally {
      setBusy(false);
    }
  };

  const header = (
    <View className="gap-item pb-stack">
      <View className="flex-row gap-item">
        <View className="flex-1">
          <Field label="From (YYYY-MM-DD)" value={from} onChangeText={setFrom} onSubmitEditing={() => void load()} autoCapitalize="none" autoCorrect={false} keyboardType="numbers-and-punctuation" returnKeyType="search" />
        </View>
        <View className="flex-[2]">
          <Field label="Search these dates" value={q} onChangeText={setQ} onSubmitEditing={() => void load()} returnKeyType="search" placeholder="Title, guest or place" maxLength={120} />
        </View>
      </View>
      <View className="flex-row flex-wrap gap-inline">
        {RANGES.map((n) => (
          <Pressable key={n} accessibilityRole="button" accessibilityState={{ selected: days === n }} accessibilityLabel={`Show ${n} day${n === 1 ? "" : "s"}`} onPress={() => (setDays(n), void load({ days: n }))} className={cn("min-h-[44px] min-w-[44px] items-center justify-center rounded-full px-margin active:opacity-80", days === n ? "bg-foreground" : "bg-secondary")}>
            <Text className={cn("text-[15px]", days === n ? "text-background" : "text-foreground")}>{n === 1 ? "1 day" : `${n} days`}</Text>
          </Pressable>
        ))}
      </View>
      {calendars.length > 1 ? (
        <View>
          <Text className="text-[13px] leading-[18px] text-muted-foreground">Calendars shown</Text>
          {calendars.map((c) => (
            <Tick key={c.id} label={`${c.name}${c.canWrite ? "" : " (view only)"}`} value={shown.includes(c.id)} onChange={() => toggle(c.id)} />
          ))}
        </View>
      ) : null}
      {data?.unavailable.length ? <Text accessibilityRole="alert" className="text-[15px] leading-[20px] text-foreground">Could not load: {data.unavailable.join(", ")}. The other calendars are shown.</Text> : null}
    </View>
  );

  const state = data?.state;
  const empty =
    failed || (state && state !== "ok") ? (
      <View className="items-start gap-item pt-stack">
        <Text accessibilityRole="alert" className="text-[17px] leading-[22px] text-foreground">
          {state === "none" ? "Google Calendar is not connected for your account." : state === "reconnect" ? "Your Google Calendar access needs to be renewed." : "Your calendar couldn't be loaded."}
        </Text>
        {state === "none" || state === "reconnect" ? (
          <>
            <Text className="text-[15px] leading-[20px] text-muted-foreground">Connect it once on the Silicon AI website under Calendar. It then works here with the same account. Blocks you plan here stay private until then.</Text>
            <Btn kind="primary" label="Open the website" onPress={() => void Linking.openURL(`${SITE}/calendar`).catch(() => undefined)} />
          </>
        ) : (
          <Btn label="Try again" onPress={() => void load()} />
        )}
      </View>
    ) : data ? (
      <Text className="pt-stack text-[15px] leading-[20px] text-muted-foreground">{q.trim() ? "No events match that search in these dates." : "No events in these dates. Add event creates one in your Google Calendar after you confirm it."}</Text>
    ) : (
      <View className="gap-item pt-stack">
        {[0, 1, 2].map((i) => (
          <View key={i} className="h-[56px] rounded-card bg-muted" />
        ))}
      </View>
    );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={Platform.OS === "ios" ? 96 : 0}>
      <FlatList
        className="flex-1 bg-background"
        data={state === "ok" ? data?.events ?? [] : []}
        keyExtractor={(e) => `${e.calendarId}:${e.id}`}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 96, width: "100%", maxWidth: 768, alignSelf: "center" }}
        ListHeaderComponent={state === "ok" ? header : undefined}
        ListEmptyComponent={empty}
        ItemSeparatorComponent={() => <View className="h-hairline bg-border" />}
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" accessibilityLabel={`${item.title}, ${item.when}`} onPress={() => (setSeries(false), setNotify(false), setOpen(item))} className="min-h-[60px] justify-center py-stack active:opacity-70">
            <Text numberOfLines={1} className="text-[17px] leading-[22px] text-foreground">
              {item.title}
            </Text>
            <Text numberOfLines={2} className="text-[13px] leading-[18px] text-muted-foreground">
              {[item.when, item.calendarName, item.recurring ? "repeats" : "", item.guests.length ? `${item.guests.length} guest${item.guests.length === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ")}
            </Text>
          </Pressable>
        )}
      />
      {state === "ok" ? (
        <View style={{ position: "absolute", left: 0, right: 0, bottom: insets.bottom + 12 }} className="items-center px-margin" pointerEvents="box-none">
          <Pressable accessibilityRole="button" accessibilityLabel="Add event" onPress={() => router.push("/event")} className="min-h-[50px] w-full max-w-[420px] items-center justify-center rounded-full bg-foreground active:opacity-80">
            <Text className="text-[17px] font-semibold text-background">Add event</Text>
          </Pressable>
        </View>
      ) : null}

      <Sheet open={!!open} onClose={close}>
        {open ? (
          <View className="gap-item px-stack pb-stack">
            <Text accessibilityRole="header" className="text-[20px] font-semibold leading-[25px] text-foreground">
              {cancelling ? "Cancel this event?" : open.title}
            </Text>
            <Text className="text-[15px] leading-[20px] text-muted-foreground">
              {cancelling ? `${open.title}\n` : ""}
              {open.when} · {open.calendarName}
              {open.location ? `\n${open.location}` : ""}
              {open.guests.length ? `\nGuests: ${open.guests.join(", ")}` : ""}
            </Text>
            {cancelling ? (
              <>
                <Text className="text-[15px] leading-[20px] text-foreground">It is removed from Google Calendar. This cannot be undone from Silicon AI.</Text>
                {open.inSeries ? <Tick label="Cancel every occurrence of this repeating event, not only this one" value={series} onChange={setSeries} /> : null}
                {open.guests.length ? <Tick label="Have Google email the guests that it is cancelled" value={notify} onChange={setNotify} /> : null}
                {note ? (
                  <Text accessibilityRole="alert" className="text-[15px] leading-[20px] text-foreground">
                    {note}
                  </Text>
                ) : null}
                <Btn kind="danger" label={busy ? "Cancelling…" : series ? "Cancel whole series" : "Cancel event"} disabled={busy} onPress={() => void cancel()} />
                <Btn label="Keep event" disabled={busy} onPress={() => setCancelling(false)} />
              </>
            ) : open.canEdit ? (
              <>
                <Btn
                  kind="primary"
                  label="Edit or move"
                  onPress={() => {
                    const e = open;
                    setOpen(null);
                    router.push({ pathname: "/event", params: { e: JSON.stringify(e) } });
                  }}
                />
                <Btn label="Cancel event…" onPress={() => setCancelling(true)} />
              </>
            ) : (
              <Text className="text-[15px] leading-[20px] text-foreground">You can view this event but not change it.</Text>
            )}
          </View>
        ) : null}
      </Sheet>
    </KeyboardAvoidingView>
  );
}
