import { mergeChats, mergeOlder } from "@/lib/chatPages";
import { exportReply } from "@/lib/replyVersions";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, Share, Text, TextInput, View, useWindowDimensions } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { deleteChat, getChat, getReplyVersions, listChats, updateChat, type ListChatsOutput } from "@/lib/api.gen";
import { tempo } from "@/lib/motion";
import { signOut } from "@/lib/supabase-auth";
import { useThemeColors } from "@/lib/theme";

import { Icon } from "./Icon";
import { LogoMark } from "./Logo";
import { Sheet, SheetRow } from "./Sheet";

export type ChatRow = ListChatsOutput["chats"][number];

type Props = {
  open: boolean;
  onClose: () => void;
  activeId: string | null;
  email: string | null;
  /** Bumped by the chat screen whenever a conversation changes, so the list is fresh when the drawer opens. */
  version: number;
  onPick: (id: string) => void;
  onNew: () => void;
  onDeleted: (id: string) => void;
  onRenamed: (id: string, title: string) => void;
  /** True only when the server says this account is the founder or an authorised editor. */
  canTeach?: boolean;
};

export function HistoryDrawer({ open, onClose, activeId, email, version, onPick, onNew, onDeleted, onRenamed, canTeach }: Props) {
  const insets = useSafeAreaInsets();
  const c = useThemeColors();
  const { width } = useWindowDimensions();
  const panel = Math.min(320, width - 56);
  const x = useSharedValue(-panel);
  const [chats, setChats] = useState<ChatRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [moreState, setMoreState] = useState<"idle" | "loading" | "failed">("idle");
  const [q, setQ] = useState("");
  const [menu, setMenu] = useState<ChatRow | null>(null);
  const [step, setStep] = useState<"menu" | "rename" | "delete">("menu");
  const [name, setName] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    x.value = withSpring(open ? 0 : -panel, { dampingRatio: 1, duration: tempo.card });
  }, [open, panel, x]);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  // The next page of conversations. A reply is dropped if the search or the list changed meanwhile.
  const loadMore = async () => {
    if (!chats || moreState === "loading") return;
    const mine = seq.current;
    setMoreState("loading");
    try {
      const res = await listChats({ offset: String(chats.length) });
      if (seq.current !== mine) return;
      setChats((list) => mergeChats(list ?? [], res.chats));
      setHasMore(res.hasMore);
      setMoreState("idle");
    } catch {
      if (seq.current === mine) setMoreState("failed");
    }
  };

  const load = async (term: string) => {
    const mine = ++seq.current;
    setFailed(false);
    try {
      const res = await listChats(term.trim() ? { q: term.trim() } : {});
      if (seq.current === mine) {
        setChats(res.chats);
        setHasMore(res.hasMore);
        setMoreState("idle");
      }
    } catch {
      if (seq.current === mine) setFailed(true);
    }
  };

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => void load(q), q ? 250 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, q, version]);

  const closeMenu = () => {
    setMenu(null);
    setStep("menu");
    setNote(null);
  };

  const go = (path: "/schedule" | "/connections" | "/settings" | "/teach") => {
    onClose();
    router.push(path);
  };

  const exportChat = async (chat: ChatRow) => {
    try {
      // Every page of the conversation, oldest first; a failed page stops the export before anything is shared.
      let all = (await getChat({ id: chat.id }));
      let messages = all.messages;
      while (all.nextCursor) {
        all = await getChat({ id: chat.id, before: all.nextCursor.before, beforeId: all.nextCursor.beforeId });
        if (all.messages.length === 0) break;
        messages = mergeOlder(messages, all.messages);
      }
      // Earlier answers kept by Retry are part of the record: include them exactly as written.
      const parts: string[] = [];
      for (const m of messages) {
        const earlier = m.role !== "user" && (m.revisions ?? 0) > 0 ? (await getReplyVersions({ id: m.id })).earlier : [];
        parts.push(`${m.role === "user" ? "You" : "Silicon AI"}:\n${exportReply(m.content, earlier)}`);
      }
      const text = parts.join("\n\n");
      closeMenu();
      await Share.share({ title: chat.title, message: `${chat.title}\n\n${text}` });
    } catch {
      setNote("The conversation couldn't be loaded for export. Try again.");
    }
  };

  const nav: Array<{ label: string; path: "/schedule" | "/connections" | "/settings" | "/teach"; icon: "calendar" | "link" | "gearshape" | "lightbulb" }> = [
    { label: "Plan", path: "/schedule", icon: "calendar" },
    { label: "Connections", path: "/connections", icon: "link" },
    { label: "Settings", path: "/settings", icon: "gearshape" },
    ...(canTeach ? [{ label: "Teach Silicon AI", path: "/teach" as const, icon: "lightbulb" as const }] : []),
  ];

  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1, flexDirection: "row" }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <Animated.View style={[{ width: panel, backgroundColor: c.card, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }, slide]}>
          <View className="flex-row items-center gap-stack px-inset pb-stack">
            <LogoMark size={28} />
            <Text className="flex-1 text-[17px] font-semibold text-foreground">Silicon AI</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close history" onPress={onClose} className="min-h-[44px] min-w-[44px] items-center justify-center rounded-full active:bg-secondary">
              <Icon name="xmark" size={20} />
            </Pressable>
          </View>
          <View className="px-inset pb-stack">
            <View className="min-h-[44px] flex-row items-center gap-stack rounded-full bg-secondary px-item">
              <Icon name="magnifyingglass" size={18} color={c.mutedForeground} />
              <TextInput
                accessibilityLabel="Search chats"
                placeholder="Search chats"
                placeholderTextColor={c.mutedForeground}
                value={q}
                onChangeText={setQ}
                autoCorrect={false}
                returnKeyType="search"
                className="min-h-[44px] flex-1 text-[17px] text-foreground"
              />
            </View>
          </View>
          <FlatList
            data={chats ?? []}
            keyExtractor={(i) => i.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 16 }}
            ListHeaderComponent={
              <View className="pb-stack">
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="New chat"
                  onPress={() => {
                    onNew();
                    onClose();
                  }}
                  className="min-h-[48px] flex-row items-center gap-item rounded-control px-stack active:bg-secondary"
                >
                  <Icon name="square.and.pencil" size={20} />
                  <Text className="text-[17px] text-foreground">New chat</Text>
                </Pressable>
                {nav.map((n) => (
                  <Pressable key={n.path} accessibilityRole="button" accessibilityLabel={n.label} onPress={() => go(n.path)} className="min-h-[48px] flex-row items-center gap-item rounded-control px-stack active:bg-secondary">
                    <Icon name={n.icon} size={20} />
                    <Text className="text-[17px] text-foreground">{n.label}</Text>
                  </Pressable>
                ))}
                <Text className="px-stack pt-margin text-[13px] text-muted-foreground">{q.trim() ? "Results" : "Chats"}</Text>
              </View>
            }
            ListFooterComponent={
              hasMore && !q.trim() ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={moreState === "failed" ? "Retry loading older chats" : "Show older chats"}
                  disabled={moreState === "loading"}
                  onPress={() => void loadMore()}
                  className="min-h-[48px] justify-center rounded-control px-stack active:bg-secondary"
                >
                  <Text className="text-[15px] text-primary">{moreState === "loading" ? "Loading…" : moreState === "failed" ? "Older chats couldn't be loaded. Retry" : "Show older chats"}</Text>
                </Pressable>
              ) : undefined
            }
            ListEmptyComponent={
              <Text className="px-stack py-item text-[15px] leading-[20px] text-muted-foreground">
                {failed ? "Chats couldn't be loaded. Close and open history to try again." : chats === null ? "Loading…" : q.trim() ? "No chat matches that search." : "Your conversations will appear here."}
              </Text>
            }
            renderItem={({ item }) => (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${item.title}${item.pinned ? ", pinned" : ""}`}
                accessibilityHint="Hold for rename, pin, export and delete"
                onPress={() => {
                  onPick(item.id);
                  onClose();
                }}
                onLongPress={() => {
                  setName(item.title);
                  setMenu(item);
                }}
                className={item.id === activeId ? "min-h-[48px] flex-row items-center gap-stack rounded-control bg-secondary px-stack" : "min-h-[48px] flex-row items-center gap-stack rounded-control px-stack active:bg-secondary"}
              >
                {item.pinned ? <Icon name="pin" size={14} color={c.mutedForeground} /> : null}
                <Text numberOfLines={1} className="flex-1 text-[17px] text-foreground">
                  {item.title}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`More for ${item.title}`}
                  onPress={() => {
                    setName(item.title);
                    setMenu(item);
                  }}
                  className="min-h-[44px] min-w-[44px] items-center justify-center rounded-full active:bg-background"
                >
                  <Icon name="ellipsis" size={18} color={c.mutedForeground} />
                </Pressable>
              </Pressable>
            )}
          />
          <View className="flex-row items-center gap-stack px-inset pt-stack">
            <Text numberOfLines={1} className="flex-1 text-[13px] text-muted-foreground">
              {email ?? ""}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Sign out" onPress={() => void signOut()} className="min-h-[44px] justify-center rounded-full px-item active:bg-secondary">
              <Text className="text-[15px] text-foreground">Sign out</Text>
            </Pressable>
          </View>
        </Animated.View>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.28)" }} onPress={onClose} accessibilityLabel="Close history" />
      </KeyboardAvoidingView>

      <Sheet open={!!menu} onClose={closeMenu}>
        {menu && step === "menu" ? (
          <View>
            <Text numberOfLines={1} className="px-stack pb-stack text-[13px] text-muted-foreground">
              {menu.title}
            </Text>
            <SheetRow label="Rename" onPress={() => setStep("rename")} />
            <SheetRow
              label={menu.pinned ? "Unpin" : "Pin"}
              onPress={async () => {
                const target = menu;
                closeMenu();
                setChats((list) => (list ?? []).map((ch) => (ch.id === target.id ? { ...ch, pinned: !target.pinned } : ch)));
                try {
                  await updateChat({ id: target.id, pinned: !target.pinned });
                } finally {
                  void load(q);
                }
              }}
            />
            <SheetRow label="Export" detail="Opens the share sheet with the exact conversation" onPress={() => void exportChat(menu)} />
            <SheetRow label="Delete" destructive onPress={() => setStep("delete")} />
            {note ? <Text className="px-stack pt-stack text-[15px] text-destructive">{note}</Text> : null}
          </View>
        ) : null}
        {menu && step === "rename" ? (
          <View className="gap-item">
            <Text className="text-[17px] font-semibold text-foreground">Rename chat</Text>
            <TextInput accessibilityLabel="Chat name" autoFocus value={name} onChangeText={setName} placeholderTextColor={c.mutedForeground} className="min-h-[48px] rounded-control bg-background px-item text-[17px] text-foreground" />
            {note ? <Text className="text-[15px] text-destructive">{note}</Text> : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Save name"
              onPress={async () => {
                const title = name.trim();
                if (!title) return;
                try {
                  await updateChat({ id: menu.id, title });
                  onRenamed(menu.id, title);
                  closeMenu();
                  void load(q);
                } catch {
                  setNote("The name wasn't saved. Try again.");
                }
              }}
              className="min-h-[50px] items-center justify-center rounded-full bg-primary active:opacity-80"
            >
              <Text className="text-[17px] font-semibold text-primary-foreground">Save</Text>
            </Pressable>
          </View>
        ) : null}
        {menu && step === "delete" ? (
          <View className="gap-item">
            <Text className="text-[17px] font-semibold text-foreground">Delete this chat?</Text>
            <Text className="text-[15px] leading-[20px] text-muted-foreground">“{menu.title}” and all its messages are removed from your account on every device. Goals and tasks you confirmed from it stay.</Text>
            {note ? <Text className="text-[15px] text-destructive">{note}</Text> : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Delete chat"
              onPress={async () => {
                try {
                  await deleteChat({ id: menu.id });
                  onDeleted(menu.id);
                  closeMenu();
                  void load(q);
                } catch {
                  setNote("The chat wasn't deleted. Try again.");
                }
              }}
              className="min-h-[50px] items-center justify-center rounded-full bg-destructive active:opacity-80"
            >
              <Text className="text-[17px] font-semibold text-destructive-foreground">Delete</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={closeMenu} className="min-h-[50px] items-center justify-center rounded-full active:bg-secondary">
              <Text className="text-[17px] text-foreground">Keep it</Text>
            </Pressable>
          </View>
        ) : null}
      </Sheet>
    </Modal>
  );
}
