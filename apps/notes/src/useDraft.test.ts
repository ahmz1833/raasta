import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Note } from "./db";

type UpdatePatch = Partial<Pick<Note, "title" | "content" | "updatedAt" | "revision">>;

const store = new Map<string, Note>();
let txError: unknown = null;
let txSyncError: unknown = null;
let txQueue: Promise<unknown> = Promise.resolve();
let beforeCommitHook: (() => Promise<void>) | null = null;
let activeTxCount = 0;
let maxActiveTxCount = 0;
let txCalls = 0;
let updateCalls: Array<{ id: string; patch: UpdatePatch }> = [];

const dbMock = {
  notes: {
    async get(id: string) {
      const row = store.get(id);
      return row ? { ...row } : undefined;
    },
    async update(id: string, patch: UpdatePatch) {
      updateCalls.push({ id, patch });
      const row = store.get(id);
      if (!row) return 0;
      store.set(id, { ...row, ...patch });
      return 1;
    },
  },
  transaction(_mode: string, _table: unknown, fn: () => Promise<unknown>) {
    txCalls += 1;
    if (txSyncError) {
      const err = txSyncError;
      txSyncError = null;
      throw err;
    }
    const run = async () => {
      activeTxCount += 1;
      maxActiveTxCount = Math.max(maxActiveTxCount, activeTxCount);
      try {
        if (beforeCommitHook) {
          const hook = beforeCommitHook;
          beforeCommitHook = null;
          await hook();
        }
        if (txError) {
          const err = txError;
          txError = null;
          throw err;
        }
        return await fn();
      } finally {
        activeTxCount -= 1;
      }
    };
    const p = txQueue.then(run, run);
    txQueue = p.catch(() => {});
    return p;
  },
};

// Minimal React hook harness (no jsdom / @testing-library/react needed).
interface HookSlot {
  value: unknown;
  deps?: readonly unknown[];
}
let slots: HookSlot[] = [];
let cursor = 0;
let pendingEffects: Array<{
  fn: () => void | (() => void);
  deps?: readonly unknown[];
  cleanup?: () => void;
}> = [];
let cleanups: Array<() => void> = [];

const depsChanged = (a?: readonly unknown[], b?: readonly unknown[]) =>
  !a || !b || a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]));

import { browserSave } from "./db";
const save = browserSave(dbMock as unknown as Parameters<typeof browserSave>[0]);
vi.mock("react", () => ({
  useState<T>(init: T) {
    const i = cursor++;
    if (!slots[i]) slots[i] = { value: typeof init === "function" ? (init as () => T)() : init };
    const setState = (next: T | ((prev: T) => T)) => {
      slots[i]!.value = typeof next === "function" ? (next as (prev: T) => T)(slots[i]!.value as T) : next;
    };
    return [slots[i].value as T, setState] as const;
  },
  useRef<T>(init: T) {
    const i = cursor++;
    if (!slots[i]) slots[i] = { value: { current: init } };
    return slots[i].value as { current: T };
  },
  useCallback<T extends (...args: never[]) => unknown>(fn: T, deps: readonly unknown[]) {
    const i = cursor++;
    if (!slots[i] || depsChanged(slots[i].deps, deps)) {
      slots[i] = { value: fn, deps };
    }
    return slots[i].value as T;
  },
  useEffect(fn: () => void | (() => void), deps?: readonly unknown[]) {
    const i = cursor++;
    const prev = slots[i];
    if (!prev || depsChanged(prev.deps, deps)) {
      const entry = { fn, deps, cleanup: (prev?.value as { cleanup?: () => void } | undefined)?.cleanup };
      slots[i] = { value: entry, deps };
      pendingEffects.push(entry);
    }
  },
}));

const { useDraft } = await import("./useDraft");

function makeNote(overrides: Partial<Note> = {}): Note {
  return {
    id: "note-1",
    title: "Initial",
    content: "Hello",
    createdAt: 1000,
    updatedAt: 1000,
    revision: 0,
    ...overrides,
  };
}

function mount(note: Note) {
  slots = [];
  cleanups = [];
  pendingEffects = [];
  store.set(note.id, { ...note });
  const render = (n: Note = note) => {
    cursor = 0;
    const result = useDraft(n, save);
    const effects = pendingEffects.splice(0);
    for (const e of effects) {
      e.cleanup?.();
      const c = e.fn();
      e.cleanup = typeof c === "function" ? c : undefined;
      if (e.cleanup) cleanups.push(e.cleanup);
    }
    return result;
  };
  const unmount = () => {
    for (const c of cleanups.splice(0)) c();
  };
  return { result: render(), render, unmount };
}

