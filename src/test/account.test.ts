import { describe, expect, it } from "vitest";
import { DELETE_ORDER, EXPORT_TABLES, exportAccount, fetchAllRows, runAccountDeletion, type DeleteOps, type ExportClient } from "@/lib/account.server";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
type Fixture = Record<string, Array<Record<string, unknown>>>;

/** A stand-in database: filters by owner, orders by id, and caps every reply at `cap` rows. */
function fakeDb(rows: Fixture, opts: { cap?: number; failTable?: string; failOnCall?: number } = {}): ExportClient & { calls: number } {
  const db = {
    calls: 0,
    from(table: string) {
      return {
        select: () => ({
          eq: (_c: string, user: string) => ({
            order: () => ({
              limit: (n: number) => {
                let after: string | null = null;
                const run = async () => {
                  db.calls++;
                  if (opts.failTable === table && db.calls >= (opts.failOnCall ?? 0)) return { data: null, error: { message: "boom" } };
                  const mine = (rows[table] ?? []).filter((r) => r["user_id"] === user && (after === null || String(r["id"]) > after)).sort((a, b) => (String(a["id"]) < String(b["id"]) ? -1 : 1));
                  return { data: mine.slice(0, Math.min(n, opts.cap ?? n)), error: null };
                };
                const q = { gt: (_col: string, v: string) => ((after = v), q), then: (ok: (v: { data: unknown[] | null; error: unknown }) => unknown, bad?: (e: unknown) => unknown) => run().then(ok, bad) };
                return q;
              },
            }),
          }),
        }),
      };
    },
  };
  return db as unknown as ExportClient & { calls: number };
}

describe("account export", () => {
  it("returns every row past 1,000 with no gaps or repeats, even when the server caps replies", async () => {
    const tasks = Array.from({ length: 2350 }, (_, i) => ({ id: id(i), user_id: "u1", title: `t${i}` })).reverse();
    for (const cap of [undefined, 137]) {
      const out = await exportAccount(fakeDb({ tasks, profiles: [{ id: id(1), user_id: "u1" }] }, cap ? { cap } : {}), "u1", []);
      expect(out.data.tasks).toHaveLength(2350);
      expect(new Set(out.data.tasks.map((r) => r.id)).size).toBe(2350);
      expect(out.data.tasks[0]?.id).toBe(id(0));
      expect(out.data.tasks.at(-1)?.id).toBe(id(2349));
    }
  });

  it("includes only the caller's rows", async () => {
    const out = await exportAccount(fakeDb({ tasks: [{ id: id(1), user_id: "u1" }, { id: id(2), user_id: "u2" }] }), "u1", []);
    expect(out.data.tasks.map((r) => r.id)).toEqual([id(1)]);
  });

  it("keeps message text and earlier replies exactly, and exports no access keys", async () => {
    const content = "  Ligne 1 🚀\n\n\t交渉  ";
    const meta = { revisions: [{ content: " old\nanswer ", mode: "ai", at: "2026-12-01T10:00:00Z" }] };
    const out = await exportAccount(fakeDb({ conversation_messages: [{ id: id(1), user_id: "u1", content, meta }] }), "u1", [{ connector_id: "google_mail", connected_at: "2026-12-01T00:00:00Z" }]);
    expect(out.data.conversation_messages[0]?.["content"]).toBe(content);
    expect(out.data.conversation_messages[0]?.["meta"]).toEqual(meta);
    expect(out.connections).toEqual([{ connector_id: "google_mail", connected_at: "2026-12-01T00:00:00Z" }]);
    expect(JSON.stringify(out)).not.toMatch(/ciphertext|lovack_/);
    expect(Object.keys(out.data).sort()).toEqual([...EXPORT_TABLES].sort());
  });

  it("an empty account exports empty lists", async () => {
    const out = await exportAccount(fakeDb({}), "u1", []);
    for (const t of EXPORT_TABLES) expect(out.data[t]).toEqual([]);
  });

  it("a failed read fails the export instead of returning an empty or partial list", async () => {
    const tasks = Array.from({ length: 1200 }, (_, i) => ({ id: id(i), user_id: "u1" }));
    await expect(exportAccount(fakeDb({ tasks }, { failTable: "tasks", failOnCall: 0 }), "u1", [])).rejects.toThrow(/Could not read your tasks/);
    const db = fakeDb({ tasks }, { failTable: "tasks" });
    let n = 0;
    await expect(fetchAllRows(async (after, size) => (++n === 3 ? { data: null, error: {} } : await (after ? db.from("tasks").select("*").eq("user_id", "u1").order("id").limit(size).gt("id", after) : fakeDb({ tasks }).from("tasks").select("*").eq("user_id", "u1").order("id").limit(size))), "tasks")).rejects.toThrow(/Nothing was exported/);
  });

  it("refuses a page that does not move forward", async () => {
    await expect(fetchAllRows(async () => ({ data: [{ id: id(5) }], error: null }), "tasks")).rejects.toThrow(/in order/);
  });
});

