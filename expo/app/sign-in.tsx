import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LogoMark } from "@/components/silicon/Logo";
import { Input } from "@/components/ui/Input";
import { signIn } from "@/lib/supabase-auth";
import { useThemeColors } from "@/lib/theme";

export default function SignIn() {
  const insets = useSafeAreaInsets();
  const c = useThemeColors();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;
    if (!email.trim() || !password) {
      setProblem("Enter the email and password you use on the Silicon AI website.");
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await signIn(email.trim(), password);
    } catch {
      setProblem("That email and password didn't match. Check them and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.background }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingTop: insets.top + 32, paddingBottom: insets.bottom + 32, paddingHorizontal: 20 }}
      >
        <View className="w-full max-w-[420px] self-center gap-group">
          <View className="gap-item">
            <LogoMark size={44} />
            <Text className="text-[28px] font-semibold leading-[34px] text-foreground">Silicon AI</Text>
            <Text className="text-[17px] leading-[22px] text-muted-foreground">Sign in with your Silicon AI account. Your chats, goals and schedule are the same here and on the website.</Text>
          </View>
          <View className="gap-item">
            <Input
              accessibilityLabel="Email"
              placeholder="Email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="username"
              autoComplete="email"
              returnKeyType="next"
            />
            <Input
              accessibilityLabel="Password"
              placeholder="Password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              textContentType="password"
              autoComplete="current-password"
              returnKeyType="go"
              onSubmitEditing={submit}
            />
            {problem ? <Text className="text-[15px] leading-[20px] text-destructive">{problem}</Text> : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sign in"
            disabled={busy}
            onPress={submit}
            className="min-h-[50px] items-center justify-center rounded-full bg-primary active:opacity-80"
          >
            <Text className="text-[17px] font-semibold text-primary-foreground">{busy ? "Signing in…" : "Sign in"}</Text>
          </Pressable>
          <Text className="text-[13px] leading-[18px] text-muted-foreground">New accounts, Google sign-in and password resets are on the Silicon AI website for now.</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
