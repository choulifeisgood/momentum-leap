import Svg, { Path, Rect } from "react-native-svg";

import { useThemeColors } from "@/lib/theme";

/** The Silicon mark: a geometric white S in a cobalt square. Same drawing as the website's. */
export function LogoMark({ size = 28 }: { size?: number }) {
  const c = useThemeColors();
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" accessibilityLabel="Silicon AI">
      <Rect width={32} height={32} rx={7} fill={c.primary} />
      <Path
        d="M22.5 9.5h-9a3.5 3.5 0 0 0-3.5 3.5v0a3.5 3.5 0 0 0 3.5 3.5h5a3.5 3.5 0 0 1 3.5 3.5v0a3.5 3.5 0 0 1-3.5 3.5h-9"
        fill="none"
        stroke={c.primaryForeground}
        strokeWidth={3.4}
        strokeLinecap="square"
      />
    </Svg>
  );
}
