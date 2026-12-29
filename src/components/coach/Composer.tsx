import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { ArrowUp, Loader2, Mic, Square, X } from "lucide-react";
import { useDictation } from "@/lib/useDictation";
import { cn } from "@/lib/utils";

export type ComposerHandle = { focus: () => void };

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
    busy: boolean;
    aiAvailable: boolean;
  }
>(function Composer({ value, onChange, onSend, onStop, busy, aiAvailable }, ref) {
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
    <div className="mx-auto w-full max-w-[760px] px-3 pb-3 md:px-4 md:pb-4">
      {dictation.error && (
        <div role="alert" className="mb-2 flex items-start gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
          <span className="flex-1">{dictation.error}</span>
          <button type="button" aria-label="Dismiss" onClick={dictation.clearError} className="rounded p-0.5 hover:text-foreground">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className={cn("rounded-3xl border bg-card shadow-[var(--shadow-soft)] transition-colors focus-within:border-ring", listening ? "border-primary" : "border-input")}>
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
                  ? dictation.interim || (dictation.engine === "device" ? "Using your device's speech recognition. Nothing is sent until you press send." : "Audio is transcribed and then discarded. Nothing is sent until you press send.")
                  : "You'll be able to edit it before sending."}
              </p>
            </div>
            {listening && (
              <>
                <button type="button" onClick={dictation.cancel} className="h-9 rounded-full px-3 text-sm text-muted-foreground hover:bg-accent">
                  Cancel
                </button>
                <button type="button" onClick={dictation.stop} aria-label="Stop listening" className="inline-flex h-9 items-center gap-1.5 rounded-full bg-foreground px-3.5 text-sm font-medium text-background">
                  <Square className="h-3 w-3 fill-current" /> Done
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="flex items-end gap-1.5 p-2">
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
              placeholder="Say or type a goal, a task, or what changed…"
              aria-label="Message the coach"
              className="max-h-[220px] min-h-[40px] flex-1 resize-none bg-transparent px-3 py-2 text-base leading-6 outline-hidden placeholder:text-muted-foreground md:text-[15px]"
            />
            <button
              type="button"
              onClick={dictation.start}
              disabled={busy}
              aria-label="Dictate"
              title="Dictate"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
            >
              <Mic className="h-5 w-5" />
            </button>
            {busy ? (
              <button type="button" onClick={onStop} aria-label="Stop" title="Stop (Esc)" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-foreground text-background">
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onSend}
                disabled={!canSend}
                aria-label="Send"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-opacity disabled:opacity-30"
              >
                <ArrowUp className="h-5 w-5" />
              </button>
            )}
          </div>
        )}
      </div>
      <p className="mt-1.5 hidden text-center text-[11px] text-muted-foreground md:block">
        Enter to send · Shift+Enter for a new line · Esc to stop · ⌘K to jump anywhere
      </p>
    </div>
  );
});
