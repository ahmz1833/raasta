import { expect, test } from "vitest";
import {
  formatEmojiIcon,
  formatLucideIcon,
  isLikelyEmoji,
  parseFolderIcon,
  searchEmojiIcons,
  searchLucideIcons,
} from "./folder-icons";

test("formats and parses valid lucide and emoji folder icons", () => {
  expect(parseFolderIcon(formatLucideIcon("rocket"))).toEqual({ kind: "lucide", id: "rocket" });
  expect(parseFolderIcon(formatEmojiIcon("📚"))).toEqual({ kind: "emoji", value: "📚" });
  expect(parseFolderIcon(undefined)).toBeNull();
  expect(parseFolderIcon("lucide:does-not-exist")).toBeNull();
  expect(parseFolderIcon("emoji:   ")).toBeNull();
  expect(parseFolderIcon("unknown:star")).toBeNull();
});

test("searches lucide icons and emoji by label and keywords", () => {
  expect(searchLucideIcons("docker").some((entry) => entry.id === "server")).toBe(true);
  expect(searchLucideIcons("launch").some((entry) => entry.id === "rocket")).toBe(true);
  expect(searchLucideIcons("nonexistent-xyz")).toEqual([]);

  expect(searchEmojiIcons("reading").some((entry) => entry.value === "📚")).toBe(true);
  expect(searchEmojiIcons("📚").map((entry) => entry.value)).toEqual(["📚"]);
  expect(searchEmojiIcons("nonexistent-xyz")).toEqual([]);
});

test("detects custom emoji inputs", () => {
  expect(isLikelyEmoji("🦖")).toBe(true);
  expect(isLikelyEmoji("📚")).toBe(true);
  expect(isLikelyEmoji("rocket")).toBe(false);
  expect(isLikelyEmoji("")).toBe(false);
  expect(isLikelyEmoji("a b")).toBe(false);
});
