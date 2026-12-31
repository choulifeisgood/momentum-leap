import { describe, expect, test } from "bun:test";
import { exportReply, stepVersion, versionTime } from "./replyVersions";

describe("reply versions", () => {
  test("stepping stays between the first and the current answer", () => {
    expect(stepVersion(1, 2, -1)).toBe(1);
    expect(stepVersion(2, 2, 1)).toBe(2);
    expect(stepVersion(2, 2, -1)).toBe(1);
    expect(stepVersion(1, 0, 1)).toBe(1);
  });
  test("no history exports the reply unchanged", () => {
    expect(exportReply("a\n b ", [])).toBe("a\n b ");
  });
  test("earlier answers are exported exactly, Unicode and line breaks included", () => {
    const old = "  Réponse 🚀\n\n交渉\t";
    const out = exportReply("now", [{ content: old, writtenAt: null }]);
    expect(out.startsWith("now\n\n[Earlier reply 1 of 1, time not recorded]\n")).toBe(true);
    expect(out.endsWith(old)).toBe(true);
  });
  test("an unknown time is stated, not invented", () => {
    expect(versionTime(null)).toBe("time not recorded");
  });
});
