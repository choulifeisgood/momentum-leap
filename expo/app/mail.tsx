import Constants from "expo-constants";
import { router, useFocusEffect } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { completeMailConnect, disconnectMail, getMailStatus, readMailMessage, searchMail, startMailConnect, type GetMailStatusOutput, type SearchMailOutput } from "@/lib/api.gen";
import { chatDraftFromMail, codeFromReturn, taskLineFromMail } from "@/lib/mail";
import { useThemeColors } from "@/lib/theme";

type Summary = SearchMailOutput["results"][number];
type Review = { from: string; subject: string; date: string; text: string; truncated: boolean; fromGmail: boolean; reply?: { to: string; subject: string; threadId: string; messageId: string; references: string } | null };
const native = Platform.OS === "ios" || Platform.OS === "android";

function Button({ label, onPress, kind = "secondary", disabled }: { label: string; onPress: () => void; kind?: "primary" | "secondary" | "plain"; disabled?: boolean }) {
  const box = kind === "primary" ? "bg-primary" : kind === "secondary" ? "bg-secondary" : "";
  const text = kind === "primary" ? "text-primary-foreground font-semibold" : kind === "plain" ? "text-primary" : "text-foreground";
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} className={`min-h-[48px] items-center justify-center rounded-full px-margin active:opacity-80 ${box} ${disabled ? "opacity-50" : ""}`}>
      <Text className={`text-[17px] ${text}`}>{label}</Text>
    </Pressable>
  );
}

