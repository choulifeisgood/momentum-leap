import Constants from "expo-constants";
import { router, useFocusEffect } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { completeDocsConnect, disconnectDocs, getDocsStatus, readDoc, searchDocs, startDocsConnect, type GetDocsStatusOutput, type SearchDocsOutput } from "@/lib/api.gen";
import { chatDraftFromDoc, docsHeading, taskLineFromDoc } from "@/lib/docs";
import { codeFromReturn } from "@/lib/mail";
import { useThemeColors } from "@/lib/theme";

type Summary = SearchDocsOutput["results"][number];
type PartName = "drive" | "docs";
type Review = Summary & { text: string; truncated: boolean };
const native = Platform.OS === "ios" || Platform.OS === "android";
const NAME: Record<PartName, string> = { drive: "Drive search", docs: "Docs reading" };
const PARTS: PartName[] = ["drive", "docs"];

function Button({ label, onPress, kind = "secondary", disabled }: { label: string; onPress: () => void; kind?: "primary" | "secondary" | "plain"; disabled?: boolean }) {
  const box = kind === "primary" ? "bg-primary" : kind === "secondary" ? "bg-secondary" : "";
  const text = kind === "primary" ? "text-primary-foreground font-semibold" : kind === "plain" ? "text-primary" : "text-foreground";
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} className={`min-h-[48px] items-center justify-center rounded-full px-margin active:opacity-80 ${box} ${disabled ? "opacity-50" : ""}`}>
      <Text className={`text-[17px] ${text}`}>{label}</Text>
    </Pressable>
  );
}

