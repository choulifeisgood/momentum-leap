import { describe, expect, it } from "vitest";
import { MAX_REVISIONS, retryLimitReached, stepVersion, versionList, versionsFromRow, withRevision } from "@/lib/replyRevision";

const rev = (content: string, at: string) => ({ content, mode: "ai", citations: [], at });

describe("earlier replies", () => {
  it("empty history gives no earlier versions", () => {
    expect(versionList(null, "2026-12-01T10:00:00Z")).toEqual({ earlier: [], currentAt: "2026-12-01T10:00:00Z" });
    expect(versionList({ revisions: "x" }, null)).toEqual({ earlier: [], currentAt: null });
    expect(versionList({}, "not a date").currentAt).toBeNull();
  });

  it("keeps Unicode, emoji, whitespace and line breaks exactly", () => {
    const text = "  Première réponse 🚀\n\n\t– 交渉は 14:00 に\r\nfin  ";
    const { earlier } = versionList({ revisions: [rev(text, "2026-12-01T11:00:00Z")] }, "2026-12-01T10:00:00Z");
    expect(earlier[0]?.content).toBe(text);
  });

  it("dates each version by when it was written, current last", () => {
    const meta = { revisions: [rev("one", "2026-12-01T11:00:00Z"), rev("two", "2026-12-01T12:00:00Z")] };
    const v = versionList(meta, "2026-12-01T10:00:00Z");
    expect(v.earlier.map((e) => [e.content, e.writtenAt])).toEqual([["one", "2026-12-01T10:00:00Z"], ["two", "2026-12-01T11:00:00Z"]]);
    expect(v.currentAt).toBe("2026-12-01T12:00:00Z");
  });

  it("unknown times stay unknown and malformed entries are skipped", () => {
    const v = versionList({ revisions: [{ content: "a", at: 5 }, { nope: true }, null, rev("b", "bad")] }, "bad");
    expect(v.earlier.map((e) => e.content)).toEqual(["a", "b"]);
    expect(v.earlier.every((e) => e.writtenAt === null)).toBe(true);
    expect(v.currentAt).toBeNull();
  });

  it("earlier versions carry text only, never cards or actions", () => {
    const meta = { revisions: [{ ...rev("old", "2026-12-01T11:00:00Z"), proposals: [{ id: "p", status: "proposed" }] }] };
    for (const e of versionList(meta, "2026-12-01T10:00:00Z").earlier) expect(Object.keys(e).sort()).toEqual(["content", "mode", "writtenAt"]);
  });

  it("a message the caller cannot read yields nothing", () => {
    expect(versionsFromRow(null)).toBeNull();
    expect(versionsFromRow(undefined)).toBeNull();
    expect(versionsFromRow({ meta: null, created_at: "2026-12-01T10:00:00Z" })?.earlier).toEqual([]);
  });

  it("stops at the limit instead of pretending a retry ran", () => {
    let meta: Record<string, unknown> = {};
    for (let i = 0; i < MAX_REVISIONS; i++) meta = withRevision(meta, {}, rev(`v${i}`, "2026-12-01T11:00:00Z"));
    const count = versionList(meta, null).earlier.length;
    expect(count).toBe(MAX_REVISIONS);
    expect(retryLimitReached(count)).toBe(true);
    expect(retryLimitReached(count - 1)).toBe(false);
    expect(retryLimitReached(0)).toBe(false);
  });

  it("stepping stays inside the first and current version", () => {
    expect(stepVersion(1, 3, -1)).toBe(1);
    expect(stepVersion(3, 3, 1)).toBe(3);
    expect(stepVersion(2, 3, 1)).toBe(3);
    expect(stepVersion(1, 1, 1)).toBe(1);
    expect(stepVersion(1, 0, -1)).toBe(1);
  });
});
