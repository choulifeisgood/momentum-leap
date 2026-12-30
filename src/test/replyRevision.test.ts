import { expect, it } from "vitest";
import type { Proposal } from "@/lib/coachTypes";
import { mergeRetryProposals, revisionsOf, withRevision } from "@/lib/replyRevision";

const card = (id: string, title: string, status: Proposal["status"], type: Proposal["type"] = "task"): Proposal => ({ id, type, title, status }) as Proposal;

it("asking again never reopens a saved card", () => {
  const saved = { ...card("old", "Draft the investor update", "saved"), saved_id: "task-1" } as Proposal;
  const out = mergeRetryProposals([saved], [card("new", "  draft the  investor update ", "proposed")]);
  expect(out).toEqual([saved]);
});

it("a dismissed card stays dismissed and undecided old cards are replaced by the new ones", () => {
  const out = mergeRetryProposals([card("a", "Call the board", "dismissed"), card("b", "Old idea", "proposed")], [card("c", "Call the board", "proposed"), card("d", "Send the term sheet", "proposed")]);
  expect(out.map((p) => [p.id, p.status])).toEqual([["a", "dismissed"], ["d", "proposed"]]);
});

it("a goal and a task with the same title are different cards", () => {
  const out = mergeRetryProposals([card("g", "Close the round", "saved", "goal")], [card("t", "Close the round", "proposed", "task")]);
  expect(out.map((p) => p.id)).toEqual(["g", "t"]);
});

it("each earlier answer is kept exactly, in order", () => {
  const first = { content: "First answer.\n\n  with spacing ✅", mode: "offline", citations: [], at: "2027-01-01T10:00:00Z" };
  const second = { content: "Second answer", mode: "ai", citations: [{ id: "x" }], at: "2027-01-01T10:05:00Z" };
  const m1 = withRevision({ mode: "offline" }, { mode: "ai" }, first);
  const m2 = withRevision(m1, { mode: "offline" }, second);
  expect(revisionsOf(m2)).toEqual([first, second]);
  expect(m2["mode"]).toBe("offline");
  expect(revisionsOf(null)).toEqual([]);
});

it("a reworded card for work that is already saved is not offered again, even at another time", () => {
  const saved = { ...card("old", "Draft investor update", "saved"), start: "2026-12-31T10:00:00.000Z" } as Proposal;
  const again = { ...card("new", "Draft the investor update", "proposed"), start: "2026-12-31T10:45:00.000Z" } as Proposal;
  expect(mergeRetryProposals([saved], [again])).toEqual([saved]);
});

it("genuinely different work is still offered next to a saved card", () => {
  const saved = card("old", "Draft investor update", "saved");
  const other = card("new", "Send the term sheet to counsel", "proposed");
  expect(mergeRetryProposals([saved], [other]).map((p) => p.id)).toEqual(["old", "new"]);
});
