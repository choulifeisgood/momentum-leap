import { SymbolView } from "expo-symbols";
import type { ColorValue } from "react-native";
import type { AndroidSymbol } from "expo-symbols";
import type { SFSymbol } from "sf-symbols-typescript";

import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

export function Icon({ name, android, size = 22, color }: { name: SFSymbol; android?: AndroidSymbol; size?: number; color?: ColorValue }) {
  const c = useThemeColors();
  return <SymbolView {...symbolProps(name, android ? { android } : {})} size={size} tintColor={color ?? c.foreground} />;
}
