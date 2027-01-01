import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Clipboard from "expo-clipboard";
import { randomUUID } from "expo-crypto";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HistoryDrawer } from "@/components/silicon/HistoryDrawer";
import { Icon } from "@/components/silicon/Icon";
import { Markdown } from "@/components/silicon/Markdown";
import { ReplyVersions } from "@/components/silicon/ReplyVersions";
import { versionTime } from "@/lib/replyVersions";
import { mergeOlder, stillCurrent, type Target } from "@/lib/chatPages";
import { ProposalCard, type Proposal } from "@/components/silicon/ProposalCard";
import { Sheet, SheetRow } from "@/components/silicon/Sheet";
import { getChat, getHome, getTeachAccess, listChats, sendChatMessage, type GetChatOutput, type GetHomeOutput } from "@/lib/api.gen";
import { impact } from "@/lib/haptics";
import { addPending, readOutbox, removePending } from "@/lib/outbox";
import { useSession } from "@/lib/supabase-auth";
import { useThemeColors } from "@/lib/theme";
import { deviceTz } from "@/lib/time";
import { useDictation } from "@/lib/useDictation";

type Msg = GetChatOutput["messages"][number];
type Item = Msg & { local?: "sending" | "failed" };

const STARTERS: Array<{ label: string; text?: string; plan?: boolean }> = [
  { label: "Plan my day", plan: true },
  { label: "A commitment just moved", text: "A commitment just moved and my afternoon no longer fits. Help me decide what gives." },
  { label: "I'm stuck on a decision", text: "I'm stuck on a decision and keep putting it off. Help me find the next move." },
  { label: "Review my week", text: "Review my week: what did I follow through on, and what should change?" },
];

