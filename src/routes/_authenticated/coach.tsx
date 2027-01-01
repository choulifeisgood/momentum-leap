import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowDown, BookOpen, Check, CloudOff, Copy, RotateCcw, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getCoachHome, sendCoachMessage } from "@/lib/coach.functions";
import { getStudioAccess } from "@/lib/studio.functions";
import { ReplyVersionControl, useReplyVersions, versionTime } from "@/components/coach/ReplyVersions";
import { MAX_REVISIONS, retryLimitReached } from "@/lib/replyRevision";
import type { Citation, CoachMessage, Proposal } from "@/lib/coachTypes";
import { useAuth } from "@/lib/auth";
import { browserTz } from "@/lib/schedule";
import { BriefDialog, briefKey, checkedLabel, type BriefData } from "@/components/context/BriefDialog";
import { briefMe, getContextSettings } from "@/lib/context.functions";
import { Composer, type ComposerAction, type ComposerHandle } from "@/components/coach/Composer";
import { PlanDayDialog } from "@/components/coach/PlanDayDialog";
import { MailComposeDialog } from "@/components/google/MailComposeDialog";
import { CalendarEventDialog } from "@/components/google/CalendarEventDialog";
import { dropOutbox, launch, popCapture, putOutbox, readOutbox, takeCaptureHash } from "@/lib/capture";
import { ProposalCard } from "@/components/coach/ProposalCard";

