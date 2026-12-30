// Server-only. The single place that talks to a language model.
// The project uses exactly one model for every AI feature. Nothing is sent unless the key is set,
// the operator has confirmed the model may be used, and the person has opted in. When it cannot be
// used or fails, callers fall back to deterministic logic and say so.
import { AI_STATE_TEXT, decideAiState, type AiFailure, type AiState } from "./aiGate";

export const AI_MODEL = "gemini-3.5-flash-lite";
export const AI_TIMEOUT_MS = 20_000;
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${AI_MODEL}:generateContent`;

export type AiAccess = { state: AiState };
type ProfileReader = { from: (table: "profiles") => { select: (cols: string) => { maybeSingle: () => PromiseLike<{ data: unknown; error: unknown }> } } };

export function aiConfigured(): boolean {
  return !!process.env["GEMINI_API_KEY"];
}

/** Read once per request with the caller's own client, so row isolation decides whose choice is read. Fails closed. */
export async function aiAccess(sb: unknown): Promise<AiAccess> {
  const keySet = aiConfigured();
  const operatorVerified = process.env["REMOTE_AI_OPERATOR_VERIFIED"] === "true";
  let optedIn = false;
  if (keySet && operatorVerified) {
    try {
      const { data, error } = await (sb as ProfileReader).from("profiles").select("remote_ai_opt_in").maybeSingle();
      optedIn = !error && (data as { remote_ai_opt_in?: unknown } | null)?.remote_ai_opt_in === true;
    } catch {
      optedIn = false;
    }
  }
  return { state: decideAiState({ keySet, operatorVerified, optedIn }) };
}

export function aiStatus(access: AiAccess) {
  return { available: access.state === "ready", model: AI_MODEL, state: access.state, reason: AI_STATE_TEXT[access.state] };
}

type Part = { text: string } | { inlineData: { mimeType: string; data: string } };
type Turn = { role: "user" | "model"; parts: Part[] };
export type CallOpts = { access: AiAccess; signal?: AbortSignal; timeoutMs?: number };
type Outcome = { ok: true; text: string } | { ok: false; failure: AiFailure | "blocked" };

async function generate(body: Record<string, unknown>, opts: CallOpts): Promise<Outcome> {
  const key = process.env["GEMINI_API_KEY"];
  if (opts.access.state !== "ready" || !key) return { ok: false, failure: "blocked" };
  if (opts.signal?.aborted) return { ok: false, failure: "cancelled" };
  const ctl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctl.abort();
  }, opts.timeoutMs ?? AI_TIMEOUT_MS);
  const onAbort = () => ctl.abort();
  opts.signal?.addEventListener("abort", onAbort, { once: true });
  const started = Date.now();
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    if (!res.ok) {
      // Only the status is logged: never the provider's body, the prompt or the key.
      console.error(`[ai] ${AI_MODEL} failed status=${res.status} ms=${Date.now() - started}`);
      return { ok: false, failure: "failed" };
    }
    const json = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
    const text = (json.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
    if (!text) {
      console.error(`[ai] ${AI_MODEL} failed empty=1 ms=${Date.now() - started}`);
      return { ok: false, failure: "failed" };
    }
    return { ok: true, text };
  } catch {
    const failure: AiFailure = timedOut ? "timeout" : opts.signal?.aborted ? "cancelled" : "failed";
    console.error(`[ai] ${AI_MODEL} ${failure} ms=${Date.now() - started}`);
    return { ok: false, failure };
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onAbort);
  }
}

type JsonOpts = CallOpts & {
  system: string;
  user: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
  temperature?: number;
};

/** Parsed JSON plus why there is none: `blocked` means nothing was sent. */
export async function aiJSONResult(opts: JsonOpts): Promise<{ data: Record<string, unknown> | null; failure: AiFailure | "blocked" | null }> {
  const contents: Turn[] = [
    ...(opts.history ?? []).map((m): Turn => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
    { role: "user", parts: [{ text: opts.user }] },
  ];
  const out = await generate(
    { systemInstruction: { parts: [{ text: opts.system }] }, contents, generationConfig: { temperature: opts.temperature ?? 0.4, responseMimeType: "application/json" } },
    opts,
  );
  if (!out.ok) return { data: null, failure: out.failure };
  try {
    const parsed: unknown = JSON.parse(out.text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return { data: parsed as Record<string, unknown>, failure: null };
  } catch {
    /* reported below */
  }
  console.error(`[ai] ${AI_MODEL} failed unreadable=1`);
  return { data: null, failure: "failed" };
}

/** Returns parsed JSON from the model, or null when it may not be used, is unavailable or replied badly. */
export async function aiJSON(opts: JsonOpts): Promise<Record<string, unknown> | null> {
  return (await aiJSONResult(opts)).data;
}

/** Transcribes audio held only in memory for this request. Returns null when unavailable. */
export async function aiTranscribe(base64: string, mimeType: string, opts: CallOpts): Promise<string | null> {
  const out = await generate(
    {
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { mimeType, data: base64 } },
            { text: "Transcribe this recording word for word. Return only the transcript, with no commentary. If there is no speech, return an empty string." },
          ],
        },
      ],
      generationConfig: { temperature: 0 },
    },
    opts,
  );
  return out.ok ? out.text : null;
}
