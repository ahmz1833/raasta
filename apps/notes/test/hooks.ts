import { act, createElement, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { browserSave, type Note } from "../src/db";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let unmountLast = () => {};

export function mountElement(element: ReactElement) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  let mounted = true;
  const render = (next: ReactElement) => act(() => root.render(next));
  const unmount = () => {
    if (!mounted) return;
    mounted = false;
    act(() => root.unmount());
    container.remove();
  };
  render(element);
  unmountLast = unmount;
  return { container, render, unmount };
}

export const cleanup = () => unmountLast();

export function renderHook<Props, Result>(useHook: (props: Props) => Result, initialProps: Props) {
  let current!: Result;
  function Probe({ value }: { value: Props }) {
    current = useHook(value);
    return null;
  }
  const { render, unmount } = mountElement(createElement(Probe, { value: initialProps }));
  return {
    get current() {
      return current;
    },
    rerender: (value: Props) => render(createElement(Probe, { value })),
    unmount,
  };
}

export function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

export function makeNote(overrides: Partial<Note> = {}): Note {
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

type Update = Partial<Pick<Note, "title" | "content" | "updatedAt" | "revision">>;

/** Runs the real save logic on an in-memory table that can fail or stall on demand. */
export function fakeNotesDb(...notes: Note[]) {
  const rows = new Map(notes.map((note) => [note.id, { ...note }]));
  const stats = { transactions: 0, updates: 0, concurrent: 0, maxConcurrent: 0 };
  let beforeNext: (() => Promise<void>) | undefined;
  let queue: Promise<unknown> = Promise.resolve();

  const db = {
    notes: {
      async get(id: string) {
        const row = rows.get(id);
        return row && { ...row };
      },
      async update(id: string, patch: Update) {
        stats.updates += 1;
        const row = rows.get(id);
        if (!row) return 0;
        rows.set(id, { ...row, ...patch });
        return 1;
      },
    },
    transaction(_mode: string, _table: unknown, body: () => Promise<unknown>) {
      stats.transactions += 1;
      const before = beforeNext;
      beforeNext = undefined;
      const run = async () => {
        stats.concurrent += 1;
        stats.maxConcurrent = Math.max(stats.maxConcurrent, stats.concurrent);
        try {
          await before?.();
          return await body();
        } finally {
          stats.concurrent -= 1;
        }
      };
      const result = queue.then(run);
      queue = result.catch(() => {});
      return result;
    },
  };

  return {
    rows,
    stats,
    save: browserSave(db as unknown as Parameters<typeof browserSave>[0]),
    failNext(error: Error) {
      beforeNext = () => Promise.reject(error);
    },
    /** Stalls the next save until `release` is called. */
    holdNext() {
      const entered = deferred();
      const released = deferred();
      beforeNext = () => {
        entered.resolve();
        return released.promise;
      };
      return { entered: entered.promise, release: released.resolve };
    },
  };
}
