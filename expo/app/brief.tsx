import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, Pressable, SectionList, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Btn, Tick } from "@/components/silicon/Controls";
import { briefMe, getBriefSources, setBriefSources, type BriefMeOutput, type GetBriefSourcesOutput } from "@/lib/api.gen";
import { deviceTz } from "@/lib/time";

type Line = BriefMeOutput["priorities"][number];
const SITE = "https://momentum-leap.lovable.app";

function checked(iso: string | null) {
  if (!iso) return "Not checked yet";
  const d = new Date(iso);
  return `Checked ${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })} at ${d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`;
}

/** The person's brief, built when they ask. Sources are their own choice; nothing here sends or saves anything. */
export default function Brief() {
  const insets = useSafeAreaInsets();
  const [sources, setSources] = useState<GetBriefSourcesOutput | null>(null);
  const [failed, setFailed] = useState(false);
  const [brief, setBrief] = useState<BriefMeOutput | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);

  const build = async () => {
    setBusy(true);
    setNote(null);
    try {
      setBrief(await briefMe({ tz: deviceTz() }));
    } catch {
      setNote("The brief couldn't be built just now. Nothing was read or changed.");
    } finally {
      setBusy(false);
    }
  };
  const load = () => {
    setFailed(false);
    getBriefSources()
      .then((s) => {
        setSources(s);
        if (s.sources.some((x) => x.on)) {
          if (s.autoRefresh) void build();
        } else setChoosing(true);
      })
      .catch(() => setFailed(true));
  };
  useEffect(load, []);

  const change = async (key: string, on: boolean, autoRefresh?: boolean) => {
    if (!sources) return;
    const before = sources;
    const next = { ...sources, autoRefresh: autoRefresh ?? sources.autoRefresh, sources: sources.sources.map((s) => (s.key === key ? { ...s, on } : s)) };
    setSources(next);
    try {
      setSources(await setBriefSources({ on: next.sources.filter((s) => s.on).map((s) => s.key), autoRefresh: next.autoRefresh }));
    } catch {
      setSources(before);
      setNote("That choice wasn't saved. Try again.");
    }
  };

  const anyOn = sources?.sources.some((s) => s.on) === true;
  const sections = brief
    ? [
        { title: "Priorities", data: brief.priorities },
        { title: "Clashes", data: brief.conflicts },
        { title: "Commitments ahead", data: brief.commitments },
        { title: "Suggested next steps", data: brief.nextSteps },
      ].filter((s) => s.data.length)
    : [];

  const header = (
    <View className="gap-stack pb-stack">
      {failed ? (
        <View className="items-start gap-item">
          <Text className="text-[17px] leading-[22px] text-foreground">Your choices couldn't be loaded.</Text>
          <Btn label="Try again" onPress={load} />
        </View>
      ) : !sources ? (
        <View className="gap-stack" accessibilityLabel="Loading">
          <View className="h-[20px] w-2/3 rounded-control bg-secondary" />
          <View className="h-[120px] rounded-control bg-secondary" />
        </View>
      ) : (
        <>
          <Text className="text-[15px] leading-[20px] text-muted-foreground">
            Built when you ask, from the sources you switch on, with fixed rules. Not sent to a language model, not saved, and never run in the background.
          </Text>
          <Btn label={busy ? "Checking…" : brief ? "Check again" : "Brief me"} kind="primary" disabled={busy || !anyOn} onPress={() => void build()} />
          {!anyOn ? <Text className="text-[15px] leading-[20px] text-foreground">No sources are switched on yet. Choose at least one below.</Text> : null}
          {note ? <Text accessibilityLiveRegion="polite" className="text-[15px] leading-[20px] text-foreground">{note}</Text> : null}
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: choosing }} onPress={() => setChoosing((v) => !v)} className="min-h-[44px] justify-center active:opacity-70">
            <Text className="text-[17px] text-primary">{choosing ? "Hide sources" : "Choose sources"}</Text>
          </Pressable>
          {choosing ? (
            <View>
              {sources.sources.map((s) => (
                <View key={s.key} className="pb-inline">
                  <Tick label={s.name} value={s.on} onChange={(v) => void change(s.key, v)} />
                  <Text className="pl-[36px] text-[13px] leading-[18px] text-muted-foreground">{s.reads}</Text>
                </View>
              ))}
              <Tick label="Refresh when I open this screen" value={sources.autoRefresh} onChange={(v) => void change("", false, v)} />
              <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(`${SITE}/connections#context`)} className="min-h-[44px] justify-center active:opacity-70">
                <Text className="text-[15px] leading-[20px] text-primary">Gmail labels, chosen documents and imports are set on the website</Text>
              </Pressable>
            </View>
          ) : null}
          {brief ? (
            <View className="gap-inline pt-stack">
              <Text className="text-[20px] font-semibold leading-[25px] text-foreground">{brief.headline}</Text>
              <Text className="text-[13px] leading-[18px] text-muted-foreground">
                {checked(brief.checkedAt)}
                {brief.partial ? " · Some sources couldn't be read, so this is a partial brief." : ""}
              </Text>
            </View>
          ) : (
            <Text className="text-[13px] leading-[18px] text-muted-foreground">{checked(sources.lastCheckedAt)}</Text>
          )}
        </>
      )}
    </View>
  );

  const footer = brief ? (
    <View className="gap-inline pt-group">
      <Text className="text-[15px] font-semibold leading-[20px] text-foreground">Sources checked</Text>
      {brief.sources.map((s) => (
        <Text key={s.name} className="text-[15px] leading-[20px] text-muted-foreground">
          {s.name}: {s.status}
          {s.count ? ` (${s.count})` : ""}
          {s.note ? ` · ${s.note}` : ""}
        </Text>
      ))}
    </View>
  ) : undefined;

  return (
    <SectionList<Line>
      className="flex-1 bg-background"
      sections={sections}
      keyExtractor={(item, i) => `${i}-${item.text}`}
      stickySectionHeadersEnabled={false}
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 32, width: "100%", maxWidth: 768, alignSelf: "center" }}
      ListHeaderComponent={header}
      ListFooterComponent={footer}
      renderSectionHeader={({ section }) => (
        <Text accessibilityRole="header" className="pb-inline pt-group text-[15px] font-semibold leading-[20px] text-foreground">
          {section.title}
        </Text>
      )}
      renderItem={({ item }) => (
        <View className="gap-[2px] py-inline">
          <Text className="text-[17px] leading-[22px] text-foreground">{item.text}</Text>
          <Text className="text-[15px] leading-[20px] text-muted-foreground">{item.why}</Text>
          <Text className="text-[13px] leading-[18px] text-muted-foreground">Source: {item.cites.map((c) => `${c.label}${c.date ? `, ${c.date}` : ""}`).join("; ")}</Text>
          {item.draft ? (
            <Pressable accessibilityRole="button" accessibilityHint="Opens chat with this text ready to edit. It is not sent." onPress={() => router.dismissTo({ pathname: "/", params: { draft: item.draft as string } })} className="min-h-[44px] justify-center active:opacity-70">
              <Text className="text-[17px] text-primary">Put this in the message box</Text>
            </Pressable>
          ) : null}
        </View>
      )}
    />
  );
}
