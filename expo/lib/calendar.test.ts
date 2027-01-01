import { describe, expect, test } from "bun:test";

import { joinLocal, splitLocal } from "./calendar";

describe("calendar fields", () => {
  test("typed date and time become one local value, and bad input is refused", () => {
    expect(joinLocal("2026-03-08", "9:30")).toBe("2026-03-08T09:30");
    expect(joinLocal(" 2026-03-08 ", "23:59")).toBe("2026-03-08T23:59");
    expect(joinLocal("08/03/2026", "09:30")).toBeNull();
    expect(joinLocal("2026-03-08", "24:00")).toBeNull();
    expect(joinLocal("2026-03-08", "")).toBeNull();
  });
  test("a local value splits back into the two fields", () => {
    expect(splitLocal("2026-03-08T09:30")).toEqual({ date: "2026-03-08", time: "09:30" });
  });
});
