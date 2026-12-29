import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronsUpDown, FlaskConical, LogOut, Menu, MoreHorizontal, PanelLeft, Search, Settings, SquarePen, X } from "lucide-react";
import { CommandPalette } from "@/components/CommandPalette";
import { CheckInModal } from "@/components/CheckInModal";
import { ChatHistory } from "@/components/ChatHistory";
import { NudgeBanner } from "@/components/NudgeBanner";
import { LogoMark } from "@/components/Logo";
import { MORE_NAV, PRIMARY_NAV } from "@/components/nav";
import { useAuth } from "@/lib/auth";
import { hasCapture, launch } from "@/lib/capture";
import { getStudioAccess } from "@/lib/studio.functions";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const COLLAPSE_KEY = "silicon.sidebar.collapsed";

function isActive(path: string, to: string) {
  return path === to || path.startsWith(`${to}/`);
}

// One row style for every sidebar entry: 44px tall on touch screens, 36px with a mouse.
const row = (compact: boolean, active = false) =>
  cn(
    "flex items-center gap-2.5 rounded-lg text-sm transition-colors",
    compact ? "h-10 w-10 justify-center" : "min-h-11 w-full px-2.5 md:min-h-9",
    active ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent/70",
  );

function MoreMenu({ compact, path, onNavigate }: { compact: boolean; path: string; onNavigate?: () => void }) {
  const navigate = useNavigate();
  const inMore = MORE_NAV.some((i) => isActive(path, i.to));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" title="More" aria-label="More tools" className={row(compact, inMore)}>
          <MoreHorizontal className="h-4 w-4 shrink-0" />
          {!compact && <span className="flex-1 text-left">More</span>}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="start" className="w-52">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">More tools</DropdownMenuLabel>
        {MORE_NAV.map((item) => {
          const Icon = item.icon;
          return (
            <DropdownMenuItem
              key={item.to}
              onSelect={() => {
                onNavigate?.();
                navigate({ to: item.to });
              }}
            >
              <Icon className="mr-2 h-4 w-4" /> {item.label}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SidebarBody({ compact, onNavigate, onToggle, editor }: { compact: boolean; onNavigate?: () => void; onToggle?: () => void; editor: boolean }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { signOut, user } = useAuth();
  const email = user?.email ?? "";
  const [search, setSearch] = useState("");

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className={cn("flex h-13 shrink-0 items-center pt-1", compact ? "justify-center" : "justify-between px-2")}>
        {!compact && (
          <Link to="/coach" onClick={onNavigate} aria-label="Silicon AI" className="grid h-10 w-10 place-items-center rounded-lg hover:bg-sidebar-accent/70">
            <LogoMark className="h-6 w-6" />
          </Link>
        )}
        {onToggle && (
          <button
            type="button"
            onClick={onToggle}
            aria-label={compact ? "Open sidebar" : "Close sidebar"}
            title={compact ? "Open sidebar (⌘B)" : "Close sidebar (⌘B)"}
            className="grid h-10 w-10 place-items-center rounded-lg text-muted-foreground hover:bg-sidebar-accent/70"
          >
            {compact ? <LogoMark className="h-6 w-6" /> : <PanelLeft className="h-[18px] w-[18px]" />}
          </button>
        )}
      </div>

      <div className={cn("shrink-0 space-y-0.5", compact ? "flex flex-col items-center" : "px-2")}>
        <Link to="/coach" onClick={() => { launch.reopenLatest = false; onNavigate?.(); }} title="New chat (⌘⇧O)" className={row(compact)}>
          <SquarePen className="h-4 w-4 shrink-0" />
          {!compact && "New chat"}
        </Link>
        {compact ? (
          <button type="button" onClick={onToggle} title="Search chats" aria-label="Search chats" className={row(true)}>
            <Search className="h-4 w-4" />
          </button>
        ) : (
          <label className={cn(row(false), "cursor-text focus-within:bg-sidebar-accent/70")}>
            <Search className="h-4 w-4 shrink-0" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search chats"
              aria-label="Search chats"
              className="min-w-0 flex-1 bg-transparent text-base outline-hidden placeholder:text-sidebar-foreground md:text-sm"
            />
            {search && (
              <button type="button" aria-label="Clear search" onClick={() => setSearch("")} className="grid h-6 w-6 place-items-center rounded text-muted-foreground hover:text-foreground">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </label>
        )}
      </div>

      <nav aria-label="Main" className={cn("mt-3 shrink-0 space-y-0.5", compact ? "flex flex-col items-center" : "px-2")}>
        {PRIMARY_NAV.map((item) => {
          const Icon = item.icon;
          return (
            <Link key={item.to} to={item.to} onClick={onNavigate} title={item.label} className={row(compact, isActive(path, item.to))}>
              <Icon className="h-4 w-4 shrink-0" />
              {!compact && item.label}
            </Link>
          );
        })}
        {editor && (
          <Link to="/studio" onClick={onNavigate} title="Studio" className={row(compact, isActive(path, "/studio"))}>
            <FlaskConical className="h-4 w-4 shrink-0" />
            {!compact && "Studio"}
          </Link>
        )}
        <MoreMenu compact={compact} path={path} {...(onNavigate ? { onNavigate } : {})} />
      </nav>

      {compact ? <div className="flex-1" /> : <ChatHistory search={search} {...(onNavigate ? { onNavigate } : {})} />}

      <div className={cn("shrink-0 p-2", compact && "flex justify-center")}>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="Account" className={cn(row(compact), "min-h-11")}>
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-foreground text-xs font-semibold uppercase text-background">
                {email.charAt(0) || "S"}
              </span>
              {!compact && (
                <>
                  <span className="min-w-0 flex-1 truncate text-left">{email}</span>
                  <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                </>
              )}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-56">
            <DropdownMenuLabel className="truncate text-xs font-normal text-muted-foreground">{email}</DropdownMenuLabel>
            <DropdownMenuItem asChild>
              <Link to="/settings" onClick={onNavigate}>
                <Settings className="mr-2 h-4 w-4" /> Settings
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => signOut()}>
              <LogOut className="mr-2 h-4 w-4" /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [drawer, setDrawer] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const accessFn = useServerFn(getStudioAccess);

  // Decided once, as the signed-in app opens: land on the latest conversation
  // unless the visit names a chat, another page, or carries text for a draft.
  useState(() => {
    const loc = window.location;
    launch.reopenLatest = loc.pathname === "/coach" && !new URLSearchParams(loc.search).has("c") && !hasCapture();
    return null;
  });

  const access = useQuery({
    queryKey: ["studio-access", user?.id],
    enabled: !!user?.id,
    queryFn: () => accessFn(),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const editor = access.data?.editor === true;

  useEffect(() => {
    setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === "1");
  }, []);

  const toggle = () =>
    setCollapsed((v) => {
      window.localStorage.setItem(COLLAPSE_KEY, v ? "0" : "1");
      return !v;
    });

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.shiftKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        navigate({ to: "/coach" });
      } else if (mod && !e.shiftKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggle();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background">
      <aside className={cn("hidden shrink-0 bg-sidebar transition-[width] duration-200 motion-reduce:transition-none md:block", collapsed ? "w-14" : "w-[260px]")}>
        <SidebarBody compact={collapsed} onToggle={toggle} editor={editor} />
      </aside>

      <Sheet open={drawer} onOpenChange={setDrawer}>
        <SheetContent side="left" className="w-[86vw] max-w-[300px] border-sidebar-border bg-sidebar p-0 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
          <SheetTitle className="sr-only">Chats and navigation</SheetTitle>
          <SidebarBody compact={false} onNavigate={() => setDrawer(false)} editor={editor} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 items-center justify-between gap-2 bg-background px-2 pt-[env(safe-area-inset-top)] md:px-4" style={{ minHeight: "calc(3.25rem + env(safe-area-inset-top))" }}>
          <button type="button" aria-label="Open history and menu" onClick={() => setDrawer(true)} className="grid h-11 w-11 place-items-center rounded-lg hover:bg-accent md:hidden">
            <Menu className="h-5 w-5" />
          </button>
          <Link to="/coach" className="rounded-lg px-2 py-1.5 text-[17px] font-semibold tracking-tight hover:bg-accent md:text-lg">
            Silicon AI
          </Link>
          <Link to="/coach" onClick={() => { launch.reopenLatest = false; }} aria-label="New chat" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-accent md:invisible">
            <SquarePen className="h-5 w-5" />
          </Link>
        </header>

        <NudgeBanner />

        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom)]">{children}</main>
      </div>

      <CommandPalette />
      <CheckInModal />
    </div>
  );
}

export function PageHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function PageContainer({ children }: { children: ReactNode }) {
  return <div className="mx-auto max-w-5xl px-4 py-6 md:px-10 md:py-10">{children}</div>;
}
