import { beforeEach, describe, expect, it, vi } from "vitest";
import { BRIDGE_TOOLS, matchMethod, parseMethods, planReviewUrl, PUBLIC_SITE } from "@/lib/bridge";
import { focusSlots } from "@/lib/schedule";

const { state } = vi.hoisted(() => ({ state: { paused: false, rpc: null as unknown, tables: [] as string[], rpcs: [] as string[] } }));
vi.mock("@/lib/mcp/supabase", () => ({
  supabaseForUser: () => ({
    from: (table: string) => {
      state.tables.push(table);
      const chain: Record<string, unknown> = {};
      for (const k of ["select", "eq", "is", "in", "not", "gt", "gte", "lt", "lte", "or", "order", "limit", "range"]) chain[k] = () => chain;
      chain["maybeSingle"] = async () => ({ data: { assistant_access_paused: state.paused, timezone: "Europe/London" }, error: null });
      chain["then"] = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
      return chain;
    },
    rpc: async (name: string) => (state.rpcs.push(name), { data: state.rpc, error: null }),
  }),
}));

import mcp from "@/lib/mcp/index";
import listGoals from "@/lib/mcp/tools/list-goals";
import listScheduledWork from "@/lib/mcp/tools/list-scheduled-work";
import findFocusSlots from "@/lib/mcp/tools/find-focus-slots";
import getTodayBrief from "@/lib/mcp/tools/get-today-brief";
import findFounderMethod from "@/lib/mcp/tools/find-founder-method";
import preparePlan from "@/lib/mcp/tools/prepare-plan";

const tools = [listGoals, listScheduledWork, findFocusSlots, getTodayBrief, findFounderMethod, preparePlan];
const ctx = { getUserId: () => "user-1", getToken: () => "token" } as never;
const run = (tool: { handler: unknown }, input: unknown) => (tool.handler as (i: unknown, c: unknown) => Promise<{ structuredContent: Record<string, unknown> }>)(input, ctx);

beforeEach(() => {
  state.paused = false;
  state.rpc = null;
  state.tables = [];
  state.rpcs = [];
});

describe("assistant tools", () => {
  it("offers exactly the six documented tools, each marked read-only, non-destructive and closed-world", () => {
    expect(tools.map((t) => t.name)).toEqual(["list_goals", "list_scheduled_work", "find_focus_slots", "get_today_brief", "find_founder_method", "prepare_plan"]);
    expect(BRIDGE_TOOLS.map((t) => t.name)).toEqual(tools.map((t) => t.name));
    for (const t of tools) expect(t.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
    expect(JSON.stringify(mcp)).not.toMatch(/service_role|SERVICE_ROLE/);
  });

  it("refuses every tool while the person has paused assistants", async () => {
    state.paused = true;
    for (const [t, input] of [[listGoals, {}], [listScheduledWork, {}], [findFocusSlots, {}], [getTodayBrief, {}], [findFounderMethod, { situation: "pricing negotiation" }], [preparePlan, { tasks: "Write update 30m" }]] as const) {
      await expect(run(t, input)).rejects.toThrow(/paused/);
    }
    expect(new Set(state.tables)).toEqual(new Set(["profiles"]));
    expect(state.rpcs).toEqual([]);
  });

  it("reads only the person's own goals, tasks, check-in and settings, never chats, mail, documents or imports", async () => {
    await run(listGoals, {});
    await run(listScheduledWork, { days: 3 });
    await run(findFocusSlots, { days: 1 });
    await run(getTodayBrief, {});
    await run(preparePlan, { tasks: "Write board update 60m" });
    const allowed = new Set(["profiles", "outcomes", "tasks", "checkins"]);
    expect([...new Set(state.tables)].filter((t) => !allowed.has(t))).toEqual([]);
  });

  it("returns only the public part of a founder method", async () => {
    state.rpc = { version: 4, methods: [{ id: "m1", title: "Anchor the valuation", domain: "negotiation", applies_when: "An investor pushes on price before close", abstain_when: "No competing offer exists", action: "State your number first and tie it to comparables.", tags: ["valuation", "investor"], ideal_answer: "SECRET IDEAL", counterexample: "SECRET COUNTER", source: "SECRET SOURCE" }] };
    const hit = await run(findFounderMethod, { situation: "investor wants a lower valuation" });
    expect(hit.structuredContent).toMatchObject({ matched: true, method: { title: "Anchor the valuation", releaseVersion: 4 } });
    expect(JSON.stringify(hit)).not.toMatch(/SECRET/);
    expect(state.tables).toEqual(["profiles"]);
    const miss = await run(findFounderMethod, { situation: "what to cook tonight" });
    expect(miss.structuredContent).toMatchObject({ matched: false, method: null });
    state.rpc = null;
    expect((await run(findFounderMethod, { situation: "investor valuation" })).structuredContent["reason"]).toBe("No founder release is live yet.");
  });

  it("prepares a plan without saving it and hands back a review link", async () => {
    const out = (await run(preparePlan, { tasks: "Write board update 60m\nCall Dana 30m" })).structuredContent;
    expect(out["saved"]).toBe(false);
    expect((out["items"] as unknown[]).length).toBe(2);
    expect(String(out["reviewUrl"])).toMatch(new RegExp(`^${PUBLIC_SITE}/coach#am-capture=Plan%20my%20day`));
  });
});

describe("bridge rules", () => {
  it("drops malformed methods and caps what is kept", () => {
    const r = parseMethods({ version: "x", methods: [null, { title: "", action: "a" }, { title: "T", action: "A".repeat(5000), tags: [1, "ok"] }] });
    expect(r.version).toBeNull();
    expect(r.methods).toHaveLength(1);
    expect(r.methods[0]!.action.length).toBe(1200);
    expect(r.methods[0]!.tags).toEqual(["ok"]);
    expect(matchMethod([], "anything")).toBeNull();
  });

  it("review link carries the text exactly, including line breaks and Unicode", () => {
    const text = "Café call 30m\nReview 報告 45m";
    const url = planReviewUrl(text);
    expect(decodeURIComponent(url.split("#am-capture=")[1]!)).toBe(`Plan my day:\n${text}`);
  });

  it("finds free time inside working hours, around blocks, and across a daylight-saving change", () => {
    const tz = "Europe/London";
    const now = Date.parse("2027-03-02T08:00:00Z");
    const at = (h: number, m = 0) => Date.parse(`2027-03-02T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00Z`);
    const slots = focusSlots({ now, tz, work: { start: "09:00", end: "17:00" }, busy: [{ start: at(10), end: at(11) }, { start: at(11, 30), end: at(16, 30) }], days: 1, minMinutes: 60 });
    expect(slots).toEqual([{ start: at(9), end: at(10) }]);
    expect(focusSlots({ now, tz, work: { start: "09:00", end: "17:00" }, busy: [{ start: at(10), end: at(11) }, { start: at(11, 30), end: at(16, 30) }], days: 1, minMinutes: 30 }).length).toBe(3);
    expect(focusSlots({ now: at(16, 40), tz, work: { start: "09:00", end: "17:00" }, busy: [], days: 1, minMinutes: 30 })).toEqual([]);
    // Clocks go forward in London on 28 March 2027: 09:00 local is 08:00 UTC that day.
    const dst = focusSlots({ now: Date.parse("2027-03-27T20:00:00Z"), tz, work: { start: "09:00", end: "17:00" }, busy: [], days: 2, minMinutes: 60 });
    expect(new Date(dst[0]!.start).toISOString()).toBe("2027-03-28T08:00:00.000Z");
  });
});
