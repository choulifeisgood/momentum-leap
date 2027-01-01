import { Pressable, Text, TextInput, View, type TextInputProps } from "react-native";

import { useThemeColors } from "@/lib/theme";

import { Icon } from "./Icon";
import { cn } from "@/lib/utils";

export function Btn({ label, onPress, kind = "secondary", disabled }: { label: string; onPress: () => void; kind?: "primary" | "secondary" | "plain" | "danger"; disabled?: boolean }) {
  const box = kind === "primary" ? "bg-primary" : kind === "danger" ? "bg-destructive" : kind === "secondary" ? "bg-secondary" : "";
  const text = kind === "primary" ? "text-primary-foreground font-semibold" : kind === "danger" ? "text-destructive-foreground font-semibold" : kind === "plain" ? "text-primary" : "text-foreground";
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress} className={cn("min-h-[48px] items-center justify-center rounded-full px-margin active:opacity-80", box, disabled && "opacity-50")}>
      <Text className={cn("text-[17px]", text)}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, className, ...props }: TextInputProps & { label: string }) {
  const c = useThemeColors();
  return (
    <View className="gap-inline">
      <Text className="text-[13px] leading-[18px] text-muted-foreground">{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={c.mutedForeground} textAlignVertical={props.multiline ? "top" : "center"} {...props} className={cn("min-h-[48px] rounded-card bg-card px-inset text-[17px] text-foreground", props.multiline && "py-stack leading-[23px]", className)} />
    </View>
  );
}

/** A tick row: the whole row is the 48px target. */
export function Tick({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  const c = useThemeColors();
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: value }} accessibilityLabel={label} onPress={() => onChange(!value)} className="min-h-[48px] flex-row items-center gap-item active:opacity-70">
      <View className={cn("h-[24px] w-[24px] items-center justify-center rounded-[6px] border border-border", value && "border-primary bg-primary")}>{value ? <Icon name="checkmark" size={14} color={c.primaryForeground} /> : null}</View>
      <Text className="flex-1 text-[15px] leading-[20px] text-foreground">{label}</Text>
    </Pressable>
  );
}
