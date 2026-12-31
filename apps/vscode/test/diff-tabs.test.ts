import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as vscode from "vscode";
import type { RaastaDiffs } from "../src/host/diff-panel.js";
import type { Pair } from "../src/host/diff-sides.js";
import { DiffTabs } from "../src/host/diff-tabs.js";
import { commitOrder } from "../src/host/git.js";

const state = vi.hoisted(() => ({ tab: {} as object, TabInputCustom: class {} }));
vi.mock("vscode", () => ({
  TabInputCustom: state.TabInputCustom,
  TabInputTextDiff: class {},
  window: {
    tabGroups: {
      onDidChangeTabs: () => ({ dispose() {} }),
      get all() {
        return [{ viewColumn: 1, activeTab: state.tab }];
      },
    },
  },
}));
vi.mock("../src/host/git.js", () => ({ commitOrder: vi.fn() }));

const commit = (ref: string) => ({ scheme: "git", path: "/a.md", query: JSON.stringify({ ref }), toString: () => ref });

function setup() {
  const showSides = vi.fn();
  const open = vi.fn(() => ({ dispose() {} }));
  const editor = new DiffTabs({ showSides } as unknown as RaastaDiffs).editor(open);
  const half = (ref: string) => {
    let close = () => {};
    const panel = { viewColumn: 1, onDidDispose: (listener: () => void) => (close = listener) };
    const document = { uri: commit(ref) };
    void editor.resolveCustomTextEditor(
      document as unknown as vscode.TextDocument,
      panel as unknown as vscode.WebviewPanel,
      {} as vscode.CancellationToken,
    );
    return { panel, uri: document.uri, close: () => close() };
  };
  return { showSides, open, half };
}

/** Git answers when the test says so. */
function slowGit() {
  let answer!: (sides: Pair<unknown> | null) => void;
  vi.mocked(commitOrder).mockReturnValue(new Promise((resolve) => (answer = resolve as typeof answer)));
  return async (sides: Pair<unknown> | null) => {
    answer(sides);
    await vi.advanceTimersByTimeAsync(0);
  };
}

describe("the halves of a diff", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    state.tab = { label: "a.md", input: undefined };
  });
  afterEach(() => void vi.useRealTimers());

  it("get no page until Git knows which one is older", async () => {
    const { showSides, open, half } = setup();
    const answer = slowGit();
    const [newer, older] = [half("new"), half("old")];
    await vi.advanceTimersByTimeAsync(10_000);
    expect(open).not.toHaveBeenCalled();

    const uris = { original: older.uri, modified: newer.uri };
    await answer(uris);
    expect(showSides).toHaveBeenCalledExactlyOnceWith({ original: older.panel, modified: newer.panel }, uris);
    expect(open).not.toHaveBeenCalled();
  });

  it("show their documents alone when neither is older", async () => {
    const { showSides, open, half } = setup();
    const answer = slowGit();
    half("one");
    half("two");
    await answer(null);
    expect(open).toHaveBeenCalledTimes(2);
    expect(showSides).not.toHaveBeenCalled();
  });

  it("show the document alone when the other half closes or never comes", async () => {
    const { open, half } = setup();
    const answer = slowGit();
    half("one");
    half("two").close();
    await answer(null);
    expect(open).toHaveBeenCalledOnce();

    state.tab = { label: "b.md", input: undefined };
    half("three");
    expect(open).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(2000);
    expect(open).toHaveBeenCalledTimes(2);
  });

  it("don't delay a tab with a single document", () => {
    const { open, half } = setup();
    state.tab = { label: "a.md", input: new state.TabInputCustom() };
    half("one");
    expect(open).toHaveBeenCalledOnce();
  });
});