function flushMicrotasks() {
  return vi.runAllTimersAsync();
}

let docTarget: EventTarget;
let winTarget: EventTarget;
let visibilityState: DocumentVisibilityState;

beforeEach(() => {
  vi.useFakeTimers();
  store.clear();
  txError = null;
  txSyncError = null;
  txQueue = Promise.resolve();
  beforeCommitHook = null;
  activeTxCount = 0;
  maxActiveTxCount = 0;
  txCalls = 0;
  updateCalls = [];

  docTarget = new EventTarget();
  winTarget = new EventTarget();
  visibilityState = "visible";

  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: Object.assign(docTarget, {
      get visibilityState() {
        return visibilityState;
      },
    }),
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: winTarget,
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useDraft", () => {
  it("debounces title and content together into one write", async () => {
    const note = makeNote();
    const h = mount(note);

    h.result.setTitle("Updated Title");
    h.result.setContent("Updated Body");
    expect(h.render().status).toBe("saving");
    expect(h.render().title).toBe("Updated Title");
    expect(h.render().getContent()).toBe("Updated Body");

    await vi.advanceTimersByTimeAsync(499);
    expect(txCalls).toBe(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(txCalls).toBe(1);
    expect(updateCalls).toHaveLength(1);
    expect(store.get("note-1")).toMatchObject({
      title: "Updated Title",
      content: "Updated Body",
      revision: 1,
    });
    expect(h.render().status).toBe("saved");
    h.unmount();
  });

  it("enforces bounded delay (maxWait) under continuous typing", async () => {
    const h = mount(makeNote());

    for (let i = 1; i <= 5; i++) {
      h.result.setContent(`step-${i}`);
      await vi.advanceTimersByTimeAsync(400);
    }
    // t = 2000ms: maxWait fired even though debounce kept resetting every 400ms
    expect(txCalls).toBe(1);
    expect(store.get("note-1")?.content).toBe("step-5");
    expect(store.get("note-1")?.revision).toBe(1);
    h.unmount();
  });

  it("serializes writes and saves edits made while a write is in flight", async () => {
    const h = mount(makeNote());
    let releaseFirst!: () => void;
    const firstEntered = new Promise<void>((resolveEntered) => {
      beforeCommitHook = () => {
        resolveEntered();
        return new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
      };
    });

    h.result.setTitle("One");
    const p1 = h.result.flush();
    await firstEntered;
    // Edit and call flush again while first transaction is still pending
    h.result.setContent("Two");
    const p2 = h.result.flush();

    expect(p2).toBe(p1);
    releaseFirst();
    const [ok1, ok2] = await Promise.all([p1, p2]);

    expect(ok1).toBe(true);
    expect(ok2).toBe(true);
    expect(maxActiveTxCount).toBe(1);
    expect(txCalls).toBe(2);
    expect(store.get("note-1")).toMatchObject({
      title: "One",
      content: "Two",
      revision: 2,
    });
    expect(h.render().status).toBe("saved");
    h.unmount();
  });

  it("detects revision conflict from another tab without overwriting draft", async () => {
    const h = mount(makeNote());

    // Simulate another tab updating the note
    store.set("note-1", { ...makeNote(), title: "Other Tab", content: "Theirs", revision: 1 });

    h.result.setTitle("My Draft");
    h.result.setContent("Mine");
    const ok = await h.result.flush();

    expect(ok).toBe(false);
    expect(h.render().status).toBe("conflict");
    expect(h.render().title).toBe("My Draft");
    expect(h.render().getContent()).toBe("Mine");
    expect(store.get("note-1")).toMatchObject({
      title: "Other Tab",
      content: "Theirs",
      revision: 1,
    });

    // Further edits and flush must not overwrite DB
    h.result.setContent("Mine 2");
    expect(await h.result.flush()).toBe(false);
    expect(store.get("note-1")?.content).toBe("Theirs");
    expect(updateCalls).toHaveLength(0);
    h.unmount();
  });

  it("treats deleted note as conflict", async () => {
    const h = mount(makeNote());
    store.delete("note-1");

    h.result.setContent("Orphan edit");
    expect(await h.result.flush()).toBe(false);
    expect(h.render().status).toBe("conflict");
    expect(h.render().getContent()).toBe("Orphan edit");
    h.unmount();
  });

  it("preserves draft on write failure and allows retry", async () => {
    const h = mount(makeNote());
    txError = new Error("QuotaExceededError");

    h.result.setTitle("Keep me");
    h.result.setContent("Draft body");
    expect(await h.result.flush()).toBe(false);

    expect(h.render().status).toBe("error");
    expect(h.render().title).toBe("Keep me");
    expect(h.render().getContent()).toBe("Draft body");
    expect(store.get("note-1")?.title).toBe("Initial");

    // Retry succeeds with original revision
    expect(await h.result.flush()).toBe(true);
    expect(h.render().status).toBe("saved");
    expect(store.get("note-1")).toMatchObject({
      title: "Keep me",
      content: "Draft body",
      revision: 1,
    });
    h.unmount();
  });

  it("does not leave inFlight stuck after sync throw or revert-only edit", async () => {
    const h = mount(makeNote());

    // Revert before save -> skips write, must not lock future flushes
    h.result.setTitle("Temp");
    h.result.setTitle("Initial");
    expect(await h.result.flush()).toBe(true);
    expect(txCalls).toBe(0);
    expect(h.render().status).toBe("saved");

    // Sync throw -> error, must not lock future flushes
    txSyncError = new Error("Boom");
    h.result.setTitle("Retry Me");
    expect(await h.result.flush()).toBe(false);
    expect(h.render().status).toBe("error");

    expect(await h.result.flush()).toBe(true);
    expect(store.get("note-1")?.title).toBe("Retry Me");
    expect(h.render().status).toBe("saved");
    h.unmount();
  });

  it("flushes on visibilitychange hidden", async () => {
    const h = mount(makeNote());
    h.result.setContent("Hidden flush");

    visibilityState = "hidden";
    docTarget.dispatchEvent(new Event("visibilitychange"));
    await flushMicrotasks();

    expect(store.get("note-1")?.content).toBe("Hidden flush");
    expect(h.render().status).toBe("saved");
    h.unmount();
  });

  it("flushes on Ctrl+S and Meta+S and prevents default, ignoring Alt", async () => {
    const h = mount(makeNote());
    h.result.setContent("Shortcut save");

    const ignored = Object.assign(new Event("keydown", { cancelable: true }), {
      ctrlKey: true,
      metaKey: false,
      altKey: true,
      key: "s",
    });
    winTarget.dispatchEvent(ignored);
    expect(ignored.defaultPrevented).toBe(false);
    expect(txCalls).toBe(0);

    const ctrlS = Object.assign(new Event("keydown", { cancelable: true }), {
      ctrlKey: true,
      metaKey: false,
      altKey: false,
      key: "s",
    });
    winTarget.dispatchEvent(ctrlS);
    expect(ctrlS.defaultPrevented).toBe(true);
    await flushMicrotasks();

    expect(store.get("note-1")?.content).toBe("Shortcut save");
    expect(h.render().status).toBe("saved");
    h.unmount();
  });

  it("ignores parent note snapshot updates without clobbering local draft", async () => {
    const initial = makeNote();
    const h = mount(initial);
    h.result.setTitle("Local");
    h.result.setContent("Local Body");

    // Parent re-renders with updated live-query snapshot from another tab
    const external = makeNote({ title: "Remote", content: "Remote Body", revision: 5 });
    store.set("note-1", { ...external });
    const next = h.render(external);
    expect(next.title).toBe("Local");
    expect(next.getContent()).toBe("Local Body");

    expect(await next.flush()).toBe(false);
    expect(h.render(external).status).toBe("conflict");
    h.unmount();
  });

  it("reloads a clean draft only for a newer revision or a deleted note", async () => {
    const h = mount(makeNote());
    h.result.setContent("Saved here");
    await h.result.flush();
    const draft = h.render();
    const saved = store.get("note-1")!;
    expect(draft.shouldReload(saved.revision - 1)).toBe(false);
    expect(draft.shouldReload(saved.revision)).toBe(false);
    expect(draft.shouldReload(saved.revision + 1)).toBe(true);
    expect(draft.shouldReload(undefined)).toBe(true);
    h.unmount();
  });

  it("preserves a dirty draft and stops autosave after an external update", async () => {
    const initial = makeNote();
    const h = mount(initial);
    h.result.setContent("Unsaved local text");
    expect(h.result.shouldReload(initial.revision + 1)).toBe(false);
    await vi.advanceTimersByTimeAsync(2000);
    expect(txCalls).toBe(0);
    const draft = h.render();
    expect(draft.status).toBe("conflict");
    expect(draft.getContent()).toBe("Unsaved local text");
    expect(await draft.flush()).toBe(false);
    h.unmount();
  });

  it("flushes pending edits on unmount and skips unchanged initial values", async () => {
    const h = mount(makeNote());
    h.result.setTitle("Initial");
    h.result.setContent("Hello");
    expect(h.render().status).toBe("saved");

    h.result.setContent("Saved on unmount");
    h.unmount();
    await flushMicrotasks();

    expect(store.get("note-1")?.content).toBe("Saved on unmount");
  });
});
