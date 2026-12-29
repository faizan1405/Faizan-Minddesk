import { describe, expect, it } from "vitest";
import { navGroupFor } from "@/components/app/MobileBottomNav";

describe("mobile bottom nav grouping", () => {
  it("mind map routes keep Mind Maps active", () => {
    expect(navGroupFor("/mind-maps")).toBe("mind-maps");
    expect(navGroupFor("/mind-maps/abc")).toBe("mind-maps");
  });
  it("habits and notes routes map to their tabs", () => {
    expect(navGroupFor("/habits")).toBe("habits");
    expect(navGroupFor("/notes/p1")).toBe("notes");
  });
  it("everything else, including settings and profile, is More", () => {
    for (const p of [
      "/vault",
      "/trash",
      "/settings",
      "/profile",
    ])
      expect(navGroupFor(p)).toBe("more");
  });
});
