import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import {
  ArrowUp,
  CalendarClock,
  CalendarPlus,
  GitCompareArrows,
  GraduationCap,
  Mail,
  Plug,
  ListPlus,
  Loader2,
  Mic,
  Plus,
  RotateCcw,
  Square,
  Target,
  X,
  Newspaper,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useDictation } from "@/lib/useDictation";
import { cn } from "@/lib/utils";

export type ComposerHandle = { focus: () => void };
export type ComposerAction =
  "plan" | "replan" | "capture" | "goal" | "decide" | "connect" | "teach" | "email" | "event" | "brief";

const ACTIONS: Array<{ id: ComposerAction; label: string; icon: typeof Plus }> = [
  { id: "brief", label: "Brief me", icon: Newspaper },
  { id: "plan", label: "Plan day", icon: CalendarClock },
  { id: "replan", label: "Replan missed work", icon: RotateCcw },
  { id: "capture", label: "Capture tasks", icon: ListPlus },
  { id: "goal", label: "Set a goal", icon: Target },
  { id: "decide", label: "Weigh a decision", icon: GitCompareArrows },
];

function clock(s: number) {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export const Composer = forwardRef<
  ComposerHandle,
  {
    value: string;
    onChange: (v: string) => void;
    onSend: () => void;
    onStop: () => void;
    onAction: (a: ComposerAction) => void;
    busy: boolean;
    aiAvailable: boolean;
    /** Shown only to the verified founder or an authorised editor. */
    canTeach?: boolean;
  }
>(function Composer({ value, onChange, onSend, onStop, onAction, busy, aiAvailable, canTeach }, ref) {
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const valueRef = useRef(value);
  valueRef.current = value;

  useImperativeHandle(ref, () => ({ focus: () => areaRef.current?.focus() }));

  // Auto-grow up to a limit, then scroll inside.
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [value]);

  const dictation = useDictation({
    useServer: aiAvailable,
    onText: (text) => {
      const cur = valueRef.current.trimEnd();
      onChange(cur ? `${cur} ${text}` : text);
      window.setTimeout(() => areaRef.current?.focus(), 0);
    },
  });

  const listening = dictation.state === "listening";
  const transcribing = dictation.state === "transcribing";
  const canSend = value.trim().length > 0 && !busy && !listening && !transcribing;

  return (
    <div className="mx-auto w-full max-w-[768px] px-3 pb-2 md:px-4 md:pb-3">
      {dictation.error && (
        <div
          role="alert"
          className="mb-2 flex items-start gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs text-muted-foreground"
        >
          <span className="flex-1">{dictation.error}</span>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={dictation.clearError}
            className="rounded p-0.5 hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div
        className={cn(
          "rounded-[28px] border bg-card shadow-[var(--shadow-soft)] transition-colors",
          listening ? "border-primary" : "border-input",
        )}
      >
        {listening || transcribing ? (
          <div className="flex min-h-[56px] items-center gap-3 px-4 py-2.5" aria-live="polite">
            {listening ? (
              <span className="relative grid h-3 w-3 shrink-0 place-items-center">
                <span className="absolute h-3 w-3 animate-ping rounded-full bg-destructive/60 motion-reduce:animate-none" />
                <span className="h-2.5 w-2.5 rounded-full bg-destructive" />
              </span>
            ) : (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                {listening ? `Listening · ${clock(dictation.elapsed)}` : "Turning speech into text…"}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {listening
                  ? dictation.interim ||
                    (dictation.engine === "device"
                      ? "Using your device's speech recognition. Nothing is sent until you press send."
                      : "Audio is transcribed and then discarded. Nothing is sent until you press send.")
                  : "You'll be able to edit it before sending."}
              </p>
            </div>
            {listening && (
              <>
                <button
                  type="button"
                  onClick={dictation.cancel}
                  className="h-9 rounded-full px-3 text-sm text-muted-foreground hover:bg-accent"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={dictation.stop}
                  aria-label="Stop listening"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-foreground px-3.5 text-sm font-medium text-background"
                >
                  <Square className="h-3 w-3 fill-current" /> Done
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="flex items-end gap-1 p-1.5">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Tools"
                  title="Planning and actions"
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-foreground hover:bg-accent"
                >
                  <Plus className="h-5 w-5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="start" className="w-56">
                {ACTIONS.map((a) => (
                  <DropdownMenuItem key={a.id} className="min-h-11 md:min-h-9" onSelect={() => onAction(a.id)}>
                    <a.icon className="mr-2 h-4 w-4" /> {a.label}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem className="min-h-11 md:min-h-9" onSelect={() => onAction("email")}>
                  <Mail className="mr-2 h-4 w-4" /> Write an email
                </DropdownMenuItem>
                <DropdownMenuItem className="min-h-11 md:min-h-9" onSelect={() => onAction("event")}>
                  <CalendarPlus className="mr-2 h-4 w-4" /> Add a calendar event
                </DropdownMenuItem>
                <DropdownMenuItem className="min-h-11 md:min-h-9" onSelect={() => onAction("connect")}>
                  <Plug className="mr-2 h-4 w-4" /> Connect accounts
                </DropdownMenuItem>
                {canTeach && (
                  <DropdownMenuItem className="min-h-11 md:min-h-9" onSelect={() => onAction("teach")}>
                    <GraduationCap className="mr-2 h-4 w-4" /> Teach Silicon AI
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
            <textarea
              ref={areaRef}
              rows={1}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  if (canSend) onSend();
                }
              }}
              placeholder="Ask anything"
              aria-label="Message Silicon"
              className="max-h-[220px] min-h-[44px] min-w-0 flex-1 resize-none bg-transparent px-1 py-2.5 text-base leading-6 outline-hidden placeholder:text-muted-foreground"
            />
            <button
              type="button"
              onClick={dictation.start}
              disabled={busy}
              aria-label="Dictate"
              title="Dictate"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-foreground hover:bg-accent disabled:opacity-50"
            >
              <Mic className="h-5 w-5" />
            </button>
            {busy ? (
              <button
                type="button"
                onClick={onStop}
                aria-label="Stop"
                title="Stop (Esc)"
                className="m-1 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-foreground text-background"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onSend}
                disabled={!canSend}
                aria-label="Send"
                className="m-1 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-foreground text-background transition-opacity disabled:opacity-25"
              >
                <ArrowUp className="h-5 w-5" />
              </button>
            )}
          </div>
        )}
      </div>
      <p className="mt-1.5 text-center text-[11px] text-muted-foreground">
        Chats save automatically. You approve tasks, emails and calendar changes.
      </p>
    </div>
  );
});
