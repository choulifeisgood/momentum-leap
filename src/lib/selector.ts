// A small example-based method selector: TF-IDF vectors and one centroid per
// approved method, picked by cosine similarity, abstaining below a threshold.
// It is trained from labelled cases only. It is not a language model and it
// does not change the weights of any language model.
import { tokens } from "@/lib/playbook";

export const SELECTOR_SYSTEM = "Example-based selector (TF-IDF nearest centroid). No language-model weights are changed.";

export type SelectorClass = { id: string; vec: Record<string, number> };
export type SelectorModel = { idf: Record<string, number>; classes: SelectorClass[]; threshold: number; docs: number };
export type LabelledCase = { text: string; lessonId: string | null };
export type Selection = { id: string | null; score: number; runnerUp: { id: string; score: number } | null };

function tf(text: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of tokens(text)) out[t] = (out[t] ?? 0) + 1;
  return out;
}

function weigh(counts: Record<string, number>, idf: Record<string, number>): Record<string, number> {
  const vec: Record<string, number> = {};
  let norm = 0;
  for (const [t, c] of Object.entries(counts)) {
    const w = (1 + Math.log(c)) * (idf[t] ?? 0);
    if (w > 0) {
      vec[t] = w;
      norm += w * w;
    }
  }
  norm = Math.sqrt(norm);
  if (norm > 0) for (const t of Object.keys(vec)) vec[t] = (vec[t] ?? 0) / norm;
  return vec;
}

function dot(a: Record<string, number>, b: Record<string, number>): number {
  let s = 0;
  for (const [t, w] of Object.entries(a)) s += w * (b[t] ?? 0);
  return s;
}

export function trainSelector(lessons: Array<{ id: string; text: string }>, cases: LabelledCase[], threshold = 0.12): SelectorModel {
  const ids = new Set(lessons.map((l) => l.id));
  const docs: Array<{ id: string | null; counts: Record<string, number> }> = [
    ...lessons.map((l) => ({ id: l.id, counts: tf(l.text) })),
    ...cases.filter((c) => c.lessonId == null || ids.has(c.lessonId)).map((c) => ({ id: c.lessonId, counts: tf(c.text) })),
  ];
  const df: Record<string, number> = {};
  for (const d of docs) for (const t of Object.keys(d.counts)) df[t] = (df[t] ?? 0) + 1;
  const idf: Record<string, number> = {};
  for (const [t, n] of Object.entries(df)) idf[t] = Math.log((docs.length + 1) / (n + 1)) + 1;

  const classes = lessons.map((l): SelectorClass => {
    const sum: Record<string, number> = {};
    let norm = 0;
    for (const d of docs.filter((x) => x.id === l.id)) {
      for (const [t, w] of Object.entries(weigh(d.counts, idf))) sum[t] = (sum[t] ?? 0) + w;
    }
    for (const w of Object.values(sum)) norm += w * w;
    norm = Math.sqrt(norm);
    const vec: Record<string, number> = {};
    if (norm > 0) for (const [t, w] of Object.entries(sum)) vec[t] = Math.round((w / norm) * 1e4) / 1e4;
    return { id: l.id, vec };
  });
  return { idf, classes, threshold, docs: docs.length };
}

export function selectMethod(model: SelectorModel, text: string): Selection {
  const q = weigh(tf(text), model.idf);
  const scored = model.classes.map((c) => ({ id: c.id, score: dot(q, c.vec) })).sort((a, b) => b.score - a.score);
  const best = scored[0];
  const second = scored[1] ?? null;
  if (!best || best.score < model.threshold) return { id: null, score: best?.score ?? 0, runnerUp: best && best.score > 0 ? best : null };
  return { id: best.id, score: best.score, runnerUp: second && second.score > 0 ? second : null };
}

export type Evaluation = {
  total: number;
  correct: number;
  accuracy: number | null;
  /** cases where no method should be used */
  abstainTotal: number;
  abstainCorrect: number;
  misses: Array<{ text: string; expected: string | null; got: string | null; score: number }>;
};

export function evaluateSelector(model: SelectorModel, cases: LabelledCase[]): Evaluation {
  let correct = 0;
  let abstainTotal = 0;
  let abstainCorrect = 0;
  const misses: Evaluation["misses"] = [];
  for (const c of cases) {
    const got = selectMethod(model, c.text);
    const ok = got.id === c.lessonId;
    if (c.lessonId == null) {
      abstainTotal++;
      if (ok) abstainCorrect++;
    }
    if (ok) correct++;
    else misses.push({ text: c.text.slice(0, 200), expected: c.lessonId, got: got.id, score: Math.round(got.score * 100) / 100 });
  }
  return { total: cases.length, correct, accuracy: cases.length ? Math.round((correct / cases.length) * 1000) / 1000 : null, abstainTotal, abstainCorrect, misses: misses.slice(0, 25) };
}

/** An unseen test must not duplicate a training scenario. */
export function unseenCases(train: LabelledCase[], evaluation: LabelledCase[]): LabelledCase[] {
  const key = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  const trained = new Set(train.map((c) => key(c.text)));
  return evaluation.filter((c) => !trained.has(key(c.text)));
}

export function promotionGap(methodCount: number, unseenCount: number): string | null {
  if (!methodCount) return "Approve at least one lesson before releasing.";
  if (!unseenCount) return "Add an unseen test case before releasing. Test cases must differ from training cases.";
  return null;
}
