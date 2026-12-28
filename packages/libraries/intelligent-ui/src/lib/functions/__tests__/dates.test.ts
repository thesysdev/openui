import { describe, expect, it } from "vitest";
import { FormatDate } from "../dates";

describe("FormatDate", () => {
  it("rejects time styles for a date with no time", () => {
    expect(() => FormatDate.fn({ date: "2026-10-09", style: "time" })).toThrow();
    expect(() => FormatDate.fn({ date: "2026-10-09", style: "datetime" })).toThrow();
  });

  it("formats date-only styles and timestamps", () => {
    expect(FormatDate.fn({ date: "2026-10-09", style: "iso" })).toBe("2026-10-09");
    expect(FormatDate.fn({ date: "2026-10-09" })).toBe("Oct 9, 2026");
    expect(FormatDate.fn({ date: "2026-10-09T21:30:00", style: "time" })).toBe("9:30 PM");
  });
});