const lastKey = (userId: string) => `silicon.lastChat.${userId}`;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default function Chat() {
  const insets = useSafeAreaInsets();
  const c = useThemeColors();
  const { session } = useSession();
  const userId = session?.user.id ?? "";
  const params = useLocalSearchParams<{ draft?: string }>();

  const [chatId, setChatId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const [drawer, setDrawer] = useState(false);
  const [tools, setTools] = useState(false);
  const [version, setVersion] = useState(0);
  const [home, setHome] = useState<GetHomeOutput | null>(null);
  const [canTeach, setCanTeach] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [limitNote, setLimitNote] = useState<string | null>(null);
  // Where the page before the oldest message shown starts; null when the whole conversation is loaded.
  const [older, setOlder] = useState<GetChatOutput["nextCursor"]>(null);
  const [olderState, setOlderState] = useState<"idle" | "loading" | "failed">("idle");
  const keepPlace = useRef(false);
  const now = useRef<Target>({ userId: "", chatId: null, seq: 0 });
  const newId = useRef<string | null>(null);
  const openSeq = useRef(0);
  const list = useRef<FlatList<Item>>(null);
  const base = useRef("");

  const dictation = useDictation((text) => {
    const head = base.current;
    setDraft(head ? `${head}${/\s$/.test(head) ? "" : " "}${text}` : text);
  });

  const deliver = useCallback(
    async (conversationId: string, clientMessageId: string, text: string, replaceMessageId?: string) => {
      setBusy(true);
      setItems((prev) => prev.map((m) => (m.id === clientMessageId ? { ...m, local: "sending" } : m)));
      try {
        const res = await sendChatMessage({ conversationId, clientMessageId, message: text, tz: deviceTz(), ...(replaceMessageId ? { replaceMessageId } : {}) });
        await removePending(userId, clientMessageId);
        setItems((prev) => {
          const at = prev.findIndex((m) => m.id === clientMessageId);
          const kept = prev.filter((m, i) => m.id !== res.message.id && !(at >= 0 && i === at + 1 && m.role === "assistant"));
          const mine = kept.findIndex((m) => m.id === clientMessageId);
          const next = kept.map((m) => (m.id === clientMessageId ? { ...m, local: undefined } : m));
          next.splice(mine >= 0 ? mine + 1 : next.length, 0, res.message);
          return next;
        });
        newId.current = null;
        setChatId(res.conversationId);
        setTitle(res.title);
        setVersion((v) => v + 1);
        void AsyncStorage.setItem(lastKey(userId), res.conversationId);
      } catch {
        setItems((prev) => prev.map((m) => (m.id === clientMessageId ? { ...m, local: "failed" } : m)));
      } finally {
        setBusy(false);
      }
    },
    [userId],
  );

  const open = useCallback(
    async (id: string) => {
      const mine = ++openSeq.current;
      setPhase("loading");
      setChatId(id);
      setItems([]);
      setOlder(null);
      setOlderState("idle");
      try {
        const [res, outbox] = await Promise.all([getChat({ id }).catch((e: unknown) => (isNotFound(e) ? null : Promise.reject(e))), readOutbox(userId)]);
        if (openSeq.current !== mine) return;
        const stored: Item[] = res?.messages ?? [];
        const waiting = outbox.filter((p) => p.conversationId === id && !stored.some((m) => m.id === p.clientMessageId));
        if (!res && waiting.length === 0) {
          // The chat was deleted on another device.
          await AsyncStorage.removeItem(lastKey(userId));
          setChatId(null);
          setTitle("");
          setPhase("ready");
          return;
        }
        setTitle(res?.chat.title ?? "");
        setOlder(res?.nextCursor ?? null);
        setItems([...stored, ...waiting.map((p): Item => ({ id: p.clientMessageId, role: "user", content: p.text, proposals: [], citations: [], mode: null, revisions: 0, retryLimitReached: false, createdAt: p.at, local: "failed" }))]);
        setPhase("ready");
        void AsyncStorage.setItem(lastKey(userId), id);
      } catch {
        if (openSeq.current === mine) setPhase("error");
      }
    },
    [userId],
  );

  const startNew = useCallback(() => {
    openSeq.current++;
    newId.current = null;
    setChatId(null);
    setTitle("");
    setItems([]);
    setOlder(null);
    setOlderState("idle");
    setPhase("ready");
    void AsyncStorage.removeItem(lastKey(userId));
  }, [userId]);

  now.current = { userId, chatId, seq: openSeq.current };

  // The page before the oldest message shown. A reply that arrives after the account or the conversation
  // changed is dropped; rows already on screen, unsent messages and open earlier versions stay as they are.
  const loadOlder = useCallback(async () => {
    if (!chatId || !older || olderState === "loading") return;
    const started: Target = { ...now.current };
    setOlderState("loading");
    try {
      const res = await getChat({ id: chatId, before: older.before, beforeId: older.beforeId });
      if (!stillCurrent(started, now.current)) return;
      keepPlace.current = true;
      setItems((prev) => mergeOlder(prev, res.messages));
      setOlder(res.nextCursor);
      setOlderState("idle");
    } catch {
      if (stillCurrent(started, now.current)) setOlderState("failed");
    }
  }, [chatId, older, olderState]);

  // Launch: reopen the latest conversation; a message written while offline is still here.
  useEffect(() => {
    if (!userId) return;
    let live = true;
    (async () => {
      const [last, outbox] = await Promise.all([AsyncStorage.getItem(lastKey(userId)), readOutbox(userId)]);
      if (!live) return;
      const pending = outbox[outbox.length - 1];
      if (last) return open(last);
      if (pending) return open(pending.conversationId);
      try {
        const res = await listChats();
        if (!live) return;
        const latest = [...res.chats].sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))[0];
        if (latest) return open(latest.id);
        setPhase("ready");
      } catch {
        if (live) setPhase("ready");
      }
    })();
    return () => {
      live = false;
    };
  }, [userId, open]);

  useEffect(() => {
    if (!userId) return;
    getHome({ tz: deviceTz() })
      .then(setHome)
      .catch(() => setHome(null));
  }, [userId, version]);

  // Asked once per account; the answer only shows a link, and the server checks again on every save.
  useEffect(() => {
    setCanTeach(false);
    if (!userId) return;
    let live = true;
    getTeachAccess()
      .then((r) => live && setCanTeach(r.editor))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [userId]);

  // Text handed over from Plan day or a shared link lands as an unsent draft.
  useEffect(() => {
    if (typeof params.draft === "string" && params.draft) {
      setDraft(params.draft);
      router.setParams({ draft: "" });
    }
  }, [params.draft]);

  const send = (text: string) => {
    if (!text.trim() || busy || !userId) return;
    if (dictation.state === "listening") dictation.stop();
    const conversationId = chatId ?? (newId.current ??= randomUUID());
    const clientMessageId = randomUUID();
    const at = new Date().toISOString();
    impact();
    // The text is kept exactly as written.
    setItems((prev) => [...prev, { id: clientMessageId, role: "user", content: text, proposals: [], citations: [], mode: null, revisions: 0, retryLimitReached: false, createdAt: at, local: "sending" }]);
    setDraft("");
    void addPending(userId, { conversationId, clientMessageId, text, at }).then(() => deliver(conversationId, clientMessageId, text));
  };

  // Sending again reuses the message's id. Naming the reply asks for a new answer in its place:
  // the account keeps one reply per message, with the earlier answer in its revisions.
  const retry = (m: Item, replaceMessageId?: string) => {
    const conversationId = chatId ?? newId.current;
    if (!conversationId || busy) return;
    void deliver(conversationId, m.id, m.content, replaceMessageId);
  };

  const patchProposal = (messageId: string, p: Proposal) =>
    setItems((prev) => prev.map((m) => (m.id === messageId ? { ...m, proposals: m.proposals.map((x) => (x.id === p.id ? p : x)) } : m)));

  const empty = phase === "ready" && items.length === 0;
  const listening = dictation.state === "listening";
  const canSend = draft.trim().length > 0 && !busy;

  const composer = (
    <View style={{ paddingBottom: insets.bottom + 8 }} className="px-item pt-stack">
      {dictation.problem ? (
        <Pressable accessibilityRole="button" onPress={dictation.clearProblem} className="mb-stack rounded-control bg-secondary px-item py-stack">
          <Text className="text-[15px] leading-[20px] text-foreground">{dictation.problem}</Text>
        </Pressable>
      ) : null}
      {listening ? (
        <View className="mb-stack flex-row items-center gap-stack rounded-full bg-secondary pl-inset pr-inline">
          <View className="h-[8px] w-[8px] rounded-full bg-destructive" />
          <Text accessibilityLiveRegion="polite" className="flex-1 text-[15px] text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
            Listening {mmss(dictation.seconds)}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Discard dictation"
            onPress={() => {
              dictation.cancel();
              setDraft(base.current);
            }}
            className="min-h-[44px] justify-center rounded-full px-item active:bg-background"
          >
            <Text className="text-[15px] text-foreground">Discard</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Stop dictation and keep the text" onPress={dictation.stop} className="min-h-[44px] justify-center rounded-full px-item active:bg-background">
            <Text className="text-[15px] font-semibold text-primary">Done</Text>
          </Pressable>
        </View>
      ) : null}
      <View className="flex-row items-end gap-inline rounded-[26px] border-hairline border-border bg-card px-inline py-inline">
        <Pressable accessibilityRole="button" accessibilityLabel="Planning and actions" onPress={() => setTools(true)} className="min-h-[44px] min-w-[44px] items-center justify-center rounded-full active:bg-secondary">
          <Icon name="plus" size={22} />
        </Pressable>
        <TextInput
          accessibilityLabel="Message"
          placeholder="Ask anything"
          placeholderTextColor={c.mutedForeground}
          value={draft}
          onChangeText={setDraft}
          multiline
          className="max-h-[160px] min-h-[44px] flex-1 px-inline py-[11px] text-[17px] leading-[22px] text-foreground"
        />
        {canSend ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={listening ? "Stop dictation" : "Dictate"}
            onPress={() => {
              if (listening) return dictation.stop();
              base.current = draft;
              void dictation.start();
            }}
            className="min-h-[44px] min-w-[44px] items-center justify-center rounded-full active:bg-secondary"
          >
            <Icon name={listening ? "stop" : "mic"} size={22} color={listening ? c.destructive : c.foreground} />
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send"
          accessibilityState={{ disabled: !canSend }}
          disabled={!canSend}
          onPress={() => send(draft)}
          className={canSend ? "min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-foreground active:opacity-80" : "min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-secondary"}
        >
          <Icon name="arrow.up" size={20} color={canSend ? c.background : c.mutedForeground} />
        </Pressable>
      </View>
    </View>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.background }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <View style={{ paddingTop: insets.top }} className="flex-row items-center px-inline">
        <Pressable accessibilityRole="button" accessibilityLabel="History" onPress={() => setDrawer(true)} className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full active:bg-secondary">
          <Icon name="list.bullet" android="menu" size={22} />
        </Pressable>
        <Text numberOfLines={1} className="flex-1 px-stack text-center text-[17px] font-semibold text-foreground">
          {title || "Silicon AI"}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="New chat" onPress={startNew} className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full active:bg-secondary">
          <Icon name="square.and.pencil" size={22} />
        </Pressable>
      </View>

      {home && !home.aiAvailable ? (
        <Text className="px-margin pb-inline text-center text-[13px] leading-[18px] text-muted-foreground">{home.aiReason ?? "Offline planning: replies use built-in rules, not the model."}</Text>
      ) : null}

      {phase === "error" ? (
        <View className="flex-1 items-center justify-center gap-item px-margin">
          <Text className="text-center text-[17px] leading-[22px] text-foreground">This conversation couldn't be loaded.</Text>
          <Pressable accessibilityRole="button" onPress={() => chatId && void open(chatId)} className="min-h-[44px] justify-center rounded-full bg-secondary px-margin active:opacity-80">
            <Text className="text-[15px] font-semibold text-foreground">Try again</Text>
          </Pressable>
        </View>
      ) : phase === "loading" ? (
        <View className="flex-1 gap-item px-margin pt-group" accessibilityLabel="Loading conversation">
          <View className="h-[40px] w-[62%] self-end rounded-[20px] bg-secondary" />
          <View className="h-[16px] w-[88%] rounded-full bg-secondary" />
          <View className="h-[16px] w-[72%] rounded-full bg-secondary" />
          <View className="h-[16px] w-[80%] rounded-full bg-secondary" />
        </View>
      ) : empty ? (
        <View className="flex-1 justify-center px-margin">
          <Text className="text-center text-[28px] font-semibold leading-[34px] text-foreground">What needs to move today?</Text>
          {home?.next ? (
            <Text className="pt-item text-center text-[15px] leading-[20px] text-muted-foreground">
              Next: {home.next.title}
              {home.next.time ? ` at ${home.next.time}` : ""}
            </Text>
          ) : null}
          <View className="flex-row flex-wrap justify-center gap-stack pt-group">
            {STARTERS.map((s) => (
              <Pressable
                key={s.label}
                accessibilityRole="button"
                accessibilityLabel={s.label}
                onPress={() => (s.plan ? router.push("/plan") : send(s.text ?? s.label))}
                className="min-h-[44px] justify-center rounded-full border-hairline border-border px-inset active:bg-secondary"
              >
                <Text className="text-[15px] text-foreground">{s.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : (
        <FlatList
          ref={list}
          data={items}
          keyExtractor={(m) => m.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 20, width: "100%", maxWidth: 768, alignSelf: "center" }}
          // Earlier messages are added above without moving what is being read.
          maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
          onContentSizeChange={() => {
            if (keepPlace.current) {
              keepPlace.current = false;
              return;
            }
            list.current?.scrollToEnd({ animated: false });
          }}
          ListHeaderComponent={
            older ? (
              <View className="items-center gap-inline pb-stack">
                {olderState === "failed" ? <Text accessibilityRole="alert" className="text-[13px] leading-[18px] text-muted-foreground">Earlier messages couldn't be loaded.</Text> : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={olderState === "failed" ? "Retry loading earlier messages" : "Load earlier messages"}
                  accessibilityState={{ busy: olderState === "loading" }}
                  disabled={olderState === "loading"}
                  onPress={() => void loadOlder()}
                  className="min-h-[44px] items-center justify-center rounded-full bg-secondary px-margin active:opacity-80"
                >
                  <Text className="text-[15px] text-foreground">{olderState === "loading" ? "Loading…" : olderState === "failed" ? "Retry" : "Load earlier messages"}</Text>
                </Pressable>
              </View>
            ) : undefined
          }
          ListFooterComponent={
            busy ? (
              <View accessibilityLabel="Silicon AI is replying" className="flex-row gap-inline pt-stack">
                <View className="h-[8px] w-[8px] rounded-full bg-muted-foreground" />
                <View className="h-[8px] w-[8px] rounded-full bg-muted-foreground opacity-60" />
                <View className="h-[8px] w-[8px] rounded-full bg-muted-foreground opacity-30" />
              </View>
            ) : undefined
          }
          renderItem={({ item, index }) =>
            item.role === "user" ? (
              <View className="items-end gap-inline">
                <View className="max-w-[86%] rounded-[20px] bg-secondary px-inset py-[10px]">
                  <Text selectable className="text-[17px] leading-[23px] text-foreground">
                    {item.content}
                  </Text>
                </View>
                {item.local === "failed" ? (
                  <View className="items-end">
                    <Text className="text-right text-[13px] leading-[18px] text-muted-foreground">Not sent. It's kept on this phone and won't be sent twice.</Text>
                    <Pressable accessibilityRole="button" accessibilityLabel="Send again" disabled={busy} onPress={() => retry(item)} className="min-h-[44px] justify-center">
                      <Text className="text-[15px] font-semibold text-primary">Send again</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ) : (
              <ReplyVersions messageId={item.id} revisions={item.revisions ?? 0}>
                {(v) => (
              <View className="gap-item">
                {v.earlier ? (
                  <View className="gap-inline">
                    <Text className="text-[13px] leading-[18px] text-muted-foreground">
                      Earlier reply · {versionTime(v.at)} · read only
                    </Text>
                    {/* Shown exactly as stored: every space and line break kept. */}
                    <Text selectable className="text-[17px] leading-[25px] text-foreground">
                      {v.earlier.content}
                    </Text>
                  </View>
                ) : (
                  <Markdown text={item.content} />
                )}
                {(v.earlier ? [] : item.proposals).map((p) => (
                  <ProposalCard key={p.id} messageId={item.id} proposal={p} onChange={(next) => patchProposal(item.id, next)} />
                ))}
                {!v.earlier && item.citations.length > 0 ? (
                  <View className="gap-inline">
                    {item.citations.map((ct) => (
                      <Text key={ct.id} className="text-[13px] leading-[18px] text-muted-foreground">
                        {ct.founder ? `Silicon method${ct.release != null ? ` · release ${ct.release}` : ""}` : ct.starter ? "Starter technique" : "Your Playbook"}: {ct.title}
                      </Text>
                    ))}
                  </View>
                ) : null}
                <View className="flex-row items-center gap-inline">
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Copy reply"
                    onPress={async () => {
                      await Clipboard.setStringAsync(v.earlier ? v.earlier.content : item.content);
                      setCopied(item.id);
                    }}
                    className="min-h-[44px] min-w-[44px] flex-row items-center justify-center gap-inline rounded-full px-stack active:bg-secondary"
                  >
                    <Icon name={copied === item.id ? "checkmark" : "doc.on.doc"} size={17} color={c.mutedForeground} />
                    {copied === item.id ? <Text className="text-[13px] text-muted-foreground">Copied</Text> : null}
                  </Pressable>
                  {!v.earlier && index === items.length - 1 && items[index - 1]?.role === "user" ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Retry reply"
                      disabled={busy}
                      onPress={() => {
                        const prev = items[index - 1];
                        if (item.retryLimitReached) setLimitNote(item.id);
                        else if (prev) retry(prev, item.id);
                      }}
                      className="min-h-[44px] min-w-[44px] items-center justify-center rounded-full active:bg-secondary"
                    >
                      <Icon name="arrow.clockwise" size={17} color={c.mutedForeground} />
                    </Pressable>
                  ) : null}
                  {v.control}
                  {(v.earlier ? v.earlier.mode : item.mode) === "offline" ? <Text className="text-[13px] text-muted-foreground">Offline reply</Text> : null}
                </View>
                {limitNote === item.id && !v.earlier ? (
                  <Text accessibilityRole="alert" className="text-[13px] leading-[18px] text-muted-foreground">
                    No new answer was requested: this reply already keeps the most earlier versions it can hold. Send a new message instead.
                  </Text>
                ) : null}
                {v.failed ? (
                  <Text accessibilityRole="alert" className="text-[13px] leading-[18px] text-destructive">
                    The earlier reply couldn't be loaded. The current one is still shown; try again.
                  </Text>
                ) : null}
              </View>
                )}
              </ReplyVersions>
            )
          }
        />
      )}

      {composer}

      <HistoryDrawer
        open={drawer}
        onClose={() => setDrawer(false)}
        activeId={chatId}
        email={session?.user.email ?? null}
        version={version}
        onPick={(id) => void open(id)}
        onNew={startNew}
        canTeach={canTeach}
        onDeleted={(id) => {
          if (id === chatId) startNew();
        }}
        onRenamed={(id, next) => {
          if (id === chatId) setTitle(next);
        }}
      />

      <Sheet open={tools} onClose={() => setTools(false)}>
        <SheetRow
          label="Plan day"
          detail="Several tasks at once, checked against your busy time"
          onPress={() => {
            setTools(false);
            router.push("/plan");
          }}
        />
        <SheetRow
          label="Brief me"
          detail="Priorities, clashes and next steps from the sources you chose"
          onPress={() => {
            setTools(false);
            router.push("/brief");
          }}
        />
        <SheetRow
          label="Schedule and goals"
          detail="Start, pause and finish today's blocks"
          onPress={() => {
            setTools(false);
            router.push("/schedule");
          }}
        />
        <SheetRow
          label="Write an email"
          detail="Nothing is sent until you confirm the recipients and text"
          onPress={() => {
            setTools(false);
            router.push("/compose");
          }}
        />
        <SheetRow
          label="Google Calendar"
          detail="See events; add, move or cancel after you confirm"
          onPress={() => {
            setTools(false);
            router.push("/calendar");
          }}
        />
        <SheetRow
          label="Connect accounts"
          detail="Use an email or a Google Doc, after you review it"
          onPress={() => {
            setTools(false);
            router.push("/connections");
          }}
        />
        {canTeach ? (
          <SheetRow
            label="Teach Silicon AI"
            detail="Save a rule, correction or example as a draft"
            onPress={() => {
              setTools(false);
              router.push("/teach");
            }}
          />
        ) : null}
      </Sheet>
    </KeyboardAvoidingView>
  );
}

function isNotFound(e: unknown): boolean {
  return typeof e === "object" && e !== null && "status" in e && (e as { status: unknown }).status === 404;
}
