import { describe, expect, it } from "vitest";
import { isOlder, newestFirst, olderThanFilter, splitPage, validCursorId, validCursorTime, type MessageCursor } from "@/lib/chatCursor";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const PAGE = 60;

/** 137 messages; every group of five shares one timestamp. */
function thread(owner = "u1") {
  return Array.from({ length: 137 }, (_, i) => ({
    id: id(i * 7919 % 1000),
    user_id: owner,
    created_at: `2026-12-01T10:${String(Math.floor(i / 5)).padStart(2, "0")}:00.123456+00:00`,
    content: i % 3 === 0 ? `  Ligne ${i} 🚀\n\n\t交渉  ` : `m${i}`,
  }));
}

/** What the server does: newest first, strictly older than the cursor, one extra row. */
function serverPage(rows: ReturnType<typeof thread>, cursor: MessageCursor | null) {
  const sorted = [...rows].sort(newestFirst).filter((r) => !cursor || isOlder(r, cursor));
  return splitPage(sorted.slice(0, PAGE + 1), PAGE);
}

describe("conversation paging", () => {
  it("walks 137 messages in pages of 60 with no gap or repeat, even with equal timestamps", () => {
    const rows = thread();
    expect(new Set(rows.map((r) => r.id)).size).toBe(137);
    const sizes: number[] = [];
    let seen: typeof rows = [];
    let cursor: MessageCursor | null = null;
    for (let i = 0; i < 10; i++) {
      const { page, next } = serverPage(rows, cursor);
      sizes.push(page.length);
      seen = [...page, ...seen];
      if (!next) break;
      cursor = next;
    }
    expect(sizes).toEqual([60, 60, 17]);
    expect(new Set(seen.map((r) => r.id)).size).toBe(137);
    expect(seen.map((r) => r.id)).toEqual([...rows].sort(newestFirst).reverse().map((r) => r.id));
    for (const r of rows) expect(seen.find((s) => s.id === r.id)?.content).toBe(r.content);
  });

  it("a page boundary inside a group of equal timestamps loses nothing", () => {
    const rows = thread();
    const first = serverPage(rows, null);
    const boundary = first.next as MessageCursor;
    const sameInstant = rows.filter((r) => r.created_at === boundary.before);
    expect(sameInstant.length).toBe(5);
    const second = serverPage(rows, boundary);
    const got = new Set([...first.page, ...second.page].map((r) => r.id));
    for (const r of sameInstant) expect(got.has(r.id)).toBe(true);
    expect(first.page.some((r) => second.page.some((s) => s.id === r.id))).toBe(false);
  });

  it("an exact multiple of the page size ends cleanly and an empty thread has no cursor", () => {
    const rows = thread().slice(0, 120);
    const a = serverPage(rows, null);
    const b = serverPage(rows, a.next);
    expect([a.page.length, b.page.length, b.next]).toEqual([60, 60, null]);
    expect(serverPage([], null)).toEqual({ page: [], next: null });
  });

  it("builds a filter only from a real timestamp and id", () => {
    const c = { before: "2026-12-01T10:00:00.123456+00:00", beforeId: id(1) };
    expect(olderThanFilter(c)).toBe(`created_at.lt."${c.before}",and(created_at.eq."${c.before}",id.lt.${c.beforeId})`);
    expect(validCursorTime("2026-12-01T10:00:00Z")).toBe(true);
    expect(validCursorTime('2026-12-01T10:00:00",id.gt.0')).toBe(false);
    expect(validCursorId("1) or (1=1")).toBe(false);
    expect(() => olderThanFilter({ before: "x),or(user_id.neq.0", beforeId: id(1) })).toThrow();
    expect(() => olderThanFilter({ before: c.before, beforeId: "abc" })).toThrow();
  });
});
