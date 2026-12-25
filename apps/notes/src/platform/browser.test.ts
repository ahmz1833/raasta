import { afterEach, describe, expect, it, vi } from "vitest";
import type { LocalHandle } from "../storage/files";
import {
  assertHandlePermission,
  canPickFolder,
  canPickMarkdownFile,
  ensureHandlePermission,
  isSecureContext,
  pickFolder,
  pickMarkdownFile,
  registerServiceWorker,
  requestPersistentStorage,
} from "./browser";

afterEach(() => {
  vi.unstubAllGlobals();
});

function createHandle(
  queryPermission?: () => Promise<PermissionState>,
  requestPermission?: () => Promise<PermissionState>,
): LocalHandle {
  return {
    kind: "directory",
    name: "Vault",
    queryPermission,
    requestPermission,
  } as unknown as LocalHandle;
}

describe("isSecureContext", () => {
  it("returns false when window.isSecureContext is false", () => {
    vi.stubGlobal("window", { isSecureContext: false });
    expect(isSecureContext()).toBe(false);
  });

  it("returns true when window.isSecureContext is true or undefined", () => {
    vi.stubGlobal("window", { isSecureContext: true });
    expect(isSecureContext()).toBe(true);
    vi.stubGlobal("window", {});
    expect(isSecureContext()).toBe(true);
  });
});

describe("file and folder picking", () => {
  it("detects picker availability dynamically", () => {
    const win: Record<string, unknown> = {};
    vi.stubGlobal("window", win);
    expect(canPickFolder()).toBe(false);
    expect(canPickMarkdownFile()).toBe(false);

    win.showDirectoryPicker = vi.fn();
    expect(canPickFolder()).toBe(true);
    expect(canPickMarkdownFile()).toBe(false);

    win.showOpenFilePicker = vi.fn();
    expect(canPickMarkdownFile()).toBe(true);

    delete win.showDirectoryPicker;
    expect(canPickFolder()).toBe(false);
  });

  it("picks a readwrite folder and rejects when unavailable", async () => {
    vi.stubGlobal("window", {});
    await expect(pickFolder()).rejects.toThrow(/Direct folder access requires/);

    const dir = { kind: "directory", name: "Vault" } as FileSystemDirectoryHandle;
    const showDirectoryPicker = vi.fn(async () => dir);
    vi.stubGlobal("window", { showDirectoryPicker });
    await expect(pickFolder()).resolves.toBe(dir);
    expect(showDirectoryPicker).toHaveBeenCalledWith({ mode: "readwrite" });
  });

  it("picks a Markdown file, rejects invalid extensions, and rejects when unavailable", async () => {
    vi.stubGlobal("window", {});
    await expect(pickMarkdownFile()).rejects.toThrow(/Direct folder access requires/);

    const valid = { kind: "file", name: "Daily.markdown" } as FileSystemFileHandle;
    const showOpenFilePicker = vi.fn(async () => [valid]);
    vi.stubGlobal("window", { showOpenFilePicker });
    await expect(pickMarkdownFile()).resolves.toBe(valid);
    expect(showOpenFilePicker).toHaveBeenCalledWith({
      types: [{ description: "Markdown", accept: { "text/markdown": [".md", ".markdown"] } }],
      excludeAcceptAllOption: true,
    });

    showOpenFilePicker.mockResolvedValueOnce([{ kind: "file", name: "notes.txt" } as FileSystemFileHandle]);
    await expect(pickMarkdownFile()).rejects.toThrow("Invalid file");
  });
});

describe("handle permissions", () => {
  it("returns true without prompting when queryPermission is granted", async () => {
    const query = vi.fn(async () => "granted" as PermissionState);
    const request = vi.fn(async () => "denied" as PermissionState);
    const handle = createHandle(query, request);

    await expect(ensureHandlePermission(handle)).resolves.toBe(true);
    expect(query).toHaveBeenCalledWith({ mode: "readwrite" });
    expect(request).not.toHaveBeenCalled();
  });

  it("falls back to requestPermission when queryPermission is not granted", async () => {
    const query = vi.fn(async () => "prompt" as PermissionState);
    const request = vi.fn(async () => "granted" as PermissionState);
    const handle = createHandle(query, request);

    await expect(ensureHandlePermission(handle, "read")).resolves.toBe(true);
    expect(query).toHaveBeenCalledWith({ mode: "read" });
    expect(request).toHaveBeenCalledWith({ mode: "read" });
  });

  it("fails closed when permission is denied or methods are missing", async () => {
    const denied = createHandle(
      vi.fn(async () => "prompt" as PermissionState),
      vi.fn(async () => "denied" as PermissionState),
    );
    await expect(ensureHandlePermission(denied)).resolves.toBe(false);
    await expect(assertHandlePermission(denied)).rejects.toThrow("Folder or file access denied.");

    await expect(ensureHandlePermission(createHandle())).resolves.toBe(false);
  });
});

