import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { ChevronsUpDown, LogOut, Menu, MessageSquare, MoreHorizontal, PanelLeft, SquarePen } from "lucide-react";
import { CommandPalette } from "@/components/CommandPalette";
import { CheckInModal } from "@/components/CheckInModal";
import { ChatHistory } from "@/components/ChatHistory";
import { NudgeBanner } from "@/components/NudgeBanner";
import { LogoMark } from "@/components/Logo";
import { MORE_NAV, PRIMARY_NAV } from "@/components/nav";
import { useAuth } from "@/lib/auth";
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

const COLLAPSE_KEY = "am.sidebar.collapsed";

function isActive(path: string, to: string) {
  return path === to || path.startsWith(`${to}/`);
}

function MoreMenu({ compact, path, onNavigate }: { compact: boolean; path: string; onNavigate?: () => void }) {
  const navigate = useNavigate();
  const inMore = MORE_NAV.some((i) => isActive(path, i.to));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          title="More"
          className={cn(
            "flex items-center gap-3 rounded-lg text-sm text-sidebar-foreground/85 transition-colors hover:bg-sidebar-accent/60",
            compact ? "h-9 w-9 justify-center" : "w-full px-2.5 py-1.5",
            inMore && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
          )}
        >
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

function SidebarBody({ compact, onNavigate, onToggle }: { compact: boolean; onNavigate?: () => void; onToggle?: () => void }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { signOut, user } = useAuth();
  const email = user?.email ?? "";

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className={cn("flex h-14 shrink-0 items-center", compact ? "justify-center" : "justify-between px-3")}>
        {!compact && (
          <Link to="/coach" onClick={onNavigate} className="flex items-center gap-2.5 rounded-lg px-1.5 py-1">
            <LogoMark className="h-6 w-6" />
            <span className="text-[15px] font-semibold tracking-tight">Alpha Momentum</span>
          </Link>
        )}
        {onToggle && (
          <button
            type="button"
            onClick={onToggle}
            aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
            title={compact ? "Expand sidebar (⌘B)" : "Collapse sidebar (⌘B)"}
            className="grid h-9 w-9 place-items-center rounded-lg text-sidebar-foreground/70 hover:bg-sidebar-accent"
          >
            {compact ? <LogoMark className="h-6 w-6" /> : <PanelLeft className="h-4 w-4" />}
          </button>
        )}
      </div>

      <div className={cn("shrink-0 space-y-1.5", compact ? "flex flex-col items-center px-0" : "px-3")}>
        <Link
          to="/coach"
          onClick={onNavigate}
          title="New chat (⌘⇧O)"
          className={cn(
            "flex items-center gap-2.5 rounded-lg text-sm font-medium transition-colors",
            compact ? "h-9 w-9 justify-center hover:bg-sidebar-accent" : "h-9 border border-sidebar-border bg-background px-2.5 hover:bg-sidebar-accent/60",
          )}
        >
          <SquarePen className="h-4 w-4 shrink-0" />
          {!compact && "New chat"}
        </Link>
        <CommandPalette compact={compact} />
      </div>

      <nav aria-label="Main" className={cn("mt-3 shrink-0 space-y-0.5", compact ? "flex flex-col items-center" : "px-3")}>
        {PRIMARY_NAV.map((item) => {
          const Icon = item.icon;
          const active = isActive(path, item.to);
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              title={item.label}
              className={cn(
                "flex items-center gap-3 rounded-lg text-sm transition-colors",
                compact ? "h-9 w-9 justify-center" : "px-2.5 py-1.5",
                active ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground" : "text-sidebar-foreground/85 hover:bg-sidebar-accent/60",
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {!compact && item.label}
            </Link>
          );
        })}
        <MoreMenu compact={compact} path={path} {...(onNavigate ? { onNavigate } : {})} />
      </nav>

      {compact ? (
        <div className="flex-1" />
      ) : (
        <div className="mt-4 flex min-h-0 flex-1 flex-col border-t border-sidebar-border pt-3">
          <ChatHistory {...(onNavigate ? { onNavigate } : {})} />
        </div>
      )}

      <div className={cn("shrink-0 border-t border-sidebar-border p-2", compact && "flex justify-center")}>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Account"
              className={cn("flex items-center gap-2.5 rounded-lg text-sm hover:bg-sidebar-accent/60", compact ? "h-9 w-9 justify-center" : "w-full px-2 py-1.5")}
            >
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-foreground text-xs font-semibold uppercase text-background">
                {email.charAt(0) || "A"}
              </span>
              {!compact && (
                <>
                  <span className="min-w-0 flex-1 truncate text-left text-sidebar-foreground/85">{email}</span>
                  <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                </>
              )}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-56">
            <DropdownMenuLabel className="truncate text-xs font-normal text-muted-foreground">{email}</DropdownMenuLabel>
            <DropdownMenuItem asChild>
              <Link to="/settings" onClick={onNavigate}>
                Settings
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

const TABS = [
  { to: "/coach", label: "Coach", icon: MessageSquare },
  PRIMARY_NAV[0],
  PRIMARY_NAV[1],
  PRIMARY_NAV[5],
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const [drawer, setDrawer] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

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
      <aside
        className={cn(
          "hidden shrink-0 border-r border-sidebar-border bg-sidebar transition-[width] duration-200 md:block",
          collapsed ? "w-14" : "w-[272px]",
        )}
      >
        <SidebarBody compact={collapsed} onToggle={toggle} />
      </aside>

      <Sheet open={drawer} onOpenChange={setDrawer}>
        <SheetContent side="left" className="w-[88vw] max-w-[320px] border-sidebar-border bg-sidebar p-0 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SidebarBody compact={false} onNavigate={() => setDrawer(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-border bg-background px-2 pt-[env(safe-area-inset-top)] md:hidden" style={{ height: "calc(3rem + env(safe-area-inset-top))" }}>
          <button type="button" aria-label="Open menu" onClick={() => setDrawer(true)} className="grid h-10 w-10 place-items-center rounded-lg hover:bg-accent">
            <Menu className="h-5 w-5" />
          </button>
          <Link to="/coach" className="flex items-center gap-2">
            <LogoMark className="h-5 w-5" />
            <span className="text-sm font-semibold tracking-tight">Alpha Momentum</span>
          </Link>
          <Link to="/coach" aria-label="New chat" className="grid h-10 w-10 place-items-center rounded-lg hover:bg-accent">
            <SquarePen className="h-5 w-5" />
          </Link>
        </header>

        <NudgeBanner />

        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">{children}</main>

        <nav aria-label="Quick navigation" className="grid shrink-0 grid-cols-5 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] md:hidden">
          {TABS.map((item) => {
            const Icon = item.icon;
            const active = isActive(path, item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn("flex h-14 flex-col items-center justify-center gap-0.5 text-[11px]", active ? "font-medium text-primary" : "text-muted-foreground")}
              >
                <Icon className="h-5 w-5" />
                {item.label}
              </Link>
            );
          })}
          <button type="button" onClick={() => setDrawer(true)} className="flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] text-muted-foreground">
            <MoreHorizontal className="h-5 w-5" />
            More
          </button>
        </nav>
      </div>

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
