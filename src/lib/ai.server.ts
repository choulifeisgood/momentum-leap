// Server-only. The single place that talks to a language model.
// The project uses exactly one model for every AI feature; when it cannot be
// reached the callers fall back to deterministic logic and say so.

export const AI_MODEL = "gemini-3.5-flash-lite";
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${AI_MODEL}:generateContent`;

export function aiConfigured(): boolean {
  return !!process.env["GEMINI_API_KEY"];
}

export function aiStatus() {
  return aiConfigured()
    ? { available: true, model: AI_MODEL, reason: null }
    : { available: false, model: AI_MODEL, reason: "No Gemini API key is set for this app." };
}

type Part = { text: string } | { inlineData: { mimeType: string; data: string } };
type Turn = { role: "user" | "model"; parts: Part[] };

async function generate(body: Record<string, unknown>): Promise<string | null> {
  const key = process.env["GEMINI_API_KEY"];
  if (!key) return null;
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text();
      console.error(`[ai] ${AI_MODEL} request failed [${res.status}]: ${text.slice(0, 500)}`);
      return null;
    }
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = (json.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
    return text.trim();
  } catch (e) {
    console.error("[ai] request error", e);
    return null;
  }
}

/** Returns parsed JSON from the model, or null when the model is unavailable or replied badly. */
export async function aiJSON(opts: {
  system: string;
  user: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
  temperature?: number;
}): Promise<Record<string, unknown> | null> {
  const contents: Turn[] = [
    ...(opts.history ?? []).map((m): Turn => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    })),
    { role: "user", parts: [{ text: opts.user }] },
  ];
  const text = await generate({
    systemInstruction: { parts: [{ text: opts.system }] },
    contents,
    generationConfig: { temperature: opts.temperature ?? 0.4, responseMimeType: "application/json" },
  });
  if (!text) return null;
  try {
    const parsed: unknown = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    console.error("[ai] model returned non-JSON output");
    return null;
  }
}

/** Transcribes audio held only in memory for this request. Returns null when unavailable. */
export async function aiTranscribe(base64: string, mimeType: string): Promise<string | null> {
  const text = await generate({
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
  });
  return text;
}
