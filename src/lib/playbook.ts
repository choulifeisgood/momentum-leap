// Playbook helpers shared by the browser and the server. No secrets here.

export type PlaybookSnippet = {
  id: string;
  title: string;
  content: string;
  tags: string[];
  source: string | null;
  starter: boolean;
};

/** Built-in starter techniques. General, well-known methods — not the user's own writing. */
export const STARTER_TECHNIQUES: PlaybookSnippet[] = [
  {
    id: "starter-if-then",
    title: "If-then planning",
    content:
      "Decide in advance when and where you will act: \"If [situation], then I will [first action].\" The cue does the remembering, so you spend no willpower deciding in the moment.\n\nExample: \"If it is 9:00 and I have sat down with coffee, then I will open the proposal and write the first paragraph.\" Add a backup: \"If I get pulled into a call, then I start right after it ends.\"",
    tags: ["starting", "habits", "procrastination", "plan"],
    source: "Starter technique",
    starter: true,
  },
  {
    id: "starter-mvns",
    title: "Minimum viable next step",
    content:
      "When a task feels too big to start, shrink it until starting is trivial: the smallest visible action you can finish in about ten minutes. Momentum comes after starting, not before.\n\nExample: instead of \"write the investor update\", the next step is \"open last month's update and list three numbers that changed\". Stuck, overwhelmed or avoiding it? Make the step smaller again.",
    tags: ["stuck", "overwhelmed", "starting", "procrastination", "start"],
    source: "Starter technique",
    starter: true,
  },
  {
    id: "starter-premortem",
    title: "Pre-mortem",
    content:
      "Before committing to a plan, imagine it has already failed and ask why. List the two or three most likely causes, then add one prevention or fallback for each.\n\nExample: \"The launch slipped because legal review took a week.\" Prevention: send the draft to legal today, before the copy is final. Useful for goals, deadlines, launches and risky weeks.",
    tags: ["risk", "goal", "deadline", "launch", "planning", "review"],
    source: "Starter technique",
    starter: true,
  },
  {
    id: "starter-timeboxing",
    title: "Timeboxing",
    content:
      "Give a task a fixed start and end on the calendar instead of an open-ended to-do. When the box ends, you stop or deliberately book another one. The limit forces a decision about what \"good enough\" means.\n\nExample: \"Pricing page review, 14:00–14:45.\" At 14:45 you ship the notes you have. Works best for the day's schedule, around meetings and calls.",
    tags: ["schedule", "calendar", "day", "focus", "meetings", "calls", "time", "block"],
    source: "Starter technique",
    starter: true,
  },
];

const STOP = new Set(
  "a an and are as at be but by for from have how i if in into is it me my of on or so that the this to up was we what when will with you your im".split(" "),
);

export function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
}

/** Simple keyword overlap score, used for the built-in starters. */
export function rankStarters(query: string, limit = 2): PlaybookSnippet[] {
  const q = new Set(tokens(query));
  if (q.size === 0) return [];
  return STARTER_TECHNIQUES.map((s) => {
    const title = new Set(tokens(s.title));
    const body = new Set(tokens(s.content));
    let score = 0;
    for (const w of q) {
      if (s.tags.includes(w)) score += 3;
      if (title.has(w)) score += 3;
      else if (body.has(w)) score += 1;
    }
    return { s, score };
  })
    .filter((x) => x.score >= 3)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.s);
}

export type ImportSection = { title: string; content: string };

const MAX_SECTION = 8000;
const MAX_SECTIONS = 200;

/** Splits a .md file on headings and a .txt file on blank-line gaps or rule lines. */
export function splitSections(text: string, filename: string): ImportSection[] {
  const clean = text.replace(/\r\n?/g, "\n").trim();
  if (!clean) return [];
  const base = filename.replace(/\.[^.]+$/, "") || "Imported note";
  const isMd = /\.(md|markdown)$/i.test(filename) || /^#{1,6}\s+\S/m.test(clean);
  const out: ImportSection[] = [];

  if (isMd) {
    let title = base;
    let buf: string[] = [];
    const flush = () => {
      const content = buf.join("\n").trim();
      if (content) out.push({ title, content });
      buf = [];
    };
    for (const line of clean.split("\n")) {
      const h = /^#{1,6}\s+(.+?)\s*#*$/.exec(line);
      if (h && h[1]) {
        flush();
        title = h[1].trim();
      } else buf.push(line);
    }
    flush();
  } else {
    const blocks = clean.split(/\n\s*(?:[-=*_]{3,}\s*\n|\n\s*\n)/);
    for (const block of blocks) {
      const b = block.trim();
      if (!b) continue;
      const lines = b.split("\n");
      const first = (lines[0] ?? "").trim();
      if (lines.length > 1 && first.length <= 80) {
        out.push({ title: first.replace(/[:.]$/, ""), content: lines.slice(1).join("\n").trim() || first });
      } else {
        const words = first.split(/\s+/).slice(0, 8).join(" ");
        out.push({ title: words.length < first.length ? `${words}…` : words || base, content: b });
      }
    }
    if (out.length === 1 && out[0]) out[0].title = base;
  }

  return out.slice(0, MAX_SECTIONS).map((s) => ({
    title: s.title.slice(0, 160),
    content: s.content.slice(0, MAX_SECTION),
  }));
}

export function parseTags(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[,#\n]/)
        .map((t) => t.trim().toLowerCase())
        .filter((t) => t.length > 0 && t.length <= 40),
    ),
  ).slice(0, 12);
}
