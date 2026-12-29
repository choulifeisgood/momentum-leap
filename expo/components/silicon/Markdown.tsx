import { Text, View } from "react-native";

// A small renderer for the short markdown the assistant writes: paragraphs, bullet and numbered lists, **bold**.
// The stored message is never changed; this only decides how it is drawn.
function inline(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
      <Text key={i} className="font-semibold text-foreground">
        {part.slice(2, -2)}
      </Text>
    ) : (
      part
    ),
  );
}

export function Markdown({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/);
  return (
    <View className="gap-item">
      {blocks.map((block, bi) => {
        const lines = block.split("\n");
        return (
          <View key={bi} className="gap-inline">
            {lines.map((line, li) => {
              const bullet = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
              const head = /^#{1,6}\s+(.*)$/.exec(line);
              if (bullet) {
                return (
                  <View key={li} className="flex-row gap-stack">
                    <Text className="text-[17px] leading-[25px] text-muted-foreground">•</Text>
                    <Text selectable className="flex-1 text-[17px] leading-[25px] text-foreground">
                      {inline(bullet[1] ?? "")}
                    </Text>
                  </View>
                );
              }
              return (
                <Text key={li} selectable className={head ? "text-[17px] font-semibold leading-[25px] text-foreground" : "text-[17px] leading-[25px] text-foreground"}>
                  {inline(head ? (head[1] ?? "") : line)}
                </Text>
              );
            })}
          </View>
        );
      })}
    </View>
  );
}
