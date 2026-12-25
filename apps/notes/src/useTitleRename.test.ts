import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChangeEvent, FocusEvent, KeyboardEvent } from "react";
import type { Note } from "./db";
import type { TitleRenameFn } from "./useTitleRename";

// Minimal React hook harness matching src/useDraft.test.ts.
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

const { useTitleRename } = await import("./useTitleRename");
const { useDraft } = await import("./useDraft");
const { browserSave } = await import("./db");

function flushEffects() {
  const effects = pendingEffects.splice(0);
  for (const e of effects) {
    e.cleanup?.();
    const c = e.fn();
    e.cleanup = typeof c === "function" ? c : undefined;
    if (e.cleanup) cleanups.push(e.cleanup);
  }
}

function mount(options: {
  title: string;
  rename?: TitleRenameFn;
  onDraftChange?: (v: string) => void;
  onDraftRevert?: () => void;
}) {
  slots = [];
  cleanups = [];
  pendingEffects = [];
  const onDraftChange = options.onDraftChange ?? vi.fn();
  const onDraftRevert = options.onDraftRevert ?? vi.fn();
  const render = (nextTitle = options.title, nextRename = options.rename) => {
    cursor = 0;
    const result = useTitleRename({
      title: nextTitle,
      rename: nextRename,
      onDraftChange,
      onDraftRevert,
    });
    flushEffects();
    return result;
  };
  const unmount = () => {
    for (const c of cleanups.splice(0)) c();
  };
  return { render, unmount, onDraftChange, onDraftRevert };
}

function changeEvent(value: string) {
  return { target: { value } } as ChangeEvent<HTMLInputElement>;
}

function blurEvent(value: string) {
  return { currentTarget: { value } } as FocusEvent<HTMLInputElement>;
}

