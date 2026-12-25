import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pinnedStorageKey, readPinnedNotes, writePinnedNotes } from "../pinned-notes";

const mocks = vi.hoisted(() => {
  const deleteDb = vi.fn(async (_name: string) => {});
  const deleteBookmark = vi.fn(async (_id: string) => {});
  const getBookmark = vi.fn(async (_id: string) => undefined);
  const putBookmark = vi.fn(async () => {});
  const addBookmark = vi.fn(async () => {});
  const toArray = vi.fn(async () => []);
  const browserClose = vi.fn();
  const browserStore = vi.fn((name?: string, database?: string) => ({
    name: name ?? "Browser",
    database,
    kind: "browser" as const,
    close: browserClose,
    subscribe: () => () => {},
    refresh: async () => ({ notes: [], folders: [] }),
    get: async () => undefined,
    create: async () => ({ id: "n1", title: "", content: "", createdAt: 0, updatedAt: 0, revision: 0 }),
    save: async () => 1,
    remove: async () => {},
    saveFolder: async () => "f1",
    removeFolder: async () => {},
    setFolderIcon: async () => {},
    move: async () => {},
    tag: async () => {},
  }));

  class MockDexie {
    static delete = deleteDb;
    entries = {
      delete: deleteBookmark,
      get: getBookmark,
      put: putBookmark,
      add: addBookmark,
      toArray,
    };
    version() {
      return { stores: () => this };
    }
  }

  return {
    MockDexie,
    deleteDb,
    deleteBookmark,
    getBookmark,
    putBookmark,
    addBookmark,
    toArray,
    browserClose,
    browserStore,
  };
});

vi.mock("dexie", () => ({
  default: mocks.MockDexie,
}));

vi.mock("../db", () => ({
  browserStore: mocks.browserStore,
}));

vi.mock("./files", () => ({
  fileStore: vi.fn(),
}));

import {
  connect,
  fallbackWorkspaceAfterRemoval,
  home,
  isRemovableBrowserWorkspace,
  releaseBrowserWorkspace,
  removeBrowserWorkspace,
  workspaceDatabaseName,
  type Bookmark,
} from "./registry";

const customWorkspace: Bookmark = { id: "ws-1", name: "Personal" };
const localWorkspace: Bookmark = {
  id: "local-1",
  name: "Vault",
  handle: { kind: "directory", name: "Vault" } as unknown as Bookmark["handle"],
};

let storage: Map<string, string>;

beforeEach(() => {
  vi.clearAllMocks();
  storage = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
      removeItem: (key: string) => void storage.delete(key),
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("workspace removal helpers", () => {
  it("identifies only custom browser workspaces as removable", () => {
    expect(isRemovableBrowserWorkspace(home)).toBe(false);
    expect(isRemovableBrowserWorkspace(localWorkspace)).toBe(false);
    expect(isRemovableBrowserWorkspace(customWorkspace)).toBe(true);
  });

  it("derives the browser workspace database name deterministically", () => {
    expect(workspaceDatabaseName("abc-123")).toBe("raasta-workspace-abc-123");
  });

  it("falls back to home only when the active removable browser workspace is removed", () => {
    expect(fallbackWorkspaceAfterRemoval(customWorkspace, customWorkspace.id)).toBe(home);
    expect(fallbackWorkspaceAfterRemoval(customWorkspace, "other")).toBeNull();
    expect(fallbackWorkspaceAfterRemoval(home, home.id)).toBeNull();
    expect(fallbackWorkspaceAfterRemoval(localWorkspace, localWorkspace.id)).toBeNull();
  });
});

describe("removeBrowserWorkspace", () => {
  it("rejects removing the built-in Browser workspace or local handles", async () => {
    await expect(removeBrowserWorkspace(home)).rejects.toThrow("Only custom browser workspaces can be deleted.");
    await expect(removeBrowserWorkspace(localWorkspace)).rejects.toThrow(
      "Only custom browser workspaces can be deleted.",
    );
    expect(mocks.deleteDb).not.toHaveBeenCalled();
    expect(mocks.deleteBookmark).not.toHaveBeenCalled();
  });

  it("closes a cached connection before deleting the database, bookmark, and pinned notes", async () => {
    const order: string[] = [];
    mocks.browserClose.mockImplementation(() => order.push("close"));
    mocks.deleteDb.mockImplementation(async () => {
      order.push("deleteDb");
    });
    mocks.deleteBookmark.mockImplementation(async () => {
      order.push("deleteBookmark");
    });

    writePinnedNotes(customWorkspace.id, ["note-a", "note-b"]);
    expect(readPinnedNotes(customWorkspace.id)).toEqual(["note-a", "note-b"]);

    const firstStore = await connect(customWorkspace);
    expect(mocks.browserStore).toHaveBeenCalledWith("Personal", "raasta-workspace-ws-1");

    await removeBrowserWorkspace(customWorkspace);

    expect(order).toEqual(["close", "deleteDb", "deleteBookmark"]);
    expect(mocks.deleteDb).toHaveBeenCalledWith("raasta-workspace-ws-1");
    expect(mocks.deleteBookmark).toHaveBeenCalledWith("ws-1");
    expect(storage.has(pinnedStorageKey(customWorkspace.id))).toBe(false);
    expect(readPinnedNotes(customWorkspace.id)).toEqual([]);

    // Reconnecting after removal creates a fresh store instead of returning the closed one.
    const nextStore = await connect(customWorkspace);
    expect(nextStore).not.toBe(firstStore);
    expect(mocks.browserStore).toHaveBeenCalledTimes(2);
    releaseBrowserWorkspace(customWorkspace.id);
  });

  it("removes an uncached workspace cleanly without failing", async () => {
    const uncached: Bookmark = { id: "ws-uncached", name: "Archive" };
    writePinnedNotes(uncached.id, ["pinned-1"]);

    await removeBrowserWorkspace(uncached);

    expect(mocks.browserClose).not.toHaveBeenCalled();
    expect(mocks.deleteDb).toHaveBeenCalledWith("raasta-workspace-ws-uncached");
    expect(mocks.deleteBookmark).toHaveBeenCalledWith("ws-uncached");
    expect(readPinnedNotes(uncached.id)).toEqual([]);
  });

  it("does not delete the bookmark if database deletion fails", async () => {
    const failing: Bookmark = { id: "ws-fail", name: "Temp" };
    writePinnedNotes(failing.id, ["keep-me"]);
    mocks.deleteDb.mockRejectedValueOnce(new Error("IndexedDB error"));

    await expect(removeBrowserWorkspace(failing)).rejects.toThrow("IndexedDB error");
    expect(mocks.deleteBookmark).not.toHaveBeenCalled();
    expect(readPinnedNotes(failing.id)).toEqual(["keep-me"]);
  });

  it("supports releasing a cached store independently without deleting persisted data", async () => {
    const temp: Bookmark = { id: "ws-release", name: "Drafts" };
    await connect(temp);
    releaseBrowserWorkspace(temp.id);

    expect(mocks.browserClose).toHaveBeenCalledTimes(1);
    expect(mocks.deleteDb).not.toHaveBeenCalled();
    expect(mocks.deleteBookmark).not.toHaveBeenCalled();
  });
});
