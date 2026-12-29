import type { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** A short task in a sheet at its content's height, rising from the bottom. */
export function Sheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" />
        <View className="rounded-t-hero border-hairline border-border bg-card px-margin pt-margin" style={{ paddingBottom: insets.bottom + 16 }}>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function SheetRow({ label, detail, onPress, destructive, children }: { label: string; detail?: string; onPress: () => void; destructive?: boolean; children?: ReactNode }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} className="min-h-[52px] flex-row items-center gap-item rounded-control px-stack active:bg-secondary">
      {children}
      <View className="flex-1">
        <TextLine label={label} detail={detail} destructive={destructive} />
      </View>
    </Pressable>
  );
}

function TextLine({ label, detail, destructive }: { label: string; detail?: string; destructive?: boolean }) {
  return (
    <View>
      <Text className={destructive ? "text-[17px] text-destructive" : "text-[17px] text-foreground"}>{label}</Text>
      {detail ? <Text className="text-[13px] leading-[18px] text-muted-foreground">{detail}</Text> : null}
    </View>
  );
}
