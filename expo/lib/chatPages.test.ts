import { describe, expect, test } from "bun:test";
import { mergeChats, mergeOlder, stillCurrent } from "./chatPages";

type Msg = { id: string; content: string; createdAt: string; local?: "failed" };
const msg = (i: number): Msg => ({ id: `m${String(i).padStart(4, "0")}`, content: i % 2 ? `  Ligne ${i} 🚀\n\n\t交渉  ` : `m${i}`, createdAt: `2026-12-01T10:${String(Math.floor(i / 5)).padStart(2, "0")}:00Z` });

describe("older messages", () => {
  test("131 messages arrive in three pages, in order, with nothing repeated", () => {
    const all = Array.from({ length: 131 }, (_, i) => msg(i));
    const pending: Msg = { id: "local-1", content: " unsent\ntext ", createdAt: "2026-12-02T00:00:00Z", local: "failed" };
    let shown: Msg[] = [...all.slice(71), pending];
    shown = mergeOlder(shown, all.slice(11, 71));
    // A page that overlaps what is already shown adds only the rows that are new.
    shown = mergeOlder(shown, all.slice(0, 20));
    expect(shown).toHaveLength(132);
    expect(new Set(shown.map((m) => m.id)).size).toBe(132);
    expect(shown.slice(0, 131).map((m) => m.id)).toEqual(all.map((m) => m.id));
    expect(shown.at(-1)).toEqual(pending);
    for (const m of all) expect(shown.find((s) => s.id === m.id)?.content).toBe(m.content);
  });

  test("messages written at the same instant are all kept", () => {
    const same = [0, 1, 2, 3, 4].map(msg);
    expect(new Set(same.map((m) => m.createdAt)).size).toBe(1);
    expect(mergeOlder(same.slice(3), same.slice(0, 3)).map((m) => m.id)).toEqual(same.map((m) => m.id));
  });

  test("a page with nothing new, or a repeat inside the page, changes nothing extra", () => {
    const shown = [msg(5), msg(6)];
    expect(mergeOlder(shown, [msg(5), msg(6)])).toBe(shown);
    expect(mergeOlder(shown, [])).toBe(shown);
    expect(mergeOlder(shown, [msg(4), msg(4)]).map((m) => m.id)).toEqual(["m0004", "m0005", "m0006"]);
  });
});

describe("request guards", () => {
  const started = { userId: "u1", chatId: "c1", seq: 3 };
  test("a reply for another account, conversation or request is dropped", () => {
    expect(stillCurrent(started, { ...started })).toBe(true);
    expect(stillCurrent(started, { ...started, userId: "u2" })).toBe(false);
    expect(stillCurrent(started, { ...started, userId: "" })).toBe(false);
    expect(stillCurrent(started, { ...started, chatId: "c2" })).toBe(false);
    expect(stillCurrent(started, { ...started, chatId: null })).toBe(false);
    expect(stillCurrent(started, { ...started, seq: 4 })).toBe(false);
  });
});

describe("older conversations", () => {
  test("the next page is added after the first without repeats", () => {
    const first = Array.from({ length: 100 }, (_, i) => ({ id: `c${i}` }));
    const next = [{ id: "c99" }, ...Array.from({ length: 40 }, (_, i) => ({ id: `c${100 + i}` }))];
    const out = mergeChats(first, next);
    expect(out).toHaveLength(140);
    expect(new Set(out.map((c) => c.id)).size).toBe(140);
    expect(mergeChats(first, [{ id: "c1" }])).toBe(first);
  });
});
