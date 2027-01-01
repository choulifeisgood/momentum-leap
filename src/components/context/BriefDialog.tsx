import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { briefMe, saveContextSettings } from "@/lib/context.functions";
import {
  anySourceOn,
  briefText,
  sourceStateText,
  type Brief,
  type BriefLine,
  type ContextSettings,
} from "@/lib/context";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const briefKey = (userId: string) => ["brief", userId] as const;
export type BriefData = { brief: Brief; settings: ContextSettings };

export function checkedLabel(iso: string | null): string {
  if (!iso) return "Not checked yet";
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return `Checked ${sameDay ? "today" : d.toLocaleDateString(undefined, { day: "numeric", month: "short" })} at ${d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`;
}

function Section({ title, lines, onUse }: { title: string; lines: BriefLine[]; onUse: (text: string) => void }) {
  if (!lines.length) return null;
  return (
    <section aria-label={title}>
      <h3 className="text-sm font-semibold">{title}</h3>
      <ul className="mt-2 space-y-3">
        {lines.map((l, i) => (
          <li key={i} className="text-sm">
            <p className="[overflow-wrap:anywhere]">{l.text}</p>
            <p className="mt-0.5 text-muted-foreground">{l.why}</p>
            <p className="mt-0.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">
              Source:{" "}
              {l.cites.map((c, j) => (
                <span key={j}>
                  {j ? "; " : ""}
                  {c.link ? (
                    <a href={c.link} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                      {c.label}
                    </a>
                  ) : (
                    c.label
                  )}
                  {c.date ? `, ${c.date}` : ""}
                </span>
              ))}
            </p>
            {l.draft ? (
              <button
                type="button"
                className="mt-1 inline-flex min-h-11 items-center font-medium text-primary md:min-h-0"
                onClick={() => onUse(l.draft as string)}
              >
                Put this in the message box
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The brief is built when this opens or when Refresh is pressed. Nothing here is sent or saved until the person acts. */
export function BriefDialog({
  open,
  onOpenChange,
  userId,
  tz,
  onUse,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  userId: string;
  tz: string;
  onUse: (text: string) => void;
}) {
  const qc = useQueryClient();
  const briefFn = useServerFn(briefMe);
  const saveFn = useServerFn(saveContextSettings);
  const q = useQuery({
    queryKey: briefKey(userId),
    queryFn: () => briefFn({ data: { tz } }) as Promise<BriefData>,
    enabled: open,
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const b = q.data?.brief;
  const settings = q.data?.settings;
  const use = (text: string) => {
    onUse(text);
    onOpenChange(false);
  };
  const startSimple = async () => {
    if (!settings) return;
    try {
      await saveFn({
        data: {
          sources: { ...settings.sources, goals: true, tasks: true },
          gmailLabels: settings.gmailLabels,
          gmailDays: settings.gmailDays,
          docs: settings.docs,
          autoRefresh: settings.autoRefresh,
        },
      });
      await qc.invalidateQueries({ queryKey: ["context-settings"] });
      await q.refetch();
    } catch {
      toast.error("That choice wasn't saved. Try again.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Your brief</DialogTitle>
          <DialogDescription>
            Built now from the sources you switched on, with fixed rules on Silicon AI's server. Building it does not
            save it or send it to Gemini. You can separately include summaries in chat with Gemini. Text from mail,
            documents and imports is shown as information only.
          </DialogDescription>
        </DialogHeader>

        {q.isPending ? (
          <div className="space-y-3" role="status" aria-label="Building your brief">
            <div className="h-5 w-2/3 animate-pulse rounded bg-muted motion-reduce:animate-none" />
            <div className="h-24 animate-pulse rounded bg-muted motion-reduce:animate-none" />
            <div className="h-24 animate-pulse rounded bg-muted motion-reduce:animate-none" />
          </div>
        ) : q.isError || !b || !settings ? (
          <div className="space-y-3 text-sm">
            <p>The brief couldn't be built just now. Nothing was read or changed.</p>
            <Button variant="outline" onClick={() => void q.refetch()}>
              Try again
            </Button>
          </div>
        ) : !anySourceOn(settings) ? (
          <div className="space-y-3 text-sm">
            <p>No sources are switched on, so there is nothing to brief you on yet. You choose each source yourself.</p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void startSimple()}>Use my goals and tasks</Button>
              <Button variant="outline" asChild>
                <Link to="/connections" hash="context" onClick={() => onOpenChange(false)}>
                  Choose sources
                </Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div>
              <p className="text-base font-medium">{b.headline}</p>
              <p className="mt-1 text-xs text-muted-foreground" aria-live="polite">
                {checkedLabel(b.checkedAt)}
                {b.partial ? " · Some sources couldn't be read, so this is a partial brief." : ""}
              </p>
            </div>
            <Section title="Priorities" lines={b.priorities} onUse={use} />
            <Section title="Clashes" lines={b.conflicts} onUse={use} />
            <Section title="Commitments ahead" lines={b.commitments} onUse={use} />
            <Section title="Suggested next steps" lines={b.nextSteps} onUse={use} />
            <section aria-label="Sources checked">
              <h3 className="text-sm font-semibold">Sources checked</h3>
              <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                {b.sources.map((s) => (
                  <li key={s.source}>
                    <span className="text-foreground">{s.name}</span>: {sourceStateText(s.state)}
                    {s.count ? ` (${s.count})` : ""}
                    {s.note ? ` · ${s.note}` : ""}
                  </li>
                ))}
              </ul>
            </section>
            <div className="flex flex-wrap gap-2 border-t border-border pt-4">
              <Button onClick={() => use(briefText(b))}>Put the brief in the message box</Button>
              <Button variant="outline" disabled={q.isFetching} onClick={() => void q.refetch()}>
                <RefreshCw className="mr-2 h-4 w-4" /> {q.isFetching ? "Checking…" : "Check again"}
              </Button>
              <Button variant="ghost" asChild>
                <Link to="/connections" hash="context" onClick={() => onOpenChange(false)}>
                  Change sources
                </Link>
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Putting it in the message box does not send it. If you send it and have switched on the language model,
              that message goes to the model like any other.
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
