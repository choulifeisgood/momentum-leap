import { describe, expect, it } from "vitest";
import { checkSlot, inQuietHours, placeBlocks, zonedToUtc, localTime } from "@/lib/schedule";
import { splitSections, rankStarters } from "@/lib/playbook";

const tz = "America/New_York";
const work = { start: "09:00", end: "18:00" };
const at = (hm: string, date = "2026-03-10") => zonedToUtc(date, hm, tz);

describe("scheduling", () => {
  it("converts local time in a timezone both ways", () => {
    expect(localTime(at("14:30"), tz)).toBe("14:30");
  });

  it("never schedules in the past", () => {
    const now = at("13:10");
    const [p] = placeBlocks({ items: [{ id: "a", minutes: 30, preferredStart: at("10:00") }], busy: [], now, tz, work });
    expect(p?.start).not.toBeNull();
    expect(p!.start!).toBeGreaterThanOrEqual(now);
    expect(p?.moved).toBe(true);
  });

  it("avoids busy blocks and other placed items", () => {
    const now = at("09:00");
    const busy = [{ start: at("09:30"), end: at("10:30"), label: "Standup" }];
    const res = placeBlocks({
      items: [
        { id: "a", minutes: 60 },
        { id: "b", minutes: 30 },
      ],
      busy,
      now,
      tz,
      work,
    });
    const a = res[0]!;
    const b = res[1]!;
    expect(localTime(a.start!, tz)).toBe("10:30");
    expect(localTime(b.start!, tz)).toBe("09:00");
    expect(a.start! < b.end! && a.end! > b.start!).toBe(false);
  });

  it("rolls over to the next working day when today is full", () => {
    const now = at("17:45");
    const [p] = placeBlocks({ items: [{ id: "a", minutes: 60 }], busy: [], now, tz, work });
    expect(p!.start).toBe(at("09:00", "2026-03-11"));
  });

  it("rejects a past slot and an overlapping slot on confirm", () => {
    const now = at("12:00");
    const busy = [{ start: at("14:00"), end: at("15:00"), label: "Client call" }];
    expect(checkSlot(at("11:00"), at("11:30"), busy, now)).toEqual({ ok: false, reason: "past" });
    expect(checkSlot(at("14:30"), at("15:30"), busy, now)).toEqual({ ok: false, reason: "overlap", with: "Client call" });
    expect(checkSlot(at("15:00"), at("15:30"), busy, now)).toEqual({ ok: true });
  });
});

describe("quiet hours", () => {
  it("handles ranges that wrap past midnight", () => {
    expect(inQuietHours("22:30", "21:00", "08:00")).toBe(true);
    expect(inQuietHours("07:59", "21:00", "08:00")).toBe(true);
    expect(inQuietHours("08:00", "21:00", "08:00")).toBe(false);
    expect(inQuietHours("13:00", "12:00", "14:00")).toBe(true);
    expect(inQuietHours("15:00", "12:00", "14:00")).toBe(false);
  });
});

describe("playbook import", () => {
  it("splits markdown on headings", () => {
    const s = splitSections("# One\nalpha\n\n## Two\nbeta\ngamma", "notes.md");
    expect(s).toEqual([
      { title: "One", content: "alpha" },
      { title: "Two", content: "beta\ngamma" },
    ]);
  });

  it("splits plain text on blank-line gaps", () => {
    const s = splitSections("Morning rule\nStart before email.\n\n\nEvening rule\nShut down at six.", "rules.txt");
    expect(s.map((x) => x.title)).toEqual(["Morning rule", "Evening rule"]);
  });

  it("ranks the stuck starter for a stuck message", () => {
    expect(rankStarters("I'm stuck and overwhelmed")[0]?.id).toBe("starter-mvns");
  });
});
