// Pure facts and rules for the assistant bridge. The pages that describe it and the tools themselves share this,
// so what a person is told matches what an assistant can actually do.
import { tokens } from "@/lib/context";

export const PUBLIC_SITE = "https://momentum-leap.lovable.app";
export const MCP_URL = `${PUBLIC_SITE}/mcp`;

export const BRIDGE_TOOLS = [
  { name: "list_goals", title: "List goals", reads: "Your goals: title, status, deadline and success measure." },
  { name: "list_scheduled_work", title: "List scheduled work", reads: "Your scheduled Silicon AI blocks for up to 14 days: title, status, start and end." },
  { name: "find_focus_slots", title: "Find focus slots", reads: "Free time inside your working hours, worked out from your Silicon AI blocks only. Google Calendar is not read." },
  { name: "get_today_brief", title: "Today's brief", reads: "A prioritised brief built from your goals and tasks only: missed work, near deadlines, untimed tasks." },
  { name: "find_founder_method", title: "Find a founder method", reads: "The short public part of the best-matching approved method: title, when it applies, when not to use it, what to do. None of your data." },
  { name: "prepare_plan", title: "Prepare a plan", reads: "Your working hours and Silicon AI blocks, to lay out tasks the assistant describes. It returns a preview and a link; nothing is saved until you approve it in Silicon AI." },
] as const;

export const BRIDGE_NEVER = "Connected assistants cannot read your chats, Playbook, mail, documents, Google Calendar or imported conversations, and cannot add, change or delete anything.";

export type PublicMethod = { id: string; title: string; domain: string; applies_when: string; abstain_when: string; action: string; tags: string[] };

/** Reads the lookup's reply defensively; anything malformed is dropped. */
export function parseMethods(raw: unknown): { version: number | null; methods: PublicMethod[] } {
  const r = (raw && typeof raw === "object" ? raw : {}) as { version?: unknown; methods?: unknown };
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
  const methods = (Array.isArray(r.methods) ? r.methods : []).flatMap((m): PublicMethod[] => {
    const o = (m && typeof m === "object" ? m : {}) as Record<string, unknown>;
    const title = str(o["title"], 200).trim();
    const action = str(o["action"], 1200).trim();
    if (!title || !action) return [];
    return [{ id: str(o["id"], 80), title, domain: str(o["domain"], 80), applies_when: str(o["applies_when"], 600), abstain_when: str(o["abstain_when"], 600), action, tags: Array.isArray(o["tags"]) ? o["tags"].filter((t): t is string => typeof t === "string").slice(0, 12).map((t) => t.slice(0, 40)) : [] }];
  });
  return { version: typeof r.version === "number" ? r.version : null, methods };
}

/** Keyword match between a situation and each method's title, tags and "applies when". Null when nothing clearly fits. */
export function matchMethod(methods: readonly PublicMethod[], situation: string): { method: PublicMethod; shared: string[] } | null {
  const want = tokens(situation);
  let best: { method: PublicMethod; shared: string[]; score: number } | null = null;
  for (const m of methods) {
    const strong = new Set(tokens(`${m.title} ${m.tags.join(" ")}`));
    const weak = new Set(tokens(`${m.applies_when} ${m.domain}`));
    const shared = want.filter((t) => strong.has(t) || weak.has(t));
    const score = want.reduce((n, t) => n + (strong.has(t) ? 2 : weak.has(t) ? 1 : 0), 0);
    if (score >= 2 && (!best || score > best.score)) best = { method: m, shared, score };
  }
  return best ? { method: best.method, shared: best.shared } : null;
}

/** A link that opens Silicon AI with the plan text waiting, unsent, in the message box. Opening it saves nothing. */
export function planReviewUrl(text: string): string {
  return `${PUBLIC_SITE}/coach#am-capture=${encodeURIComponent(`Plan my day:\n${text.trim().slice(0, 2000)}`)}`;
}
