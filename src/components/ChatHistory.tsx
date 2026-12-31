import { useMemo, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, MoreHorizontal, Pencil, Pin, PinOff, Trash2 } from "lucide-react";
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

export function ChatHistory({ onNavigate, search }: { onNavigate?: () => void; search: string }) {
  const { user } = useAuth();
  const userId = user?.id;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const activeId = useRouterState({
    select: (s) => (s.location.pathname.startsWith("/coach") ? ((s.location.search as { c?: string }).c ?? null) : null),
  });
  const [exporting, setExporting] = useState<Conv | null>(null);
  const [renaming, setRenaming] = useState<Conv | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleting, setDeleting] = useState<Conv | null>(null);
  const term = search.trim().replace(/[%_,()\\]/g, " ").trim();

  // Conversations are read a screenful at a time; one extra row tells whether older ones exist.
  const [shown, setShown] = useState(150);
  const list = useQuery({
    queryKey: ["conversations", userId, term, shown],
    placeholderData: (prev) => prev,
    enabled: !!userId,
    queryFn: async (): Promise<Conv[]> => {
      if (!term) {
        const { data, error } = await supabase
          .from("conversations")
          .select(COLS)
          .order("pinned", { ascending: false })
          .order("last_message_at", { ascending: false })
          .order("id")
          .limit(shown + 1);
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

  const hasOlder = !term && (list.data?.length ?? 0) > shown;
  const groups = useMemo(() => {
    const now = new Date();
    const map = new Map<string, Conv[]>();
    for (const c of term ? (list.data ?? []) : (list.data ?? []).slice(0, shown)) {
      const g = term ? "Results" : groupOf(c, now);
      map.set(g, [...(map.get(g) ?? []), c]);
    }
    return (term ? ["Results"] : ORDER).flatMap((g) => (map.has(g) ? [{ label: g, items: map.get(g) ?? [] }] : []));
  }, [list.data, term, shown]);

  return (
    <div className="mt-3 flex min-h-0 flex-1 flex-col">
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
<>
          {groups.map((g) => (
            <div key={g.label} className="mb-3">
              <div className="px-2.5 pb-1 pt-2 text-xs font-medium text-muted-foreground">{g.label === "Today" || g.label === "Results" || g.label === "Pinned" ? g.label : g.label}</div>
              <ul>
                {g.items.map((c) => (
                  <li key={c.id} className="group relative">
                    <Link
                      to="/coach"
                      search={{ c: c.id }}
                      onClick={onNavigate}
                      className={cn(
                        "flex min-h-11 items-center rounded-lg pl-2.5 pr-11 text-sm transition-colors md:min-h-9 md:pr-9",
                        c.id === activeId ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground" : "text-sidebar-foreground/85 hover:bg-sidebar-accent/60",
                      )}
                    >
                      <span className="truncate">{c.title}</span>
                    </Link>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          aria-label={`Options for ${c.title}`}
                          className="absolute right-0 top-0 grid h-11 w-11 place-items-center rounded-md text-muted-foreground hover:text-foreground md:right-1 md:top-1 md:h-7 md:w-7 md:hover:bg-background"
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
                        <DropdownMenuItem onSelect={() => setExporting(c)}>
                          <Download className="mr-2 h-4 w-4" /> Export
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
          ))}
          {hasOlder && (
            <button type="button" disabled={list.isFetching} onClick={() => setShown((n) => n + 150)} className="min-h-11 w-full rounded-lg px-2 text-left text-xs font-medium text-primary hover:bg-accent md:min-h-9">
              {list.isFetching ? "Loading…" : "Show older chats"}
            </button>
          )}
          </>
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

      <AlertDialog open={!!exporting} onOpenChange={(v) => !v && setExporting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Export this chat?</AlertDialogTitle>
            <AlertDialogDescription>
              “{exporting?.title}” will be downloaded to this device as a file containing every message exactly as written. It is not sent anywhere else.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async (e) => {
                e.preventDefault();
                const conv = exporting;
                if (!conv) return;
                const messages: unknown[] = [];
                let offset = 0;
                for (;;) {
                  const { data, error } = await supabase.from("conversation_messages")
                    .select("id,role,content,proposals,citations,mode,meta,created_at")
                    .eq("conversation_id", conv.id).order("created_at").order("id").range(offset, offset + 199);
                  if (error) {
                    toast.error("Could not export the chat. Nothing was downloaded.");
                    return;
                  }
                  if (!data?.length) break;
                  messages.push(...data);
                  offset += data.length;
                }
                const file = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), conversation: conv, messages }, null, 2)], { type: "application/json" });
                const url = URL.createObjectURL(file);
                const a = document.createElement("a");
                a.href = url;
                a.download = `silicon-chat-${conv.id.slice(0, 8)}.json`;
                a.click();
                URL.revokeObjectURL(url);
                setExporting(null);
                toast.success("Chat downloaded.");
              }}
            >
              Download
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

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