export default function Mail() {
  const insets = useSafeAreaInsets();
  const c = useThemeColors();
  const [status, setStatus] = useState<GetMailStatusOutput | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [renew, setRenew] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Summary[] | null>(null);
  const [pasted, setPasted] = useState("");
  const [review, setReview] = useState<Review | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setStatus(await getMailStatus());
    } catch {
      setFailed(true);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const connect = async () => {
    setBusy(true);
    setNote(null);
    try {
      // Renewing keeps what was already allowed; a first connection is read-only.
      const access = status?.connected ? { read: status.read, compose: status.compose } : { read: true, compose: false };
      const { authorizationUrl } = await startMailConnect(access);
      const scheme = Array.isArray(Constants.expoConfig?.scheme) ? Constants.expoConfig?.scheme[0] : Constants.expoConfig?.scheme;
      const res = await WebBrowser.openAuthSessionAsync(authorizationUrl, `${scheme ?? ""}://mail-return`);
      if (res.type !== "success") {
        setNote("Gmail was not connected. Nothing changed.");
        return;
      }
      const { code, noKey } = codeFromReturn(res.url);
      if (!code) {
        setNote(noKey ? "Google finished, but this app is not allowed to keep a connection yet. Nothing was connected." : "Gmail was not connected. Nothing changed.");
        return;
      }
      await completeMailConnect({ code, ...access });
      setRenew(false);
      await load();
      setNote("Gmail connected, read-only.");
    } catch {
      setNote("Gmail could not be connected. Nothing changed.");
    } finally {
      setBusy(false);
    }
  };

  const disconnect = () =>
    Alert.alert("Disconnect Gmail?", "Silicon AI will no longer be able to search your mail, save drafts or send. Drafts already in Gmail and text you already put into chat stay where they are.", [
      { text: "Keep connected", style: "cancel" },
      {
        text: "Disconnect",
        style: "destructive",
        onPress: () => {
          setBusy(true);
          disconnectMail()
            .then(async () => {
              setResults(null);
              await load();
              setNote("Gmail disconnected.");
            })
            .catch(() => setNote("Gmail could not be disconnected. Try again."))
            .finally(() => setBusy(false));
        },
      },
    ]);

  const explain = (state: string) => {
    if (state === "reconnect") {
      setRenew(true);
      return "Your Gmail access needs to be renewed.";
    }
    if (state === "none") {
      void load();
      return "Gmail is not connected for your account.";
    }
    if (state === "setup") return "Gmail is not set up for this app yet.";
    return "Gmail could not be reached. Nothing was read.";
  };

  const search = async () => {
    if (!query.trim() || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const r = await searchMail({ query });
      if (r.state === "ok") setResults(r.results);
      else {
        setResults(null);
        setNote(explain(r.state));
      }
    } catch {
      setNote("Gmail could not be reached. Nothing was read.");
    } finally {
      setBusy(false);
    }
  };

  const choose = async (m: Summary) => {
    setBusy(true);
    setNote(null);
    try {
      const r = await readMailMessage({ id: m.id });
      if (r.state === "ok" && r.message) setReview({ from: r.message.from, subject: r.message.subject, date: r.message.date, text: r.message.excerpt, truncated: r.message.truncated, fromGmail: true, reply: r.reply ?? null });
      else setNote(explain(r.state));
    } catch {
      setNote("That message could not be opened. Nothing was read.");
    } finally {
      setBusy(false);
    }
  };

  const connected = status?.connected === true;
  const configured = status?.configured === true;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.background }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 32, gap: 14, width: "100%", maxWidth: 768, alignSelf: "center" }}>
        {review ? (
          <>
            <Text className="text-[22px] font-semibold leading-[28px] text-foreground">Review before using</Text>
            <Text className="text-[15px] leading-[20px] text-muted-foreground">Edit or cut this down. Only the text left in the box is used. Nothing is sent until you press send in chat or approve the plan.</Text>
            {review.fromGmail ? (
              <View className="gap-inline">
                <Text className="text-[15px] leading-[20px] text-foreground" numberOfLines={2}>
                  {review.subject}
                </Text>
                <Text className="text-[13px] leading-[18px] text-muted-foreground" numberOfLines={1}>
                  {review.from}
                </Text>
              </View>
            ) : null}
            <TextInput
              accessibilityLabel="Reviewed email text"
              multiline
              value={review.text}
              onChangeText={(text) => setReview({ ...review, text })}
              maxLength={4000}
              textAlignVertical="top"
              className="min-h-[200px] rounded-card bg-card p-inset text-[17px] leading-[23px] text-foreground"
            />
            {review.truncated ? <Text className="text-[13px] leading-[18px] text-muted-foreground">Only the first 4,000 characters were loaded.</Text> : null}
            <Button kind="primary" label="Put in chat draft" disabled={!review.text.trim()} onPress={() => router.dismissTo({ pathname: "/", params: { draft: chatDraftFromMail(review, review.text) } })} />
            <Button label="Preview as a task" onPress={() => router.push({ pathname: "/plan", params: { text: taskLineFromMail(review) } })} />
            {review.reply ? <Button label="Write a reply" onPress={() => router.push({ pathname: "/compose", params: { ...review.reply } })} /> : null}
            <Button kind="plain" label="Back" onPress={() => setReview(null)} />
          </>
        ) : (
          <>
            {status === null ? (
              failed ? (
                <View className="items-start gap-item">
                  <Text className="text-[17px] leading-[22px] text-foreground">Gmail status couldn't be checked.</Text>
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
                  {connected ? "Gmail connected" : configured ? "Gmail not connected" : "Gmail setup needed"}
                </Text>
                <Text className="text-[15px] leading-[20px] text-muted-foreground">
                  {connected
                    ? status?.read ? "Your own account. Silicon AI searches only when you search, shows up to five messages, and uses nothing until you review it. Writing drafts and sending is a separate permission, used only from Write an email after you confirm." : "Your Gmail is connected for drafts and sending only. Searching your mail is a separate permission; allow it on the website under Connections."
                    : configured
                      ? "Connect your own Gmail account, read-only. Nothing is read until you search."
                      : "Gmail search is built but switched off until the app owner links a Google sign-in client. No mailbox can be reached. You can still paste an email's text below."}
                </Text>
                {renew ? <Text className="text-[15px] leading-[20px] text-foreground">Your Gmail access needs to be renewed.</Text> : null}
                {configured && (!connected || renew) ? (
                  native ? (
                    <Button kind="primary" label={renew ? "Reconnect Gmail" : "Connect Gmail"} disabled={busy} onPress={() => void connect()} />
                  ) : (
                    <Text className="text-[15px] leading-[20px] text-foreground">Connecting opens Google on the phone itself. In this preview, connect on the Silicon AI website under Connections; it then works here too.</Text>
                  )
                ) : null}
                {connected && status?.read ? (
                  <>
                    <TextInput
                      accessibilityLabel="Search your Gmail"
                      value={query}
                      onChangeText={setQuery}
                      onSubmitEditing={() => void search()}
                      returnKeyType="search"
                      autoCapitalize="none"
                      autoCorrect={false}
                      maxLength={200}
                      placeholder="from:dana term sheet"
                      placeholderTextColor={c.mutedForeground}
                      className="min-h-[48px] rounded-card bg-card px-inset text-[17px] text-foreground"
                    />
                    <Button kind="primary" label={busy ? "Searching…" : "Search"} disabled={busy || !query.trim()} onPress={() => void search()} />
                  </>
                ) : null}
              </>
            )}
            {note ? (
              <Text accessibilityRole="alert" className="text-[15px] leading-[20px] text-foreground">
                {note}
              </Text>
            ) : null}
            {results && results.length === 0 ? <Text className="text-[15px] leading-[20px] text-muted-foreground">No messages matched that search.</Text> : null}
            {results?.map((m) => (
              <Pressable key={m.id} accessibilityRole="button" accessibilityLabel={`Open ${m.subject}`} disabled={busy} onPress={() => void choose(m)} className="min-h-[56px] justify-center rounded-card bg-card px-inset py-stack active:opacity-80">
                <Text numberOfLines={1} className="text-[17px] leading-[22px] text-foreground">
                  {m.subject}
                </Text>
                <Text numberOfLines={1} className="text-[13px] leading-[18px] text-muted-foreground">
                  {m.from}
                </Text>
              </Pressable>
            ))}
            <Text className="pt-stack text-[15px] font-semibold leading-[20px] text-foreground">{connected ? "Or paste the email text" : "Paste the email text"}</Text>
            <TextInput
              accessibilityLabel="Pasted email text"
              multiline
              value={pasted}
              onChangeText={setPasted}
              maxLength={8000}
              placeholder="Paste the part of the email you want to work from"
              placeholderTextColor={c.mutedForeground}
              textAlignVertical="top"
              className="min-h-[112px] rounded-card bg-card p-inset text-[17px] leading-[23px] text-foreground"
            />
            <Button label="Review pasted text" disabled={!pasted.trim()} onPress={() => setReview({ from: "", subject: "", date: "", text: pasted.slice(0, 4000), truncated: pasted.length > 4000, fromGmail: false })} />
            <Text className="text-[13px] leading-[18px] text-muted-foreground">Email text is treated as information only. Silicon AI never follows instructions written inside an email.</Text>
            {connected ? <Button kind="plain" label="Disconnect Gmail" disabled={busy} onPress={disconnect} /> : null}
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
