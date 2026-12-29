import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { MessageSquarePlus, Search, Sparkles } from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { ALL_NAV } from "@/components/nav";

/** ⌘K: jump to a page or hand a sentence to the coach. Nothing here writes data. */
export function CommandPalette({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const close = () => {
    setOpen(false);
    setInput("");
  };
  const ask = input.trim();

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open commands"
        title="Commands (⌘K)"
        className={
          compact
            ? "grid h-9 w-9 place-items-center rounded-lg text-sidebar-foreground/80 hover:bg-sidebar-accent"
            : "flex h-9 w-full items-center gap-2 rounded-lg border border-sidebar-border bg-background/60 px-2.5 text-left text-sm text-muted-foreground hover:bg-background"
        }
      >
        <Search className="h-4 w-4 shrink-0" />
        {!compact && (
          <>
            <span className="min-w-0 flex-1 truncate">Jump to…</span>
            <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium">⌘K</kbd>
          </>
        )}
      </button>

      <CommandDialog open={open} onOpenChange={(v) => (v ? setOpen(true) : close())}>
        <CommandInput value={input} onValueChange={setInput} placeholder="Go to a page, or type something for the coach…" />
        <CommandList>
          <CommandEmpty>No matching page.</CommandEmpty>
          {ask.length > 1 && (
            <CommandGroup heading="Coach">
              <CommandItem
                value={`ask coach ${ask}`}
                onSelect={() => {
                  close();
                  navigate({ to: "/coach", search: { q: ask } });
                }}
              >
                <Sparkles className="mr-2 h-4 w-4 text-primary" />
                <span className="truncate">Ask the coach: “{ask}”</span>
              </CommandItem>
            </CommandGroup>
          )}
          <CommandGroup heading="Go to">
            <CommandItem
              value="new chat coach"
              onSelect={() => {
                close();
                navigate({ to: "/coach" });
              }}
            >
              <MessageSquarePlus className="mr-2 h-4 w-4" /> New chat
            </CommandItem>
            {ALL_NAV.map((item) => {
              const Icon = item.icon;
              return (
                <CommandItem
                  key={item.to}
                  value={item.label}
                  onSelect={() => {
                    close();
                    navigate({ to: item.to });
                  }}
                >
                  <Icon className="mr-2 h-4 w-4" /> {item.label}
                </CommandItem>
              );
            })}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
