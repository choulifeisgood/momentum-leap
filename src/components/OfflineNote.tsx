import { CloudOff } from "lucide-react";
import { cn } from "@/lib/utils";

/** Shown wherever a result came from built-in rules instead of the AI model. */
export function OfflineNote({ className, children }: { className?: string; children?: React.ReactNode }) {
  return (
    <p className={cn("inline-flex items-start gap-1.5 text-xs text-muted-foreground", className)}>
      <CloudOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>{children ?? "Offline mode: the AI model isn't available, so this was built with fixed rules from your own data."}</span>
    </p>
  );
}
