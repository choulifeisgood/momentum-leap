import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { MessageSquarePlus, Sparkles } from "lucide-react";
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
export function CommandPalette() {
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
      <CommandDialog open={open} onOpenChange={(v) => (v ? setOpen(true) : close())}>
        <CommandInput value={input} onValueChange={setInput} placeholder="Go to a page, or type something for Silicon…" />
        <CommandList>
          <CommandEmpty>No matching page.</CommandEmpty>
          {ask.length > 1 && (
            <CommandGroup heading="Ask">
              <CommandItem
                value={`ask coach ${ask}`}
                onSelect={() => {
                  close();
                  navigate({ to: "/coach", search: { q: ask } });
                }}
              >
                <Sparkles className="mr-2 h-4 w-4 text-primary" />
                <span className="truncate">Ask Silicon: “{ask}”</span>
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