function keyEvent(key: string, blur: () => void, isComposing = false) {
  let defaultPrevented = false;
  let propagationStopped = false;
  const event = {
    key,
    nativeEvent: { isComposing },
    preventDefault() {
      defaultPrevented = true;
    },
    stopPropagation() {
      propagationStopped = true;
    },
    currentTarget: { blur },
  } as unknown as KeyboardEvent<HTMLInputElement>;
  return {
    event,
    isDefaultPrevented: () => defaultPrevented,
    isPropagationStopped: () => propagationStopped,
  };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("useTitleRename (local directory rename)", () => {
  it("keeps the edited title visible while an async rename is saving (no revert flicker)", async () => {
    const pending = deferred<boolean>();
    const rename = vi.fn(() => pending.promise);
    const h = mount({ title: "Original", rename });

    let hook = h.render();
    expect(hook.value).toBe("Original");

    hook.onChange(changeEvent("Renamed"));
    hook = h.render();
    expect(hook.value).toBe("Renamed");

    const { event, isDefaultPrevented } = keyEvent("Enter", () => {
      hook.onBlur(blurEvent("Renamed"));
    });
    hook.onKeyDown(event);
    expect(isDefaultPrevented()).toBe(true);
    expect(rename).toHaveBeenCalledTimes(1);
    expect(rename).toHaveBeenCalledWith("Renamed");

    // Still saving: value must remain "Renamed" instead of reverting to "Original".
    hook = h.render();
    expect(hook.value).toBe("Renamed");

    // Duplicate blur or edits while saving must be ignored.
    hook.onBlur(blurEvent("Renamed"));
    hook.onChange(changeEvent("Ignored"));
    expect(rename).toHaveBeenCalledTimes(1);
    hook = h.render();
    expect(hook.value).toBe("Renamed");

    // Once rename resolves without unmounting (e.g. normalized to same id), draft clears.
    pending.resolve(true);
    await pending.promise;
    await Promise.resolve();
    hook = h.render();
    expect(hook.value).toBe("Original");

    h.unmount();
  });

  it("reverts to the original title after a failed or rejected async rename", async () => {
    const failed = deferred<boolean>();
    const rename = vi.fn(() => failed.promise);
    const h = mount({ title: "Original", rename });

    let hook = h.render();
    hook.onChange(changeEvent("Other"));
    hook = h.render();
    hook.onBlur(blurEvent("Other"));
    expect(rename).toHaveBeenCalledWith("Other");

    // While failing request is still in flight, keep user input visible.
    hook = h.render();
    expect(hook.value).toBe("Other");

    failed.resolve(false);
    await failed.promise;
    await Promise.resolve();
    hook = h.render();
    expect(hook.value).toBe("Original");

    // Rejected promise must also clear pending state and allow retrying.
    const rejected = deferred<boolean>();
    rename.mockReturnValueOnce(rejected.promise);
    hook.onChange(changeEvent("RetryFail"));
    hook = h.render();
    hook.onBlur(blurEvent("RetryFail"));
    expect(h.render().value).toBe("RetryFail");

    rejected.reject(new Error("Disk error"));
    await rejected.promise.catch(() => {});
    await Promise.resolve();
    hook = h.render();
    expect(hook.value).toBe("Original");

    const ok = deferred<boolean>();
    rename.mockReturnValueOnce(ok.promise);
    hook.onChange(changeEvent("RetryOk"));
    hook = h.render();
    hook.onBlur(blurEvent("RetryOk"));
    expect(rename).toHaveBeenLastCalledWith("RetryOk");
    expect(h.render().value).toBe("RetryOk");
    ok.resolve(true);
    await ok.promise;
    h.unmount();
  });

  it("ignores stale settlement after unmounting during save", async () => {
    const pending = deferred<boolean>();
    const rename = vi.fn(() => pending.promise);
    const h = mount({ title: "Original", rename });

    let hook = h.render();
    hook.onChange(changeEvent("NewName"));
    hook = h.render();
    hook.onBlur(blurEvent("NewName"));
    expect(h.render().value).toBe("NewName");

    // Simulate DocumentSurface remounting on note.id change before promise microtask runs.
    h.unmount();
    pending.resolve(true);
    await pending.promise;
    await Promise.resolve();
    expect(rename).toHaveBeenCalledTimes(1);
  });

  it("cancels on Escape with no rename when blur fires synchronously", () => {
    const rename = vi.fn();
    const h = mount({ title: "Original", rename });

    let hook = h.render();
    hook.onChange(changeEvent("ShouldCancel"));
    hook = h.render();
    expect(hook.value).toBe("ShouldCancel");

    const { event, isDefaultPrevented, isPropagationStopped } = keyEvent("Escape", () => {
      // Simulate synchronous browser blur where DOM value has not updated yet.
      hook.onBlur(blurEvent("ShouldCancel"));
    });
    hook.onKeyDown(event);

    expect(isDefaultPrevented()).toBe(true);
    expect(isPropagationStopped()).toBe(true);
    expect(rename).not.toHaveBeenCalled();
    expect(h.render().value).toBe("Original");
    h.unmount();
  });

  it("cancels on Escape with no rename when blur fires asynchronously or not at all", () => {
    const rename = vi.fn();
    const h = mount({ title: "Original", rename });

    // Case 1: blur does not fire immediately on Escape.
    let hook = h.render();
    hook.onChange(changeEvent("FirstCancel"));
    hook = h.render();
    const esc1 = keyEvent("Escape", () => {});
    hook.onKeyDown(esc1.event);

    expect(rename).not.toHaveBeenCalled();
    hook = h.render();
    expect(hook.value).toBe("Original");

    // Case 2: delayed blur from the Escape still does not rename.
    hook.onBlur(blurEvent("FirstCancel"));
    expect(rename).not.toHaveBeenCalled();
    hook = h.render();
    expect(hook.value).toBe("Original");

    // Case 3: Escape with no blur at all does not poison a subsequent rename.
    hook.onChange(changeEvent("SecondCancel"));
    hook = h.render();
    const esc2 = keyEvent("Escape", () => {});
    hook.onKeyDown(esc2.event);
    expect(h.render().value).toBe("Original");
    expect(rename).not.toHaveBeenCalled();

    hook.onFocus();
    hook.onChange(changeEvent("Committed"));
    hook = h.render();
    hook.onBlur(blurEvent("Committed"));
    expect(rename).toHaveBeenCalledTimes(1);
    expect(rename).toHaveBeenCalledWith("Committed");
    h.unmount();
  });

  it("ignores Escape and Enter during IME composition and skips no-op renames", () => {
    const rename = vi.fn();
    const h = mount({ title: "Original", rename });

    let hook = h.render();
    hook.onChange(changeEvent("Draft"));
    hook = h.render();

    const blur = vi.fn();
    const composingEsc = keyEvent("Escape", blur, true);
    hook.onKeyDown(composingEsc.event);
    expect(composingEsc.isDefaultPrevented()).toBe(false);
    expect(blur).not.toHaveBeenCalled();
    expect(h.render().value).toBe("Draft");

    const composingEnter = keyEvent("Enter", blur, true);
    hook.onKeyDown(composingEnter.event);
    expect(composingEnter.isDefaultPrevented()).toBe(false);
    expect(blur).not.toHaveBeenCalled();

    // Reverting to the original title skips rename.
    hook.onChange(changeEvent("Original"));
    hook = h.render();
    hook.onBlur(blurEvent("Original"));
    expect(rename).not.toHaveBeenCalled();
    expect(h.render().value).toBe("Original");
    h.unmount();
  });

  it("ignores Escape while a rename is already in flight", async () => {
    const pending = deferred<boolean>();
    const rename = vi.fn(() => pending.promise);
    const h = mount({ title: "Original", rename });

    let hook = h.render();
    hook.onChange(changeEvent("Saving"));
    hook = h.render();
    hook.onBlur(blurEvent("Saving"));

    const blur = vi.fn();
    const esc = keyEvent("Escape", blur);
    hook.onKeyDown(esc.event);
    expect(esc.isDefaultPrevented()).toBe(false);
    expect(blur).not.toHaveBeenCalled();
    expect(h.render().value).toBe("Saving");

    pending.resolve(true);
    await pending.promise;
    h.unmount();
  });
});

describe("useTitleRename (browser workspace with useDraft)", () => {
  const store = new Map<string, Note>();
  let updateCalls = 0;

  const defaultTransaction = (_mode: string, _table: unknown, fn: () => Promise<unknown>) => fn();

  const dbMock = {
    notes: {
      async get(id: string) {
        const row = store.get(id);
        return row ? { ...row } : undefined;
      },
      async update(id: string, patch: Partial<Pick<Note, "title" | "content" | "updatedAt" | "revision">>) {
        updateCalls += 1;
        const row = store.get(id);
        if (!row) return 0;
        store.set(id, { ...row, ...patch });
        return 1;
      },
    },
    transaction: defaultTransaction,
  };

  let save = browserSave(dbMock as unknown as Parameters<typeof browserSave>[0]);
  let docTarget: EventTarget;
  let winTarget: EventTarget;

  beforeEach(() => {
    vi.useFakeTimers();
    store.clear();
    updateCalls = 0;
    dbMock.transaction = defaultTransaction;
    docTarget = new EventTarget();
    winTarget = new EventTarget();
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: Object.assign(docTarget, { visibilityState: "visible" }),
    });
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: winTarget,
    });
    save = browserSave(dbMock as unknown as Parameters<typeof browserSave>[0]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function mountBrowser(note: Note) {
    slots = [];
    cleanups = [];
    pendingEffects = [];
    store.set(note.id, { ...note });
    const render = () => {
      cursor = 0;
      const draft = useDraft(note, save);
      const titleInput = useTitleRename({
        title: draft.title,
        onDraftChange: draft.setTitle,
        onDraftRevert: () => {
          void draft.flush();
        },
      });
      flushEffects();
      return { draft, titleInput };
    };
    const unmount = () => {
      for (const c of cleanups.splice(0)) c();
    };
    return { render, unmount };
  }

  function makeNote(overrides: Partial<Note> = {}): Note {
    return {
      id: "note-1",
      title: "Initial",
      content: "Body",
      createdAt: 1000,
      updatedAt: 1000,
      revision: 0,
      ...overrides,
    };
  }

  it("preserves normal debounced autosave and commits on blur or Enter", async () => {
    const h = mountBrowser(makeNote());
    let { draft, titleInput } = h.render();

    titleInput.onFocus();
    titleInput.onChange(changeEvent("Saved Title"));
    ({ draft, titleInput } = h.render());
    expect(titleInput.value).toBe("Saved Title");
    expect(draft.status).toBe("saving");

    await vi.advanceTimersByTimeAsync(499);
    expect(updateCalls).toBe(0);

    await vi.advanceTimersByTimeAsync(1);
    ({ draft, titleInput } = h.render());
    expect(updateCalls).toBe(1);
    expect(store.get("note-1")?.title).toBe("Saved Title");
    expect(draft.status).toBe("saved");

    // Enter commits and subsequent Escape cancels relative to the new committed title.
    titleInput.onFocus();
    titleInput.onChange(changeEvent("Committed"));
    ({ draft, titleInput } = h.render());
    const enter = keyEvent("Enter", () => titleInput.onBlur(blurEvent("Committed")));
    titleInput.onKeyDown(enter.event);
    await vi.advanceTimersByTimeAsync(500);
    expect(store.get("note-1")?.title).toBe("Committed");

    ({ draft, titleInput } = h.render());
    titleInput.onFocus();
    titleInput.onChange(changeEvent("ShouldRevertToCommitted"));
    ({ draft, titleInput } = h.render());
    await vi.advanceTimersByTimeAsync(500);
    expect(store.get("note-1")?.title).toBe("ShouldRevertToCommitted");

    ({ draft, titleInput } = h.render());
    const esc = keyEvent("Escape", () => titleInput.onBlur(blurEvent("ShouldRevertToCommitted")));
    titleInput.onKeyDown(esc.event);
    await vi.runAllTimersAsync();
    ({ draft, titleInput } = h.render());
    expect(titleInput.value).toBe("Committed");
    expect(store.get("note-1")?.title).toBe("Committed");
    expect(draft.status).toBe("saved");
    h.unmount();
  });

  it("cancels on Escape before debounce without writing to storage", async () => {
    const h = mountBrowser(makeNote());
    let { draft, titleInput } = h.render();

    titleInput.onFocus();
    titleInput.onChange(changeEvent("Temporary"));
    ({ draft, titleInput } = h.render());
    expect(titleInput.value).toBe("Temporary");
    expect(draft.status).toBe("saving");

    await vi.advanceTimersByTimeAsync(200);
    const esc = keyEvent("Escape", () => titleInput.onBlur(blurEvent("Temporary")));
    titleInput.onKeyDown(esc.event);
    expect(esc.isDefaultPrevented()).toBe(true);
    expect(esc.isPropagationStopped()).toBe(true);

    await vi.runAllTimersAsync();
    ({ draft, titleInput } = h.render());
    expect(titleInput.value).toBe("Initial");
    expect(store.get("note-1")?.title).toBe("Initial");
    expect(updateCalls).toBe(0);
    expect(draft.status).toBe("saved");
    h.unmount();
  });

  it("cancels on Escape even after debounce has already saved the edited title", async () => {
    const h = mountBrowser(makeNote());
    let { draft, titleInput } = h.render();

    titleInput.onFocus();
    titleInput.onChange(changeEvent("DebouncedDraft"));
    ({ draft, titleInput } = h.render());

    // Debounce fires and persists the edit while the input is still focused.
    await vi.advanceTimersByTimeAsync(500);
    ({ draft, titleInput } = h.render());
    expect(store.get("note-1")?.title).toBe("DebouncedDraft");
    expect(draft.status).toBe("saved");
    expect(updateCalls).toBe(1);

    // Pressing Escape reverts both UI and persisted storage back to the title from focus.
    const esc = keyEvent("Escape", () => titleInput.onBlur(blurEvent("DebouncedDraft")));
    titleInput.onKeyDown(esc.event);
    expect(esc.isDefaultPrevented()).toBe(true);
    expect(esc.isPropagationStopped()).toBe(true);

    await vi.runAllTimersAsync();
    ({ draft, titleInput } = h.render());
    expect(titleInput.value).toBe("Initial");
    expect(store.get("note-1")?.title).toBe("Initial");
    expect(draft.status).toBe("saved");
    expect(updateCalls).toBe(2);
    h.unmount();
  });

  it("handles Escape reverting back to an empty title after debounce and ignores IME Escape", async () => {
    const h = mountBrowser(makeNote({ title: "" }));
    let { draft, titleInput } = h.render();

    // Even without an explicit focus event, onChange captures the initial empty title.
    titleInput.onChange(changeEvent("Temp"));
    ({ draft, titleInput } = h.render());
    await vi.advanceTimersByTimeAsync(500);
    expect(store.get("note-1")?.title).toBe("Temp");

    // IME Escape is ignored.
    const blur = vi.fn();
    const composingEsc = keyEvent("Escape", blur, true);
    titleInput.onKeyDown(composingEsc.event);
    expect(composingEsc.isDefaultPrevented()).toBe(false);
    expect(blur).not.toHaveBeenCalled();
    expect(store.get("note-1")?.title).toBe("Temp");

    // Real Escape reverts back to empty title and persists it.
    ({ draft, titleInput } = h.render());
    const esc = keyEvent("Escape", () => titleInput.onBlur(blurEvent("Temp")));
    titleInput.onKeyDown(esc.event);
    await vi.runAllTimersAsync();
    ({ draft, titleInput } = h.render());
    expect(titleInput.value).toBe("");
    expect(store.get("note-1")?.title).toBe("");
    expect(draft.status).toBe("saved");
    h.unmount();
  });

  it("reverts to the pre-edit title when an in-flight debounced save completes after Escape", async () => {
    let releaseFirstSave!: () => void;
    const firstEntered = new Promise<void>((resolveEntered) => {
      dbMock.transaction = (_mode, _table, fn) => {
        if (updateCalls === 0) {
          resolveEntered();
          return new Promise<unknown>((resolve, reject) => {
            releaseFirstSave = () => {
              fn().then(resolve, reject);
            };
          });
        }
        return fn();
      };
    });
    save = browserSave(dbMock as unknown as Parameters<typeof browserSave>[0]);

    const h = mountBrowser(makeNote());
    let { draft, titleInput } = h.render();

    titleInput.onFocus();
    titleInput.onChange(changeEvent("InFlight"));
    ({ draft, titleInput } = h.render());
    await vi.advanceTimersByTimeAsync(500);
    await firstEntered;

    // Escape pressed while the debounced write is in flight.
    const esc = keyEvent("Escape", () => titleInput.onBlur(blurEvent("InFlight")));
    titleInput.onKeyDown(esc.event);
    ({ draft, titleInput } = h.render());
    expect(titleInput.value).toBe("Initial");

    releaseFirstSave();
    await vi.runAllTimersAsync();
    ({ draft, titleInput } = h.render());
    expect(titleInput.value).toBe("Initial");
    expect(store.get("note-1")?.title).toBe("Initial");
    expect(draft.status).toBe("saved");
    h.unmount();
  });
});
