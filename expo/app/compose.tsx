import Constants from "expo-constants";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useState } from "react";
import { KeyboardAvoidingView, Linking, Platform, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Btn, Field } from "@/components/silicon/Controls";
import { completeMailConnect, getMailStatus, saveMailDraft, sendMailDraft, startMailConnect, type GetMailStatusOutput } from "@/lib/api.gen";
import { codeFromReturn } from "@/lib/mail";

const native = Platform.OS === "ios" || Platform.OS === "android";
const STATE_TEXT: Record<string, string> = {
  setup: "Gmail is not set up for this app yet. Nothing was written.",
  none: "Gmail is not connected for your account. Nothing was written.",
  permission: "Silicon AI is not allowed to write drafts or send from your Gmail. Allow it first, or use your own mail app.",
  denied: "Google refused this for your account. Nothing was sent.",
  gone: "That draft is no longer in Gmail: it was already sent or was deleted there. Nothing was sent now.",
  invalid: "Gmail did not accept the draft. Check the addresses and try again.",
  error: "Gmail could not be reached. Nothing was sent.",
};
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

/** Write an email, save it to Gmail Drafts, and send it only after confirming the exact recipients and text. */
export default function Compose() {
  const insets = useSafeAreaInsets();
  const p = useLocalSearchParams<{ to?: string; subject?: string; threadId?: string; messageId?: string; references?: string }>();
  const reply = one(p.threadId) && one(p.messageId) ? { threadId: one(p.threadId), messageId: one(p.messageId), references: one(p.references) } : null;
  const [status, setStatus] = useState<GetMailStatusOutput | null>(null);
  const [to, setTo] = useState(one(p.to));
  const [cc, setCc] = useState("");
  const [bcc, setBcc] = useState("");
  const [subject, setSubject] = useState(one(p.subject));
  const [body, setBody] = useState("");
  const [more, setMore] = useState(false);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [savedAs, setSavedAs] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [sent, setSent] = useState<Array<{ label: string; value: string }> | null>(null);

  const load = useCallback(() => {
    getMailStatus()
      .then(setStatus)
      .catch(() => setNote("Gmail status couldn't be checked."));
  }, []);
  useFocusEffect(load);

  const draft = { to, cc, bcc, subject, body, reply };
  const fingerprint = JSON.stringify(draft);
  const canWrite = status?.connected === true && status.compose;

  const allow = async () => {
    setBusy(true);
    setNote(null);
    const access = { read: status?.read === true, compose: true };
    try {
      const { authorizationUrl } = await startMailConnect(access);
      const scheme = Array.isArray(Constants.expoConfig?.scheme) ? Constants.expoConfig?.scheme[0] : Constants.expoConfig?.scheme;
      const res = await WebBrowser.openAuthSessionAsync(authorizationUrl, `${scheme ?? ""}://mail-return`);
      const { code } = res.type === "success" ? codeFromReturn(res.url) : { code: null };
      if (!code) return void setNote("Gmail was not changed. Drafts and sending are still not allowed.");
      await completeMailConnect({ code, ...access });
      load();
      setNote("Drafts and sending allowed.");
    } catch {
      setNote("Gmail could not be connected. Nothing changed.");
    } finally {
      setBusy(false);
    }
  };

  const fail = (r: { state: string; problems: string[] }) => {
    setProblems(r.problems);
    if (r.state === "gone") setDraftId(null);
    setNote(r.problems.length ? null : (STATE_TEXT[r.state] ?? "Gmail could not be reached. Nothing was sent."));
  };

  const save = async (): Promise<string | null> => {
    setBusy(true);
    setNote(null);
    setProblems([]);
    try {
      const r = await saveMailDraft({ draft, draftId });
      if (r.state !== "ok" || !r.draftId) {
        fail(r);
        return null;
      }
      setDraftId(r.draftId);
      setSavedAs(fingerprint);
      setNote("Saved in your Gmail Drafts. Not sent.");
      return r.draftId;
    } catch {
      setNote("Gmail could not be reached. Nothing was written.");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const review = async () => {
    const missing = [!to.trim() && "Add at least one address in To.", !subject.trim() && "Add a subject.", !body.trim() && "Write the message."].filter((x): x is string => !!x);
    if (missing.length) return void setProblems(missing);
    const id = draftId && savedAs === fingerprint ? draftId : await save();
    if (id) {
      setNote(null);
      setConfirming(true);
    }
  };

  const send = async () => {
    if (!draftId) return;
    setBusy(true);
    try {
      const r = await sendMailDraft({ draft, draftId, confirmed: true });
      setConfirming(false);
      if (r.state !== "ok") return void fail(r);
      setSent(r.sent);
    } catch {
      setConfirming(false);
      setNote("The connection dropped while sending. Check your Gmail Sent folder before trying again.");
    } finally {
      setBusy(false);
    }
  };

  const mailto = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={Platform.OS === "ios" ? 96 : 0}>
      <ScrollView className="flex-1 bg-background" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 32, gap: 14, width: "100%", maxWidth: 768, alignSelf: "center" }}>
        {sent ? (
          <>
            <Text accessibilityRole="header" className="text-[22px] font-semibold leading-[28px] text-foreground">Email sent</Text>
            <Text className="text-[15px] leading-[20px] text-muted-foreground">Gmail accepted this message from your account.</Text>
            {sent.map((l) => (
              <Text key={l.label} className="text-[15px] leading-[20px] text-foreground">
                {l.label}: {l.value}
              </Text>
            ))}
            <Btn kind="primary" label="Done" onPress={() => router.back()} />
          </>
        ) : confirming ? (
          <>
            <Text accessibilityRole="header" className="text-[22px] font-semibold leading-[28px] text-foreground">Send this email now?</Text>
            <Text className="text-[15px] leading-[20px] text-muted-foreground">It is sent from your Gmail account to exactly these people. This cannot be undone.</Text>
            <View className="gap-inline rounded-card bg-card p-inset">
              <Text className="text-[15px] leading-[20px] text-foreground">To: {to}</Text>
              {cc.trim() ? <Text className="text-[15px] leading-[20px] text-foreground">Cc: {cc}</Text> : null}
              {bcc.trim() ? <Text className="text-[15px] leading-[20px] text-foreground">Bcc: {bcc}</Text> : null}
              <Text className="text-[15px] font-semibold leading-[20px] text-foreground">Subject: {subject}</Text>
              {reply ? <Text className="text-[13px] leading-[18px] text-muted-foreground">Sent as a reply in the original conversation</Text> : null}
              <Text selectable className="pt-stack text-[15px] leading-[21px] text-foreground">{body}</Text>
            </View>
            <Btn kind="primary" label={busy ? "Sending…" : "Send now"} disabled={busy} onPress={() => void send()} />
            <Btn label="Keep editing" disabled={busy} onPress={() => setConfirming(false)} />
          </>
        ) : (
          <>
            <Text className="text-[15px] leading-[20px] text-muted-foreground">Nothing is sent until you review the exact recipients and text and press Send now.</Text>
            {status && !canWrite ? (
              <View className="gap-item rounded-card bg-card p-inset">
                <Text className="text-[15px] leading-[20px] text-foreground">
                  {!status.configured
                    ? "Gmail is not set up for this app yet. You can still write the email and open it in your mail app."
                    : status.connected
                      ? "Your Gmail is connected for reading only. Saving drafts and sending is a separate permission."
                      : "To save drafts and send from here, connect your own Gmail for drafts and sending."}
                </Text>
                {status.configured ? (
                  native ? (
                    <Btn kind="primary" label="Allow drafts and sending" disabled={busy} onPress={() => void allow()} />
                  ) : (
                    <Text className="text-[15px] leading-[20px] text-muted-foreground">Allowing opens Google on the phone itself. In this preview, allow it on the Silicon AI website under Connections; it then works here too.</Text>
                  )
                ) : null}
              </View>
            ) : null}
            <Field label="To" value={to} onChangeText={setTo} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" placeholder="name@company.com" />
            {more ? (
              <>
                <Field label="Cc" value={cc} onChangeText={setCc} autoCapitalize="none" autoCorrect={false} />
                <Field label="Bcc" value={bcc} onChangeText={setBcc} autoCapitalize="none" autoCorrect={false} />
              </>
            ) : (
              <Btn kind="plain" label="Add Cc or Bcc" onPress={() => setMore(true)} />
            )}
            <Field label="Subject" value={subject} onChangeText={setSubject} maxLength={250} />
            <Field label="Message" value={body} onChangeText={setBody} multiline maxLength={20000} className="min-h-[180px]" />
            {reply ? <Text className="text-[13px] leading-[18px] text-muted-foreground">This will be sent as a reply in the original conversation.</Text> : null}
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
            <Btn kind="primary" label={busy ? "Working…" : "Review and send"} disabled={busy || !canWrite} onPress={() => void review()} />
            <Btn label="Save draft to Gmail" disabled={busy || !canWrite || (!body.trim() && !subject.trim())} onPress={() => void save()} />
            <Btn kind="plain" label="Open in mail app" onPress={() => void Linking.openURL(mailto).catch(() => setNote("No mail app could be opened on this device."))} />
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
