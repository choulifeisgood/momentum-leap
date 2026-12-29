import { describe, expect, it } from "vitest";
import { parsePlanText, planDay, replanText } from "@/lib/planDay";
import { buildIcs } from "@/lib/ics";
import { evaluateSelector, selectMethod, trainSelector, unseenCases, promotionGap } from "@/lib/selector";
import { zonedToUtc } from "@/lib/schedule";

const WORK = { start: "09:00", end: "17:00" };
const DATE = "2027-03-02";
const at = (hm: string) => zonedToUtc(DATE, hm, "UTC");
const env = (busy: Array<{ start: number; end: number; label?: string }> = [], now = at("08:00")) => ({ busy, now, tz: "UTC", work: WORK, date: DATE });

describe("parsePlanText", () => {
  it("reads several tasks with durations, priority, deadlines, fixed meetings and breaks", () => {
    const items = parsePlanText(
      "Board deck 90 min !! by 2pm\nInvestor call 11:00-11:45\n- Lunch 30m\nReply to term sheet questions 1h 15m\nPipeline review 2-3pm\nTidy CRM 20 min optional",
      WORK,
    );
    expect(items.map((i) => [i.title, i.kind, i.minutes, i.priority, i.fixedStart ?? null, i.deadline ?? null])).toEqual([
      ["Board deck", "task", 90, 1, null, "14:00"],
      ["Investor call", "meeting", 45, 2, "11:00", null],
      ["Lunch", "break", 30, 2, null, null],
      ["Reply to term sheet questions", "task", 75, 2, null, null],
      ["Pipeline review", "task", 60, 2, "14:00", null],
      ["Tidy CRM", "task", 20, 3, null, null],
    ]);
  });
});

describe("planDay", () => {
  it("keeps fixed meetings, plans around busy time and puts deadline work first", () => {
    const items = parsePlanText("Low thing 60 min optional\nBoard deck 90 min by 12:00\nInvestor call 11:00-11:45", WORK);
    const out = planDay(items, env([{ start: at("09:00"), end: at("09:30"), label: "Standup" }]));
    const by = new Map(out.map((o) => [o.title, o]));
    expect(by.get("Investor call")).toMatchObject({ status: "placed", start: at("11:00"), end: at("11:45") });
    expect(by.get("Board deck")).toMatchObject({ status: "placed", start: at("09:30"), end: at("11:00") });
    expect(by.get("Low thing")).toMatchObject({ status: "placed", start: at("11:45") });
  });

  it("flags a fixed meeting that overlaps a real commitment instead of moving it", () => {
    const out = planDay(parsePlanText("Customer demo at 10:00 30 min", WORK), env([{ start: at("10:00"), end: at("10:30"), label: "Legal review" }]));
    expect(out[0]).toMatchObject({ status: "conflict", start: at("10:00"), reason: "Overlaps “Legal review”." });
  });

  it("says exactly what did not fit: missed deadline and no room left", () => {
    const items = parsePlanText("Contract redline 2h by 10:00\nStrategy memo 4h\nHiring plan 4h\nBudget pass 3h", WORK);
    const out = planDay(items, env());
    const unfit = out.filter((o) => o.status === "unfit");
    expect(unfit.map((u) => u.title).sort()).toEqual(["Budget pass", "Contract redline"]);
    expect(unfit.find((u) => u.title === "Contract redline")?.reason).toContain("Can't be finished by 10:00");
    expect(unfit.find((u) => u.title === "Budget pass")?.reason).toContain("No free 180 min");
  });

  it("never places work in the past or on top of other planned work", () => {
    const out = planDay(parsePlanText("Alpha memo 60 min\nBeta memo 60 min", WORK), env([], at("13:10")));
    expect(out.map((o) => o.start)).toEqual([at("13:10"), at("14:10")]);
  });
});

describe("buildIcs", () => {
  it("writes one event per block in UTC and escapes text", () => {
    const ics = buildIcs([{ uid: "a", title: "Deck; final, v2", start: at("09:00"), end: at("10:00") }], at("08:00"));
    expect(ics).toContain("DTSTART:20270302T090000Z");
    expect(ics).toContain("DTEND:20270302T100000Z");
    expect(ics).toContain("SUMMARY:Deck\\; final\\, v2");
    expect(ics.match(/BEGIN:VEVENT/g)?.length).toBe(1);
  });
});

describe("selector", () => {
  const lessons = [
    { id: "anchor", text: "Negotiation anchoring price counteroffer term sheet valuation" },
    { id: "delegate", text: "Delegation hand off ownership team member brief outcome" },
  ];
  const train = [
    { text: "The investor pushed back on our valuation, how do I counter?", lessonId: "anchor" },
    { text: "I keep doing my team's work instead of handing it off", lessonId: "delegate" },
    { text: "What should I eat for lunch", lessonId: null },
  ];
  const model = trainSelector(lessons, train);

  it("picks the method whose examples match and abstains on unrelated input", () => {
    expect(selectMethod(model, "Customer wants a lower price, what counteroffer do I make").id).toBe("anchor");
    expect(selectMethod(model, "Who on the team should own this handoff").id).toBe("delegate");
    expect(selectMethod(model, "weather in Lisbon").id).toBeNull();
  });

  it("reports accuracy on unseen cases", () => {
    const ev = evaluateSelector(model, [
      { text: "They anchored at half our price", lessonId: "anchor" },
      { text: "weather in Lisbon", lessonId: null },
      { text: "brief a team member to own the launch", lessonId: "anchor" },
    ]);
    expect(ev).toMatchObject({ total: 3, correct: 2, abstainTotal: 1, abstainCorrect: 1 });
    expect(ev.misses).toHaveLength(1);
  });
});

describe("promotion", () => {
  it("requires unseen testing before releasing", () => {
    expect(promotionGap(1, 0)).toContain("unseen test");
    expect(promotionGap(0, 1)).toContain("Approve");
    expect(promotionGap(1, 1)).toBeNull();
  });
  it("excludes repeated training examples from unseen evaluation", () => {
    expect(unseenCases([{ text: "Investor price cut", lessonId: "a" }], [
      { text: " investor   price cut ", lessonId: "a" },
      { text: "New negotiation", lessonId: "a" },
     ]).map((c) => c.text)).toEqual(["New negotiation"]);
  });
});

import { releaseEnvironment } from "@/lib/environment";
describe("environment-scoped releases", () => {
  it("keeps main, numbered and commit previews separate from the published site", () => {
    for (const h of ["localhost", "id-preview--abc.lovable.app", "id-preview-6--abc.lovable.app", "id-preview-ab123--abc.lovable.app", "preview-3--name.gpt-eng.com"]) expect(releaseEnvironment(h)).toBe("preview");
    for (const h of ["momentum-leap.lovable.app", "example.com", "preview--abc.evil.com", "project--abc.lovable.app"]) expect(releaseEnvironment(h)).toBe("published");
  });
});

it("replan preserves deadlines and priorities and never moves fixed commitments", () => {
  expect(replanText([
    { title: "Board deck", minutes: 90, priority: 1, fixed: false, deadline: "14:00" },
    { title: "Investor call", minutes: 30, priority: 2, fixed: true, deadline: null },
  ])).toBe("Board deck 90 min !! by 14:00");
});