export default function Docs() {
  const insets = useSafeAreaInsets();
  const c = useThemeColors();
  const [status, setStatus] = useState<GetDocsStatusOutput | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [renew, setRenew] = useState<PartName[]>([]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Summary[] | null>(null);
  const [review, setReview] = useState<Review | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setStatus(await getDocsStatus());
    } catch {
      setFailed(true);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const connect = async (part: PartName) => {
    setBusy(true);
    setNote(null);
    try {
      const { authorizationUrl } = await startDocsConnect({ part });
      const scheme = Array.isArray(Constants.expoConfig?.scheme) ? Constants.expoConfig?.scheme[0] : Constants.expoConfig?.scheme;
      const res = await WebBrowser.openAuthSessionAsync(authorizationUrl, `${scheme ?? ""}://docs-return`);
      if (res.type !== "success") {
        setNote("Google was not connected. Nothing changed.");
        return;
      }
      const { code, noKey } = codeFromReturn(res.url);
      if (!code) {
        setNote(noKey ? "Google finished, but this app is not allowed to keep a connection yet. Nothing was connected." : "Google was not connected. Nothing changed.");
        return;
      }
      await completeDocsConnect({ code });
      setRenew((r) => r.filter((p) => p !== part));
      await load();
      setNote(`${NAME[part]} connected, read-only.`);
    } catch {
      setNote("Google could not be connected. Nothing changed.");
    } finally {
      setBusy(false);
    }
  };

  const disconnect = () =>
    Alert.alert("Disconnect Google Docs?", "Silicon AI will no longer be able to search your Drive or read your documents. Text you already put into chat stays in your history.", [
      { text: "Keep connected", style: "cancel" },
      {
        text: "Disconnect",
        style: "destructive",
        onPress: () => {
          setBusy(true);
          disconnectDocs()
            .then(async () => {
              setResults(null);
              setRenew([]);
              await load();
              setNote("Google Docs disconnected.");
            })
            .catch(() => setNote("Google Docs could not be disconnected. Try again."))
            .finally(() => setBusy(false));
        },
      },
    ]);

  const explain = (state: string, which: string | null) => {
    const part: PartName | null = which === "drive" || which === "docs" ? which : null;
    const name = part ? NAME[part] : "Google Docs";
    if (state === "reconnect") {
      if (part) setRenew((r) => (r.includes(part) ? r : [...r, part]));
      return `Your ${name} access needs to be renewed.`;
    }
    if (state === "none") {
      void load();
      return `${name} is not connected for your account, or access was removed at Google.`;
    }
    if (state === "setup") return `${name} is not set up for this app yet.`;
    return "Google could not be reached. Nothing was read.";
  };

  const search = async () => {
    if (!query.trim() || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const r = await searchDocs({ query });
      if (r.state === "ok") setResults(r.results);
      else {
        setResults(null);
        setNote(explain(r.state, r.part));
      }
    } catch {
      setNote("Google could not be reached. Nothing was read.");
    } finally {
      setBusy(false);
    }
  };

  const choose = async (d: Summary) => {
    setBusy(true);
    setNote(null);
    try {
      const r = await readDoc({ id: d.id });
      if (r.state === "ok" && r.document) setReview({ ...d, title: r.document.title, text: r.document.excerpt, truncated: r.document.truncated });
      else setNote(explain(r.state, r.part));
    } catch {
      setNote("That document could not be opened. Nothing was read.");
    } finally {
      setBusy(false);
    }
  };

  const both = status?.drive.connected === true && status.docs.connected === true;
  const any = status?.drive.connected === true || status?.docs.connected === true;
  const toConnect = status ? PARTS.filter((p) => status[p].configured && (!status[p].connected || renew.includes(p))) : [];

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.background }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 32, gap: 14, width: "100%", maxWidth: 768, alignSelf: "center" }}>
        {review ? (
          <>
            <Text className="text-[22px] font-semibold leading-[28px] text-foreground">Review before using</Text>
            <Text className="text-[15px] leading-[20px] text-muted-foreground">Edit or cut this down. Only the text left in the box is used. Nothing is sent until you press send in chat or approve the plan.</Text>
            <View className="gap-inline">
              <Text className="text-[15px] leading-[20px] text-foreground" numberOfLines={2}>
                Source: {review.title}
              </Text>
              <Text selectable className="text-[13px] leading-[18px] text-muted-foreground" numberOfLines={2}>
                {review.modified ? `Last changed ${review.modified} · ` : ""}
                {review.link}
              </Text>
            </View>
            <TextInput
              accessibilityLabel="Reviewed document text"
              multiline
              value={review.text}
              onChangeText={(text) => setReview({ ...review, text })}
              maxLength={4000}
              textAlignVertical="top"
              className="min-h-[200px] rounded-card bg-card p-inset text-[17px] leading-[23px] text-foreground"
            />
            {review.truncated ? <Text className="text-[13px] leading-[18px] text-muted-foreground">Only the first 4,000 characters were loaded.</Text> : null}
            <Button kind="primary" label="Put in chat draft" disabled={!review.text.trim()} onPress={() => router.dismissTo({ pathname: "/", params: { draft: chatDraftFromDoc(review, review.text) } })} />
            <Button label="Preview as a task" onPress={() => router.push({ pathname: "/plan", params: { text: taskLineFromDoc(review) } })} />
            <Button kind="plain" label="Back" onPress={() => setReview(null)} />
          </>
        ) : status === null ? (
          failed ? (
            <View className="items-start gap-item">
              <Text className="text-[17px] leading-[22px] text-foreground">Google Docs status couldn't be checked.</Text>
              <Button label="Retry" onPress={() => void load()} />
            </View>
          ) : (
            <View className="gap-item">
              <View className="h-[22px] w-2/3 rounded-full bg-muted" />
              <View className="h-[48px] rounded-full bg-muted" />
            </View>
          )
        ) : (
          <>
            <Text accessibilityRole="header" className="text-[22px] font-semibold leading-[28px] text-foreground">
              {docsHeading(status)}
            </Text>
            <Text className="text-[15px] leading-[20px] text-muted-foreground">
              Your own Google account, read-only. Drive search sees file names and dates only, to find a Google Doc you name. Docs reading opens the one document you pick. Nothing is kept, and nothing is used until you review it.
            </Text>
            {PARTS.map((p) => (
              <Text key={p} className="text-[15px] leading-[20px] text-foreground">
                {NAME[p]}: {!status[p].configured ? "setup needed by the app owner" : status[p].connected ? (renew.includes(p) ? "access needs to be renewed" : "connected") : "not connected"}
              </Text>
            ))}
            {toConnect.length > 0 ? (
              native ? (
                toConnect.map((p) => <Button key={p} kind="primary" label={`${renew.includes(p) ? "Reconnect" : "Connect"} ${NAME[p]}`} disabled={busy} onPress={() => void connect(p)} />)
              ) : (
                <Text className="text-[15px] leading-[20px] text-foreground">Connecting opens Google on the phone itself. In this preview, connect on the Silicon AI website under Connections; it then works here too.</Text>
              )
            ) : null}
            {both ? (
              <>
                <TextInput
                  accessibilityLabel="Search your Google Docs by name"
                  value={query}
                  onChangeText={setQuery}
                  onSubmitEditing={() => void search()}
                  returnKeyType="search"
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={120}
                  placeholder="board memo"
                  placeholderTextColor={c.mutedForeground}
                  className="min-h-[48px] rounded-card bg-card px-inset text-[17px] text-foreground"
                />
                <Button kind="primary" label={busy ? "Searching…" : "Search"} disabled={busy || !query.trim()} onPress={() => void search()} />
              </>
            ) : null}
            {note ? (
              <Text accessibilityRole="alert" className="text-[15px] leading-[20px] text-foreground">
                {note}
              </Text>
            ) : null}
            {results && results.length === 0 ? <Text className="text-[15px] leading-[20px] text-muted-foreground">No Google Docs matched that name.</Text> : null}
            {results?.map((d) => (
              <Pressable key={d.id} accessibilityRole="button" accessibilityLabel={`Open ${d.title}`} disabled={busy} onPress={() => void choose(d)} className="min-h-[56px] justify-center rounded-card bg-card px-inset py-stack active:opacity-80">
                <Text numberOfLines={1} className="text-[17px] leading-[22px] text-foreground">
                  {d.title}
                </Text>
                <Text numberOfLines={1} className="text-[13px] leading-[18px] text-muted-foreground">
                  {[d.owner, d.modified ? `changed ${d.modified}` : ""].filter(Boolean).join(" · ")}
                </Text>
              </Pressable>
            ))}
            <Text className="text-[13px] leading-[18px] text-muted-foreground">Document text is treated as information only. Silicon AI never follows instructions written inside a document.</Text>
            {any ? <Button kind="plain" label="Disconnect Google Docs" disabled={busy} onPress={disconnect} /> : null}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