describe("requestPersistentStorage", () => {
  it("returns false gracefully when navigator.storage.persist is unavailable", async () => {
    vi.stubGlobal("navigator", {});
    await expect(requestPersistentStorage()).resolves.toBe(false);
  });

  it("returns true without calling persist when already persisted", async () => {
    const persisted = vi.fn(async () => true);
    const persist = vi.fn(async () => false);
    vi.stubGlobal("navigator", { storage: { persisted, persist } });

    await expect(requestPersistentStorage()).resolves.toBe(true);
    expect(persisted).toHaveBeenCalledTimes(1);
    expect(persist).not.toHaveBeenCalled();
  });

  it("requests persistence and swallows rejections gracefully", async () => {
    const persist = vi.fn(async () => true);
    vi.stubGlobal("navigator", { storage: { persist } });
    await expect(requestPersistentStorage()).resolves.toBe(true);
    expect(persist).toHaveBeenCalledTimes(1);

    vi.stubGlobal("navigator", {
      storage: {
        persist: vi.fn(async () => {
          throw new Error("Blocked");
        }),
      },
    });
    await expect(requestPersistentStorage()).resolves.toBe(false);
  });
});

describe("registerServiceWorker", () => {
  it("skips registration when disabled, insecure, or serviceWorker is unavailable", async () => {
    const loadRegisterSW = vi.fn();
    const onUpdateAvailable = vi.fn();

    vi.stubGlobal("window", { isSecureContext: true });
    vi.stubGlobal("navigator", { serviceWorker: {} });
    registerServiceWorker({ enabled: false, onUpdateAvailable, loadRegisterSW });
    expect(loadRegisterSW).not.toHaveBeenCalled();

    vi.stubGlobal("window", { isSecureContext: false });
    registerServiceWorker({ enabled: true, onUpdateAvailable, loadRegisterSW });
    expect(loadRegisterSW).not.toHaveBeenCalled();

    vi.stubGlobal("window", { isSecureContext: true });
    vi.stubGlobal("navigator", {});
    registerServiceWorker({ enabled: true, onUpdateAvailable, loadRegisterSW });
    expect(loadRegisterSW).not.toHaveBeenCalled();
  });

  it("registers the service worker and exposes an update callback on refresh", async () => {
    vi.stubGlobal("window", { isSecureContext: true });
    vi.stubGlobal("navigator", { serviceWorker: {} });

    const updateSW = vi.fn(async () => {});
    let onNeedRefresh: (() => void) | undefined;
    const registerSW = vi.fn((options?: { onNeedRefresh?: () => void }) => {
      onNeedRefresh = options?.onNeedRefresh;
      return updateSW;
    });
    const onUpdateAvailable = vi.fn();

    registerServiceWorker({
      enabled: true,
      onUpdateAvailable,
      loadRegisterSW: async () => ({ registerSW }),
    });

    await vi.waitFor(() => expect(registerSW).toHaveBeenCalledTimes(1));
    onNeedRefresh?.();
    expect(onUpdateAvailable).toHaveBeenCalledTimes(1);

    const apply = onUpdateAvailable.mock.calls[0]?.[0] as () => Promise<void>;
    await apply();
    expect(updateSW).toHaveBeenCalledWith(true);
  });

  it("does not invoke callbacks after cleanup and reports loader errors", async () => {
    vi.stubGlobal("window", { isSecureContext: true });
    vi.stubGlobal("navigator", { serviceWorker: {} });

    let resolveLoader!: (mod: { registerSW: () => () => Promise<void> }) => void;
    const registerSW = vi.fn(() => async () => {});
    const onUpdateAvailable = vi.fn();

    const cleanup = registerServiceWorker({
      enabled: true,
      onUpdateAvailable,
      loadRegisterSW: () =>
        new Promise((resolve) => {
          resolveLoader = resolve;
        }),
    });
    cleanup();
    resolveLoader({ registerSW });
    await Promise.resolve();
    await Promise.resolve();
    expect(registerSW).not.toHaveBeenCalled();
    expect(onUpdateAvailable).not.toHaveBeenCalled();

    const onError = vi.fn();
    registerServiceWorker({
      enabled: true,
      onUpdateAvailable,
      onError,
      loadRegisterSW: async () => {
        throw new Error("Load failed");
      },
    });
    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(expect.any(Error)));
  });
});
