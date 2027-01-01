import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getTeachAccess, saveTeachDraft } from "@/lib/api.gen";
import { useThemeColors } from "@/lib/theme";

/** Founder or editor only: capture a note as a draft. Applying and rolling back happen on the website. */
export default function Teach() {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const [editor, setEditor] = useState<boolean | null>(null);
  const [body, setBody] = useState("");
  const [example, setExample] = useState("");
  const [showExample, setShowExample] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const check = () => {
    setEditor(null);
    getTeachAccess()
      .then((r) => setEditor(r.editor))
      .catch(() => {
        setEditor(false);
        setNote("Access couldn't be checked. Try again.");
      });
  };
  useEffect(check, []);

  const save = async () => {
    const text = body.trim();
    if (!text || busy) return;
    setBusy(true);
    setNote(null);
    try {
      await saveTeachDraft({ body: text, example: showExample ? example.trim() : "" });
      // Cleared only after the server confirms the save.
      setBody("");
      setExample("");
      setShowExample(false);
      setNote("Draft saved. It is not live until you apply an update on the website.");
    } catch {
      setNote("The draft wasn't saved. Your text is still here — try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={Platform.OS === "ios" ? 96 : 0}>
      <ScrollView className="flex-1 bg-background" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 32, width: "100%", maxWidth: 768, alignSelf: "center" }}>
        {editor === null ? (
          <View className="gap-stack">
            <View className="h-[20px] w-2/3 rounded-control bg-secondary" />
            <View className="h-[140px] rounded-control bg-secondary" />
          </View>
        ) : !editor ? (
          <View className="items-start gap-item">
            <Text className="text-[17px] leading-[22px] text-foreground">{note ?? "This area is only for the Silicon AI founder and authorised editors."}</Text>
            {note ? (
              <Pressable accessibilityRole="button" onPress={check} className="min-h-[44px] justify-center rounded-full bg-secondary px-margin active:opacity-80">
                <Text className="text-[17px] text-foreground">Try again</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <View className="gap-stack">
            <Text className="text-[15px] leading-[20px] text-muted-foreground">Write a rule, a correction, an example or how you think about business, in plain English. It is saved as a draft.</Text>
            <TextInput
              accessibilityLabel="What should Silicon AI learn?"
              value={body}
              onChangeText={setBody}
              multiline
              maxLength={6000}
              placeholder="e.g. Never drop price in the first reply."
              placeholderTextColor={colors.mutedForeground}
              textAlignVertical="top"
              className="min-h-[160px] rounded-[22px] border border-border bg-card px-[16px] py-[12px] text-[17px] leading-[22px] text-foreground"
            />
            {showExample ? (
              <TextInput
                accessibilityLabel="Example, optional"
                value={example}
                onChangeText={setExample}
                multiline
                maxLength={3000}
                placeholder="A situation and the reply you would want."
                placeholderTextColor={colors.mutedForeground}
                textAlignVertical="top"
                className="min-h-[88px] rounded-[22px] border border-border bg-card px-[16px] py-[12px] text-[17px] leading-[22px] text-foreground"
              />
            ) : null}
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: showExample }} onPress={() => setShowExample((v) => !v)} className="min-h-[44px] justify-center active:opacity-70">
              <Text className="text-[17px] text-primary">{showExample ? "Remove example" : "Add an example"}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Save draft" accessibilityState={{ disabled: !body.trim() || busy }} disabled={!body.trim() || busy} onPress={() => void save()} className={`min-h-[50px] items-center justify-center rounded-full bg-foreground active:opacity-80 ${!body.trim() || busy ? "opacity-40" : ""}`}>
              <Text className="text-[17px] font-semibold text-background">{busy ? "Saving…" : "Save draft"}</Text>
            </Pressable>
            {note ? (
              <Text accessibilityRole="alert" className="text-[15px] leading-[20px] text-foreground">
                {note}
              </Text>
            ) : null}
            <Text className="text-[13px] leading-[18px] text-muted-foreground">Preview, Apply update and roll back are on the website under Teach Silicon AI. Drafts never reach customers.</Text>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
