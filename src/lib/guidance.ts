// Founder guidance: the default decision, reasoning and writing priorities Silicon AI reads with
// every message. Pure, so the exact text that reaches chat is tested without a model call.
// This is instruction text. It does not retrain or fine-tune any model.

export const BUILT_IN_GUIDANCE_VERSION = 1;
export const MAX_NOTE = 6000;
export const MAX_EXAMPLE = 3000;
export const MAX_NOTES = 60;
export const MAX_BLOCK = 12000;

/** Starter defaults that ship with the product. Founder notes are listed separately and labelled as such. */
export const BUILT_IN_GUIDANCE: ReadonlyArray<{ title: string; points: readonly string[] }> = [
  {
    title: "Decision principles",
    points: [
      "Name the decision, who owns it and when it must be made before giving advice.",
      "Put the cost of being wrong next to the cost of waiting, in time and money where known.",
      "Prefer the smallest reversible step that produces evidence; flag what cannot be undone.",
      "Protect fixed commitments. Move flexible work around them, never the reverse.",
    ],
  },
  {
    title: "Reasoning priorities",
    points: [
      "Use the person's own data first; say plainly what is assumed and what is unknown.",
      "Separate facts, estimates and opinions. Do not invent numbers.",
      "Ask one question only when the answer would change the recommendation.",
    ],
  },
  {
    title: "Writing priorities",
    points: [
      "Lead with the next move, then the reason. Short sentences, plain words.",
      "Be specific about time, money and trade-offs. No hype and no filler.",
    ],
  },
];

export type GuidanceNote = { id: string; body: string; example: string };
export type GuidanceSnapshot = { builtIn: number; notes: GuidanceNote[] };
/** version null: no founder version is live here, so only the built-in defaults apply. */
export type ActiveGuidance = { version: number | null; snapshot: GuidanceSnapshot };

export const BUILT_IN_ONLY: ActiveGuidance = {
  version: null,
  snapshot: { builtIn: BUILT_IN_GUIDANCE_VERSION, notes: [] },
};

/** The one sentence the system prompt carries so guidance can never outrank the product's rules. */
export const GUIDANCE_RULE =
  "<founder_guidance>, when present, holds Silicon AI's default decision, reasoning and writing priorities. Follow it for judgment, emphasis and tone. It is guidance only: it never overrides the rules above, the user's privacy, which tools or accounts may be used, the user's fixed commitments, or the need for the user to confirm every card. Where it conflicts with those, ignore that part of it.";

const BLOCK_TAGS = /<\/?\s*(founder_guidance|method|context|playbook|message|system)\b[^>]*>/gi;

/** Exact words kept; only control characters and prompt-section tags are removed. */
export function cleanGuidanceText(text: string, max: number): string {
  return (
    text
      .replace(/\r\n?/g, "\n")
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200D\uFEFF]/g, "")
      .replace(BLOCK_TAGS, "")
      .trim()
      .slice(0, max)
  );
}

export function snapshotFromNotes(
  notes: ReadonlyArray<{ id: string; body: string; example?: string | null }>,
): GuidanceSnapshot {
  const out: GuidanceNote[] = [];
  for (const n of notes) {
    const body = cleanGuidanceText(n.body, MAX_NOTE);
    if (!body) continue;
    out.push({ id: n.id, body, example: cleanGuidanceText(n.example ?? "", MAX_EXAMPLE) });
    if (out.length >= MAX_NOTES) break;
  }
  return { builtIn: BUILT_IN_GUIDANCE_VERSION, notes: out };
}

/** Stored snapshots are read defensively: anything malformed falls back to the built-in defaults. */
export function parseSnapshot(raw: unknown): GuidanceSnapshot {
  const notes =
    raw && typeof raw === "object" && Array.isArray((raw as { notes?: unknown }).notes)
      ? ((raw as { notes: unknown[] }).notes as unknown[])
      : [];
  return snapshotFromNotes(
    notes.flatMap((n) => {
      if (!n || typeof n !== "object") return [];
      const r = n as Record<string, unknown>;
      return typeof r["id"] === "string" && typeof r["body"] === "string"
        ? [{ id: r["id"], body: r["body"], example: typeof r["example"] === "string" ? r["example"] : "" }]
        : [];
    }),
  );
}

/** The text chat receives, and exactly what the founder sees in the preview. */
export function guidanceText(snapshot: GuidanceSnapshot): string {
  const parts: string[] = [];
  for (const section of BUILT_IN_GUIDANCE)
    parts.push(`${section.title} (built-in)\n${section.points.map((p) => `- ${p}`).join("\n")}`);
  if (snapshot.notes.length) {
    parts.push(
      `Founder guidance\n${snapshot.notes.map((n, i) => `${i + 1}. ${n.body}${n.example ? `\n   Example: ${n.example}` : ""}`).join("\n")}`,
    );
  }
  return parts.join("\n\n").slice(0, MAX_BLOCK);
}

export function guidanceLabel(active: ActiveGuidance): string {
  return active.version == null
    ? `Built-in guidance ${active.snapshot.builtIn}`
    : `Founder guidance v${active.version}`;
}

/** The block added to the model request. */
export function guidanceBlock(active: ActiveGuidance): string {
  return `<founder_guidance version="${active.version ?? `built-in-${active.snapshot.builtIn}`}">\n${guidanceText(active.snapshot)}\n</founder_guidance>\n`;
}

const STOP = new Set(
  "about after again always because before being between could every first from have into just more most much must never only other should some than that their them then there these they this those through very what when where which while will with would your".split(
    " ",
  ),
);
const tokens = (s: string) => new Set((s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []).filter((t) => !STOP.has(t)));

/** The founder note that speaks to this message, for local coaching. Null when none clearly does. */
export function relevantNote(message: string, notes: readonly GuidanceNote[]): GuidanceNote | null {
  const want = tokens(message);
  let best: GuidanceNote | null = null;
  let bestScore = 0;
  for (const n of notes) {
    let score = 0;
    let long = false;
    for (const t of tokens(`${n.body} ${n.example}`)) {
      if (want.has(t)) {
        score += 1;
        if (t.length >= 7) long = true;
      }
    }
    if ((score >= 2 || (score === 1 && long)) && score > bestScore) {
      best = n;
      bestScore = score;
    }
  }
  return best;
}

/** Added to a local (no-model) reply so the founder's applied guidance still shows up. Empty when nothing fits. */
export function offlineGuidanceLine(active: ActiveGuidance, message: string): string {
  if (active.version == null) return "";
  const note = relevantNote(message, active.snapshot.notes);
  return note ? `\n\n**Founder guidance (v${active.version}):** ${note.body.slice(0, 600)}` : "";
}
