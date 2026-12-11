import { describe, expect, it, vi } from "vitest";
import { openLinkSafely } from "../src/index.js";

describe("openLinkSafely", () => {
  it("prefers the host hook", () => {
    const hook = vi.fn();
    const win = { open: vi.fn() };
    expect(openLinkSafely("https://x.dev", hook, win as never)).toBe(true);
    expect(hook).toHaveBeenCalledWith("https://x.dev");
    expect(win.open).not.toHaveBeenCalled();
  });
  it("falls back to a no-opener tab", () => {
    const win = { open: vi.fn() };
    openLinkSafely("https://x.dev", undefined, win as never);
    expect(win.open).toHaveBeenCalledWith("https://x.dev", "_blank", "noopener,noreferrer");
  });
  it("refuses unsafe URLs", () => {
    const hook = vi.fn();
    expect(openLinkSafely("javascript:alert(1)", hook, undefined)).toBe(false);
    expect(hook).not.toHaveBeenCalled();
  });
});
