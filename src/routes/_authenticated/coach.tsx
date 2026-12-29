import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowDown, ArrowRight, BookOpen, Check, CloudOff, Copy, RotateCcw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getCoachHome, sendCoachMessage } from "@/lib/coach.functions";
import type { Citation, CoachMessage, Proposal } from "@/lib/coachTypes";
import { browserTz } from "@/lib/schedule";
import { Composer, type ComposerHandle } from "@/components/coach/Composer";
import { ProposalCard } from "@/components/coach/ProposalCard";
import { LogoMark } from "@/components/Logo";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/coach")({
  validateSearch: (s: Record<string, unknown>): { c?: string; q?: string } => ({
    ...(typeof s["c"] === "string" && s["c"] ? { c: s["c"] } : {}),
    ...(typeof s["q"] === "string" && s["q"] ? { q: s["q"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Coach — Alpha Momentum" },
      { name: "description", content: "Talk through a goal and get a day that fits your calendar." },
      { property: "og:title", content: "Coach — Alpha Momentum" },
      { property: "og:description", content: "Talk through a goal and get a day that fits your calendar." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CoachPage,
});

type UiMsg = CoachMessage & { failed?: string; stopped?: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STAGES = ["Reading your tasks and calendar…", "Checking your Playbook…", "Working out the next move…"];

function CoachPage() {
  const { c, q } = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const sendFn = useServerFn(sendCoachMessage);
  const homeFn = useServerFn(getCoachHome);
  const tz = browserTz();

  const [messages, setMessages] = useState<UiMsg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [atBottom, setAtBottom] = useState(true);

  const turnRef = useRef(0);
  const stoppedRef = useRef(new Set<number>());
  const skipLoadRef = useRef<string | null>(null);
  const draftConvRef = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const composerRef = useRef<ComposerHandle>(null);

  const home = useQuery({
    queryKey: ["coach-home", tz],
    queryFn: () => homeFn({ data: { tz } }),
    staleTime: 60_000,
    retry: 1,
  });
  const aiAvailable = home.data?.ai.available ?? false;

  // Load a saved conversation, or reset for a new chat.
  const load = useCallback(async (id: string) => {
    setLoading(true);
    setLoadError(false);
    const { data, error } = await supabase
      .from("conversation_messages")
      .select("id,role,content,proposals,citations,mode,created_at")
      .eq("conversation_id", id)
      .order("created_at")
      .order("id")
      .limit(500);
    setLoading(false);
    if (error) {
      setLoadError(true);
      return null;
    }
    return (data ?? []).map(
      (m): UiMsg => ({
        id: m.id,
        role: m.role === "assistant" ? "assistant" : "user",
        content: m.content,
        proposals: Array.isArray(m.proposals) ? (m.proposals as unknown as Proposal[]) : [],
        citations: Array.isArray(m.citations) ? (m.citations as unknown as Citation[]) : [],
        mode: m.mode === "ai" || m.mode === "offline" ? m.mode : null,
        created_at: m.created_at,
      }),
    );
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
      const clean = text.trim();
      if (!clean || busy) return;
      const conversationId = c && UUID.test(c) ? c : (draftConvRef.current ??= crypto.randomUUID());
      const clientMessageId = opts.reuseId ?? crypto.randomUUID();
      const turn = ++turnRef.current;
      stickRef.current = true;
      setBusy(true);
      setMessages((prev) => {
        if (opts.reuseId) {
          return prev
            .filter((m) => m.id !== opts.replaceId)
            .map((m) => {
              if (m.id !== opts.reuseId) return m;
              const { failed: _f, stopped: _s, ...rest } = m;
              return rest;
            });
        }
        return [...prev, { id: clientMessageId, role: "user", content: clean, proposals: [], citations: [], mode: null, created_at: new Date().toISOString() }];
      });

      try {
        const res = await sendFn({
          data: { conversationId, clientMessageId, message: clean, tz, ...(opts.replaceId ? { replaceMessageId: opts.replaceId } : {}) },
        });
        qc.invalidateQueries({ queryKey: ["conversations"] });
        if (turnRef.current !== turn) {
          // The user pressed Stop: the late reply is discarded, not shown later.
          if (stoppedRef.current.delete(turn)) await supabase.from("conversation_messages").delete().eq("id", res.message.id);
          return;
        }
        setMessages((prev) => [...prev, res.message]);
        if (c !== res.conversationId) {
          skipLoadRef.current = res.conversationId;
          navigate({ to: "/coach", search: { c: res.conversationId }, replace: true });
        }
      } catch {
        if (turnRef.current === turn) {
          setMessages((prev) => prev.map((m) => (m.id === clientMessageId ? { ...m, failed: "No reply came back. Your message is kept — retrying won't send it twice." } : m)));
        }
      } finally {
        if (turnRef.current === turn) setBusy(false);
      }
    },
    [busy, c, navigate, qc, sendFn, tz],
  );

  const stop = useCallback(() => {
    if (!busy) return;
    stoppedRef.current.add(turnRef.current);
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

  const submit = () => {
    const text = input;
    setInput("");
    void send(text);
  };

  const updateProposal = (messageId: string, p: Proposal) =>
    setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, proposals: m.proposals.map((x) => (x.id === p.id ? p : x)) } : m)));

  const lastAssistantId = [...messages].reverse().find((m) => m.role === "assistant")?.id;
  const empty = messages.length === 0 && !loading && !busy && !loadError;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={scrollRef} onScroll={onScroll} className="relative min-h-0 flex-1 overflow-y-auto">
        {empty ? (
          <EmptyState
            home={home.data ?? null}
            homeLoading={home.isPending}
            onPrompt={(text, sendNow) => {
              if (sendNow) void send(text);
              else {
                setInput(text);
                composerRef.current?.focus();
              }
            }}
          />
        ) : (
          <div className="mx-auto w-full max-w-[760px] space-y-7 px-4 pb-6 pt-8 md:pt-10">
            {loading && <p className="text-sm text-muted-foreground">Loading conversation…</p>}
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
            {messages.map((m) =>
              m.role === "user" ? (
                <UserMessage
                  key={m.id}
                  msg={m}
                  onRetry={() => {
                    const stale = messages[messages.findIndex((x) => x.id === m.id) + 1];
                    void send(m.content, { reuseId: m.id, ...(stale?.role === "assistant" ? { replaceId: stale.id } : {}) });
                  }}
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
                          const idx = messages.findIndex((x) => x.id === m.id);
                          const prev = messages[idx - 1];
                          if (prev?.role === "user") void send(prev.content, { reuseId: prev.id, replaceId: m.id });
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
                    <span key={i} className="coach-dot h-1.5 w-1.5 rounded-full bg-foreground" style={{ animationDelay: `${i * 0.15}s` }} />
                  ))}
                </span>
                {STAGES[stage]}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="relative shrink-0 bg-background">
        {!atBottom && !empty && (
          <button
            type="button"
            aria-label="Jump to latest"
            onClick={() => {
              stickRef.current = true;
              setAtBottom(true);
              scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
            }}
            className="absolute -top-11 left-1/2 grid h-8 w-8 -translate-x-1/2 place-items-center rounded-full border border-border bg-card shadow-[var(--shadow-soft)]"
          >
            <ArrowDown className="h-4 w-4" />
          </button>
        )}
        <Composer ref={composerRef} value={input} onChange={setInput} onSend={submit} onStop={stop} busy={busy} aiAvailable={aiAvailable} />
      </div>
    </div>
  );
}

function UserMessage({ msg, onRetry, canRetry }: { msg: UiMsg; onRetry: () => void; canRetry: boolean }) {
  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="max-w-[85%] whitespace-pre-wrap rounded-3xl bg-secondary px-4 py-2.5 text-[15px] leading-relaxed text-secondary-foreground [overflow-wrap:anywhere]">
        {msg.content}
      </div>
      {(msg.failed || msg.stopped) && (
        <p className="text-xs text-muted-foreground">
          {msg.failed ?? "Stopped. No reply was kept."}{" "}
          <button type="button" disabled={!canRetry} onClick={onRetry} className="font-medium text-primary disabled:opacity-50">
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
  return (
    <div className="space-y-3">
      {msg.mode === "offline" && (
        <p className="inline-flex items-start gap-1.5 rounded-md border border-border bg-muted px-2 py-1 text-xs text-muted-foreground">
          <CloudOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {aiConfigured
            ? "Offline reply: the AI model didn't respond, so this was built with fixed rules from your own data."
            : "Offline reply: the AI model isn't connected, so this was built with fixed rules from your own data."}
        </p>
      )}
      <div className="prose-chat">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{ a: ({ children, href }) => <a href={href} target="_blank" rel="noreferrer noopener">{children}</a> }}
        >
          {msg.content}
        </ReactMarkdown>
      </div>

      {msg.proposals.length > 0 && (
        <div className="space-y-2">
          {msg.proposals.map((p) => (
            <ProposalCard key={p.id} messageId={msg.id} proposal={p} calendarConnected={calendarConnected} onChange={onProposal} />
          ))}
        </div>
      )}

      {msg.citations.length > 0 && (
        <div className="space-y-1">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">From your Playbook</p>
          {msg.citations.map((cite) => (
            <Link
              key={cite.id}
              to="/playbook"
              search={{ open: cite.id }}
              className="flex items-start gap-2 rounded-lg border border-border px-3 py-2 text-xs hover:bg-muted"
            >
              <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
              <span className="min-w-0">
                <span className="font-medium text-foreground">{cite.title}</span>
                {cite.starter && <span className="text-muted-foreground"> · starter technique</span>}
                <span className="mt-0.5 line-clamp-2 block text-muted-foreground">{cite.excerpt}</span>
              </span>
            </Link>
          ))}
        </div>
      )}

      <div className="flex items-center gap-1 text-muted-foreground">
        <button
          type="button"
          title="Copy"
          aria-label="Copy reply"
          className="grid h-8 w-8 place-items-center rounded-md hover:bg-accent hover:text-foreground"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(msg.content);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
        </button>
        {onRetry && (
          <button type="button" title="Try again" aria-label="Try again" className="grid h-8 w-8 place-items-center rounded-md hover:bg-accent hover:text-foreground" onClick={onRetry}>
            <RotateCcw className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}

function EmptyState({
  home,
  homeLoading,
  onPrompt,
}: {
  home: Awaited<ReturnType<typeof getCoachHome>> | null;
  homeLoading: boolean;
  onPrompt: (text: string, sendNow: boolean) => void;
}) {
  const hour = new Date().getHours();
  const part = hour < 5 ? "Still up" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const first = home?.name?.trim().split(/\s+/)[0];
  const next = home?.next ?? null;

  const prompts = [
    home?.calendarConnected
      ? { label: "Plan around my calls", text: "Plan my day around my calls" }
      : { label: "Plan my day", text: "Plan my day" },
    home && home.missedCount > 0
      ? { label: `Reschedule ${home.missedCount} missed`, text: "Reschedule what I missed" }
      : { label: "I'm stuck", text: "I'm stuck" },
    { label: "Review my week", text: "Review my week" },
  ];

  return (
    <div className="mx-auto flex min-h-full w-full max-w-[760px] flex-col justify-center px-4 py-10">
      <LogoMark className="h-9 w-9" />
      <h1 className="mt-5 text-3xl font-semibold tracking-tight md:text-4xl">
        {part}
        {first ? `, ${first}` : ""}.
      </h1>
      <p className="mt-2 text-base text-muted-foreground">Say a goal, a task or what just changed. You'll review every card before anything is saved.</p>

      <div className="mt-7 border-y border-border py-4">
        <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Next up</p>
        {homeLoading ? (
          <div className="mt-2 h-6 w-2/3 animate-pulse rounded bg-muted motion-reduce:animate-none" />
        ) : next ? (
          <div className="mt-1.5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <p className="min-w-0 text-lg font-medium">
              {next.time && <span className="mr-2 font-mono text-base text-primary">{next.time}</span>}
              <span className="[overflow-wrap:anywhere]">{next.title}</span>
              {next.kind === "task" && next.minutes ? <span className="ml-2 text-sm font-normal text-muted-foreground">{next.minutes} min</span> : null}
              {next.kind === "event" && <span className="ml-2 text-sm font-normal text-muted-foreground">on your calendar</span>}
            </p>
            {next.kind === "task" && (
              <button type="button" onClick={() => onPrompt(`Help me start: ${next.title}`, false)} className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary">
                Start <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        ) : (
          <p className="mt-1.5 text-base text-muted-foreground">
            Nothing planned for today yet.{" "}
            <button type="button" className="font-medium text-primary" onClick={() => onPrompt("My goal is ", false)}>
              Start with a goal
            </button>
          </p>
        )}
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        {prompts.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => onPrompt(p.text, true)}
            className={cn("rounded-full border border-border bg-card px-3.5 py-2 text-sm transition-colors hover:border-foreground/30 hover:bg-muted")}
          >
            {p.label}
          </button>
        ))}
      </div>

      {home && !home.ai.available && (
        <p className="mt-6 inline-flex items-start gap-1.5 text-xs text-muted-foreground">
          <CloudOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          The AI coach is offline ({home.ai.reason?.replace(/\.$/, "")}). Task capture, planning around your calendar and voice typing on your device still work, using fixed rules.
        </p>
      )}
    </div>
  );
}
