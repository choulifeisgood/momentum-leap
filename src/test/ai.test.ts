import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { decideAiState } from "@/lib/aiGate";
import { AI_MODEL, aiAccess, aiJSONResult, aiStatus } from "@/lib/ai.server";

const ready = { state: "ready" as const };
const ok = (obj: unknown) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] }), {
    status: 200,
  });
const profile = (row: unknown, error: unknown = null, adult = true) => ({
  auth: { getUser: async () => ({ data: { user: { user_metadata: { silicon_adult_ai_v1: adult } } }, error: null }) },
  from: () => ({ select: () => ({ maybeSingle: async () => ({ data: row, error }) }) }),
});
let logged: string;

beforeEach(() => {
  process.env["GEMINI_API_KEY"] = "test-key-not-real";
  process.env["REMOTE_AI_OPERATOR_VERIFIED"] = "true";
  logged = "";
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void (logged += a.map(String).join(" ") + "\n"));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete process.env["GEMINI_API_KEY"];
  delete process.env["REMOTE_AI_OPERATOR_VERIFIED"];
});

it("needs the key, the operator's confirmation and the person's opt-in, in that order", () => {
  expect(decideAiState({ keySet: false, operatorVerified: true, optedIn: true })).toBe("unconfigured");
  expect(decideAiState({ keySet: true, operatorVerified: false, optedIn: true })).toBe("operator_off");
  expect(decideAiState({ keySet: true, operatorVerified: true, optedIn: false })).toBe("opt_in_needed");
  expect(decideAiState({ keySet: true, operatorVerified: true, optedIn: true })).toBe("ready");
});

it("reads the opt-in from the caller's own profile and fails closed", async () => {
  expect((await aiAccess(profile({ remote_ai_opt_in: true }))).state).toBe("ready");
  expect((await aiAccess(profile({ remote_ai_opt_in: true }, null, false))).state).toBe("opt_in_needed");
  expect((await aiAccess(profile({ remote_ai_opt_in: false }))).state).toBe("opt_in_needed");
  expect((await aiAccess(profile(null))).state).toBe("opt_in_needed");
  expect((await aiAccess(profile({ remote_ai_opt_in: true }, { message: "x" }))).state).toBe("opt_in_needed");
  delete process.env["REMOTE_AI_OPERATOR_VERIFIED"];
  expect((await aiAccess(profile({ remote_ai_opt_in: true }))).state).toBe("operator_off");
  delete process.env["GEMINI_API_KEY"];
  const s = aiStatus(await aiAccess(profile({ remote_ai_opt_in: true })));
  expect(s).toMatchObject({ available: false, state: "unconfigured", model: "gemini-3.5-flash-lite" });
});

it("sends nothing at all while the gate is closed", async () => {
  const f = vi.fn();
  vi.stubGlobal("fetch", f);
  for (const state of ["unconfigured", "operator_off", "opt_in_needed"] as const) {
    expect(await aiJSONResult({ system: "s", user: "private text", access: { state } })).toEqual({
      data: null,
      failure: "blocked",
    });
  }
  expect(f).not.toHaveBeenCalled();
});

it("calls only the one fixed model and returns its parsed answer", async () => {
  const f = vi.fn(async () => ok({ reply: "hi" }));
  vi.stubGlobal("fetch", f);
  expect(await aiJSONResult({ system: "s", user: "u", access: ready })).toEqual({
    data: { reply: "hi" },
    failure: null,
  });
  expect(f).toHaveBeenCalledTimes(1);
  expect(String((f.mock.calls[0] as unknown[])[0])).toContain(`/models/${AI_MODEL}:generateContent`);
  expect(AI_MODEL).toBe("gemini-3.5-flash-lite");
});

it("a delayed provider is cut off at the time limit and reported as a timeout", async () => {
  let aborted = false;
  vi.stubGlobal(
    "fetch",
    (_u: string, init: RequestInit) =>
      new Promise((_res, rej) =>
        init.signal?.addEventListener("abort", () => ((aborted = true), rej(new Error("aborted")))),
      ),
  );
  const t = Date.now();
  expect(await aiJSONResult({ system: "s", user: "u", access: ready, timeoutMs: 30 })).toEqual({
    data: null,
    failure: "timeout",
  });
  expect(aborted).toBe(true);
  expect(Date.now() - t).toBeLessThan(1000);
});

it("a caller's cancel stops the provider call and is not reported as a timeout", async () => {
  vi.stubGlobal(
    "fetch",
    (_u: string, init: RequestInit) =>
      new Promise((_res, rej) => init.signal?.addEventListener("abort", () => rej(new Error("aborted")))),
  );
  const ctl = new AbortController();
  const p = aiJSONResult({ system: "s", user: "u", access: ready, signal: ctl.signal, timeoutMs: 5000 });
  ctl.abort();
  expect(await p).toEqual({ data: null, failure: "cancelled" });
});

it("a provider error is a failure, and logs carry no body, prompt or key", async () => {
  vi.stubGlobal("fetch", async () => new Response("PROVIDER-BODY echo of PRIVATE-PROMPT", { status: 500 }));
  expect(await aiJSONResult({ system: "s", user: "PRIVATE-PROMPT", access: ready })).toEqual({
    data: null,
    failure: "failed",
  });
  vi.stubGlobal(
    "fetch",
    async () =>
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "not json PRIVATE-REPLY" }] } }] }), {
        status: 200,
      }),
  );
  expect((await aiJSONResult({ system: "s", user: "PRIVATE-PROMPT", access: ready })).failure).toBe("failed");
  expect(logged).toContain("status=500");
  for (const secret of ["PROVIDER-BODY", "PRIVATE-PROMPT", "PRIVATE-REPLY", "test-key-not-real"])
    expect(logged).not.toContain(secret);
});
