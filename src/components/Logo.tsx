import { cn } from "@/lib/utils";

/** The Alpha Momentum mark: an angular A whose crossbar rises to the right. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("h-7 w-7 text-primary", className)}>
      <path fill="currentColor" d="M3 28 13.6 3h4.8L29 28h-5.3L16 9.2 8.3 28z" />
      <path fill="currentColor" d="m9.6 22.6 12.3-6 1.8 4-12.3 6z" />
    </svg>
  );
}

export function Logo({ className, showName = true }: { className?: string; showName?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      {showName && <span className="text-[15px] font-semibold tracking-tight text-foreground">Alpha Momentum</span>}
    </span>
  );
}
