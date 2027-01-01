// Server-only. Reads the active founder release so every signed-in person gets
// the same approved methods, without exposing drafts or the studio tables.
import { currentEnvironment } from "@/lib/environment.server";
import { selectMethod, type SelectorModel } from "@/lib/selector";
import { BUILT_IN_ONLY, parseSnapshot, type ActiveGuidance } from "@/lib/guidance";

export type ReleaseLesson = {
  id: string;
  title: string;
  domain: string;
  principle: string;
  applies_when: string;
  abstain_when: string;
  action: string;
  why: string;
  ask_or_defer: string;
  ideal_answer: string;
  counterexample: string;
  source: string;
  tags: string[];
};
export type ReleaseSnapshot = { lessons: ReleaseLesson[]; model: SelectorModel; trainCases: number };
export type ActiveMethod = { version: number; lesson: ReleaseLesson; score: number };

export function lessonText(l: Pick<ReleaseLesson, "title" | "applies_when" | "principle" | "tags">): string {
  return `${l.title}\n${l.applies_when}\n${l.principle}\n${l.tags.join(" ")}`;
}

/** The approved method that fits this message in the active release, or null (none active, or the selector abstains). */
export async function activeMethod(message: string): Promise<ActiveMethod | null> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.from("studio_releases").select("version,snapshot").eq("is_active", true).eq("environment", currentEnvironment()).maybeSingle();
    if (error || !data) return null;
    const snap = data.snapshot as unknown as ReleaseSnapshot;
    if (!snap || !Array.isArray(snap.lessons) || !snap.model) return null;
    const pick = selectMethod(snap.model, message);
    const lesson = pick.id ? snap.lessons.find((l) => l.id === pick.id) : undefined;
    return lesson ? { version: data.version, lesson, score: pick.score } : null;
  } catch (e) {
    console.error("[studio] could not read the active release", e);
    return null;
  }
}

/** The founder guidance live in this environment. Falls back to the built-in defaults; drafts are never read here. */
export async function activeGuidance(): Promise<ActiveGuidance> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.from("studio_guidance").select("version,snapshot").eq("is_active", true).eq("environment", currentEnvironment()).maybeSingle();
    if (error || !data) return BUILT_IN_ONLY;
    return { version: data.version, snapshot: parseSnapshot(data.snapshot) };
  } catch {
    console.error("[studio] could not read the live guidance");
    return BUILT_IN_ONLY;
  }
}