export const Route = createFileRoute("/_authenticated/coach")({
  validateSearch: (s: Record<string, unknown>): { c?: string; q?: string } => ({
    ...(typeof s["c"] === "string" && s["c"] ? { c: s["c"] } : {}),
    ...(typeof s["q"] === "string" && s["q"] ? { q: s["q"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Chat — Silicon AI" },
      { name: "description", content: "Decide, plan and follow through with Silicon AI." },
      { property: "og:title", content: "Chat — Silicon AI" },
      { property: "og:description", content: "Decide, plan and follow through with Silicon AI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CoachPage,
});

type UiMsg = CoachMessage & { failed?: string; stopped?: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STAGES = [
  "Reading your schedule and calendar…",
  "Checking methods and your Playbook…",
  "Working out the next move…",
];

function CoachPage() {
  const { c, q } = Route.useSearch();
  const { user } = useAuth();
  const userId = user!.id;
  const navigate = useNavigate();
  // Same cached answer the account menu uses; the server decides, and /studio checks again.
  const accessFn = useServerFn(getStudioAccess);
  const canTeach =
    useQuery({
      queryKey: ["studio-access", user?.id],
      enabled: !!user?.id,
      queryFn: () => accessFn(),
      staleTime: 5 * 60_000,
      retry: false,
    }).data?.editor === true;
  const qc = useQueryClient();
  const sendFn = useServerFn(sendCoachMessage);
  const homeFn = useServerFn(getCoachHome);
  const tz = browserTz();

  const [messages, setMessages] = useState<UiMsg[]>([]);
  const [briefConsent, setBriefConsent] = useState<{ owner: string; thread: string | undefined } | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  const [planOpen, setPlanOpen] = useState(false);
  const [mailOpen, setMailOpen] = useState(false);
  const [eventOpen, setEventOpen] = useState(false);
  const [briefOpen, setBriefOpen] = useState(false);
  const ctxFn = useServerFn(getContextSettings);
  const briefFn = useServerFn(briefMe);
  const ctx = useQuery({
    queryKey: ["context-settings", userId],
    queryFn: () => ctxFn(),
    staleTime: 5 * 60_000,
    retry: false,
  });
  // Only when the person switched on "Refresh when I open chat": built once on opening, never on a timer or on window focus.
  const autoBrief = useQuery({
    queryKey: briefKey(userId),
    queryFn: () => briefFn({ data: { tz } }) as Promise<BriefData>,
    enabled: ctx.data?.autoRefresh === true,
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const [reopening, setReopening] = useState(() => launch.reopenLatest);

  const turnRef = useRef(0);
  const stoppedRef = useRef(new Set<number>());
  const abortRef = useRef<AbortController | null>(null);
  const skipLoadRef = useRef<string | null>(null);
  const draftConvRef = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const composerRef = useRef<ComposerHandle>(null);

  const home = useQuery({
    queryKey: ["coach-home", tz, userId],
    queryFn: () => homeFn({ data: { tz } }),
    staleTime: 60_000,
    retry: 1,
  });
  const aiAvailable = home.data?.ai.available ?? false;

  const reports = ctx.data?.autoRefresh ? (autoBrief.data?.brief.sources ?? []) : [];
  const available = reports.filter((s) => s.state === "ok" && s.count > 0);
  const missing = reports.filter((s) => s.state !== "ok" && s.state !== "empty");
  const shareBrief =
    aiAvailable && available.length > 0 && briefConsent?.owner === userId && briefConsent?.thread === (c ?? undefined);
  // Load a saved conversation, or reset for a new chat.
  const load = useCallback(
    async (id: string) => {
      setLoading(true);
      setLoadError(false);
      type RawMessage = {
        id: string;
        role: string;
        content: string;
        proposals: unknown;
        citations: unknown;
        mode: string | null;
        created_at: string;
        revision_count: number;
      };
      const data: RawMessage[] = [];
      let offset = 0;
      for (;;) {
        const page = await supabase
          .from("conversation_messages")
          .select("id,role,content,proposals,citations,mode,created_at,revision_count")
          .eq("conversation_id", id)
          .order("created_at")
          .order("id")
          .range(offset, offset + 199);
        if (page.error) {
          setLoading(false);
          setLoadError(true);
          return null;
        }
        if (!page.data?.length) break;
        data.push(...page.data);
        offset += page.data.length;
      }
      setLoading(false);
      const rows = (data ?? []).map((m): UiMsg => ({
        id: m.id,
        role: m.role === "assistant" ? "assistant" : "user",
        content: m.content,
        proposals: Array.isArray(m.proposals) ? (m.proposals as unknown as Proposal[]) : [],
        citations: Array.isArray(m.citations) ? (m.citations as unknown as Citation[]) : [],
        mode: m.mode === "ai" || m.mode === "offline" ? m.mode : null,
        created_at: m.created_at,
        revisions: m.revision_count,
      }));
      // Messages that never reached the server are kept on this device and offered for retry.
      const have = new Set(rows.map((r) => r.id));
      for (const o of readOutbox(userId)) {
        if (o.conversationId !== id) continue;
        if (have.has(o.id)) dropOutbox(userId, o.id);
        else
          rows.push({
            id: o.id,
            role: "user",
            content: o.content,
            proposals: [],
            citations: [],
            mode: null,
            created_at: o.created_at,
            failed: "Not delivered yet. It is kept on this device — retrying won't send it twice.",
          });
      }
      return rows;
    },
    [userId],
  );

  // On launch, land on the most recent conversation.
  useEffect(() => {
    if (!reopening) return;
    let cancelled = false;
    supabase
      .from("conversations")
      .select("id")
      .order("last_message_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        const shouldOpen = launch.reopenLatest;
        launch.reopenLatest = false;
        if (shouldOpen && data?.id) navigate({ to: "/coach", search: { c: data.id }, replace: true });
        setReopening(false);
      });
    return () => {
      cancelled = true;
    };
  }, [navigate, reopening]);

  // Text handed over through the address bar becomes an unsent draft.
  useEffect(() => {
    const captured = takeCaptureHash() ?? popCapture();
    if (!captured) return;
    setInput(captured);
    window.setTimeout(() => composerRef.current?.focus(), 50);
  }, []);

  useEffect(() => {
    if (c && skipLoadRef.current === c) {
      skipLoadRef.current = null;
      return;
    }
    // Leaving a thread abandons any reply still on its way to it.
    turnRef.current++;
    setBusy(false);
    stickRef.current = true;
    setAtBottom(true);
    draftConvRef.current = null;
    if (!c || !UUID.test(c)) {
      setMessages([]);
      setLoadError(false);
      return;
    }
    let cancelled = false;
    setMessages([]);
    load(c).then((rows) => {
      if (!cancelled && rows) setMessages(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [c, load]);

  // A sentence handed over from the command menu lands in the box, unsent.
  useEffect(() => {
    if (!q) return;
    setInput(q);
    navigate({ to: "/coach", search: c ? { c } : {}, replace: true });
    window.setTimeout(() => composerRef.current?.focus(), 50);
  }, [q, c, navigate]);

  // Follow new content only while the reader is at the bottom.
  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickRef.current) el.scrollTo({ top: el.scrollHeight });
  }, [messages, busy, stage]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    stickRef.current = near;
    setAtBottom(near);
  };

  useEffect(() => {
    if (!busy) return;
    setStage(0);
    const id = window.setInterval(() => setStage((s) => Math.min(s + 1, STAGES.length - 1)), 1800);
    return () => window.clearInterval(id);
  }, [busy]);

  const send = useCallback(
    async (text: string, opts: { reuseId?: string; replaceId?: string } = {}) => {
      // The text is sent and stored exactly as written.
      const clean = text;
      if (!clean.trim() || busy) return;
      const conversationId = c && UUID.test(c) ? c : (draftConvRef.current ??= crypto.randomUUID());
      const clientMessageId = opts.reuseId ?? crypto.randomUUID();
      const turn = ++turnRef.current;
      stickRef.current = true;
      setBusy(true);
      setMessages((prev) => {
        if (opts.reuseId) {
          return prev.map((m) => {
            if (m.id !== opts.reuseId) return m;
            const { failed: _f, stopped: _s, ...rest } = m;
            return rest;
          });
        }
        return [
          ...prev,
          {
            id: clientMessageId,
            role: "user",
            content: clean,
            proposals: [],
            citations: [],
            mode: null,
            created_at: new Date().toISOString(),
          },
        ];
      });

      const abort = new AbortController();
      abortRef.current = abort;
      try {
        const res = await sendFn({
          signal: abort.signal,
          data: {
            conversationId,
            clientMessageId,
            message: clean,
            tz,
            shareBrief: shareBrief && !opts.reuseId,
            ...(opts.replaceId ? { replaceMessageId: opts.replaceId } : {}),
          },
        });
        dropOutbox(userId, clientMessageId);
        qc.invalidateQueries({ queryKey: ["conversations"] });
        if (turnRef.current !== turn) {
          // The user pressed Stop: the late reply is discarded, not shown later.
          // A reply that took the place of an earlier one is never deleted: it carries that answer and any saved cards.
          if (stoppedRef.current.delete(turn) && !opts.reuseId)
            await supabase.from("conversation_messages").delete().eq("id", res.message.id);
          else if (opts.reuseId) setMessages((prev) => prev.map((m) => (m.id === res.message.id ? res.message : m)));
          return;
        }
        // One reply per message: an answer that already exists is updated where it stands.
        setMessages((prev) =>
          prev.some((m) => m.id === res.message.id)
            ? prev.map((m) => (m.id === res.message.id ? res.message : m))
            : [...prev, res.message],
        );
        if (c !== res.conversationId) {
          skipLoadRef.current = res.conversationId;
          navigate({ to: "/coach", search: { c: res.conversationId }, replace: true });
        }
      } catch {
        putOutbox(userId, {
          conversationId,
          id: clientMessageId,
          content: clean,
          created_at: new Date().toISOString(),
        });
        if (turnRef.current === turn) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === clientMessageId
                ? {
                    ...m,
                    failed: "No reply came back. Your message is kept on this device — retrying won't send it twice.",
                  }
                : m,
            ),
          );
          if (c !== conversationId) {
            skipLoadRef.current = conversationId;
            navigate({ to: "/coach", search: { c: conversationId }, replace: true });
          }
        }
      } finally {
        if (turnRef.current === turn) setBusy(false);
      }
    },
    [busy, c, navigate, qc, sendFn, tz, userId, shareBrief],
  );

  const stop = useCallback(() => {
    if (!busy) return;
    stoppedRef.current.add(turnRef.current);
    // Ends the request itself, not just the wait on screen. The message stays in the thread and on this device.
    abortRef.current?.abort();
    turnRef.current++;
    setBusy(false);
    setMessages((prev) => {
      const lastUser = [...prev].reverse().find((m) => m.role === "user");
      return prev.map((m) => (m.id === lastUser?.id ? { ...m, stopped: true } : m));
    });
  }, [busy]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
      if (e.key === "Escape" && busy) {
        e.preventDefault();
        stop();
      } else if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        composerRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, stop]);

  const onAction = (a: ComposerAction) => {
    if (a === "plan") setPlanOpen(true);
    else if (a === "brief") setBriefOpen(true);
    else if (a === "email") setMailOpen(true);
    else if (a === "event") setEventOpen(true);
    else if (a === "connect") void navigate({ to: "/connections" });
    else if (a === "teach") void navigate({ to: "/studio" });
    else if (a === "replan") void send("Reschedule what I missed");
    else {
      setInput(a === "capture" ? "Add tasks:\n" : a === "goal" ? "My goal is " : "Help me decide between ");
      window.setTimeout(() => composerRef.current?.focus(), 50);
    }
  };

  const submit = () => {
    const text = input;
    setInput("");
    void send(text);
  };

  const updateProposal = (messageId: string, p: Proposal) =>
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, proposals: m.proposals.map((x) => (x.id === p.id ? p : x)) } : m)),
    );

  const lastAssistantId = [...messages].reverse().find((m) => m.role === "assistant")?.id;
  const empty = messages.length === 0 && !loading && !busy && !loadError && !reopening;
  const composer = (
    <>
      {ctx.data?.autoRefresh && autoBrief.data ? (
        <div className="mx-auto flex w-full max-w-[768px] justify-center px-3 pb-2">
          <button
            type="button"
            onClick={() => setBriefOpen(true)}
            className="min-h-11 rounded-full border border-border px-3.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground md:min-h-9"
          >
            Your brief · {checkedLabel(autoBrief.data.brief.checkedAt)}
          </button>
        </div>
      ) : null}
      <div className="mx-auto max-w-[768px] px-4 pb-2 text-xs text-muted-foreground" aria-live="polite">
        {home.data && !aiAvailable && (
          <p>
            <strong>Rules only.</strong> {home.data.ai.reason}{" "}
            <a href="/settings" className="underline">
              Settings
            </a>
          </p>
        )}
        {available.length > 0 && <p>Brief ready from {available.map((s) => s.name).join(", ")}.</p>}
        {missing.length > 0 && (
          <p>
            Skipped {missing.map((s) => s.name).join(", ")}.{" "}
            <a className="underline" href="/connections">
              Review connections
            </a>
          </p>
        )}
        {ctx.data?.autoRefresh && autoBrief.isError && (
          <p>
            Brief unavailable.{" "}
            <button type="button" className="underline" onClick={() => void autoBrief.refetch()}>
              Retry
            </button>
          </p>
        )}
        {aiAvailable && available.length > 0 && (
          <label className="mt-1 flex items-start gap-2">
            <input
              type="checkbox"
              checked={shareBrief}
              onChange={(e) => setBriefConsent(e.target.checked ? { owner: userId, thread: c ?? undefined } : null)}
            />
            Include fresh summaries from enabled brief sources in messages to Gemini here. Replies save to chat.
          </label>
        )}
      </div>
      <Composer
        ref={composerRef}
        value={input}
        onChange={setInput}
        onSend={submit}
        onStop={stop}
        onAction={onAction}
        busy={busy}
        aiAvailable={aiAvailable}
        canTeach={canTeach}
      />
    </>
  );

  if (empty) {
    return (
      <>
        <div className="flex h-full min-h-0 flex-col md:justify-center md:pb-[12vh]">
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-4 md:flex-none md:pb-7">
            <h1 className="text-center text-[26px] font-semibold leading-tight tracking-tight md:text-[30px]">
              What needs to move today?
            </h1>
          </div>
          <div className="order-3 shrink-0 md:order-2">{composer}</div>
          <div className="order-2 mx-auto flex w-full max-w-[768px] shrink-0 flex-wrap justify-center gap-2 px-3 pb-3 md:order-3 md:pt-2">
            {STARTERS.map((st) => (
              <button
                key={st.label}
                type="button"
                onClick={() => (st.action ? onAction(st.action) : void send(st.text ?? ""))}
                className="min-h-11 rounded-full border border-border px-3.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:min-h-9"
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>
        <PlanDayDialog open={planOpen} onOpenChange={setPlanOpen} />
        <MailComposeDialog open={mailOpen} onOpenChange={setMailOpen} />
        <CalendarEventDialog open={eventOpen} onOpenChange={setEventOpen} />
        <BriefDialog
          open={briefOpen}
          onOpenChange={setBriefOpen}
          userId={userId}
          tz={tz}
          onUse={(text) => {
            setInput(text);
            window.setTimeout(() => composerRef.current?.focus(), 50);
          }}
        />
      </>
    );
  }

  return (
    <>
      <div className="flex h-full min-h-0 flex-col">
        <div ref={scrollRef} onScroll={onScroll} className="relative min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[768px] space-y-6 px-4 pb-6 pt-4 md:px-5 md:pt-6">
            {(loading || reopening) && <p className="text-sm text-muted-foreground">Loading conversation…</p>}
            {loadError && (
              <p className="text-sm text-muted-foreground">
                Couldn't load this conversation.{" "}
                <button
                  type="button"
                  className="font-medium text-primary"
                  onClick={() => c && load(c).then((rows) => rows && setMessages(rows))}
                >
                  Retry
                </button>
              </p>
            )}
            {messages.map((m, idx) =>
              m.role === "user" ? (
                <UserMessage
                  key={m.id}
                  msg={m}
                  onRetry={() => void send(m.content, { reuseId: m.id })}
                  canRetry={!busy}
                />
              ) : (
                <AssistantMessage
                  key={m.id}
                  msg={m}
                  aiConfigured={aiAvailable}
                  calendarConnected={home.data?.calendarConnected ?? false}
                  onProposal={(p) => updateProposal(m.id, p)}
                  {...(m.id === lastAssistantId && !busy
                    ? {
                        onRetry: () => {
                          // Ask again for the same message; the new answer takes this reply's place and the earlier one is kept in its revisions.
                          const prev = messages
                            .slice(0, idx)
                            .reverse()
                            .find((x) => x.role === "user");
                          if (prev) void send(prev.content, { reuseId: prev.id, replaceId: m.id });
                        },
                      }
                    : {})}
                />
              ),
            )}
            {busy && (
              <div className="flex items-center gap-2.5 text-sm text-muted-foreground" role="status">
                <span className="flex gap-1">
                  {[0, 1, 2].map((i) => (
                    <span
                      key={i}
                      className="coach-dot h-1.5 w-1.5 rounded-full bg-foreground"
                      style={{ animationDelay: `${i * 0.15}s` }}
                    />
                  ))}
                </span>
                {STAGES[stage]}
              </div>
            )}
          </div>
        </div>

        <div className="relative shrink-0 bg-background">
          {!atBottom && (
            <button
              type="button"
              aria-label="Jump to latest"
              onClick={() => {
                stickRef.current = true;
                setAtBottom(true);
                scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
              }}
              className="absolute -top-12 left-1/2 grid h-9 w-9 -translate-x-1/2 place-items-center rounded-full border border-border bg-card shadow-[var(--shadow-soft)]"
            >
              <ArrowDown className="h-4 w-4" />
            </button>
          )}
          {composer}
        </div>
      </div>
      <PlanDayDialog open={planOpen} onOpenChange={setPlanOpen} />
      <MailComposeDialog open={mailOpen} onOpenChange={setMailOpen} />
      <CalendarEventDialog open={eventOpen} onOpenChange={setEventOpen} />
      <BriefDialog
        open={briefOpen}
        onOpenChange={setBriefOpen}
        userId={userId}
        tz={tz}
        onUse={(text) => {
          setInput(text);
          window.setTimeout(() => composerRef.current?.focus(), 50);
        }}
      />
    </>
  );
}

const STARTERS: Array<{ label: string; action?: ComposerAction; text?: string }> = [
  { label: "Brief me", action: "brief" },
  { label: "Plan my day", action: "plan" },
  { label: "Weigh a decision", action: "decide" },
  { label: "Replan what slipped", action: "replan" },
  { label: "Review my week", text: "Review my week" },
];

function UserMessage({ msg, onRetry, canRetry }: { msg: UiMsg; onRetry: () => void; canRetry: boolean }) {
  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="max-w-[80%] whitespace-pre-wrap rounded-[22px] bg-secondary px-4 py-2.5 text-base leading-relaxed text-secondary-foreground [overflow-wrap:anywhere]">
        {msg.content}
      </div>
      {(msg.failed || msg.stopped) && (
        <p className="text-xs text-muted-foreground">
          {msg.failed ?? "Stopped. No reply was kept."}{" "}
          <button
            type="button"
            disabled={!canRetry}
            onClick={onRetry}
            className="font-medium text-primary disabled:opacity-50"
          >
            Retry
          </button>
        </p>
      )}
    </div>
  );
}

function AssistantMessage({
  msg,
  aiConfigured,
  calendarConnected,
  onProposal,
  onRetry,
}: {
  msg: UiMsg;
  aiConfigured: boolean;
  calendarConnected: boolean;
  onProposal: (p: Proposal) => void;
  onRetry?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [limitNote, setLimitNote] = useState(false);
  const v = useReplyVersions(msg.id, msg.revisions ?? 0);
  const shownMode = v.earlier ? v.earlier.mode : msg.mode;
  return (
    <div className="space-y-3">
      {shownMode === "offline" && (
        <p className="inline-flex items-start gap-1.5 rounded-md border border-border bg-muted px-2 py-1 text-xs text-muted-foreground">
          <CloudOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {aiConfigured
            ? "Rules-based reply. Gemini did not generate this answer."
            : "Rules-based reply. Gemini did not generate this answer. See Settings for availability."}
        </p>
      )}
      {v.earlier ? (
        <div>
          <p className="mb-2 text-xs text-muted-foreground">
            Earlier reply {v.position} of {v.total} · {versionTime(v.at)} · read only.{" "}
            <button
              type="button"
              className="font-medium text-primary underline-offset-2 hover:underline"
              onClick={() => void v.go("current")}
            >
              Back to current
            </button>
          </p>
          {/* Shown exactly as stored: every space and line break kept. */}
          <div className="whitespace-pre-wrap break-words text-[15px] leading-7 text-foreground">
            {v.earlier.content}
          </div>
        </div>
      ) : (
        <div className="prose-chat">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              a: ({ children, href }) => (
                <a href={href} target="_blank" rel="noreferrer noopener">
                  {children}
                </a>
              ),
            }}
          >
            {msg.content}
          </ReactMarkdown>
        </div>
      )}

      {!v.earlier && msg.proposals.length > 0 && (
        <div className="space-y-2">
          {msg.proposals.map((p) => (
            <ProposalCard
              key={p.id}
              messageId={msg.id}
              proposal={p}
              calendarConnected={calendarConnected}
              onChange={onProposal}
            />
          ))}
        </div>
      )}

      {!v.earlier && msg.citations.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">Sources</p>
          {msg.citations.map((cite) =>
            cite.founder ? (
              <div key={cite.id} className="flex items-start gap-2 py-1 text-xs">
                <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                <span className="min-w-0">
                  <span className="font-medium text-foreground">{cite.title}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · Silicon method{cite.release ? `, release ${cite.release}` : ""}
                  </span>
                  <span className="mt-0.5 line-clamp-2 block text-muted-foreground">{cite.excerpt}</span>
                </span>
              </div>
            ) : (
              <Link
                key={cite.id}
                to="/playbook"
                search={{ open: cite.id }}
                className="flex items-start gap-2 rounded-lg py-1 text-xs hover:bg-muted"
              >
                <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                <span className="min-w-0">
                  <span className="font-medium text-foreground">{cite.title}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · {cite.starter ? "starter technique" : "your Playbook"}
                  </span>
                  <span className="mt-0.5 line-clamp-2 block text-muted-foreground">{cite.excerpt}</span>
                </span>
              </Link>
            ),
          )}
        </div>
      )}

      <div className="-ml-2 flex items-center gap-0.5 text-muted-foreground">
        <button
          type="button"
          title="Copy"
          aria-label="Copy reply"
          className="grid h-11 w-11 place-items-center rounded-lg hover:bg-accent hover:text-foreground md:h-8 md:w-8"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(v.earlier ? v.earlier.content : msg.content);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
        </button>
        {onRetry && !v.earlier && (
          <button
            type="button"
            title="Try again"
            aria-label="Try again"
            className="grid h-11 w-11 place-items-center rounded-lg hover:bg-accent hover:text-foreground md:h-8 md:w-8"
            onClick={() => (retryLimitReached(msg.revisions ?? 0) ? setLimitNote(true) : onRetry())}
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        )}
        <ReplyVersionControl v={v} />
      </div>
      {limitNote && !v.earlier && (
        <p role="status" className="text-xs text-muted-foreground">
          No new answer was requested: this reply already keeps {MAX_REVISIONS} earlier versions, the most it can hold.
          Send a new message instead.
        </p>
      )}
      {v.status === "error" && (
        <p role="alert" className="text-xs text-destructive">
          The earlier reply couldn't be loaded. The current one is still shown; try again.
        </p>
      )}
    </div>
  );
}