describe("account deletion", () => {
  function ops(fail: Partial<Record<"list" | "revoke" | "user" | string, number>> = {}) {
    const log: string[] = [];
    const left = { ...fail };
    const hit = (k: string) => {
      if ((left[k] ?? 0) > 0) {
        left[k] = (left[k] ?? 0) - 1;
        throw new Error("fixture failure");
      }
    };
    const o: DeleteOps = {
      listConnections: async () => (hit("list"), ["google_mail", "google_calendar"]),
      revoke: async (c) => (hit("revoke"), void log.push(`revoke:${c}`)),
      deleteRows: async (t) => (hit(t), void log.push(`rows:${t}`)),
      deleteUser: async () => (hit("user"), void log.push("user")),
    };
    return { o, log };
  }

  it("ends linked access first, then removes data children-first, then the sign-in", async () => {
    const { o, log } = ops();
    expect(await runAccountDeletion(o)).toEqual({ ok: true });
    expect(log).toEqual(["revoke:google_mail", "revoke:google_calendar", ...DELETE_ORDER.map((t) => `rows:${t}`), "user"]);
    expect(DELETE_ORDER.indexOf("conversation_messages")).toBeLessThan(DELETE_ORDER.indexOf("conversations"));
    expect(DELETE_ORDER.indexOf("tasks")).toBeLessThan(DELETE_ORDER.indexOf("outcomes"));
    expect(DELETE_ORDER.at(-1)).toBe("profiles");
    for (const t of EXPORT_TABLES) expect(DELETE_ORDER).toContain(t);
  });

  it("deletes nothing when linked access cannot be checked or ended", async () => {
    for (const k of ["list", "revoke"]) {
      const { o, log } = ops({ [k]: 1 });
      await expect(runAccountDeletion(o)).rejects.toThrow(/nothing was deleted/);
      expect(log.some((l) => l.startsWith("rows:") || l === "user")).toBe(false);
    }
  });

  it("stops at the first failed step, says so, keeps the sign-in, and a retry finishes", async () => {
    const { o, log } = ops({ outcomes: 1 });
    await expect(runAccountDeletion(o)).rejects.toThrow(/stopped part-way: 4 of 15 .* delete again/);
    expect(log).not.toContain("user");
    expect(log).not.toContain("rows:strategic_areas");
    await runAccountDeletion(o);
    expect(log.at(-1)).toBe("user");
    expect(log.filter((l) => l === "rows:profiles")).toHaveLength(1);
  });

  it("reports a sign-in that could not be removed instead of claiming success", async () => {
    const { o } = ops({ user: 1 });
    await expect(runAccountDeletion(o)).rejects.toThrow(/sign-in could not be deleted/);
    expect(await runAccountDeletion(o)).toEqual({ ok: true });
  });
});
