import { useMemo, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal, Pencil, Pin, PinOff, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type Conv = { id: string; title: string; pinned: boolean; last_message_at: string };

const COLS = "id,title,pinned,last_message_at";

function groupOf(c: Conv, now: Date): string {
  if (c.pinned) return "Pinned";
  const d = new Date(c.last_message_at);
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const t = d.getTime();
  if (t >= startToday) return "Today";
  if (t >= startToday - 86_400_000) return "Yesterday";
  if (t >= startToday - 7 * 86_400_000) return "Previous 7 days";
  if (t >= startToday - 30 * 86_400_000) return "Previous 30 days";
  return "Older";
}

const ORDER = ["Pinned", "Today", "Yesterday", "Previous 7 days", "Previous 30 days", "Older"];

export function ChatHistory({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useAuth();
  const userId = user?.id;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const activeId = useRouterState({
    select: (s) => (s.location.pathname.startsWith("/coach") ? ((s.location.search as { c?: string }).c ?? null) : null),
  });
  const [search, setSearch] = useState("");
  const [renaming, setRenaming] = useState<Conv | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleting, setDeleting] = useState<Conv | null>(null);
  const term = search.trim().replace(/[%_,()\\]/g, " ").trim();

  const list = useQuery({
    queryKey: ["conversations", userId, term],
    enabled: !!userId,
    queryFn: async (): Promise<Conv[]> => {
      if (!term) {
        const { data, error } = await supabase
          .from("conversations")
          .select(COLS)
          .order("pinned", { ascending: false })
          .order("last_message_at", { ascending: false })
          .order("id")
          .limit(150);
        if (error) throw error;
        return data ?? [];
      }
      const [byTitle, byText] = await Promise.all([
        supabase.from("conversations").select(COLS).ilike("title", `%${term}%`).order("last_message_at", { ascending: false }).limit(50),
        supabase.from("conversation_messages").select("conversation_id").ilike("content", `%${term}%`).order("created_at", { ascending: false }).limit(200),
      ]);
      if (byTitle.error) throw byTitle.error;
      const found = new Map<string, Conv>((byTitle.data ?? []).map((c) => [c.id, c]));
      const ids = Array.from(new Set((byText.data ?? []).map((m) => m.conversation_id))).filter((id) => !found.has(id)).slice(0, 50);
      if (ids.length) {
        const { data } = await supabase.from("conversations").select(COLS).in("id", ids);
        for (const c of data ?? []) found.set(c.id, c);
      }
      return Array.from(found.values()).sort((a, b) => b.last_message_at.localeCompare(a.last_message_at));
    },
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["conversations"] });

  const rename = useMutation({
    mutationFn: async ({ id, title }: { id: string; title: string }) => {
      const { error } = await supabase.from("conversations").update({ title, updated_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      setRenaming(null);
      refresh();
    },
    onError: () => toast.error("Could not rename the chat."),
  });

  const pin = useMutation({
    mutationFn: async (c: Conv) => {
      const { error } = await supabase.from("conversations").update({ pinned: !c.pinned }).eq("id", c.id);
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: () => toast.error("Could not update the chat."),
  });

  const remove = useMutation({
    mutationFn: async (c: Conv) => {
      const { error } = await supabase.from("conversations").delete().eq("id", c.id);
      if (error) throw error;
      return c;
    },
    onSuccess: (c) => {
      setDeleting(null);
      refresh();
      toast.success("Chat deleted.");
      if (c.id === activeId) navigate({ to: "/coach" });
    },
    onError: () => toast.error("Could not delete the chat."),
  });

  const groups = useMemo(() => {
    const now = new Date();
    const map = new Map<string, Conv[]>();
    for (const c of list.data ?? []) {
      const g = term ? "Results" : groupOf(c, now);
      map.set(g, [...(map.get(g) ?? []), c]);
    }
    return (term ? ["Results"] : ORDER).flatMap((g) => (map.has(g) ? [{ label: g, items: map.get(g) ?? [] }] : []));
  }, [list.data, term]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative px-3 pb-2">
        <Search className="pointer-events-none absolute left-5.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search chats"
          aria-label="Search chats"
          className="h-8.5 w-full rounded-lg border border-transparent bg-sidebar-accent/70 pl-8 pr-8 text-sm outline-hidden placeholder:text-muted-foreground focus:border-ring"
        />
        {search && (
          <button type="button" aria-label="Clear search" onClick={() => setSearch("")} className="absolute right-5 top-2 rounded p-0.5 text-muted-foreground hover:text-foreground">
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {list.isPending ? (
          <p className="px-2 py-3 text-xs text-muted-foreground">Loading chats…</p>
        ) : list.isError ? (
          <div className="px-2 py-3 text-xs text-muted-foreground">
            Couldn't load chats.{" "}
            <button type="button" className="font-medium text-primary" onClick={() => list.refetch()}>
              Retry
            </button>
          </div>
        ) : groups.length === 0 ? (
          <p className="px-2 py-3 text-xs text-muted-foreground">{term ? "No chats match that search." : "Your chats will appear here."}</p>
        ) : (
          groups.map((g) => (
            <div key={g.label} className="mb-3">
              <div className="px-2 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{g.label}</div>
              <ul>
                {g.items.map((c) => (
                  <li key={c.id} className="group relative">
                    <Link
                      to="/coach"
                      search={{ c: c.id }}
                      onClick={onNavigate}
                      className={cn(
                        "block truncate rounded-lg py-1.5 pl-2.5 pr-8 text-sm transition-colors",
                        c.id === activeId ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground" : "text-sidebar-foreground/85 hover:bg-sidebar-accent/60",
                      )}
                    >
                      {c.title}
                    </Link>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          aria-label={`Options for ${c.title}`}
                          className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-md text-muted-foreground hover:bg-background hover:text-foreground"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start" className="w-40">
                        <DropdownMenuItem
                          onSelect={() => {
                            setRenameValue(c.title);
                            setRenaming(c);
                          }}
                        >
                          <Pencil className="mr-2 h-4 w-4" /> Rename
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => pin.mutate(c)}>
                          {c.pinned ? <PinOff className="mr-2 h-4 w-4" /> : <Pin className="mr-2 h-4 w-4" />}
                          {c.pinned ? "Unpin" : "Pin"}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setDeleting(c)}>
                          <Trash2 className="mr-2 h-4 w-4" /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </div>

      <Dialog open={!!renaming} onOpenChange={(v) => !v && setRenaming(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Rename chat</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const title = renameValue.trim().slice(0, 120);
              if (renaming && title) rename.mutate({ id: renaming.id, title });
            }}
          >
            <Input autoFocus value={renameValue} onChange={(e) => setRenameValue(e.target.value)} aria-label="Chat name" maxLength={120} />
            <DialogFooter className="mt-4">
              <Button type="button" variant="ghost" onClick={() => setRenaming(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!renameValue.trim() || rename.isPending}>
                {rename.isPending ? "Saving…" : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(v) => !v && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this chat?</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleting?.title}” and its messages will be permanently deleted. Goals and tasks you saved from it stay where they are.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                if (deleting) remove.mutate(deleting);
              }}
            >
              {remove.isPending ? "Deleting…" : "Delete chat"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
